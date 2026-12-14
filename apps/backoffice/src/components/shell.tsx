import { Link, useRouter } from "@tanstack/react-router";
import { LayoutDashboard, LogOut, Users } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useState } from "react";
import type { ReactNode } from "react";

import { Button } from "#/components/motion/button/base.tsx";
import { PhemeraLogo } from "#/components/phemera-logo.tsx";
import { ThemeSwitch } from "#/components/theme-switch.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { forgetAccess } from "#/lib/access.ts";
import { logout } from "#/lib/auth.ts";
import type { Operator } from "#/lib/backoffice.ts";

const sections: { to: "/" | "/accounts"; label: string; icon: LucideIcon }[] = [
  { to: "/", label: "Overview", icon: LayoutDashboard },
  { to: "/accounts", label: "Accounts", icon: Users },
];

export function Shell({
  operator,
  csrfToken,
  children,
}: {
  operator: Operator;
  csrfToken: string;
  children: ReactNode;
}) {
  const router = useRouter();
  const [leaving, setLeaving] = useState(false);

  const signOut = async () => {
    setLeaving(true);
    await logout(csrfToken).catch(() => null);
    forgetAccess();
    await router.navigate({ to: "/sign-in" });
  };

  return (
    <div className="flex min-h-svh flex-col">
      <header className="border-border/70 bg-background/80 sticky top-0 z-30 border-b backdrop-blur">
        <div className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-x-4 gap-y-1 px-4 py-2 sm:px-6">
          <Link
            className="focus-visible:ring-ring/50 flex items-center gap-2 rounded-lg py-1.5 outline-none focus-visible:ring-3"
            to="/"
          >
            <PhemeraLogo className="h-4 w-auto" />
            <Badge variant="secondary">Backoffice</Badge>
          </Link>
          <nav
            aria-label="Sections"
            className="order-last flex w-full items-center gap-1 sm:order-0 sm:w-auto"
          >
            {sections.map(({ to, label, icon: Icon }) => (
              <Link
                activeOptions={{ exact: true, includeSearch: false }}
                activeProps={{ "aria-current": "page" }}
                className="text-muted-foreground hover:bg-muted hover:text-foreground aria-[current=page]:bg-muted aria-[current=page]:text-foreground focus-visible:ring-ring/50 flex h-10 items-center gap-2 rounded-full px-4 text-sm font-medium transition-colors outline-none focus-visible:ring-3"
                key={to}
                to={to}
              >
                <Icon aria-hidden="true" className="size-4" />
                {label}
              </Link>
            ))}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            <span
              className="text-muted-foreground hidden max-w-48 truncate text-sm md:inline"
              title={operator.email ?? undefined}
            >
              {operator.name}
            </span>
            <ThemeSwitch />
            <Button
              className="w-10 px-0 sm:w-auto sm:px-5"
              disabled={leaving}
              variant="outline"
              onClick={() => void signOut()}
            >
              <LogOut aria-hidden="true" className="size-4" />
              <span className="sr-only sm:not-sr-only">Sign out</span>
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto flex w-full max-w-6xl flex-1 flex-col gap-6 px-4 py-6 sm:px-6 sm:py-8">
        {children}
      </main>
    </div>
  );
}
