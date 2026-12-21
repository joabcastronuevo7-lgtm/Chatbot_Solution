import * as cheerio from "cheerio";
import { HttpError } from "../middleware/errors.js";
import { extractHtml } from "./extract.js";
import type { ExtractedSection } from "./types.js";

const MAX_PAGES = 10;
const MAX_BYTES = 10 * 1024 * 1024;
// The dashboard gives up after 20 seconds, so stop following links well before that.
const TIME_BUDGET_MS = 12_000;

function approved(url: URL, origins: string[]): boolean {
  return (
    url.protocol === "https:" &&
    !url.username &&
    !url.password &&
    origins.includes(url.origin)
  );
}

async function readPage(url: string, room: number, signal: AbortSignal) {
  const page = await fetch(url, { redirect: "manual", signal });
  if (
    !page.ok ||
    !page.body ||
    !page.headers.get("content-type")?.startsWith("text/html")
  )
    throw new HttpError(400, "PAGE", "Expected an HTML page.");
  const parts: Buffer[] = [];
  let size = 0;
  for await (const part of page.body) {
    size += part.length;
    if (size > room) throw new HttpError(413, "SIZE", "Page too large");
    parts.push(Buffer.from(part));
  }
  return { html: Buffer.concat(parts).toString("utf8"), size };
}

/** Reads the start page, then pages it links to in the same folder of the same approved site. */
export async function crawlSite(
  start: string,
  origins: string[],
): Promise<{
  pages: { url: string; html: string }[];
  sections: ExtractedSection[];
  /** Pages found but not read: broken, over the page or size limit, or out of time. */
  skipped: number;
}> {
  const first = new URL(start);
  first.hash = "";
  if (!approved(first, origins))
    throw new HttpError(400, "URL", "Use an approved HTTPS origin.");
  const folder = first.pathname.slice(0, first.pathname.lastIndexOf("/") + 1);
  const queue = [first.href];
  const seen = new Set(queue);
  const pages: { url: string; html: string }[] = [];
  const sections: ExtractedSection[] = [];
  const deadline = Date.now() + TIME_BUDGET_MS;
  let room = MAX_BYTES;

  for (let url = queue.shift(); url; url = queue.shift()) {
    if (pages.length >= MAX_PAGES) break;
    const left = deadline - Date.now();
    if (left <= 0) break;
    let html: string;
    try {
      const page = await readPage(
        url,
        room,
        AbortSignal.timeout(Math.min(left, 8000)),
      );
      html = page.html;
      room -= page.size;
    } catch (error) {
      // A broken start page is an error. A broken linked page is only skipped.
      if (!pages.length) throw error;
      continue;
    }
    pages.push({ url, html });
    sections.push(...extractHtml(html, url));

    const $ = cheerio.load(html);
    for (const element of $("a[href]").toArray()) {
      const href = $(element).attr("href") ?? "";
      if (!URL.canParse(href, url)) continue;
      const link = new URL(href, url);
      link.hash = "";
      if (
        approved(link, origins) &&
        link.origin === first.origin &&
        link.pathname.startsWith(folder) &&
        !link.search &&
        !seen.has(link.href)
      ) {
        seen.add(link.href);
        queue.push(link.href);
      }
    }
  }
  return { pages, sections, skipped: seen.size - pages.length };
}
