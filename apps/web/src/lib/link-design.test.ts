import { http, HttpResponse } from "msw";
import { describe, expect, it } from "vitest";

import {
  DEFAULT_LINK_DESIGN,
  LINK_SHADERS,
  linkShaderProps,
  uploadLinkImage,
} from "./link-design.ts";
import { interceptNetwork } from "./network.test-utils.ts";

const network = interceptNetwork();

describe("link page design", () => {
  it.each(LINK_SHADERS)(
    "the %s background carries the accent color",
    (shader) => {
      const props = linkShaderProps(shader, "#ff5500", false);

      expect(props.variant).toBe(shader);
      expect(JSON.stringify(props)).toContain("#ff5500");
    }
  );

  it("the default design matches the page Phemera always had", () => {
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

  it("images upload as the raw body with the CSRF token", async () => {
    const uploads: Request[] = [];
    network.use(
      http.put("/auth/link_design/logo", ({ request }) => {
        uploads.push(request.clone());
        return HttpResponse.json({ design: DEFAULT_LINK_DESIGN, limits: {} });
      })
    );
    const logo = new File(["png"], "logo.png", { type: "image/png" });

    await uploadLinkImage("csrf", "logo", logo);

    const [upload] = uploads;

    expect(uploads).toHaveLength(1);
    expect(upload?.headers.get("Content-Type")).toBe("image/png");
    expect(upload?.headers.get("X-CSRF-Token")).toBe("csrf");
    expect(upload?.credentials).toBe("same-origin");
    await expect(upload?.text()).resolves.toBe("png");
  });
});
