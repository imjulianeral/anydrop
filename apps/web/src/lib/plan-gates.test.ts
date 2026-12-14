import { describe, expect, it } from "vitest";

import { FEATURE_TIERS, planIncludes, plansWith } from "./plan-gates.ts";

describe("plan features", () => {
  it("puts saved devices and links on Pro, and the rest on Team", () => {
    expect(FEATURE_TIERS).toStrictEqual({
      customization: "team",
      dashboard: "team",
      devices: "pro",
      groups: "team",
      link: "pro",
      mcp: "team",
    });
  });

  it("includes a feature in its plan and every larger one", () => {
    expect(plansWith("devices")).toStrictEqual(["pro", "team", "multi_team"]);
    expect(plansWith("customization")).toStrictEqual(["team", "multi_team"]);
  });

  it("gives guests and Free nothing beyond nearby sharing", () => {
    expect(planIncludes(null, "devices")).toBeFalsy();
    expect(planIncludes("free", "link")).toBeFalsy();
    expect(planIncludes("pro", "link")).toBeTruthy();
    expect(planIncludes("pro", "customization")).toBeFalsy();
    expect(planIncludes("enterprise", "dashboard")).toBeTruthy();
  });
});
