import { createFileRoute } from "@tanstack/react-router";

import { AboutPage } from "#/components/docs/about-page.tsx";
import { PAGES, pageHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/about")({
  component: AboutPage,
  head: () => routeHead(pageHead(PAGES.about)),
});
