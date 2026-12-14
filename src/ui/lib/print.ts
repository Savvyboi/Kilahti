/**
 * Printing helpers: open a plain, self-contained page in a new window and
 * print it. Nothing leaves the browser.
 */

export function escapeHtml(s: string): string {
  return s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
}

/** Print a page built from `bodyHtml`; returns false when the window was blocked. */
export function printHtml(title: string, bodyHtml: string, lang: string, css = ''): boolean {
  const w = window.open('', '_blank');
  if (!w) return false;
  w.document.write(
    `<!doctype html><html lang="${escapeHtml(lang)}"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>` +
      `<style>body{font:14px system-ui,sans-serif;margin:24px}${css}</style></head><body>${bodyHtml}</body></html>`,
  );
  w.document.close();
  w.focus();
  w.print();
  return true;
}

/** Print preformatted text (keeps line breaks and indentation). */
export function printText(title: string, text: string, lang: string): boolean {
  return printHtml(title, `<pre>${escapeHtml(text)}</pre>`, lang, 'pre{white-space:pre-wrap;font:13px/1.5 ui-monospace,monospace}');
}
