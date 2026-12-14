import { createFileRoute } from "@tanstack/react-router";

import { ConfirmEmailPage } from "#/components/account/email-link-pages.tsx";
import { privateHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/confirm-email")({
  component: ConfirmEmailPage,
  head: () => routeHead(privateHead("Confirm your email for Phemera")),
});
