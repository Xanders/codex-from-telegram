import { Bot, Context } from "grammy";
import { AppConfig } from "./config.js";
import { CodexRunResult, runCodex } from "./codex.js";
import { deleteUploadedFile, saveSupportedMessageFile, UploadedFile } from "./uploads.js";

export function createBot(config: AppConfig): Bot {
  const bot = new Bot(config.botToken);

  bot.command("start", async (ctx) => {
    if (!isAuthorized(ctx, config)) {
      logUnauthorized(ctx);
      return;
    }

    await ctx.reply("Готов принимать задачи для Codex.");
  });

  bot.on("message:text", async (ctx) => {
    if (!isAuthorized(ctx, config)) {
      logUnauthorized(ctx);
      return;
    }

    const text = ctx.message.text.trim();
    if (!text) {
      return;
    }

    await ctx.reply("Запускаю Codex...");

    try {
      const result = await runCodex({
        command: config.codexCommand,
        args: config.codexArgs,
        cwd: config.codexWorkdir,
        basePrompt: config.basePrompt,
        userInput: text,
        timeoutMs: config.codexTimeoutMs,
      });

      await replyWithResult(ctx, result, config.maxTelegramMessageLength);
    } catch (error) {
      console.error("Failed to run Codex", error);
      await ctx.reply(`Не удалось запустить Codex: ${formatError(error)}`);
    }
  });

  bot.on(["message:photo", "message:video", "message:document"], async (ctx) => {
    if (!isAuthorized(ctx, config)) {
      logUnauthorized(ctx);
      return;
    }

    let uploadedFile: UploadedFile | undefined;

    try {
      uploadedFile = await saveSupportedMessageFile(ctx, config.uploadsDir);
      if (!uploadedFile) {
        await ctx.reply("Поддерживаются изображения, видео и файлы txt, pdf, docx.");
        return;
      }

      await ctx.reply("Файл загружен. Запускаю Codex...");

      const result = await runCodex({
        command: config.codexCommand,
        args: config.codexArgs,
        cwd: config.codexWorkdir,
        basePrompt: config.basePrompt,
        userInput: buildFilePrompt(ctx, uploadedFile),
        timeoutMs: config.codexTimeoutMs,
      });

      await replyWithResult(ctx, result, config.maxTelegramMessageLength);
    } catch (error) {
      console.error("Failed to process Telegram file", error);
      await ctx.reply(`Не удалось обработать файл: ${formatError(error)}`);
    } finally {
      try {
        await deleteUploadedFile(uploadedFile);
      } catch (error) {
        console.error("Failed to delete uploaded file", error);
      }
    }
  });

  bot.catch((error) => {
    console.error("Telegram bot error", error);
  });

  return bot;
}

function buildFilePrompt(ctx: Context, uploadedFile: UploadedFile): string {
  const caption = ctx.message && "caption" in ctx.message ? ctx.message.caption?.trim() : undefined;
  const details = [
    `Пользователь загрузил файл: ${uploadedFile.path}`,
    `Оригинальное имя: ${uploadedFile.originalName}`,
    `Тип: ${uploadedFile.kind}${uploadedFile.mimeType ? ` (${uploadedFile.mimeType})` : ""}`,
    caption ? `Комментарий пользователя:\n${caption}` : "",
  ].filter(Boolean);

  return details.join("\n");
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

function logUnauthorized(ctx: Context): void {
  const from = ctx.from;
  console.warn("Unauthorized Telegram message", {
    id: from?.id,
    username: from?.username,
    chatId: ctx.chat?.id,
  });
}

async function replyWithResult(ctx: Context, result: CodexRunResult, maxLength: number): Promise<void> {
  const status = result.timedOut
    ? "Codex остановлен по таймауту."
    : `Codex завершился с кодом ${result.exitCode ?? "unknown"}${result.signal ? `, signal ${result.signal}` : ""}.`;

  const output = [result.stdout.trim(), result.stderr.trim() ? `stderr:\n${result.stderr.trim()}` : ""]
    .filter(Boolean)
    .join("\n\n");

  await sendLongMessage(ctx, [status, output || "Вывод пустой."].join("\n\n"), maxLength);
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
