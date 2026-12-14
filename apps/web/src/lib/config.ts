export const apiBase =
  (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/u, "") ??
  "";

export const cableUrl = (): string => {
  if (apiBase === "") {
    const protocol = globalThis.location.protocol === "https:" ? "wss" : "ws";
    return `${protocol}://${globalThis.location.host}/cable`;
  }

  return `${apiBase.replace(/^http/u, "ws")}/cable`;
};

export const maxFileBytes = 5 * 1024 ** 4 - 5 * 1024 ** 3;
export const maxTextBytes = 64 * 1024;

export const websiteOrigin = (): string =>
  (import.meta.env.VITE_WEBSITE_ORIGIN as string | undefined)?.replace(
    /\/$/u,
    ""
  ) ?? globalThis.location.origin;

const mainHosts = (): Set<string> => {
  const { hostname } = new URL(websiteOrigin());
  return new Set([hostname, `www.${hostname}`, "localhost", "127.0.0.1"]);
};

export const isCustomHost = (
  hostname = globalThis.location.hostname
): boolean => !mainHosts().has(hostname) && !hostname.endsWith(".workers.dev");

export const customHostOrigin = (host: string): string => {
  const { protocol, port } = new URL(websiteOrigin());
  return `${protocol}//${host}${port ? `:${port}` : ""}`;
};
