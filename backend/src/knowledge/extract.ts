import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
// PDF.js finds its worker by a runtime path, which Vercel leaves out of the deployment. This import ships it.
import "pdfjs-dist/legacy/build/pdf.worker.mjs";
import * as cheerio from "cheerio";
import mammoth from "mammoth";
import type { KnowledgeSourceType, ExtractedSection } from "./types.js";

function clean(value: string): string {
  return value.replace(/\u0000/g, "").replace(/[ \t]+/g, " ").replace(/\s*\n\s*/g, "\n").trim();
}

function textSections(text: string, citationUrl: string | null = null): ExtractedSection[] {
  const sections: ExtractedSection[] = [];
  let heading: string | null = null;
  for (const block of clean(text).split(/\n{2,}|(?=^#{1,3}\s)/m)) {
    const value = block.trim();
    if (!value) continue;
    const headingMatch = value.match(/^#{1,3}\s+(.+)$/m);
    if (headingMatch?.[1]) {
      heading = headingMatch[1].trim();
    }
    sections.push({ text: value.replace(/^#{1,3}\s+/gm, ""), page: null, section: heading, citationUrl });
  }
  return sections.filter((section) => section.text);
}

export function extractHtml(html: string, citationUrl: string | null = null): ExtractedSection[] {
  const $ = cheerio.load(html);
  $("script, style, nav, footer, noscript, svg").remove();
  const sections: ExtractedSection[] = [];
  let heading: string | null = null;
  // Keep a heading together with the text under it, so "PHP 500" is never stored without its product name.
  let current: ExtractedSection | null = null;
  $("h1, h2, h3, h4, p, li").each((_index, element) => {
    const tag = element.tagName.toLowerCase();
    if (tag === "li" && $(element).find("p, h1, h2, h3, h4").length > 0) return;
    const text = clean($(element).text());
    if (!text) return;
    if (/^h[1-4]$/.test(tag)) {
      heading = text;
      current = null;
      return;
    }
    if (current) {
      current.text += `\n${text}`;
      return;
    }
    current = { text: heading ? `${heading}\n${text}` : text, page: null, section: heading, citationUrl };
    sections.push(current);
  });
  if (sections.length === 0) {
    const fallback = clean($("main").text() || $("body").text());
    if (fallback) sections.push({ text: fallback, page: null, section: heading, citationUrl });
  }
  return sections;
}

async function extractPdf(buffer: Buffer): Promise<ExtractedSection[]> {
  const task = getDocument({ data: new Uint8Array(buffer) }); let document;
  try {
    document = await task.promise;
  } catch {
    throw new Error("The PDF is corrupted or invalid. Upload a valid text-based PDF; OCR is not supported.");
  }
  try {
    const sections: ExtractedSection[] = [];
    for (let pageNumber = 1; pageNumber <= document.numPages; pageNumber += 1) {
      const page = await document.getPage(pageNumber);
      const content = await page.getTextContent();
      const text = clean(content.items.map((item) => "str" in item ? item.str : "").join(" "));
      if (text) sections.push({ text, page: pageNumber, section: `Page ${pageNumber}`, citationUrl: null });
    }
    return sections;
  } finally {
    await task.destroy();
  }
}

export async function extractSource(
  buffer: Buffer,
  sourceType: KnowledgeSourceType,
  citationUrl: string | null = null,
): Promise<ExtractedSection[]> {
  let sections: ExtractedSection[];
  switch (sourceType) {
    case "pdf":
      sections = await extractPdf(buffer);
      break;
    case "website":
      sections = extractHtml(buffer.toString("utf8"), citationUrl);
      break;
    case "docx": {
      const result = await mammoth.extractRawText({ buffer });
      sections = textSections(result.value, citationUrl);
      break;
    }
    case "text":
    case "markdown":
      sections = textSections(buffer.toString("utf8"), citationUrl);
      break;
  }
  if (sections.length === 0 || sections.every((section) => section.text.trim().length < 2)) {
    throw new Error("No readable text was extracted. Upload a non-empty text-based source; scanned PDFs require OCR.");
  }
  return sections;
}

export function normalizedContent(sections: ExtractedSection[]): string {
  return sections.map((section) => clean(section.text)).filter(Boolean).join("\n\n");
}

