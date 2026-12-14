import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from "@tanstack/react-router";
import { renderToString } from "react-dom/server";

import { AboutPage } from "#/components/docs/about-page.tsx";
import { PrivacyPageEs } from "#/components/docs/privacy-page-es.tsx";
import { PrivacyPage } from "#/components/docs/privacy-page.tsx";
import { SecurityPage } from "#/components/docs/security-page.tsx";
import { TermsPageEs } from "#/components/docs/terms-page-es.tsx";
import { TermsPage } from "#/components/docs/terms-page.tsx";
import { PricingPage } from "#/components/pricing/pricing-page.tsx";

export { INDEXED_PAGES, PAGES, pageHead, privateHead } from "#/lib/seo.ts";
export type { PageSeo } from "#/lib/seo.ts";
export { LEGAL_PLACEHOLDER } from "#/lib/legal.ts";

const root = createRootRoute({ component: Outlet });
const routeTree = root.addChildren([
  createRoute({ component: () => null, getParentRoute: () => root, path: "/" }),
  createRoute({
    component: AboutPage,
    getParentRoute: () => root,
    path: "/about",
  }),
  createRoute({
    component: PricingPage,
    getParentRoute: () => root,
    path: "/pricing",
  }),
  createRoute({
    component: SecurityPage,
    getParentRoute: () => root,
    path: "/security",
  }),
  createRoute({
    component: PrivacyPage,
    getParentRoute: () => root,
    path: "/privacy",
  }),
  createRoute({
    component: PrivacyPageEs,
    getParentRoute: () => root,
    path: "/es/privacidad",
  }),
  createRoute({
    component: TermsPage,
    getParentRoute: () => root,
    path: "/terms",
  }),
  createRoute({
    component: TermsPageEs,
    getParentRoute: () => root,
    path: "/es/terminos",
  }),
]);

export async function renderPage(path: string): Promise<string> {
  const router = createRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
    routeTree,
  });
  await router.load();
  return renderToString(<RouterProvider router={router} />);
}
