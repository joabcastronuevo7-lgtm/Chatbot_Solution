import { afterEach, expect, it, vi } from "vitest";
import { crawlSite } from "../src/knowledge/crawl.js";

const origins = ["https://shop.invalid"];
const site = (pages: Record<string, string>) =>
  vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
    const html = pages[String(url)];
    return html === undefined
      ? new Response("missing", { status: 404 })
      : new Response(html, { headers: { "content-type": "text/html; charset=utf-8" } });
  });
afterEach(() => vi.restoreAllMocks());

it("follows links in the same folder and cites the page each answer came from", async () => {
  const fetched = site({
    "https://shop.invalid/shop/index.html":
      '<h1>Shop</h1><p>Welcome</p><h2>Hoodie</h2><p>Black cotton.</p><li>PHP 1,450</li><a href="delivery.html#fees">Delivery</a><a href="missing.html">x</a><a href="/account">x</a><a href="https://other.invalid/shop/a.html">x</a><a href="http://shop.invalid/shop/b.html">x</a><a href="?page=2">x</a>',
    "https://shop.invalid/shop/delivery.html":
      '<h1>Delivery</h1><p>Takes 3 days.</p><a href="index.html">Home</a>',
  });
  const { pages, sections, skipped } = await crawlSite("https://shop.invalid/shop/index.html", origins);
  expect(pages.map((p) => p.url)).toEqual([
    "https://shop.invalid/shop/index.html",
    "https://shop.invalid/shop/delivery.html",
  ]);
  expect(skipped).toBe(1);
  expect(fetched.mock.calls.map(([url]) => String(url))).toEqual([
    "https://shop.invalid/shop/index.html",
    "https://shop.invalid/shop/delivery.html",
    "https://shop.invalid/shop/missing.html",
  ]);
  expect(sections).toContainEqual({
    text: "Hoodie\nBlack cotton.\nPHP 1,450",
    page: null,
    section: "Hoodie",
    citationUrl: "https://shop.invalid/shop/index.html",
  });
  expect(sections.at(-1)).toMatchObject({
    section: "Delivery",
    citationUrl: "https://shop.invalid/shop/delivery.html",
  });
});

it("stops after ten pages", async () => {
  const links = Array.from({ length: 30 }, (_, i) => `<a href="${i}.html">x</a>`).join("");
  site(Object.fromEntries(["index", ...Array(30).keys()].map((n) => [`https://shop.invalid/${n}.html`, `<p>Page ${n}</p>${links}`])));
  expect((await crawlSite("https://shop.invalid/index.html", origins)).pages).toHaveLength(10);
});

it("rejects sites that are not approved and a start page that cannot be read", async () => {
  const fetched = site({});
  for (const url of ["https://other.invalid/", "http://shop.invalid/", "https://user:pass@shop.invalid/"])
    await expect(crawlSite(url, origins)).rejects.toMatchObject({ code: "URL" });
  expect(fetched).not.toHaveBeenCalled();
  await expect(crawlSite("https://shop.invalid/gone.html", origins)).rejects.toMatchObject({ code: "PAGE" });
});
