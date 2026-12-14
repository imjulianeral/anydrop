import { createFileRoute, redirect } from "@tanstack/react-router";

export const Route = createFileRoute("/_app/links")({
  beforeLoad: () => {
    throw redirect({ to: "/", search: { panel: "dashboard" }, replace: true });
  },
});
