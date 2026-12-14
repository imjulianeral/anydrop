import { createFileRoute } from "@tanstack/react-router";

import { PrivacyPage } from "#/components/docs/privacy-page.tsx";
import { PAGES, pageHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/privacy")({
  component: PrivacyPage,
  head: () => routeHead(pageHead(PAGES.privacy)),
});
