import { Link } from "@tanstack/react-router";
import {
  Building2,
  Link as LinkIcon,
  MonitorSmartphone,
  UsersRound,
} from "lucide-react";
import { useTheme } from "next-themes";
import { Suspense, useEffect, useRef, useState } from "react";
import type { Dispatch, ReactNode, SetStateAction } from "react";

import { useAccountDevices } from "#/components/account-devices.tsx";
import { useAccountSession } from "#/components/account-session.tsx";
import { AppDock } from "#/components/app-dock.tsx";
import type { DockAction } from "#/components/app-dock.tsx";
import { useAppSession } from "#/components/app-session.tsx";
import { DevicesPanel } from "#/components/devices-panel.tsx";
import { EmptyState } from "#/components/empty-state.tsx";
import { FileComposer } from "#/components/file-composer.tsx";
import { GroupsPanel } from "#/components/groups-panel.tsx";
import { BloomMenu } from "#/components/motion/bloom-menu.tsx";
import { Button } from "#/components/motion/button/base.tsx";
import { Loader } from "#/components/motion/loader.tsx";
import { MorphingModal } from "#/components/motion/morphing-modal.tsx";
import {
  MorphPopover,
  MorphPopoverContent,
  MorphPopoverTrigger,
} from "#/components/motion/popover-morph.tsx";
import { ShaderBackground } from "#/components/motion/shader-background.tsx";
import { PeerCarousel } from "#/components/peer-carousel.tsx";
import { PhemeraLogo } from "#/components/phemera-logo.tsx";
import { PlanGate } from "#/components/plan-gate.tsx";
import { PlanShowcase } from "#/components/plan-showcase.tsx";
import { PulseDot } from "#/components/pulse-dot.tsx";
import {
  ArrowLeft,
  LayoutDashboard,
  Monitor,
  Radio,
  X,
} from "#/components/rune-icons.tsx";
import { SaveDeviceForLinks } from "#/components/save-device-for-links.tsx";
import { SelfCard } from "#/components/self-card.tsx";
import { SendOptions } from "#/components/send-options.tsx";
import {
  SharedPayloadIsland,
  useSharedPayload,
} from "#/components/shared-payload.tsx";
import { TextComposer } from "#/components/text-composer.tsx";
import { TransferHistory } from "#/components/transfer-history.tsx";
import type { DeviceGroup, Peer, ShortLink, Transfer } from "#/lib/api.ts";
import { attempt } from "#/lib/attempt.ts";
import type { AccountSession, PlanId } from "#/lib/auth.ts";
import { planHasTeams } from "#/lib/billing.ts";
import {
  defaultCircleFilter,
  entitledCircles,
  filterFeature,
  groupsFor,
  peersFor,
} from "#/lib/circle-filter.ts";
import type { CircleFilter } from "#/lib/circle-filter.ts";
import { useBackdropPixels } from "#/lib/hooks/use-backdrop-pixels.ts";
import { island } from "#/lib/island.ts";
import { linkLabel } from "#/lib/link-label.ts";
import { FEATURE_COPY, planAllows, planIncludes } from "#/lib/plan-gates.ts";
import type { GatedFeature } from "#/lib/plan-gates.ts";
import { preloadable, whenIdle } from "#/lib/preloadable.ts";
import { SHARE_BACKGROUND_SHADER } from "#/lib/share-shaders.ts";
import { clearSharedPayload } from "#/lib/share-target.ts";
import { useGroups } from "#/lib/use-groups.ts";
import { usePeerTransfers } from "#/lib/use-peer-transfers.ts";
import { useSendTransfers } from "#/lib/use-send-transfers.ts";
import type { FileSendProgress } from "#/lib/use-send-transfers.ts";
import { cn } from "#/lib/utils.ts";

const CreateLinkPanel = preloadable(() =>
  import("#/components/create-link-panel.tsx").then(
    (module) => module.CreateLinkPanel
  )
);
const DashboardPanel = preloadable(() =>
  import("#/components/dashboard/dashboard-panel.tsx").then(
    (module) => module.DashboardPanel
  )
);
const GroupManageModal = preloadable(() =>
  import("#/components/group-manage-modal.tsx").then(
    (module) => module.GroupManageModal
  )
);
const LinkDetails = preloadable(() =>
  import("#/components/link-details.tsx").then((module) => module.LinkDetails)
);
const LinkHistoryPanel = preloadable(() =>
  import("#/components/link-history-panel.tsx").then(
    (module) => module.LinkHistoryPanel
  )
);
const LinkPageEditor = preloadable(() =>
  import("#/components/link-page-editor.tsx").then(
    (module) => module.LinkPageEditor
  )
);
const TeamPanel = preloadable(() =>
  import("#/components/team-panel.tsx").then((module) => module.TeamPanel)
);
const LAZY_PANELS = [
  CreateLinkPanel,
  GroupManageModal,
  DashboardPanel,
  LinkHistoryPanel,
  LinkDetails,
  LinkPageEditor,
  TeamPanel,
];

