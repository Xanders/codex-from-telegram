import { mkdir, rm, writeFile } from "node:fs/promises";
import { basename, extname, join } from "node:path";
import { Context } from "grammy";
import { logInfo, logWarn } from "./logger.js";

type TelegramFileSource = {
  fileId: string;
  originalName?: string;
  mimeType?: string;
  kind: "image" | "video" | "document";
};

export type UploadedFile = {
  path: string;
  originalName: string;
  mimeType?: string;
  kind: TelegramFileSource["kind"];
};

const TEXT_DOCUMENT_EXTENSIONS = new Set([".txt", ".pdf", ".docx"]);
const TEXT_DOCUMENT_MIME_TYPES = new Set([
  "text/plain",
  "application/pdf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
]);

export async function saveSupportedMessageFile(
  ctx: Context,
  uploadsDir: string,
  requestId?: string,
): Promise<UploadedFile | undefined> {
  const source = extractSupportedFile(ctx);
  if (!source) {
    logWarn("upload.unsupported", {
      requestId,
      uploadsDir,
    });
    return undefined;
  }

  logInfo("upload.detected", {
    requestId,
    kind: source.kind,
    originalName: source.originalName,
    mimeType: source.mimeType,
    uploadsDir,
  });

  await mkdir(uploadsDir, { recursive: true });
  logInfo("upload.dir.ready", {
    requestId,
    uploadsDir,
  });

  const file = await ctx.api.getFile(source.fileId);
  if (!file.file_path) {
    throw new Error("Telegram did not return a file path");
  }

  const originalName = source.originalName ?? basename(file.file_path);
  const targetPath = join(uploadsDir, buildSafeFileName(originalName, file.file_path));
  logInfo("upload.telegram.file.ready", {
    requestId,
    telegramFilePath: file.file_path,
    fileSize: file.file_size,
    targetPath,
  });

  const response = await fetch(`https://api.telegram.org/file/bot${ctx.api.token}/${file.file_path}`);

  if (!response.ok) {
    throw new Error(`Telegram file download failed with status ${response.status}`);
  }

  const buffer = Buffer.from(await response.arrayBuffer());
  await writeFile(targetPath, buffer);
  logInfo("upload.saved", {
    requestId,
    targetPath,
    bytes: buffer.length,
  });

  return {
    path: targetPath,
    originalName,
    mimeType: source.mimeType,
    kind: source.kind,
  };
}

export async function deleteUploadedFile(uploadedFile: UploadedFile | undefined, requestId?: string): Promise<void> {
  if (!uploadedFile) {
    logInfo("upload.delete.skipped", { requestId });
    return;
  }

  logInfo("upload.delete.start", {
    requestId,
    path: uploadedFile.path,
  });
  await rm(uploadedFile.path, { force: true });
  logInfo("upload.delete.done", {
    requestId,
    path: uploadedFile.path,
  });
}

function extractSupportedFile(ctx: Context): TelegramFileSource | undefined {
  const message = ctx.message;
  if (!message) {
    return undefined;
  }

  const photoSizes = "photo" in message ? message.photo : undefined;
  if (photoSizes && photoSizes.length > 0) {
    const photo = photoSizes.at(-1);
    if (!photo) {
      return undefined;
    }

    return {
      fileId: photo.file_id,
      originalName: `photo-${photo.file_unique_id}.jpg`,
      kind: "image",
    };
  }

  const video = "video" in message ? message.video : undefined;
  if (video) {
    return {
      fileId: video.file_id,
      originalName: video.file_name,
      mimeType: video.mime_type,
      kind: "video",
    };
  }

  const document = "document" in message ? message.document : undefined;
  if (document && isSupportedDocument(document.file_name, document.mime_type)) {
    return {
      fileId: document.file_id,
      originalName: document.file_name,
      mimeType: document.mime_type,
      kind: documentKind(document.mime_type),
    };
  }

  return undefined;
}

function isSupportedDocument(fileName: string | undefined, mimeType: string | undefined): boolean {
  if (mimeType?.startsWith("image/") || mimeType?.startsWith("video/")) {
    return true;
  }

  if (mimeType && TEXT_DOCUMENT_MIME_TYPES.has(mimeType)) {
    return true;
  }

  return fileName ? TEXT_DOCUMENT_EXTENSIONS.has(extname(fileName).toLowerCase()) : false;
}

function documentKind(mimeType: string | undefined): TelegramFileSource["kind"] {
  if (mimeType?.startsWith("image/")) {
    return "image";
  }

  if (mimeType?.startsWith("video/")) {
    return "video";
  }

  return "document";
}

function buildSafeFileName(originalName: string, telegramPath: string): string {
  const extension = extname(originalName) || extname(telegramPath);
  const name = basename(originalName, extname(originalName))
    .replace(/[^a-zA-Z0-9._-]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  const uniquePart = `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

  return `${uniquePart}-${name || "upload"}${extension}`;
}
