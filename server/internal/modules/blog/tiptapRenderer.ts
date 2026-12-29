import sanitizeHtml from 'sanitize-html';
import type { TiptapNode } from './model.ts';

function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  if (trimmed.startsWith('/')) return trimmed;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'http:' || parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    return null;
  }
  return null;
}

function renderMarks(text: string, marks?: { type: string; attrs?: Record<string, unknown> }[]): string {
  let out = escapeHtml(text);
  if (!marks || marks.length === 0) return out;

  for (const mark of marks) {
    switch (mark.type) {
      case 'bold':
        out = `<strong>${out}</strong>`;
        break;
      case 'italic':
        out = `<em>${out}</em>`;
        break;
      case 'underline':
        out = `<u>${out}</u>`;
        break;
      case 'strike':
        out = `<s>${out}</s>`;
        break;
      case 'code':
        out = `<code>${out}</code>`;
        break;
      case 'link': {
        const safeHref = isSafeUrl(mark.attrs?.href);
        if (safeHref) {
          out = `<a href="${escapeHtml(safeHref)}" target="_blank" rel="noopener noreferrer">${out}</a>`;
        }
        break;
      }
      default:
        break;
    }
  }
  return out;
}

function renderNode(node: TiptapNode): string {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text') {
    return renderMarks(node.text || '', node.marks);
  }
  const children = (node.content || []).map(renderNode).join('');

  switch (node.type) {
    case 'doc':
      return children;
    case 'paragraph':
      return `<p>${children || '<br />'}</p>`;
    case 'heading': {
      const lvl = Number(node.attrs?.level || 2);
      const safeLvl = lvl === 3 ? 3 : 2;
      return `<h${safeLvl}>${children}</h${safeLvl}>`;
    }
    case 'bulletList':
      return `<ul>${children}</ul>`;
    case 'orderedList':
      return `<ol>${children}</ol>`;
    case 'listItem':
      return `<li>${children}</li>`;
    case 'blockquote':
      return `<blockquote>${children}</blockquote>`;
    case 'codeBlock':
      return `<pre><code>${children}</code></pre>`;
    case 'horizontalRule':
      return '<hr />';
    case 'hardBreak':
      return '<br />';
    case 'image': {
      const safeSrc = isSafeUrl(node.attrs?.src);
      if (!safeSrc) return '';
      const alt = escapeHtml(String(node.attrs?.alt || ''));
      const title = escapeHtml(String(node.attrs?.title || ''));
      const caption = title ? `<figcaption>${title}</figcaption>` : '';
      return `<figure><img src="${escapeHtml(safeSrc)}" alt="${alt}" />${caption}</figure>`;
    }
    default:
      return children;
  }
}

function extractPlainText(node: TiptapNode): string {
  if (!node || typeof node !== 'object') return '';
  if (node.type === 'text') return node.text || '';
  return (node.content || []).map(extractPlainText).join(' ');
}

export const BLOG_SANITIZE_OPTIONS: sanitizeHtml.IOptions = {
  allowedTags: [
    'h2', 'h3', 'p', 'br', 'strong', 'b', 'em', 'i', 'u', 's',
    'blockquote', 'pre', 'code', 'ul', 'ol', 'li', 'hr',
    'a', 'img', 'figure', 'figcaption',
  ],
  allowedAttributes: {
    a: ['href', 'target', 'rel'],
    img: ['src', 'alt'],
  },
  allowedSchemes: ['http', 'https'],
  allowProtocolRelative: false,
  disallowedTagsMode: 'discard',
};

export function renderAndSanitizeTiptap(doc: TiptapNode): {
  html: string;
  wordCount: number;
  readingTimeMinutes: number;
} {
  const rawHtml = renderNode(doc);
  const cleanHtml = sanitizeHtml(rawHtml, BLOG_SANITIZE_OPTIONS);
  const plain = extractPlainText(doc).replace(/\s+/g, ' ').trim();
  const words = plain ? plain.split(/\s+/).length : 0;
  const readingTimeMinutes = Math.max(1, Math.ceil(words / 200));
  return {
    html: cleanHtml,
    wordCount: words,
    readingTimeMinutes,
  };
}