function usePreloadPanels() {
  useEffect(
    () =>
      whenIdle(() => {
        for (const panel of LAZY_PANELS) {
          void panel.preload();
        }
      }),
    []
  );
}

interface ShareAppProps {
  peerId?: string;
  peerName?: string;
  messageId?: string;
  initialPanel?: "dashboard" | "devices" | "team";
  onSelectPeer: (peer: Peer) => void;
}

type SharePanel =
  | "dashboard"
  | "groups"
  | "devices"
  | "team"
  | "link"
  | "history"
  | "link-stats"
  | "link-page";

type StatsOrigin = "history" | "dashboard";

const panelLabels: Record<SharePanel, string> = {
  dashboard: "Dashboard",
  groups: "Your groups",
  devices: "Your devices",
  team: "Team",
  link: "Create a link",
  history: "Link history",
  "link-stats": "Link activity",
  "link-page": "Link page",
};

const panelClassNames: Record<SharePanel, string> = {
  dashboard: "max-h-full max-w-6xl overflow-y-auto overscroll-contain",
  groups: "max-h-full max-w-md",
  devices: "max-h-full max-w-md overscroll-contain",
  team: "max-h-full max-w-md overscroll-contain",
  link: "max-h-full max-w-sm overflow-y-auto overscroll-contain",
  history: "max-h-full max-w-md",
  "link-stats": "max-h-full max-w-lg overflow-y-auto overscroll-contain",
  "link-page": "max-h-full max-w-md overflow-y-auto overscroll-contain",
};

const panelFeatures: Record<SharePanel, GatedFeature | null> = {
  dashboard: "dashboard",
  devices: "devices",
  groups: "groups",
  history: null,
  link: "link",
  "link-page": "customization",
  "link-stats": "link",
  team: null,
};

const LOCKED_PANEL_CLASS = "max-h-full max-w-sm";

