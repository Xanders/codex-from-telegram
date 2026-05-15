import { loadConfig } from "./config.js";
import { createBot } from "./telegram.js";

const config = loadConfig();
const bot = createBot(config);

process.once("SIGINT", () => bot.stop());
process.once("SIGTERM", () => bot.stop());

console.log("Starting Telegram polling bot");
await bot.start({
  onStart: (botInfo) => {
    console.log(`Bot @${botInfo.username} started`);
  },
});
