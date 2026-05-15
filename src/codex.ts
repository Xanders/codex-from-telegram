import { spawn } from "node:child_process";

export type CodexRunOptions = {
  command: string;
  args: string[];
  cwd?: string;
  basePrompt: string;
  userInput: string;
  timeoutMs: number;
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

  return new Promise((resolve, reject) => {
    const child = spawn(options.command, [...options.args, prompt], {
      cwd: options.cwd,
      env: process.env,
      windowsHide: true,
    });

    let stdout = "";
    let stderr = "";
    let settled = false;
    let timedOut = false;

    const timeout = setTimeout(() => {
      timedOut = true;
      child.kill("SIGTERM");
    }, options.timeoutMs);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");

    child.stdout.on("data", (chunk: string) => {
      stdout += chunk;
    });

    child.stderr.on("data", (chunk: string) => {
      stderr += chunk;
    });

    child.on("error", (error) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      reject(error);
    });

    child.on("close", (exitCode, signal) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(timeout);
      resolve({ exitCode, signal, stdout, stderr, timedOut });
    });
  });
}