export function ShareApp({
  peerId,
  peerName,
  messageId,
  initialPanel,
  onSelectPeer,
}: ShareAppProps) {
  const { token, self, peers, connected } = useAppSession();
  const hasTeam = useHasTeam();
  usePreloadPanels();
  const {
    session: account,
    unavailable: accountUnavailable,
    openAccountMenu,
  } = useAccountSession();
  const { devices: savedDevices, remove: removeSavedDevice } =
    useAccountDevices();
  const viewerPlan = viewerPlanOf(account, accountUnavailable);
  const signedOut = viewerPlan === null;
  const planView = {
    devices: planAllows(viewerPlan, "devices"),
    groups: planAllows(viewerPlan, "groups"),
  };
  const [savingPeerId, setSavingPeerId] = useState<string | null>(null);
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";
  const [composeText, setComposeText] = useState(false);
  const [pendingFiles, setPendingFiles] = useState<File[]>([]);
  const [fileComposerOpen, setFileComposerOpen] = useState(false);
  const [showShared, setShowShared] = useState(false);
  const [sendOptionsOpen, setSendOptionsOpen] = useState(false);
  const [creatingGroup, setCreatingGroup] = useState(false);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [manageGroupId, setManageGroupId] = useState<string | null>(null);
  const [activePanel, setActivePanel] = useState<SharePanel | null>(
    initialPanel ?? null
  );
  const [managedFeature, setManagedFeature] = useState<GatedFeature | null>(
    null
  );
  const [statsLink, setStatsLink] = useState<ShortLink | null>(null);
  const [statsOrigin, setStatsOrigin] = useState<StatsOrigin>("history");
  const [linkBusy, setLinkBusy] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);
  const panelTrigger = useRef<HTMLElement | null>(null);
  const {
    groups,
    loading: groupsLoading,
    error: groupsError,
    refresh: refreshGroups,
  } = useGroups();
  const circles = entitledCircles(peers, groups, planView);
  const selected = findSelectedPeer(circles.peers, peerId, peerName);
  const activeGroup = circles.groups.find(
    (group) => group.id === activeGroupId
  );
  const managedGroup = groups.find((group) => group.id === manageGroupId);
  const { filter, setFilter, visiblePeers, visibleGroups, empty } =
    useCircleFilter(circles.peers, circles.groups, selected, activeGroup);
  const pricedFeature = filterFeature(filter, planView);
  const {
    online,
    peerHistoryId,
    groupId,
    targetId,
    targetName,
    recipients,
    showHistory,
    showCarouselHint,
  } = shareSelection({
    selected,
    activeGroup,
    selfId: self.id,
    messageId,
    showShared,
    sendOptionsOpen,
    peers,
    circleCount: visiblePeers.length + visibleGroups.length,
  });
  const { transfers, loading, appendTransfer } = usePeerTransfers(
    peerHistoryId,
    groupId
  );
  const { sending, progress, fileProgress, sendText, sendFiles, cancel } =
    useSendTransfers({
      token,
      recipients,
      groupId,
      onTransfer: appendTransfer,
    });
  const shared = useSharedPayload(targetId);

  const chooseAction = (kind: "text" | "file") => {
    if (kind === "text") {
      setComposeText(true);
    } else {
      setPendingFiles([]);
      setFileComposerOpen(true);
    }
  };

  const openPanel = (panel: SharePanel) => {
    if (linkBusy) {
      return;
    }
    panelTrigger.current =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    setManagedFeature(null);
    setActivePanel(panel);
  };

  const closePanel = () => {
    if (!linkBusy) {
      setActivePanel(null);
      setSavingPeerId(null);
      setManagedFeature(null);
    }
  };

  const savePeer = (peer: Peer) => {
    setSavingPeerId(account?.user ? peer.id : null);
    openPanel("devices");
  };

  const removePeer = (peer: Peer) => {
    if (!account?.user) {
      openAccountMenu("signin");
      return;
    }
    void attempt(
      async () => {
        await removeSavedDevice(peer.id);
        island.notice({
          title: "Device removed",
          description: `${peer.display_name} is no longer saved to your account.`,
          kind: "success",
        });
      },
      {
        onError: (caught) =>
          island.error("Could not remove the device", caught),
      }
    );
  };

  const openGroupManager = (id: string | null) => {
    if (id === null && !planIncludes(viewerPlan, "groups")) {
      setManagedFeature(null);
      setActivePanel("groups");
      return;
    }
    panelTrigger.current = null;
    setActivePanel(null);
    setCreatingGroup(id === null);
    setManageGroupId(id);
  };

  useEffect(() => {
    if (!activePanel) {
      return;
    }
    panelRef.current?.focus();
  }, [activePanel]);

  useEffect(() => {
    if (!activePanel) {
      return;
    }
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.target instanceof Element &&
        event.target.closest(
          '[data-slot="dialog-content"], [data-slot="gooey-color-picker"][data-open="true"]'
        )
      ) {
        return;
      }
      if (event.key === "Escape" && !linkBusy && !event.defaultPrevented) {
        event.preventDefault();
        setActivePanel(null);
        return;
      }
      if (event.key !== "Tab") {
        return;
      }
      const focusable = [
        ...(panelRef.current?.querySelectorAll<HTMLElement>(
          'button:not([disabled]), a[href], input:not([disabled]):not([tabindex="-1"]), textarea:not([disabled]), select:not([disabled]), [tabindex]:not([tabindex="-1"])'
        ) ?? []),
      ].filter((element) => element.getClientRects().length > 0);
      if (focusable.length === 0) {
        event.preventDefault();
        return;
      }
      const [first] = focusable;
      const last = focusable.at(-1);
      if (
        event.shiftKey &&
        (document.activeElement === first ||
          document.activeElement === panelRef.current)
      ) {
        event.preventDefault();
        last?.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first?.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [activePanel, linkBusy]);

  useEffect(() => {
    if (activePanel) {
      return;
    }
    panelTrigger.current?.focus({ preventScroll: true });
    panelTrigger.current = null;
  }, [activePanel]);

  const lockedFeature = lockedPanelFeature(
    activePanel,
    viewerPlan,
    managedFeature
  );
  const existing = existingBehindLock(lockedFeature, signedOut, {
    devices: savedDevices.length,
    groups: groups.length,
  });

  const dockActions: DockAction[] = shareDockActions(
    activePanel,
    statsOrigin,
    hasTeam
  ).map(({ panel, ...action }) => ({
    ...action,
    onClick: () => {
      setSavingPeerId(null);
      openPanel(panel);
    },
  }));

  return (
    <>
      <div
        className="bg-background relative isolate flex h-full min-h-0 flex-col overflow-hidden pb-(--app-dock-space)"
        onDragOver={(event) => {
          if (targetId) {
            event.preventDefault();
          }
        }}
        onDrop={(event) => {
          if (event.defaultPrevented) {
            return;
          }
          event.preventDefault();
          if (targetId && !sending) {
            setPendingFiles([...event.dataTransfer.files]);
            setFileComposerOpen(true);
          }
        }}
      >
        <ShareBackdrop light={isLight} />
        <header className="pointer-events-none absolute inset-x-0 top-0 z-30 grid grid-cols-[1fr_auto] items-center gap-x-4 gap-y-3 px-5 py-5 sm:grid-cols-[1fr_auto_1fr] sm:px-9 sm:py-7">
          <PhemeraLogo className="col-start-1 row-start-1 h-5 w-auto justify-self-start sm:h-6" />
          <div className="col-span-2 row-start-2 justify-self-center sm:col-span-1 sm:col-start-2 sm:row-start-1">
            <CircleSwitch
              filter={filter}
              organization={hasTeam}
              onFilterChange={setFilter}
            />
          </div>
          <div className="col-start-2 row-start-1 justify-self-end sm:col-start-3">
            <DeviceBadge self={self} connected={connected} />
          </div>
        </header>
        <main className="flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-5 pt-24 sm:px-9 sm:pt-16">
          <div className="flex min-h-64 flex-1 flex-col items-center justify-center gap-9 py-8 sm:gap-12">
            <div className="flex flex-col items-center gap-3 text-center">
              <h1 className="text-3xl font-medium tracking-tight sm:text-5xl">
                Your sharing space
              </h1>
              <output
                aria-live="polite"
                className="text-muted-foreground text-sm leading-relaxed"
              >
                {availabilityLabel(connected, peers.length)}
              </output>
            </div>
            <PlanShowcase
              feature={pricedFeature}
              signedIn={!signedOut}
              onSignIn={() => openAccountMenu("signin")}
            />
            <Show when={pricedFeature === null}>
              {empty ? (
                <CircleEmptyState
                  filter={filter}
                  organization={hasTeam}
                  onCreateGroup={() =>
                    planIncludes(viewerPlan, "groups")
                      ? openGroupManager(null)
                      : openPanel("groups")
                  }
                  onSignIn={() => openAccountMenu("signin")}
                />
              ) : (
                <PeerCarousel
                  key={filter}
                  peers={visiblePeers}
                  groups={visibleGroups}
                  selectedId={peerHistoryId}
                  selectedGroupId={groupId ?? null}
                  disabled={sending}
                  onSelect={(peer) => {
                    setActiveGroupId(null);
                    onSelectPeer(peer);
                  }}
                  onSend={() => {
                    setShowShared(false);
                    setSendOptionsOpen(true);
                  }}
                  onShowItems={() => setShowShared(true)}
                  onSavePeer={savePeer}
                  onRemovePeer={removePeer}
                  onSendGroup={(group) => {
                    setActiveGroupId(group.id);
                    setShowShared(false);
                    if (
                      !group.members.some((member) => member.id !== self.id)
                    ) {
                      island.error("Add another participant before sending");
                      return;
                    }
                    setSendOptionsOpen(true);
                  }}
                  onShowGroupItems={(group) => {
                    setActiveGroupId(group.id);
                    setShowShared(true);
                    setSendOptionsOpen(false);
                  }}
                  onManageGroup={(group) => setManageGroupId(group.id)}
                />
              )}
            </Show>
          </div>
          {showHistory || sending || showCarouselHint ? (
            <div className="relative mx-auto flex w-full max-w-sm shrink-0 flex-col gap-4 pt-4 pb-6 sm:pb-8">
              {showHistory && targetId ? (
                <SelectionHistory
                  targetId={targetId}
                  targetName={targetName ?? "Device"}
                  group={activeGroup}
                  online={online}
                  messageId={messageId}
                  loading={loading}
                  transfers={transfers}
                  selfId={self.id}
                  onClearGroup={() => setActiveGroupId(null)}
                />
              ) : null}
              {showCarouselHint ? (
                <p className="text-muted-foreground text-center text-xs">
                  Drag the space between circles, scroll, or use the arrow keys.
                </p>
              ) : null}
              {sending ? (
                <SendingProgress
                  progress={progress}
                  fileProgress={fileProgress}
                />
              ) : null}
            </div>
          ) : null}
        </main>
        <SendOptions
          open={sendOptionsOpen && Boolean(targetId)}
          onClose={() => setSendOptionsOpen(false)}
          onChoose={chooseAction}
        />
        <Suspense fallback={null}>
          <GroupManageModal
            group={managedGroup ?? null}
            creating={creatingGroup}
            peers={peers}
            selfId={self.id}
            token={token}
            refresh={refreshGroups}
            onClose={() => {
              setCreatingGroup(false);
              setManageGroupId(null);
            }}
            onCreated={(group) => {
              setCreatingGroup(false);
              setManageGroupId(group.id);
            }}
            onRemoved={() => {
              if (activeGroupId === manageGroupId) {
                setActiveGroupId(null);
              }
              setManageGroupId(null);
            }}
          />
        </Suspense>
        <ShareComposers
          targetId={targetId}
          targetName={targetName}
          shared={shared}
          pendingFiles={pendingFiles}
          fileComposerOpen={fileComposerOpen}
          composeText={composeText}
          sending={sending}
          progress={progress}
          fileProgress={fileProgress}
          onCancel={cancel}
          onSendFiles={sendFiles}
          onSendText={sendText}
          onComposeTextChange={setComposeText}
          onFileComposerClose={() => {
            setFileComposerOpen(false);
            setPendingFiles([]);
          }}
        />
      </div>
      <SharedPayloadIsland waiting={shared.waiting} />
      <AppDock actions={dockActions} />
      <MorphingModal
        viewId={activePanel}
        onClose={closePanel}
        placement="bottom"
        className={modalClassName(activePanel, lockedFeature)}
      >
        {activePanel ? (
          // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Swallows file drops so they don't reach the page's drop zone.
          <div
            ref={panelRef}
            // oxlint-disable-next-line jsx-a11y/prefer-tag-over-role -- A native <dialog> stays hidden unless opened imperatively; MorphingModal drives this panel.
            role="dialog"
            aria-modal="true"
            aria-label={
              lockedFeature
                ? `${FEATURE_COPY[lockedFeature].name}: plan needed`
                : panelLabels[activePanel]
            }
            tabIndex={-1}
            className="outline-none"
            onDragOver={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
            onDrop={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
          >
            {lockedFeature ? (
              <PlanGate
                feature={lockedFeature}
                signedIn={!signedOut}
                onClose={
                  activePanel === "link-page" && !signedOut
                    ? () => setActivePanel("link")
                    : closePanel
                }
                existing={
                  existing
                    ? {
                        label: existing,
                        onOpen: () =>
                          lockedFeature === "link"
                            ? setActivePanel("history")
                            : setManagedFeature(lockedFeature),
                      }
                    : null
                }
                onSignIn={() => {
                  closePanel();
                  openAccountMenu("signin");
                }}
              />
            ) : (
              <SharePanelBody
                panel={activePanel}
                groups={groups}
                groupsLoading={groupsLoading}
                groupsError={groupsError}
                sending={sending}
                statsLink={statsLink}
                statsOrigin={statsOrigin}
                savingPeerId={savingPeerId}
                token={token}
                onOpenGroupManager={openGroupManager}
                onStatsLink={setStatsLink}
                onStatsOrigin={setStatsOrigin}
                onLinkBusyChange={setLinkBusy}
                onPanelChange={setActivePanel}
                onClose={closePanel}
              />
            )}
          </div>
        ) : null}
      </MorphingModal>
    </>
  );
}

function Show({ when, children }: { when: boolean; children: ReactNode }) {
  return when ? children : null;
}

function viewerPlanOf(
  account: AccountSession | null,
  unavailable: boolean
): PlanId | null | undefined {
  if (account) {
    return account.user?.effective_plan ?? null;
  }
  return unavailable ? null : undefined;
}

function lockedPanelFeature(
  panel: SharePanel | null,
  plan: PlanId | null | undefined,
  managed: GatedFeature | null
): GatedFeature | null {
  const feature = panel ? panelFeatures[panel] : null;
  const open =
    !feature ||
    feature === managed ||
    plan === undefined ||
    planIncludes(plan, feature);
  return open ? null : feature;
}

function existingBehindLock(
  feature: GatedFeature | null,
  signedOut: boolean,
  counts: { devices: number; groups: number }
): string | null {
  if (signedOut) {
    return null;
  }
  if (feature === "link") {
    return "Links you already made";
  }
  if (feature === "groups" && counts.groups > 0) {
    return "Groups you’re already in";
  }
  if (feature === "devices" && counts.devices > 0) {
    return "Devices you already saved";
  }
  return null;
}

function modalClassName(
  panel: SharePanel | null,
  lockedFeature: GatedFeature | null
) {
  if (!panel) {
    return;
  }
  return lockedFeature ? LOCKED_PANEL_CLASS : panelClassNames[panel];
}

function useHasTeam() {
  const { session } = useAccountSession();
  const user = session?.user;
  return Boolean(user?.team || planHasTeams(user?.plan));
}

function shareDockActions(
  activePanel: SharePanel | null,
  statsOrigin: StatsOrigin,
  hasTeam: boolean
) {
  const current =
    activePanel === "link-stats" && statsOrigin === "dashboard"
      ? "dashboard"
      : activePanel;
  const action = (
    panel: SharePanel,
    label: string,
    icon: DockAction["icon"]
  ) => ({
    id: panel,
    panel,
    label,
    icon,
    active: panel === "link" ? isLinkPanel(current) : current === panel,
  });
  return [
    action("groups", "Groups", UsersRound),
    action("devices", "Your devices", MonitorSmartphone),
    ...(hasTeam ? [action("team", "Team", Building2)] : []),
    action("link", "Create a link", LinkIcon),
    action("dashboard", "Dashboard", LayoutDashboard),
  ];
}

const LINK_PANELS = new Set<SharePanel | null>([
  "link",
  "history",
  "link-stats",
  "link-page",
]);

function isLinkPanel(panel: SharePanel | null) {
  return LINK_PANELS.has(panel);
}

function useCircleFilter(
  peers: Peer[],
  groups: DeviceGroup[],
  selected: Pick<Peer, "id" | "relation"> | null,
  activeGroup: DeviceGroup | undefined
) {
  const [picked, setPicked] = useState<CircleFilter | null>(null);
  const filter =
    picked ??
    defaultCircleFilter({
      peers,
      groups,
      selectedPeer: selected,
      selectedGroup: activeGroup ?? null,
    });
  const visiblePeers = peersFor(filter, peers);
  const visibleGroups = groupsFor(filter, groups);
  return {
    filter,
    setFilter: setPicked,
    visiblePeers,
    visibleGroups,
    empty: visiblePeers.length + visibleGroups.length === 0,
  };
}

function CircleSwitch({
  filter,
  organization,
  onFilterChange,
}: {
  filter: CircleFilter;
  organization: boolean;
  onFilterChange: (filter: CircleFilter) => void;
}) {
  return (
    <BloomMenu
      className="pointer-events-auto"
      anchor="top"
      title="Show"
      value={filter}
      onSelect={onFilterChange}
      items={[
        { value: "groups", label: "Groups", icon: UsersRound },
        { value: "mine", label: "Devices", icon: MonitorSmartphone },
        organization
          ? { value: "others", label: "Organization", icon: Building2 }
          : { value: "others", label: "Local", icon: Radio },
      ]}
    />
  );
}

function CircleEmptyState({
  filter,
  organization,
  onCreateGroup,
  onSignIn,
}: {
  filter: CircleFilter;
  organization: boolean;
  onCreateGroup: () => void;
  onSignIn: () => void;
}) {
  const { session } = useAccountSession();
  const className =
    "bg-background/65 max-w-sm rounded-3xl p-6 backdrop-blur-md";
  if (filter === "groups") {
    return (
      <EmptyState
        className={className}
        icon={<UsersRound />}
        title="No groups yet"
        description="Make a group to send to several devices at once."
        action={
          <Button size="sm" onClick={onCreateGroup}>
            Create a group
          </Button>
        }
      />
    );
  }
  if (filter === "mine") {
    return session?.user ? (
      <EmptyState
        className={className}
        icon={<MonitorSmartphone />}
        title="None of your devices are online"
        description="Devices saved to your account show up here while they’re open."
      />
    ) : (
      <EmptyState
        className={className}
        icon={<MonitorSmartphone />}
        title="Reach your own devices"
        description="Sign in and save your phone, laptop and tablet to reach them from anywhere."
        action={
          <Button size="sm" onClick={onSignIn}>
            Sign in
          </Button>
        }
      />
    );
  }
  return (
    <EmptyState
      className={className}
      icon={<Radio />}
      title="Waiting for another device"
      description={
        organization
          ? "Devices on the same network and your organization’s devices appear here."
          : "Devices on the same network appear here."
      }
    />
  );
}

function availabilityLabel(connected: boolean, count: number) {
  if (!connected) {
    return "Reconnecting…";
  }
  return `${count} ${count === 1 ? "device" : "devices"} available`;
}

function shareSelection({
  selected,
  activeGroup,
  selfId,
  messageId,
  showShared,
  sendOptionsOpen,
  peers,
  circleCount,
}: {
  selected: ReturnType<typeof findSelectedPeer>;
  activeGroup: DeviceGroup | undefined;
  selfId: string;
  messageId: string | undefined;
  showShared: boolean;
  sendOptionsOpen: boolean;
  peers: Peer[];
  circleCount: number;
}) {
  const selectedId = selected?.id ?? null;
  const targetId = activeGroup?.id ?? selectedId;
  const deepLinked = Boolean(!activeGroup && messageId);
  let recipients: Pick<Peer, "id" | "display_name" | "public_key">[] = selected
    ? [selected]
    : [];
  if (activeGroup) {
    recipients = activeGroup.members.filter((member) => member.id !== selfId);
  }
  return {
    online: Boolean(
      activeGroup || peers.some((peer) => peer.id === selectedId)
    ),
    peerHistoryId: activeGroup ? null : selectedId,
    groupId: activeGroup?.id,
    targetId,
    targetName: activeGroup?.name ?? selected?.display_name,
    recipients,
    showHistory:
      Boolean(targetId) && !sendOptionsOpen && (showShared || deepLinked),
    showCarouselHint: !sendOptionsOpen && !targetId && circleCount > 1,
  };
}

function ShareBackdrop({ light }: { light: boolean }) {
  const maxPixelCount = useBackdropPixels();

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 -z-10"
    >
      <ShaderBackground
        className="absolute inset-0"
        colorBack={light ? "#ffffff" : "#0a0a0a"}
        colorFront={light ? "#0a0a0a" : "#ffffff"}
        colorMid="#47a6ff"
        maxPixelCount={maxPixelCount}
        speed={0.4}
        variant={SHARE_BACKGROUND_SHADER}
      />
      <div className="from-background/90 via-background/20 to-background/85 absolute inset-0 bg-linear-to-b" />
    </div>
  );
}

function DeviceBadge({ self, connected }: { self: Peer; connected: boolean }) {
  return (
    <MorphPopover className="pointer-events-auto">
      <MorphPopoverTrigger>
        <Button
          variant="secondary"
          size="sm"
          aria-label={`This device: ${self.display_name}, ${connected ? "connected" : "disconnected"}. Show device details`}
        >
          <PulseDot
            pulse={connected}
            className={cn(
              "[--sonar-scale:3.5]",
              connected ? "text-success" : "text-destructive"
            )}
          />
          <span className="max-w-32 truncate">{self.display_name}</span>
          <Monitor className="size-4" />
        </Button>
      </MorphPopoverTrigger>
      <MorphPopoverContent
        side="bottom"
        align="end"
        className="max-h-[70dvh] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto"
      >
        <SelfCard connected={connected} device={self} />
      </MorphPopoverContent>
    </MorphPopover>
  );
}

function SelectionHistory({
  targetId,
  targetName,
  group,
  online,
  messageId,
  loading,
  transfers,
  selfId,
  onClearGroup,
}: {
  targetId: string;
  targetName: string;
  group: DeviceGroup | undefined;
  online: boolean;
  messageId: string | undefined;
  loading: boolean;
  transfers: Transfer[];
  selfId: string;
  onClearGroup: () => void;
}) {
  const historyKey = group
    ? `group-${targetId}-`
    : `peer-${targetId}-${messageId ?? ""}`;
  return (
    <>
      <div className="flex items-center justify-between gap-3 text-xs">
        <span className="truncate">
          {targetName}
          {online ? "" : " · Offline"}
        </span>
        {group ? (
          <button
            type="button"
            aria-label="Clear selected group"
            className="bg-background/70 flex size-8 shrink-0 items-center justify-center rounded-full"
            onClick={onClearGroup}
          >
            <X className="size-4" />
          </button>
        ) : (
          <Link
            to="/"
            search={(previous) => ({
              ...previous,
              peer: undefined,
              peerName: undefined,
              message: undefined,
            })}
            aria-label="Clear selected device"
            className="bg-background/70 flex size-8 shrink-0 items-center justify-center rounded-full"
          >
            <X className="size-4" />
          </Link>
        )}
      </div>
      <TransferHistory
        key={historyKey}
        visible
        loading={loading}
        transfers={transfers}
        selfId={selfId}
        peerName={targetName}
        messageId={group ? undefined : messageId}
        participants={group?.members}
      />
    </>
  );
}

function SharePanelBody({
  panel,
  groups,
  groupsLoading,
  groupsError,
  sending,
  statsLink,
  statsOrigin,
  savingPeerId,
  token,
  onOpenGroupManager,
  onStatsLink,
  onStatsOrigin,
  onLinkBusyChange,
  onPanelChange,
  onClose,
}: {
  panel: SharePanel;
  groups: DeviceGroup[];
  groupsLoading: boolean;
  groupsError: string | null;
  sending: boolean;
  statsLink: ShortLink | null;
  statsOrigin: StatsOrigin;
  savingPeerId: string | null;
  token: string;
  onOpenGroupManager: (id: string | null) => void;
  onStatsLink: Dispatch<SetStateAction<ShortLink | null>>;
  onStatsOrigin: (origin: StatsOrigin) => void;
  onLinkBusyChange: (busy: boolean) => void;
  onPanelChange: (panel: SharePanel) => void;
  onClose: () => void;
}) {
  const { session } = useAccountSession();
  const customizeLocked = !planIncludes(
    session?.user?.effective_plan,
    "customization"
  );
  const openStats = (link: ShortLink, origin: StatsOrigin) => {
    onStatsLink(link);
    onStatsOrigin(origin);
    onPanelChange("link-stats");
  };
  return (
    <Suspense fallback={<Loader label="Loading" variant="dots" />}>
      {panel === "dashboard" ? (
        <DashboardPanel
          onOpenLink={(link) => openStats(link, "dashboard")}
          onOpenPanel={onPanelChange}
        />
      ) : null}
      {panel === "groups" ? (
        <GroupsPanel
          groups={groups}
          loading={groupsLoading}
          error={groupsError}
          disabled={sending}
          onCreate={() => onOpenGroupManager(null)}
          onOpenGroup={onOpenGroupManager}
        />
      ) : null}
      {panel === "devices" ? (
        <DevicesPanel savingPeerId={savingPeerId} />
      ) : null}
      {panel === "team" ? <TeamPanel /> : null}
      {panel === "link" ? (
        <SaveDeviceForLinks>
          <CreateLinkPanel
            onBusyChange={onLinkBusyChange}
            onClose={onClose}
            onViewHistory={() => onPanelChange("history")}
            onCustomizePage={() => onPanelChange("link-page")}
            customizeLocked={customizeLocked}
          />
        </SaveDeviceForLinks>
      ) : null}
      {panel === "link-page" ? (
        <LinkPageEditor onBack={() => onPanelChange("link")} />
      ) : null}
      {panel === "history" ? (
        <LinkHistoryPanel
          onBack={() => onPanelChange("link")}
          onDeleted={(code) => {
            onStatsLink((current) => (current?.code === code ? null : current));
          }}
          onStats={(link) => openStats(link, "history")}
        />
      ) : null}
      {panel === "link-stats" && statsLink ? (
        <div className="flex flex-col gap-5">
          <button
            type="button"
            className="text-muted-foreground hover:text-foreground inline-flex w-fit cursor-pointer items-center gap-2 text-sm focus-visible:outline-2"
            onClick={() => onPanelChange(statsOrigin)}
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            {panelLabels[statsOrigin]}
          </button>
          <LinkDetails
            embedded
            label={linkLabel(statsLink)}
            link={statsLink}
            token={token}
          />
        </div>
      ) : null}
    </Suspense>
  );
}

function findSelectedPeer(peers: Peer[], peerId?: string, peerName?: string) {
  if (!peerId) {
    return null;
  }
  return (
    peers.find((peer) => peer.id === peerId) ?? {
      id: peerId,
      display_name: peerName ?? "Device",
      public_key: null,
    }
  );
}

function SendingProgress({
  progress,
  fileProgress,
}: {
  progress: number | null;
  fileProgress: ReadonlyMap<File, FileSendProgress>;
}) {
  const statuses = [...fileProgress.values()];
  const sent = statuses.filter((file) => file.status === "sent").length;
  const label =
    statuses.length > 1
      ? `Sent ${sent} of ${statuses.length} files`
      : "Sending file";
  return (
    <output
      aria-live="polite"
      className="bg-background/90 flex flex-col gap-2 rounded-2xl p-4"
    >
      <span className="text-xs">
        {progress === null
          ? "Sending…"
          : `${label} · ${Math.round(progress * 100)}%`}
      </span>
      {progress === null ? null : (
        <progress
          className="share-upload-progress h-1 w-full"
          aria-label="File upload"
          value={progress}
          max={1}
        />
      )}
    </output>
  );
}

type SendTransfers = ReturnType<typeof useSendTransfers>;

function ShareComposers({
  targetId,
  targetName,
  shared,
  pendingFiles,
  fileComposerOpen,
  composeText,
  sending,
  progress,
  fileProgress,
  onCancel,
  onSendFiles,
  onSendText,
  onComposeTextChange,
  onFileComposerClose,
}: {
  targetId: string | null | undefined;
  targetName: string | null | undefined;
  shared: ReturnType<typeof useSharedPayload>;
  pendingFiles: File[];
  fileComposerOpen: boolean;
  composeText: boolean;
  sending: boolean;
  progress: SendTransfers["progress"];
  fileProgress: SendTransfers["fileProgress"];
  onCancel: () => void;
  onSendFiles: SendTransfers["sendFiles"];
  onSendText: SendTransfers["sendText"];
  onComposeTextChange: (open: boolean) => void;
  onFileComposerClose: () => void;
}) {
  const sharedFiles = shared.files;
  const sharedText = shared.text;
  return (
    <>
      {fileComposerOpen || sharedFiles ? (
        <FileComposer
          key={`files-${targetId}`}
          files={sharedFiles ?? pendingFiles}
          sending={sending}
          onCancel={onCancel}
          progress={progress}
          fileProgress={fileProgress}
          onClose={() => {
            clearSharedPayload();
            onFileComposerClose();
          }}
          onSend={onSendFiles}
        />
      ) : null}
      {targetId ? (
        <TextComposer
          key={`text-${targetId}-${sharedText === null ? "own" : "shared"}`}
          initialText={sharedText ?? undefined}
          open={composeText || sharedText !== null}
          onOpenChange={(open) => {
            if (!open) {
              clearSharedPayload();
            }
            onComposeTextChange(open);
          }}
          peerName={targetName ?? "Device"}
          sending={sending}
          onSend={onSendText}
        />
      ) : null}
    </>
  );
}
