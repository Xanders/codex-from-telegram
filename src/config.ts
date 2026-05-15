export type AppConfig = {
  botToken: string;
  allowedUsers: Set<string>;
  basePrompt: string;
  codexCommand: string;
  codexArgs: string[];
  codexWorkdir: string | undefined;
  codexTimeoutMs: number;
  maxTelegramMessageLength: number;
  uploadsDir: string;
};

const DEFAULT_CODEX_TIMEOUT_MS = 30 * 60 * 1000;
const DEFAULT_CODEX_ARGS = "exec --skip-git-repo-check --sandbox danger-full-access";
const TELEGRAM_LIMIT = 4096;

export function loadConfig(env: NodeJS.ProcessEnv = process.env): AppConfig {
  const botToken = required(env.TELEGRAM_BOT_TOKEN, "TELEGRAM_BOT_TOKEN");
  const allowedUsers = parseAllowedUsers(required(env.TELEGRAM_ALLOWED_USERS, "TELEGRAM_ALLOWED_USERS"));

  return {
    botToken,
    allowedUsers,
    basePrompt: env.CODEX_BASE_PROMPT?.trim() ?? "",
    codexCommand: env.CODEX_COMMAND?.trim() || "codex",
    codexArgs: parseWords(env.CODEX_ARGS ?? DEFAULT_CODEX_ARGS),
    codexWorkdir: env.CODEX_WORKDIR?.trim() || undefined,
    codexTimeoutMs: parsePositiveInt(env.CODEX_TIMEOUT_MS, DEFAULT_CODEX_TIMEOUT_MS),
    maxTelegramMessageLength: Math.min(
      parsePositiveInt(env.MAX_TELEGRAM_MESSAGE_LENGTH, TELEGRAM_LIMIT),
      TELEGRAM_LIMIT,
    ),
    uploadsDir: env.UPLOADS_DIR?.trim() || "/uploads",
  };
}

function required(value: string | undefined, name: string): string {
  if (!value?.trim()) {
    throw new Error(`${name} is required`);
  }
  return value.trim();
}

function parseAllowedUsers(value: string): Set<string> {
  const users = value
    .split(",")
    .map((item) => item.trim().replace(/^@/, "").toLowerCase())
    .filter(Boolean);

  if (users.length === 0) {
    throw new Error("TELEGRAM_ALLOWED_USERS must contain at least one Telegram id or username");
  }

  return new Set(users);
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  if (!value) {
    return fallback;
  }

  const parsed = Number.parseInt(value, 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function parseWords(value: string): string[] {
  return value
    .split(/\s+/)
    .map((item) => item.trim())
    .filter(Boolean);
}
