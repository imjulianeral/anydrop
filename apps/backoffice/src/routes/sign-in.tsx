import { createFileRoute, redirect } from "@tanstack/react-router";

import { SignIn } from "#/components/sign-in.tsx";
import { getAccess } from "#/lib/access.ts";

export const Route = createFileRoute("/sign-in")({
  beforeLoad: async () => {
    const access = await getAccess();
    if (access.operator) {
      throw redirect({ to: "/" });
    }
    return { access };
  },
  component: SignInPage,
  head: () => ({ meta: [{ title: "Sign in · Phemera Backoffice" }] }),
});

function SignInPage() {
  const { access } = Route.useRouteContext();
  return <SignIn access={access} />;
}
