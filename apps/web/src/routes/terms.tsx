import { createFileRoute } from "@tanstack/react-router";

import { TermsPage } from "#/components/docs/terms-page.tsx";
import { PAGES, pageHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/terms")({
  component: TermsPage,
  head: () => routeHead(pageHead(PAGES.terms)),
});
