import { RouterProvider, createRouter } from "@tanstack/react-router";
import { ThemeProvider } from "next-themes";
import ReactDOM from "react-dom/client";

import { RouteError, RoutePending } from "#/components/route-states.tsx";

import { routeTree } from "./routeTree.gen";

const router = createRouter({
  routeTree,
  defaultPreload: "intent",
  scrollRestoration: true,
  defaultErrorComponent: RouteError,
  defaultPendingComponent: RoutePending,
});

declare module "@tanstack/react-router" {
  interface Register {
    router: typeof router;
  }
}

const rootElement = document.querySelector("#app");

if (rootElement instanceof HTMLElement && !rootElement.innerHTML) {
  ReactDOM.createRoot(rootElement).render(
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
}
