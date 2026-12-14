import { describe, expect, it } from "vitest";

import { PAGES, pageHead, privateHead } from "../src/lib/seo.ts";
import { pageHtml, robotsTxt, sitemapXml } from "./seo.ts";

const ORIGIN = "https://phemera.test";
const SHELL = `<html><head>
    <!-- seo:start -->
    <title data-seo>Old</title>
    <!-- seo:end -->
  </head><body><div id="app"></div></body></html>`;

describe("search and share metadata", () => {
  it("gives every public page a unique title and description within limits", () => {
    const pages = Object.values(PAGES);
    expect(new Set(pages.map((page) => page.title)).size).toBe(pages.length);
    expect(new Set(pages.map((page) => page.description)).size).toBe(
      pages.length
    );
    for (const page of pages) {
      expect(page.title.length).toBeLessThanOrEqual(60);
      expect(page.description.length).toBeGreaterThanOrEqual(110);
      expect(page.description.length).toBeLessThanOrEqual(160);
    }
  });

  it("builds canonical, Open Graph, Twitter and JSON-LD tags", () => {
    const { meta, links } = pageHead(PAGES.security, { origin: ORIGIN });
    expect(links).toEqual([
      { href: `${ORIGIN}/security`, rel: "canonical" },
    ]);
    expect(meta).toContainEqual({
      content: `${ORIGIN}/og/security.png`,
      property: "og:image",
    });
    expect(meta).toContainEqual({
      content: "summary_large_image",
      name: "twitter:card",
    });
    const jsonLd = meta.find((tag) => "script:ld+json" in tag);
    expect(JSON.stringify(jsonLd)).toContain("BreadcrumbList");
  });

  it("leaves the canonical URL out of the shared app shell", () => {
    const { meta, links } = pageHead(PAGES.home, {
      canonical: false,
      origin: ORIGIN,
    });
    expect(links).toEqual([]);
    expect(meta.some((tag) => "property" in tag && tag.property === "og:url")).toBe(
      false
    );
  });

  it("keeps private pages out of search", () => {
    expect(privateHead("Shared").meta).toContainEqual({
      content: "noindex, nofollow",
      name: "robots",
    });
  });
});

describe("static HTML", () => {
  it("replaces the head block and fills the app root", () => {
    const html = pageHtml(
      SHELL,
      pageHead(PAGES.about, { origin: ORIGIN }),
      "<main><h1>About</h1></main>"
    );
    expect(html).not.toContain(">Old<");
    expect(html).toContain(
      "<title data-seo>About Phemera: sharing with privacy built in</title>"
    );
    expect(html).toContain(
      `<link href="${ORIGIN}/about" rel="canonical" data-seo />`
    );
    expect(html).toContain(
      '<div id="app" data-prerendered><main><h1>About</h1></main></div>'
    );
  });

  it("escapes markup in tag values and JSON-LD", () => {
    const html = pageHtml(SHELL, {
      links: [],
      meta: [
        { title: "A <b> & c" },
        { content: 'say "hi"', name: "description" },
        { "script:ld+json": { name: "</script><script>alert(1)" } },
      ],
    });
    expect(html).toContain("<title data-seo>A &lt;b&gt; &amp; c</title>");
    expect(html).toContain('content="say &quot;hi&quot;"');
    expect(html).not.toContain("</script><script>");
  });

  it("refuses a shell without the markers", () => {
    expect(() =>
      pageHtml("<html></html>", privateHead())
    ).toThrow(/seo markers/u);
  });

  it("lists the sitemap and keeps shared links crawlable for their noindex", () => {
    expect(sitemapXml(ORIGIN, ["/", "/about"], "2026-10-06")).toContain(
      `<loc>${ORIGIN}/about</loc>\n    <lastmod>2026-10-06</lastmod>`
    );
    const robots = robotsTxt(ORIGIN);
    expect(robots).toContain(`Sitemap: ${ORIGIN}/sitemap.xml`);
    expect(robots).not.toMatch(/Disallow: \/s\//u);
  });
});
