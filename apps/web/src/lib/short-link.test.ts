import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "./api.ts";
import {
  isRouteModuleLoadError,
  mainSiteRedirect,
  shortLinkLoadErrorMessage,
  teamDomainRedirect,
} from "./short-link.ts";

describe(shortLinkLoadErrorMessage, () => {
  it("treats missing and gone links as expired", () => {
    expect(shortLinkLoadErrorMessage(new ApiError("not found", 404))).toBe(
      "This link has expired or is unavailable."
    );
    expect(shortLinkLoadErrorMessage(new ApiError("gone", 410))).toBe(
      "This link has expired or is unavailable."
    );
  });

  it("keeps other API errors", () => {
    expect(
      shortLinkLoadErrorMessage(
        new ApiError("could not allocate short code", 503)
      )
    ).toBe("could not allocate short code");
  });

  it("falls back when the error has no message", () => {
    expect(shortLinkLoadErrorMessage({})).toBe("This link is unavailable.");
  });
});

describe(isRouteModuleLoadError, () => {
  it("detects failed lazy route chunks", () => {
    expect(
      isRouteModuleLoadError(
        new TypeError("Failed to fetch dynamically imported module: /s.$code")
      )
    ).toBeTruthy();
    expect(
      isRouteModuleLoadError(new TypeError("Importing a module script failed."))
    ).toBeTruthy();
  });

  it("ignores ordinary errors", () => {
    expect(isRouteModuleLoadError(new Error("not found"))).toBeFalsy();
  });
});

describe(teamDomainRedirect, () => {
  const here = { search: "?utm_source=mail", hash: "#key" };

  it("follows a link to its team domain with the query and key", () => {
    const moved = new ApiError(
      "not found",
      404,
      "https://links.acme.com/s/ABC1234"
    );

    expect(teamDomainRedirect(moved, here)).toBe(
      "https://links.acme.com/s/ABC1234?utm_source=mail#key"
    );
  });

  it("ignores other errors and anything that isn't a link page", () => {
    expect(teamDomainRedirect(new ApiError("not found", 404), here)).toBeNull();
    expect(
      teamDomainRedirect(
        new ApiError("not found", 404, "https://evil.example/login"),
        here
      )
    ).toBeNull();
    expect(
      teamDomainRedirect(
        new ApiError("not found", 404, "ftp://links.acme.com/s/ABC1234"),
        here
      )
    ).toBeNull();
    expect(teamDomainRedirect(new Error("boom"), here)).toBeNull();
  });
});

const at = (hostname: string, pathname: string) => ({
  hostname,
  pathname,
  search: "?a=1",
  hash: "#b",
});

describe(mainSiteRedirect, () => {
  beforeEach(() => {
    vi.stubEnv("VITE_WEBSITE_ORIGIN", "https://phemera.link");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps link pages on a team domain and sends the rest to the main site", () => {
    expect(mainSiteRedirect(at("links.acme.com", "/s/ABC1234"))).toBeNull();
    expect(mainSiteRedirect(at("links.acme.com", "/dashboard"))).toBe(
      "https://phemera.link/dashboard?a=1#b"
    );
  });

  it("leaves the main site, its previews and local dev alone", () => {
    for (const hostname of [
      "phemera.link",
      "www.phemera.link",
      "localhost",
      "anyshare-website.example.workers.dev",
    ]) {
      expect(mainSiteRedirect(at(hostname, "/dashboard"))).toBeNull();
    }
  });
});
