const ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' };

/** Plain words, written so that HTML shows them as they are, in a text and in an attribute. */
export const escapeHtml = (text: string): string => text.replace(/[&<>"]/g, c => ESCAPES[c]!);
