import { spawn } from "node:child_process";
import { logError, logInfo, logWarn, preview } from "./logger.js";

export type CodexRunOptions = {
  command: string;
  args: string[];
  cwd?: string;
  basePrompt: string;
  userInput: string;
  timeoutMs: number;
  requestId?: string;
};

export type CodexRunResult = {
  exitCode: number | null;
  signal: NodeJS.Signals | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
};

export function buildPrompt(basePrompt: string, userInput: string): string {
  const parts = [basePrompt.trim(), userInput.trim()].filter(Boolean);
  return parts.join("\n\n");
}

export function runCodex(options: CodexRunOptions): Promise<CodexRunResult> {
  const prompt = buildPrompt(options.basePrompt, options.userInput);
  const startedAt = Date.now();

  logInfo("codex.spawn.start", {
    requestId: options.requestId,
    command: options.command,
    args: options.args,
    cwd: options.cwd ?? process.cwd(),
    promptLength: prompt.length,
    userInputLength: options.userInput.length,
    userInputPreview: preview(options.userInput),
    timeoutMs: options.timeoutMs,
    stdin: "ignore",
  });

  return new Promise((resolve, reject) => {
    const child = spawn(options.command, [...options.args, prompt], {
      cwd: options.cwd,
      env: process.env,
      stdio: ["ignore", "pipe", "pipe"],
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;

    logInfo("codex.spawned", {
      requestId: options.requestId,
      pid: child.pid,
    });

    const timeout = setTimeout(() => {
      timedOut = true;
      logWarn("codex.timeout", {
        requestId: options.requestId,
        pid: child.pid,
        elapsedMs: Date.now() - startedAt,
        timeoutMs: options.timeoutMs,
      });
      child.kill("SIGTERM");
    }, options.timeoutMs);

    const heartbeat = setInterval(() => {
      logInfo("codex.running", {
        requestId: options.requestId,
        pid: child.pid,
        elapsedMs: Date.now() - startedAt,
        stdoutLength: stdout.length,
        stderrLength: stderr.length,
      });
    }, 30_000);

    timeout.unref();
    heartbeat.unref();

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
      logInfo("codex.stdout", {
        requestId: options.requestId,
        pid: child.pid,
        chunkLength: chunk.length,
        totalLength: stdout.length,
        preview: preview(chunk),
      });
    });

    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
      logWarn("codex.stderr", {
        requestId: options.requestId,
        pid: child.pid,
        chunkLength: chunk.length,
        totalLength: stderr.length,
        preview: preview(chunk),
      });
    });

    child.on("error", (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      clearInterval(heartbeat);
      logError("codex.spawn.error", error, {
        requestId: options.requestId,
        pid: child.pid,
        elapsedMs: Date.now() - startedAt,
      });
      reject(error);
    });

    child.on("close", (exitCode, signal) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      clearInterval(heartbeat);
      logInfo("codex.close", {
        requestId: options.requestId,
        pid: child.pid,
        exitCode,
        signal,
        timedOut,
        elapsedMs: Date.now() - startedAt,
        stdoutLength: stdout.length,
        stderrLength: stderr.length,
      });
      resolve({ exitCode, signal, stdout, stderr, timedOut });
    });
  });
}
