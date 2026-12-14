import viteReact from "@vitejs/plugin-react";
import { createServer } from "vite";
import type { Plugin } from "vite";

import type * as Prerender from "../src/prerender.tsx";
import type { HeadTags } from "../src/lib/seo.ts";

const SEO_BLOCK = /<!-- seo:start -->[\s\S]*?<!-- seo:end -->/u;
const APP_ROOT = '<div id="app"></div>';

const escapeAttribute = (value: string) =>
  value
    .replaceAll("&", "&amp;")
    .replaceAll('"', "&quot;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");

const escapeText = (value: string) =>
  value.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");

const attributes = (entries: Record<string, string>) =>
  Object.entries(entries)
    .map(([key, value]) => `${key}="${escapeAttribute(value)}"`)
    .join(" ");

export function renderHeadTags({ meta, links }: HeadTags): string {
  const lines: string[] = [];
  for (const tag of meta) {
    if ("title" in tag) {
      lines.push(`<title data-seo>${escapeText(tag.title)}</title>`);
    } else if ("script:ld+json" in tag) {
      const json = JSON.stringify(tag["script:ld+json"]).replaceAll("<", "\\u003c");
      lines.push(`<script type="application/ld+json" data-seo>${json}</script>`);
    } else {
      lines.push(`<meta ${attributes(tag as Record<string, string>)} data-seo />`);
    }
  }
  for (const { hrefLang, ...link } of links) {
    const withLang = hrefLang ? { ...link, hreflang: hrefLang } : link;
    lines.push(`<link ${attributes(withLang)} data-seo />`);
  }
  return lines.map((line) => `    ${line}`).join("\n");
}

export function pageHtml(
  shell: string,
  head: HeadTags,
  body = "",
  lang = "en"
): string {
  if (!SEO_BLOCK.test(shell) || !shell.includes(APP_ROOT)) {
    throw new Error("index.html is missing the seo markers or the #app root");
  }
  const withHead = shell.replace(
    SEO_BLOCK,
    `<!-- seo:start -->\n${renderHeadTags(head)}\n    <!-- seo:end -->`
  );
  const withLang = withHead.replace(/<html lang="[^"]*">/u, `<html lang="${lang}">`);
  return body
    ? withLang.replace(APP_ROOT, `<div id="app" data-prerendered>${body}</div>`)
    : withLang;
}

export function robotsTxt(origin: string): string {
  return `# Shared links (/s/…) and invitations (/join/…) stay crawlable so search
# engines can read their noindex header; they never appear in results.
User-agent: *
Allow: /
Disallow: /auth/

Sitemap: ${origin}/sitemap.xml
`;
}

export function sitemapXml(
  origin: string,
  paths: string[],
  lastModified: string
): string {
  const urls = paths
    .map(
      (path) =>
        `  <url>\n    <loc>${origin}${path}</loc>\n    <lastmod>${lastModified}</lastmod>\n  </url>`
    )
    .join("\n");
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}\n</urlset>\n`;
}

export function seo(): Plugin {
  let root = "";
  let origin = "";

  return {
    apply: "build",
    enforce: "post",
    configResolved(config) {
      root = config.root;
      origin = (
        (config.env.VITE_WEBSITE_ORIGIN as string | undefined) ||
        "https://phemera.link"
      ).replace(/\/+$/u, "");
    },
    async generateBundle(_options, bundle) {
      const shellAsset = bundle["index.html"];
      if (!shellAsset || shellAsset.type !== "asset") {
        return;
      }
      const shell = String(shellAsset.source);

      const server = await createServer({
        appType: "custom",
        configFile: false,
        logLevel: "error",
        optimizeDeps: { noDiscovery: true },
        plugins: [viteReact()],
        resolve: { tsconfigPaths: true },
        root,
        server: { hmr: false, middlewareMode: true, ws: false },
      });
      try {
        const pages = (await server.ssrLoadModule(
          "/src/prerender.tsx"
        )) as typeof Prerender;

        shellAsset.source = pageHtml(
          shell,
          pages.pageHead(pages.PAGES.home, { canonical: false, origin })
        );

        const documents: Prerender.PageSeo[] = [
          pages.PAGES.pricing,
          pages.PAGES.about,
          pages.PAGES.security,
          pages.PAGES.privacy,
          pages.PAGES.privacyEs,
          pages.PAGES.terms,
          pages.PAGES.termsEs,
        ];
        for (const page of documents) {
          const body = await pages.renderPage(page.path);
          if (pages.LEGAL_PLACEHOLDER.test(body)) {
            this.warn(
              `${page.path} still has placeholders; fill them in src/lib/legal.ts before publishing.`
            );
          }
          this.emitFile({
            fileName: `${page.path.slice(1)}.html`,
            source: pageHtml(
              shell,
              pages.pageHead(page, { origin }),
              body,
              page.lang
            ),
            type: "asset",
          });
        }

        this.emitFile({
          fileName: "robots.txt",
          source: robotsTxt(origin),
          type: "asset",
        });
        this.emitFile({
          fileName: "sitemap.xml",
          source: sitemapXml(
            origin,
            pages.INDEXED_PAGES.map((page) => page.path),
            new Date().toISOString().slice(0, 10)
          ),
          type: "asset",
        });
      } finally {
        await server.close();
      }
    },
    name: "phemera-seo",
  };
}
