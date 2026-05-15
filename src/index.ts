import { loadConfig } from "./config.js";
import { createBot } from "./telegram.js";
import { logInfo } from "./logger.js";

const config = loadConfig();
const bot = createBot(config);

process.once("SIGINT", () => bot.stop());
process.once("SIGTERM", () => bot.stop());

logInfo("app.starting", {
  allowedUsersCount: config.allowedUsers.size,
  codexCommand: config.codexCommand,
  codexArgs: config.codexArgs,
  codexWorkdir: config.codexWorkdir,
  codexTimeoutMs: config.codexTimeoutMs,
  uploadsDir: config.uploadsDir,
  maxTelegramMessageLength: config.maxTelegramMessageLength,
});
await bot.start({
  onStart: (botInfo) => {
    logInfo("telegram.bot.started", {
      username: botInfo.username,
      id: botInfo.id,
    });
  },
});
