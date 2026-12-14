import { describe, expect, it } from "vitest";

import { visitParams, visitQuery } from "#/lib/visit-params.ts";

const page = (search = "") => ({ origin: "https://phemera.app", search });

describe("visit params", () => {
  it("forwards another site's origin and the page's UTM tags", () => {
    expect(
      visitParams(
        page("?utm_source=instagram&utm_campaign=%20launch%20&other=1"),
        "https://l.instagram.com/?u=https%3A%2F%2Fphemera.app"
      )
    ).toStrictEqual({
      ref: "https://l.instagram.com",
      utm_source: "instagram",
      utm_campaign: "launch",
    });
  });

  it("sends nothing for visits from this app or without a referrer", () => {
    expect(visitParams(page(), "https://phemera.app/dashboard")).toStrictEqual(
      {}
    );
    expect(visitParams(page(), "")).toStrictEqual({});
    expect(visitParams(page(), "not a url")).toStrictEqual({});
  });

  it("builds a query string only when there is something to send", () => {
    expect(visitQuery({})).toBe("");
    expect(visitQuery({ utm_source: "a b" })).toBe("?utm_source=a+b");
  });
});
