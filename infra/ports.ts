/** Vite / website dev server. */
export const websitePort = 3000;

/** Phoenix inside the backend container. Must not match `websitePort`. */
export const backendPort = 8080;

/**
 * Api Worker under `alchemy dev`. Fixed so the Vite dev server can proxy
 * `/auth/*` to it, standing in for the production `/auth/*` zone route.
 */
export const apiDevPort = 3001;
