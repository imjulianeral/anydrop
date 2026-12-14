import { createFileRoute } from "@tanstack/react-router";

import { PrivacyPageEs } from "#/components/docs/privacy-page-es.tsx";
import { PAGES, pageHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/es/privacidad")({
  component: PrivacyPageEs,
  head: () => routeHead(pageHead(PAGES.privacyEs)),
});
