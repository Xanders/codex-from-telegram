import { randomUUID } from "node:crypto";
import { Bot, Context } from "grammy";
import { AppConfig } from "./config.js";
import { CodexRunResult, runCodex } from "./codex.js";
import { logError, logInfo, logWarn, preview } from "./logger.js";
import { markdownToTelegramHtml, splitMarkdownMessage } from "./markdown.js";
import { deleteUploadedFile, saveSupportedMessageFile, UploadedFile } from "./uploads.js";

export function createBot(config: AppConfig): Bot {
  const bot = new Bot(config.botToken);

  bot.command("start", async (ctx) => {
    const requestId = randomUUID();
    logInfo("telegram.command.start", {
      requestId,
      ...telegramContextFields(ctx),
    });

    if (!isAuthorized(ctx, config)) {
      logUnauthorized(ctx, requestId);
      return;
    }

    await ctx.reply("Готов принимать задачи для Codex.");
    logInfo("telegram.command.start.reply.sent", { requestId });
  });

  bot.on("message:text", async (ctx) => {
    const requestId = randomUUID();
    const text = ctx.message.text.trim();

    logInfo("telegram.message.text.received", {
      requestId,
      ...telegramContextFields(ctx),
      textLength: text.length,
      textPreview: preview(text),
    });

    if (!isAuthorized(ctx, config)) {
      logUnauthorized(ctx, requestId);
      return;
    }

    if (!text) {
      logInfo("telegram.message.text.empty", { requestId });
      return;
    }

    await ctx.reply("Запускаю Codex...");
    logInfo("telegram.reply.codex.start.sent", { requestId });

    try {
      const result = await runCodex({
        command: config.codexCommand,
        args: config.codexArgs,
        cwd: config.codexWorkdir,
        basePrompt: config.basePrompt,
        userInput: buildUserPrompt(ctx, text),
        timeoutMs: config.codexTimeoutMs,
        requestId,
      });

      await replyWithResult(ctx, result, config.maxTelegramMessageLength);
      logInfo("telegram.reply.codex.result.sent", {
        requestId,
        exitCode: result.exitCode,
        timedOut: result.timedOut,
      });
    } catch (error) {
      logError("telegram.message.text.failed", error, { requestId });
      await ctx.reply(`Не удалось запустить Codex: ${formatError(error)}`);
    }
  });

  bot.on(["message:photo", "message:video", "message:document"], async (ctx) => {
    const requestId = randomUUID();

    logInfo("telegram.message.file.received", {
      requestId,
      ...telegramContextFields(ctx),
      messageKind: messageKind(ctx),
      captionLength: getCaption(ctx)?.length ?? 0,
      captionPreview: getCaption(ctx) ? preview(getCaption(ctx) ?? "") : undefined,
    });

    if (!isAuthorized(ctx, config)) {
      logUnauthorized(ctx, requestId);
      return;
    }

    let uploadedFile: UploadedFile | undefined;

    try {
      uploadedFile = await saveSupportedMessageFile(ctx, config.uploadsDir, requestId);
      if (!uploadedFile) {
        logWarn("telegram.message.file.unsupported", {
          requestId,
          messageKind: messageKind(ctx),
        });
        await ctx.reply("Поддерживаются изображения, видео и файлы txt, pdf, docx.");
        return;
      }

      await ctx.reply("Файл загружен. Запускаю Codex...");
      logInfo("telegram.reply.file.codex.start.sent", {
        requestId,
        uploadedPath: uploadedFile.path,
      });

      const result = await runCodex({
        command: config.codexCommand,
        args: config.codexArgs,
        cwd: config.codexWorkdir,
        basePrompt: config.basePrompt,
        userInput: buildFilePrompt(ctx, uploadedFile),
        timeoutMs: config.codexTimeoutMs,
        requestId,
      });

      await replyWithResult(ctx, result, config.maxTelegramMessageLength);
      logInfo("telegram.reply.file.codex.result.sent", {
        requestId,
        exitCode: result.exitCode,
        timedOut: result.timedOut,
      });
    } catch (error) {
      logError("telegram.message.file.failed", error, { requestId });
      await ctx.reply(`Не удалось обработать файл: ${formatError(error)}`);
    } finally {
      try {
        await deleteUploadedFile(uploadedFile, requestId);
      } catch (error) {
        logError("telegram.message.file.delete.failed", error, {
          requestId,
          uploadedPath: uploadedFile?.path,
        });
      }
    }
  });

  bot.catch((error) => {
    logError("telegram.bot.error", error.error, {
      updateId: error.ctx.update.update_id,
    });
  });

  return bot;
}

