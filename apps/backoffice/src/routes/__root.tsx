import { TanStackDevtools } from "@tanstack/react-devtools";
import { HeadContent, Outlet, createRootRoute } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

import "../styles.css";

export const Route = createRootRoute({
  component: RootComponent,
  head: () => ({ meta: [{ title: "Phemera Backoffice" }] }),
  notFoundComponent: NotFound,
});

function NotFound() {
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-2 p-6 text-center">
      <h1 className="font-heading text-lg tracking-tight">Nothing here</h1>
      <p className="text-muted-foreground text-sm">
        The backoffice has no page at this address.
      </p>
    </main>
  );
}

function RootComponent() {
  return (
    <>
      <HeadContent />
      <Outlet />
      {import.meta.env.DEV ? (
        <TanStackDevtools
          config={{ position: "bottom-right" }}
          plugins={[
            {
              name: "TanStack Router",
              render: <TanStackRouterDevtoolsPanel />,
            },
          ]}
        />
      ) : null}
    </>
  );
}
