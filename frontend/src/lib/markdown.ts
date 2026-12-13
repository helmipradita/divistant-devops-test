import DOMPurify from 'dompurify';
import { marked } from 'marked';

/**
 * Render Markdown safely into sanitized HTML, stripping script tags,
 * inline event handlers, and javascript: links.
 */
export function renderSafeMarkdown(markdown: string): string {
  const rawHtml = marked.parse(markdown || '', {
    async: false,
    gfm: true,
    breaks: false,
  }) as string;

  return DOMPurify.sanitize(rawHtml, {
    USE_PROFILES: { html: true },
    FORBID_TAGS: ['script', 'style', 'iframe', 'object', 'embed'],
    FORBID_ATTR: ['onerror', 'onload', 'onclick', 'onmouseover', 'onfocus'],
  });
}
