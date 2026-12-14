import { Outlet, createFileRoute, redirect } from "@tanstack/react-router";

import { Shell } from "#/components/shell.tsx";
import { getAccess } from "#/lib/access.ts";

export const Route = createFileRoute("/_app")({
  beforeLoad: async () => {
    const access = await getAccess();
    if (!access.operator) {
      throw redirect({ to: "/sign-in" });
    }
    return {
      operator: access.operator,
      csrfToken: access.session.csrf_token,
    };
  },
  component: AppLayout,
});

function AppLayout() {
  const { operator, csrfToken } = Route.useRouteContext();
  return (
    <Shell csrfToken={csrfToken} operator={operator}>
      <Outlet />
    </Shell>
  );
}