function buildUserPrompt(ctx: Context, text: string): string {
  return `${buildUserMessageHeader(ctx)}${text}`;
}

function buildFilePrompt(ctx: Context, uploadedFile: UploadedFile): string {
  const caption = getCaption(ctx);
  const details = [
    `Пользователь загрузил файл: ${uploadedFile.path}`,
    `Оригинальное имя: ${uploadedFile.originalName}`,
    `Тип: ${uploadedFile.kind}${uploadedFile.mimeType ? ` (${uploadedFile.mimeType})` : ""}`,
    caption ? `Комментарий пользователя:\n${caption}` : "",
  ].filter(Boolean);

  return `${buildUserMessageHeader(ctx)}${details.join("\n")}`;
}

function buildUserMessageHeader(ctx: Context): string {
  return `Message from ${formatTelegramSender(ctx)} at ${formatTelegramMessageDate(ctx)}:\n\n`;
}

function formatTelegramSender(ctx: Context): string {
  if (ctx.from?.username) {
    return `@${ctx.from.username}`;
  }

  return ctx.from?.id ? `Telegram user ${ctx.from.id}` : "unknown Telegram user";
}

function formatTelegramMessageDate(ctx: Context): string {
  const unixSeconds = ctx.message?.date;
  if (!unixSeconds) {
    return new Date().toISOString();
  }

  return new Date(unixSeconds * 1000).toISOString();
}

function isAuthorized(ctx: Context, config: AppConfig): boolean {
  const from = ctx.from;
  if (!from) {
    return false;
  }

  const id = String(from.id);
  const username = from.username?.toLowerCase();

  return config.allowedUsers.has(id) || (username ? config.allowedUsers.has(username) : false);
}

function logUnauthorized(ctx: Context, requestId: string): void {
  const from = ctx.from;
  logWarn("telegram.message.unauthorized", {
    requestId,
    id: from?.id,
    username: from?.username,
    chatId: ctx.chat?.id,
    updateId: ctx.update.update_id,
  });
}

async function replyWithResult(ctx: Context, result: CodexRunResult, maxLength: number): Promise<void> {
  const stdout = result.stdout.trim();
  const stderr = result.stderr.trim();

  if (!result.timedOut && result.exitCode === 0) {
    await sendMarkdownMessage(ctx, stdout || "Codex завершился без вывода.", maxLength);
    return;
  }

  const status = result.timedOut
    ? "Codex остановлен по таймауту."
    : `Codex завершился с кодом ${result.exitCode ?? "unknown"}${result.signal ? `, signal ${result.signal}` : ""}.`;

  const output = [stdout, stderr ? `stderr:\n${stderr}` : ""]
    .filter(Boolean)
    .join("\n\n");

  await sendLongMessage(ctx, [status, output || "Вывод пустой."].join("\n\n"), maxLength);
}

async function sendMarkdownMessage(ctx: Context, text: string, maxLength: number): Promise<void> {
  for (const chunk of splitMarkdownMessage(text, maxLength)) {
    const html = markdownToTelegramHtml(chunk);
    try {
      await ctx.reply(html, {
        parse_mode: "HTML",
        link_preview_options: { is_disabled: true },
      });
    } catch (error) {
      logWarn("telegram.reply.markdown_html.failed", {
        error: formatError(error),
        chunkLength: chunk.length,
      });
      await ctx.reply(chunk);
    }
  }
}

async function sendLongMessage(ctx: Context, text: string, maxLength: number): Promise<void> {
  for (const chunk of splitMessage(text, maxLength)) {
    await ctx.reply(chunk);
  }
}

function splitMessage(text: string, maxLength: number): string[] {
  if (text.length <= maxLength) {
    return [text];
  }

  const chunks: string[] = [];
  for (let index = 0; index < text.length; index += maxLength) {
    chunks.push(text.slice(index, index + maxLength));
  }
  return chunks;
}

function formatError(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function telegramContextFields(ctx: Context): Record<string, unknown> {
  return {
    updateId: ctx.update.update_id,
    chatId: ctx.chat?.id,
    chatType: ctx.chat?.type,
    messageId: ctx.message?.message_id,
    fromId: ctx.from?.id,
    username: ctx.from?.username,
  };
}

function getCaption(ctx: Context): string | undefined {
  return ctx.message && "caption" in ctx.message ? ctx.message.caption?.trim() : undefined;
}

function messageKind(ctx: Context): string {
  const message = ctx.message;
  if (!message) {
    return "unknown";
  }

  if ("photo" in message && message.photo) {
    return "photo";
  }

  if ("video" in message && message.video) {
    return "video";
  }

  if ("document" in message && message.document) {
    return "document";
  }

  return "unknown";
}
