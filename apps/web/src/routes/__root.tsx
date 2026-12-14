import { TanStackDevtools } from "@tanstack/react-devtools";
import {
  HeadContent,
  Outlet,
  createRootRoute,
  useRouter,
} from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import { TanStackRouterDevtoolsPanel } from "@tanstack/react-router-devtools";

import { IslandHost } from "#/components/island-host.tsx";
import { PwaUpdateIsland } from "#/components/pwa.tsx";
import { privateHead, routeHead } from "#/lib/seo.ts";

import "../styles.css";
import { isRouteModuleLoadError } from "#/lib/short-link.ts";

export const Route = createRootRoute({
  component: RootComponent,
  head: () => routeHead(privateHead()),
  errorComponent: RootErrorBoundary,
});

function RootErrorBoundary({ error }: ErrorComponentProps) {
  const router = useRouter();
  if (isRouteModuleLoadError(error)) {
    return (
      <main className="flex min-h-svh flex-col items-center justify-center gap-3 p-6 text-center">
        <p className="text-sm">This page failed to load.</p>
        <button
          className="rounded-sm text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4"
          type="button"
          onClick={() => {
            globalThis.location.reload();
          }}
        >
          Refresh
        </button>
      </main>
    );
  }

  const message =
    error instanceof Error ? error.message : "Something went wrong";
  return (
    <main className="flex min-h-svh flex-col items-center justify-center gap-3 p-6 text-center">
      <p role="alert" className="text-muted-foreground text-sm">
        {message}
      </p>
      <button
        className="rounded-sm text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4"
        type="button"
        onClick={() => {
          void router.invalidate();
        }}
      >
        Try again
      </button>
    </main>
  );
}

function RootComponent() {
  return (
    <>
      <HeadContent />
      <Outlet />
      <IslandHost />
      <PwaUpdateIsland />
      {import.meta.env.DEV ? (
        <TanStackDevtools
          config={{
            position: "bottom-right",
          }}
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
