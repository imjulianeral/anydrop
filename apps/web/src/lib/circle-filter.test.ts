import { describe, expect, it } from "vitest";

import type { DeviceGroup, Peer } from "#/lib/api.ts";
import {
  defaultCircleFilter,
  entitledCircles,
  filterFeature,
  groupsFor,
  parseCircleFilter,
  peersFor,
} from "#/lib/circle-filter.ts";

const peer = (id: string, overrides: Partial<Peer> = {}) =>
  ({
    id,
    public_key: null,
    display_name: id,
    device_kind: "desktop",
    room_code: null,
    last_seen_at: "2026-09-27T00:00:00Z",
    ...overrides,
  }) satisfies Peer;

const group = (id: string) =>
  ({
    id,
    name: id,
    owner_id: null,
    kind: "device",
    members: [],
  }) satisfies DeviceGroup;

const mine = peer("laptop", { relation: "mine", saved: true });
const teammate = peer("teammate", { relation: "team", saved: true });
const nearby = peer("nearby", { relation: "nearby" });
const newcomer = peer("newcomer");

describe("circle filters", () => {
  it("split devices into yours and everyone else's", () => {
    const peers = [mine, teammate, nearby, newcomer];

    expect(peersFor("mine", peers)).toStrictEqual([mine]);
    expect(peersFor("others", peers)).toStrictEqual([
      teammate,
      nearby,
      newcomer,
    ]);
    expect(peersFor("groups", peers)).toStrictEqual([]);
  });

  it("show groups only under groups", () => {
    const groups = [group("family")];

    expect(groupsFor("groups", groups)).toStrictEqual(groups);
    expect(groupsFor("mine", groups)).toStrictEqual([]);
    expect(groupsFor("others", groups)).toStrictEqual([]);
  });

  it("start on the tab holding the selection", () => {
    const base = { peers: [mine, nearby], groups: [group("family")] };

    expect(
      defaultCircleFilter({
        ...base,
        selectedPeer: null,
        selectedGroup: group("family"),
      })
    ).toBe("groups");
    expect(
      defaultCircleFilter({
        ...base,
        selectedPeer: nearby,
        selectedGroup: null,
      })
    ).toBe("others");
  });

  it("otherwise start on the first tab with something in it", () => {
    const none = { selectedPeer: null, selectedGroup: null };

    expect(
      defaultCircleFilter({ ...none, peers: [nearby, mine], groups: [] })
    ).toBe("mine");
    expect(
      defaultCircleFilter({ ...none, peers: [nearby], groups: [group("a")] })
    ).toBe("others");
    expect(
      defaultCircleFilter({ ...none, peers: [], groups: [group("a")] })
    ).toBe("groups");
    expect(defaultCircleFilter({ ...none, peers: [], groups: [] })).toBe(
      "others"
    );
  });

  it("parse only known filters", () => {
    expect(parseCircleFilter("mine")).toBe("mine");
    expect(parseCircleFilter("friends")).toBeUndefined();
  });
});

describe("circles by plan", () => {
  const everything = { devices: true, groups: true };
  const nearbyOnly = { devices: false, groups: false };

  it("a plan with groups and saved devices shows them as they are", () => {
    const circles = entitledCircles(
      [mine, nearby],
      [group("studio")],
      everything
    );

    expect(circles.groups).toHaveLength(1);
    expect(peersFor("mine", circles.peers)).toStrictEqual([mine]);
  });

  it("without them there are no groups, and your own devices are nearby ones", () => {
    const circles = entitledCircles(
      [mine, nearby],
      [group("studio")],
      nearbyOnly
    );

    expect(circles.groups).toStrictEqual([]);
    expect(peersFor("mine", circles.peers)).toStrictEqual([]);
    expect(
      peersFor("others", circles.peers).map((entry) => entry.id)
    ).toStrictEqual(["laptop", "nearby"]);
  });

  it("picking Groups or Devices without the plan asks for its plans", () => {
    expect(filterFeature("groups", nearbyOnly)).toBe("groups");
    expect(filterFeature("mine", nearbyOnly)).toBe("devices");
    expect(filterFeature("others", nearbyOnly)).toBeNull();
    expect(filterFeature("groups", everything)).toBeNull();
    expect(filterFeature("mine", { devices: true, groups: false })).toBeNull();
  });
});
