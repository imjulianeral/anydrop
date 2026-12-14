import { createFileRoute } from "@tanstack/react-router";

import { ResetPasswordPage } from "#/components/account/email-link-pages.tsx";
import { privateHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/reset-password")({
  component: ResetPasswordPage,
  head: () => routeHead(privateHead("Reset your Phemera password")),
});
