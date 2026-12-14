import { ApiError } from "./api.ts";
import { isCustomHost, websiteOrigin } from "./config.ts";

export const teamDomainRedirect = (
  caught: unknown,
  location: Pick<Location, "hash" | "search">
): string | null => {
  if (!(caught instanceof ApiError) || caught.redirect === undefined) {
    return null;
  }
  try {
    const target = new URL(caught.redirect);
    if (
      !["http:", "https:"].includes(target.protocol) ||
      !target.pathname.startsWith("/s/")
    ) {
      return null;
    }
    target.search = location.search;
    target.hash = location.hash;
    return target.toString();
  } catch {
    return null;
  }
};

export const mainSiteRedirect = (
  location: Pick<Location, "hash" | "hostname" | "pathname" | "search">
): string | null => {
  if (!isCustomHost(location.hostname) || location.pathname.startsWith("/s/")) {
    return null;
  }
  return `${websiteOrigin()}${location.pathname}${location.search}${location.hash}`;
};

export const shortLinkHomeUrl = (): string =>
  isCustomHost() ? `${websiteOrigin()}/` : "/";

export const shortLinkLoadErrorMessage = (caught: unknown): string => {
  if (
    caught instanceof ApiError &&
    (caught.status === 404 || caught.status === 410)
  ) {
    return "This link has expired or is unavailable.";
  }
  if (caught instanceof Error && caught.message !== "") {
    return caught.message;
  }
  return "This link is unavailable.";
};

export const isRouteModuleLoadError = (caught: unknown): boolean => {
  if (!(caught instanceof Error)) {
    return false;
  }
  return /dynamically imported module|Importing a module script failed/iu.test(
    caught.message
  );
};
