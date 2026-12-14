import { createFileRoute } from "@tanstack/react-router";

import { SecurityPage } from "#/components/docs/security-page.tsx";
import { PAGES, pageHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/security")({
  component: SecurityPage,
  head: () => routeHead(pageHead(PAGES.security)),
});
