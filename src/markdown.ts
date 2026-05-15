const TELEGRAM_CHUNK_LIMIT = 3900;

export function markdownToTelegramHtml(markdown: string): string {
  const lines = markdown.replace(/\r\n/g, "\n").split("\n");
  const rendered: string[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const fence = lines[index].match(/^\s*```([a-zA-Z0-9_+-]*)\s*$/);
    if (fence) {
      const language = fence[1];
      const codeLines: string[] = [];
      index += 1;

      while (index < lines.length && !/^\s*```\s*$/.test(lines[index])) {
        codeLines.push(lines[index]);
        index += 1;
      }

      rendered.push(renderCodeBlock(codeLines.join("\n"), language));
      continue;
    }

    rendered.push(renderMarkdownLine(lines[index]));
  }

  return rendered.join("\n");
}

export function splitMarkdownMessage(markdown: string, maxLength: number): string[] {
  const limit = Math.min(maxLength, TELEGRAM_CHUNK_LIMIT);
  if (markdown.length <= limit) {
    return [markdown];
  }

  const chunks: string[] = [];
  let current = "";

  for (const block of markdown.replace(/\r\n/g, "\n").split(/\n{2,}/)) {
    const next = current ? `${current}\n\n${block}` : block;
    if (next.length <= limit) {
      current = next;
      continue;
    }

    if (current) {
      chunks.push(current);
      current = "";
    }

    if (block.length <= limit) {
      current = block;
      continue;
    }

    chunks.push(...splitLongText(block, limit));
  }

  if (current) {
    chunks.push(current);
  }

  return chunks;
}

function renderMarkdownLine(line: string): string {
  if (!line.trim()) {
    return "";
  }

  const heading = line.match(/^(#{1,6})\s+(.+)$/);
  if (heading) {
    return `<b>${renderInline(heading[2])}</b>`;
  }

  const quote = line.match(/^\s*&gt;\s+(.+)$/) ?? line.match(/^\s*>\s+(.+)$/);
  if (quote) {
    return `<blockquote>${renderInline(quote[1])}</blockquote>`;
  }

  const bullet = line.match(/^(\s*)[-*+]\s+(.+)$/);
  if (bullet) {
    return `${escapeHtml(bullet[1])}• ${renderInline(bullet[2])}`;
  }

  const ordered = line.match(/^(\s*)(\d+[.)])\s+(.+)$/);
  if (ordered) {
    return `${escapeHtml(ordered[1])}${ordered[2]} ${renderInline(ordered[3])}`;
  }

  return renderInline(line);
}

function renderInline(value: string): string {
  const placeholders: string[] = [];
  let text = value;

  text = text.replace(/`([^`\n]+)`/g, (_match, code: string) => {
    return takePlaceholder(placeholders, `<code>${escapeHtml(code)}</code>`);
  });

  text = text.replace(/!?\[([^\]]+)]\((https?:\/\/[^)\s]+)\)/g, (match, label: string, url: string) => {
    if (match.startsWith("!")) {
      return escapeHtml(label);
    }

    return takePlaceholder(placeholders, `<a href="${escapeAttribute(url)}">${escapeHtml(label)}</a>`);
  });

  text = escapeHtml(text);
  text = text
    .replace(/\*\*([^*\n]+)\*\*/g, "<b>$1</b>")
    .replace(/__([^_\n]+)__/g, "<b>$1</b>")
    .replace(/~~([^~\n]+)~~/g, "<s>$1</s>")
    .replace(/(^|[\s(])\*([^*\n]+)\*/g, "$1<i>$2</i>")
    .replace(/(^|[\s(])_([^_\n]+)_/g, "$1<i>$2</i>");

  return placeholders.reduce((result, replacement, index) => {
    return result.replaceAll(placeholder(index), replacement);
  }, text);
}

function renderCodeBlock(code: string, language: string | undefined): string {
  const escapedCode = escapeHtml(code);
  if (!language) {
    return `<pre>${escapedCode}</pre>`;
  }

  return `<pre><code class="language-${escapeAttribute(language)}">${escapedCode}</code></pre>`;
}

function splitLongText(text: string, maxLength: number): string[] {
  const chunks: string[] = [];
  for (let index = 0; index < text.length; index += maxLength) {
    chunks.push(text.slice(index, index + maxLength));
  }
  return chunks;
}

function takePlaceholder(placeholders: string[], replacement: string): string {
  const token = placeholder(placeholders.length);
  placeholders.push(replacement);
  return token;
}

function placeholder(index: number): string {
  return `\u0000${index}\u0000`;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
}

function escapeAttribute(value: string): string {
  return escapeHtml(value).replaceAll('"', "&quot;");
}
