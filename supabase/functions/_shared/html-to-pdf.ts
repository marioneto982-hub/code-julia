/**
 * Converte HTML para PDF real usando pdf-lib.
 * Necessário porque a ZapSign exige PDF válido no campo base64_pdf.
 */
import { PDFDocument, StandardFonts, rgb } from "https://esm.sh/pdf-lib@1.17.1";
import type { PDFFont, PDFPage } from "https://esm.sh/pdf-lib@1.17.1";

const PAGE_W = 595.28;  // A4 pts
const PAGE_H = 841.89;
const MARGIN = { top: 56, bottom: 56, left: 56, right: 56 };
const CONTENT_W = PAGE_W - MARGIN.left - MARGIN.right;
const FONT_SIZE = 10;
const TITLE_SIZE = 12;
const LINE_H = FONT_SIZE * 1.65;
const TITLE_LINE_H = TITLE_SIZE * 1.8;
const PARA_GAP = LINE_H * 0.5;

// ── HTML → plain text ────────────────────────────────────────

function decodeEntities(s: string): string {
  return s
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&aacute;/gi, "á").replace(/&Aacute;/gi, "Á")
    .replace(/&eacute;/gi, "é").replace(/&Eacute;/gi, "É")
    .replace(/&iacute;/gi, "í").replace(/&Iacute;/gi, "Í")
    .replace(/&oacute;/gi, "ó").replace(/&Oacute;/gi, "Ó")
    .replace(/&uacute;/gi, "ú").replace(/&Uacute;/gi, "Ú")
    .replace(/&atilde;/gi, "ã").replace(/&Atilde;/gi, "Ã")
    .replace(/&otilde;/gi, "õ").replace(/&Otilde;/gi, "Õ")
    .replace(/&ccedil;/gi, "ç").replace(/&Ccedil;/gi, "Ç")
    .replace(/&agrave;/gi, "à").replace(/&Agrave;/gi, "À")
    .replace(/&acirc;/gi, "â").replace(/&Acirc;/gi, "Â")
    .replace(/&ecirc;/gi, "ê").replace(/&Ecirc;/gi, "Ê")
    .replace(/&ocirc;/gi, "ô").replace(/&Ocirc;/gi, "Ô")
    .replace(/&#\d+;/g, "?");
}

function htmlToText(html: string): string {
  return decodeEntities(
    html
      .replace(/<br\s*\/?>/gi, "\n")
      .replace(/<\/p>/gi, "\n\n")
      .replace(/<\/div>/gi, "\n")
      .replace(/<\/h[1-6]>/gi, "\n\n")
      .replace(/<\/tr>/gi, "\n")
      .replace(/<\/td>/gi, " | ")
      .replace(/<\/th>/gi, " | ")
      .replace(/<[^>]+>/g, ""),
  )
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

/** Mantém apenas chars que WinAnsiEncoding (Latin-1) suporta. */
function sanitize(text: string): string {
  return text.replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF]/g, " ");
}

// ── Word wrap ────────────────────────────────────────────────

function wrapLine(text: string, font: PDFFont, size: number, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const lines: string[] = [];
  let cur = words[0];
  for (let i = 1; i < words.length; i++) {
    const test = `${cur} ${words[i]}`;
    try {
      if (font.widthOfTextAtSize(test, size) > maxW) {
        lines.push(cur);
        cur = words[i];
      } else {
        cur = test;
      }
    } catch {
      lines.push(cur);
      cur = words[i];
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

// ── Detect heading-like lines ────────────────────────────────

const HEADING_RE =
  /^(TERMO |CLÁUSULA |CLAUSULA |DA |DO |DE |DAS |DOS |P\/P |CREDOR|DEVEDOR)/;

function isHeading(line: string): boolean {
  return HEADING_RE.test(line) && line.length < 90;
}

// ── Public API ───────────────────────────────────────────────

export async function htmlToPdfBytes(html: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.TimesRoman);
  const bold = await doc.embedFont(StandardFonts.TimesRomanBold);

  const text = sanitize(htmlToText(html));
  const paragraphs = text.split("\n");

  let page: PDFPage = doc.addPage([PAGE_W, PAGE_H]);
  let y = PAGE_H - MARGIN.top;

  function nextPage() {
    page = doc.addPage([PAGE_W, PAGE_H]);
    y = PAGE_H - MARGIN.top;
  }

  for (const para of paragraphs) {
    const trimmed = para.trim();
    if (!trimmed) {
      y -= PARA_GAP;
      if (y < MARGIN.bottom) nextPage();
      continue;
    }

    const heading = isHeading(trimmed);
    const useFont = heading ? bold : font;
    const sz = heading ? TITLE_SIZE : FONT_SIZE;
    const lh = heading ? TITLE_LINE_H : LINE_H;

    const wrapped = wrapLine(trimmed, useFont, sz, CONTENT_W);
    for (const line of wrapped) {
      if (y - lh < MARGIN.bottom) nextPage();
      try {
        page.drawText(line, { x: MARGIN.left, y, size: sz, font: useFont, color: rgb(0, 0, 0) });
      } catch {
        const safe = line.replace(/[^\x20-\x7E]/g, "?");
        page.drawText(safe, { x: MARGIN.left, y, size: sz, font: useFont, color: rgb(0, 0, 0) });
      }
      y -= lh;
    }
  }

  return doc.save();
}

/** Uint8Array → base64 string */
export function bytesToBase64(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) {
    bin += String.fromCharCode(bytes[i]);
  }
  return btoa(bin);
}
