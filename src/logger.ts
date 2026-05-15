export type LogFields = Record<string, unknown>;

export function logDebug(message: string, fields: LogFields = {}): void {
  writeLog("debug", message, fields);
}

export function logInfo(message: string, fields: LogFields = {}): void {
  writeLog("info", message, fields);
}

export function logWarn(message: string, fields: LogFields = {}): void {
  writeLog("warn", message, fields);
}

export function logError(message: string, error: unknown, fields: LogFields = {}): void {
  writeLog("error", message, {
    ...fields,
    error: formatErrorForLog(error),
  });
}

export function preview(value: string, maxLength = 500): string {
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, maxLength)}...`;
}

function writeLog(level: "debug" | "info" | "warn" | "error", message: string, fields: LogFields): void {
  const payload = {
    time: new Date().toISOString(),
    level,
    message,
    ...fields,
  };

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
    return;
  }

  if (level === "warn") {
    console.warn(line);
    return;
  }

  console.log(line);
}

function formatErrorForLog(error: unknown): LogFields {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }

  return {
    message: String(error),
  };
}
