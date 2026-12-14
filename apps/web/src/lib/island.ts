import type { ReactNode } from "react";

import type { Transfer } from "#/lib/api.ts";

export interface IslandSentNotice {
  transfer: Transfer;
  peerName: string;
}

export const ISLAND_SENT_EVENT = "phemera:island-sent";

export interface IslandNotice {
  title: string;
  description?: string;
  kind: "success" | "error";
}

export interface IslandActivity {
  id: string;
  priority: number;
  view: ReactNode | null;
  viewClassName?: string;
  compact?: ReactNode;
}

export const ISLAND_PRIORITY = {
  notice: 50,
  claim: 40,
  update: 35,
  share: 32,
  message: 30,
  transfer: 20,
  messageCompact: 10,
} as const;

export interface IslandState {
  notice: (IslandNotice & { id: number }) | null;
  activities: ReadonlyMap<string, IslandActivity>;
}

let state: IslandState = { notice: null, activities: new Map() };
let nextNoticeId = 0;
const listeners = new Set<() => void>();

const publish = (next: IslandState) => {
  state = next;
  for (const listener of listeners) {
    listener();
  }
};

export const subscribeIsland = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getIslandState = () => state;

export const setIslandActivity = (
  source: string,
  activity: IslandActivity | null
) => {
  const current = state.activities.get(source);
  if (current === activity || (!current && !activity)) {
    return;
  }
  const activities = new Map(state.activities);
  if (activity) {
    activities.set(source, activity);
  } else {
    activities.delete(source);
  }
  publish({ ...state, activities });
};

export const dismissIslandNotice = (id: number) => {
  if (state.notice?.id === id) {
    publish({ ...state, notice: null });
  }
};

export const island = {
  notice(notice: IslandNotice) {
    nextNoticeId += 1;
    publish({ ...state, notice: { ...notice, id: nextNoticeId } });
  },
  success(title: string, description?: string) {
    island.notice({ title, description, kind: "success" });
  },
  error(title: string, cause?: unknown) {
    let description: string | undefined;
    if (cause instanceof Error) {
      description = cause.message;
    } else if (cause !== undefined) {
      description = "Please try again.";
    }
    island.notice({ title, description, kind: "error" });
  },
  sent(notice: IslandSentNotice) {
    globalThis.dispatchEvent(
      new CustomEvent<IslandSentNotice>(ISLAND_SENT_EVENT, { detail: notice })
    );
  },
};
