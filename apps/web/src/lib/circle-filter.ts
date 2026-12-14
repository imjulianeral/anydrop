import type { DeviceGroup, Peer } from "#/lib/api.ts";

export type CircleFilter = "groups" | "mine" | "others";

export const circleFilters: readonly CircleFilter[] = [
  "groups",
  "mine",
  "others",
];

const fallbackOrder: readonly CircleFilter[] = ["mine", "others", "groups"];

const peerFilter = (peer: Pick<Peer, "relation">): CircleFilter =>
  peer.relation === "mine" ? "mine" : "others";

export const peersFor = (filter: CircleFilter, peers: Peer[]) =>
  filter === "groups"
    ? []
    : peers.filter((peer) => peerFilter(peer) === filter);

export const groupsFor = (filter: CircleFilter, groups: DeviceGroup[]) =>
  filter === "groups" ? groups : [];

export const defaultCircleFilter = ({
  peers,
  groups,
  selectedPeer,
  selectedGroup,
}: {
  peers: Peer[];
  groups: DeviceGroup[];
  selectedPeer: Pick<Peer, "id" | "relation"> | null;
  selectedGroup: DeviceGroup | null;
}): CircleFilter => {
  if (selectedGroup) {
    return "groups";
  }
  if (selectedPeer) {
    return peerFilter(selectedPeer);
  }
  return (
    fallbackOrder.find(
      (filter) =>
        peersFor(filter, peers).length + groupsFor(filter, groups).length > 0
    ) ?? "others"
  );
};

export const parseCircleFilter = (value: string) =>
  circleFilters.find((filter) => filter === value);

export function entitledCircles(
  peers: Peer[],
  groups: DeviceGroup[],
  plan: { devices: boolean; groups: boolean }
): { peers: Peer[]; groups: DeviceGroup[] } {
  return {
    groups: plan.groups ? groups : [],
    peers: plan.devices
      ? peers
      : peers.map((peer) =>
          peer.relation === "mine" ? { ...peer, relation: "nearby" } : peer
        ),
  };
}

export function filterFeature(
  filter: CircleFilter,
  plan: { devices: boolean; groups: boolean }
): "groups" | "devices" | null {
  if (filter === "groups" && !plan.groups) {
    return "groups";
  }
  return filter === "mine" && !plan.devices ? "devices" : null;
}
