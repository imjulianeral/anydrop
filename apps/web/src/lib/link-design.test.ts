import { afterEach, describe, expect, test, vi } from "vitest";

import {
  DEFAULT_LINK_DESIGN,
  LINK_SHADERS,
  linkShaderProps,
  uploadLinkImage,
} from "./link-design.ts";

describe("link page design", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  test.each(LINK_SHADERS)(
    "the %s background carries the accent color",
    (shader) => {
      const props = linkShaderProps(shader, "#ff5500", false);
      expect(props.variant).toBe(shader);
      expect(JSON.stringify(props)).toContain("#ff5500");
    }
  );

  test("the default design matches the page Phemera always had", () => {
    expect(
      linkShaderProps("neuro-noise", DEFAULT_LINK_DESIGN.color, false)
    ).toStrictEqual({
      variant: "neuro-noise",
      colorBack: "#0a0a0a",
      colorFront: "#ffffff",
      colorMid: "#47a6ff",
      speed: 0.4,
    });
  });

  test("images upload as the raw body with the CSRF token", async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        Response.json({ design: DEFAULT_LINK_DESIGN, limits: {} })
      );
    vi.stubGlobal("fetch", fetchMock);
    const logo = new File(["png"], "logo.png", { type: "image/png" });

    await uploadLinkImage("csrf", "logo", logo);

    expect(fetchMock).toHaveBeenCalledWith(
      "/auth/link_design/logo",
      expect.objectContaining({
        method: "PUT",
        credentials: "same-origin",
        body: logo,
        headers: { "Content-Type": "image/png", "X-CSRF-Token": "csrf" },
      })
    );
  });
});
