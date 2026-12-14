import {
  createFileRoute,
  lazyRouteComponent,
  notFound,
} from "@tanstack/react-router";
import type { ErrorComponentProps } from "@tanstack/react-router";
import type { ReactNode } from "react";

import { PhemeraLogo } from "#/components/phemera-logo.tsx";
import { ApiError, getShortLink } from "#/lib/api.ts";
import { privateHead, routeHead } from "#/lib/seo.ts";
import {
  isRouteModuleLoadError,
  shortLinkHomeUrl,
  shortLinkLoadErrorMessage,
  teamDomainRedirect,
} from "#/lib/short-link.ts";

const leavingPage = () => Promise.withResolvers<never>().promise;

export const Route = createFileRoute("/s/$code")({
  loader: async ({ params }) => {
    try {
      return await getShortLink(params.code);
    } catch (error) {
      const target = teamDomainRedirect(error, globalThis.location);
      if (target) {
        globalThis.location.replace(target);
        return await leavingPage();
      }
      if (
        error instanceof ApiError &&
        (error.status === 404 || error.status === 410)
      ) {
        throw notFound();
      }
      throw error;
    }
  },
  component: lazyRouteComponent(
    () => import("#/components/short-link-page.tsx"),
    "ShortLinkPage"
  ),
  pendingComponent: ShortLinkPending,
  head: () => routeHead(privateHead("Shared with Phemera")),
  notFoundComponent: ShortLinkUnavailable,
  errorComponent: ShortLinkRouteError,
});

function ShortLinkPending() {
  return (
    <main className="flex min-h-dvh items-center justify-center p-6">
      <output
        aria-live="polite"
        className="text-muted-foreground block text-sm"
      >
        Opening link
      </output>
    </main>
  );
}

function ShortLinkUnavailable() {
  return (
    <ShortLinkStatus
      action={<HomeLink />}
      description="This link has expired or is unavailable."
      title="This link is unavailable"
    />
  );
}

function ShortLinkRouteError({ error }: ErrorComponentProps) {
  if (isRouteModuleLoadError(error)) {
    return (
      <ShortLinkStatus
        action={
          <button
            className={actionClassName}
            type="button"
            onClick={() => {
              globalThis.location.reload();
            }}
          >
            Refresh
          </button>
        }
        description="Refresh to try again."
        title="This page failed to load"
      />
    );
  }

  return (
    <ShortLinkStatus
      action={<HomeLink />}
      description={shortLinkLoadErrorMessage(error)}
      title="This link is unavailable"
    />
  );
}

function ShortLinkStatus({
  action,
  description,
  title,
}: {
  action: ReactNode;
  description: string;
  title: string;
}) {
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 p-6 text-center">
      <a
        className="mb-4 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4"
        href={shortLinkHomeUrl()}
      >
        <PhemeraLogo className="h-6 w-auto" />
      </a>
      <h1 className="text-lg font-semibold tracking-tight">{title}</h1>
      <p className="text-muted-foreground max-w-sm text-sm">{description}</p>
      {action}
    </main>
  );
}

const actionClassName =
  "rounded-sm text-sm underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-4";

function HomeLink() {
  return (
    <a className={actionClassName} href={shortLinkHomeUrl()}>
      Back to Phemera
    </a>
  );
}
