import { describe, expect, it } from 'vitest';
import { renderSafeMarkdown } from './markdown';

describe('renderSafeMarkdown', () => {
  it('renders GitHub Flavored Markdown headings, lists, and fenced code blocks', () => {
    const html = renderSafeMarkdown(
      '# Backup Runbook\n\n- [x] Verify SHA-256\n\n```bash\npg_dump -Fc devnotes\n```',
    );

    expect(html).toContain('<h1>Backup Runbook</h1>');
    expect(html).toContain('type="checkbox"');
    expect(html).toContain('pg_dump -Fc devnotes');
  });

  it('strips script tags, inline event handlers, and javascript: links', () => {
    const html = renderSafeMarkdown(
      '# Safe\n<script>alert(1)</script>\n<img src="x" onerror="alert(2)" />\n<a href="javascript:alert(3)">xss</a>\n[click](javascript:alert(3))',
    );

    expect(html).toContain('<h1>Safe</h1>');
    expect(html).not.toContain('<script');
    expect(html).not.toContain('onerror');
    expect(html).not.toContain('href="javascript:');
  });
});
