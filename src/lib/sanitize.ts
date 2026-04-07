import DOMPurify from "dompurify";

/** Texto puro para `<title>` ou outros nós de texto — evita quebra de markup. */
export function escapeHtmlText(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Sanitiza HTML exibido via dangerouslySetInnerHTML (documentos, previews). */
export function sanitizeHtml(html: string): string {
  if (html == null || html === "") return "";
  if (typeof window === "undefined") {
    return html;
  }
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS: ["p", "br", "strong", "em", "u", "b", "i", "h1", "h2", "h3", "ul", "ol", "li", "div", "span", "table", "thead", "tbody", "tr", "th", "td"],
    ALLOWED_ATTR: ["class", "style", "colspan", "rowspan"],
  });
}
