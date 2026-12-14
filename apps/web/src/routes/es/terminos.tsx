import { createFileRoute } from "@tanstack/react-router";

import { TermsPageEs } from "#/components/docs/terms-page-es.tsx";
import { PAGES, pageHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/es/terminos")({
  component: TermsPageEs,
  head: () => routeHead(pageHead(PAGES.termsEs)),
});
