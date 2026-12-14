import { createFileRoute } from "@tanstack/react-router";

import { PricingPage } from "#/components/pricing/pricing-page.tsx";
import { PAGES, pageHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/pricing")({
  component: PricingPage,
  head: () => routeHead(pageHead(PAGES.pricing)),
});
