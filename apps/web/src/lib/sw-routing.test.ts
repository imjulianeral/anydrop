import { describe, expect, it } from "vitest";

import { routeRequest } from "#/lib/sw-routing.ts";

const origin = "https://phemera.link";
const precached = new Set(["/", "/theme-init.js"]);
const route = (method: string, path: string, mode = "cors") =>
  routeRequest({ method, url: `${origin}${path}`, mode }, origin, precached);

describe("service worker routing", () => {
  it("takes share sheet posts", () => {
    expect(route("POST", "/share-target", "navigate")).toBe("share");
  });

  it("loads pages from the network first", () => {
    expect(route("GET", "/", "navigate")).toBe("navigate");
    expect(route("GET", "/s/ABC1234", "navigate")).toBe("navigate");
  });

  it("serves build files and precached public files from the cache", () => {
    expect(route("GET", "/assets/index-abc.js")).toBe("asset");
    expect(route("GET", "/theme-init.js")).toBe("asset");
  });

  it.each([
    ["GET", "/api/v1/short_links/ABC1234", "cors"],
    ["GET", "/auth/session", "cors"],
    ["GET", "/media/link-designs/a.png", "no-cors"],
    ["GET", "/cable", "cors"],
    ["GET", "/link-preview", "navigate"],
    ["POST", "/api/v1/transfers", "cors"],
    ["GET", "/robots.txt", "cors"],
  ])("leaves %s %s to the network", (method, path, mode) => {
    expect(route(method, path, mode)).toBe("network");
  });

  it("never touches other origins", () => {
    expect(
      routeRequest(
        { method: "GET", url: "https://api.phemera.link/", mode: "navigate" },
        origin,
        precached
      )
    ).toBe("network");
  });
});
