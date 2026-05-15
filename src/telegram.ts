import { Bot, Context } from "grammy";
import { AppConfig } from "./config.js";
import { CodexRunResult, runCodex } from "./codex.js";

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

  bot.catch((error) => {
    console.error("Telegram bot error", error);
  });

  return bot;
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
