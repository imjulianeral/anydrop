import { RouterProvider, createRouter } from "@tanstack/react-router";
import { ThemeProvider } from "next-themes";
import { flushSync } from "react-dom";
import ReactDOM from "react-dom/client";

import { startAnimatedFavicon } from "#/lib/animated-favicon.ts";
import { isCustomHost } from "#/lib/config.ts";
import { migrateLegacyStorage } from "#/lib/legacy-storage.ts";
import { registerServiceWorker } from "#/lib/pwa.ts";
import { mainSiteRedirect } from "#/lib/short-link.ts";

import { routeTree } from "./routeTree.gen";

const elsewhere = mainSiteRedirect(globalThis.location);
if (elsewhere) {
  globalThis.location.replace(elsewhere);
}

migrateLegacyStorage();
startAnimatedFavicon();
if (!isCustomHost()) {
  registerServiceWorker();
}

const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  scrollRestoration: true,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.querySelector("#app");

const app = (
  <ThemeProvider
    attribute="class"
    defaultTheme="system"
    enableSystem
    storageKey="phemera.theme"
    scriptProps={{ type: "application/json" }}
  >
    <RouterProvider router={router} />
  </ThemeProvider>
);

function releaseStaticHead() {
  for (const tag of document.head.querySelectorAll("[data-seo]")) {
    tag.remove();
  }
}

async function mount(container: HTMLElement) {
  releaseStaticHead();
  const root = ReactDOM.createRoot(container);
  if (container.dataset.prerendered === undefined) {
    root.render(app);
    return;
  }
  await router.load();
  delete container.dataset.prerendered;
  container.replaceChildren();
  flushSync(() => root.render(app));
}

const mountable =
  rootElement instanceof HTMLElement &&
  (!rootElement.innerHTML || rootElement.dataset.prerendered !== undefined);

if (!elsewhere && mountable) {
  void mount(rootElement);
}
