import { useSyncExternalStore } from "react";

import { useIslandActivity } from "#/components/island-host.tsx";
import { Button } from "#/components/motion/button/base.tsx";
import { DynamicIslandIcon } from "#/components/motion/dynamic-island.tsx";
import { Send } from "#/components/rune-icons.tsx";
import { ISLAND_PRIORITY } from "#/lib/island.ts";
import {
  clearSharedPayload,
  getSharedPayload,
  subscribeSharedPayload,
} from "#/lib/share-target.ts";
import type { SharedPayload } from "#/lib/share-target.ts";

export function useSharedPayload(targetId: string | null | undefined) {
  const shared = useSyncExternalStore(
    subscribeSharedPayload,
    getSharedPayload,
    getSharedPayload
  );
  const ready = shared !== null && Boolean(targetId);
  const hasFiles = shared !== null && shared.files.length > 0;
  return {
    files: ready && hasFiles ? shared.files : null,
    text: ready && !hasFiles ? shared.text : null,
    waiting: ready ? null : shared,
  };
}

const describe = ({ files, text }: SharedPayload) => {
  if (files.length === 0) {
    return text.length > 80 ? `“${text.slice(0, 80)}…”` : `“${text}”`;
  }
  const [first] = files;
  return files.length === 1
    ? first.name
    : `${first.name} and ${files.length - 1} more`;
};

export function SharedPayloadIsland({
  waiting,
}: {
  waiting: SharedPayload | null;
}) {
  useIslandActivity(
    "shared-payload",
    waiting
      ? {
          id: "shared-payload",
          priority: ISLAND_PRIORITY.share,
          viewClassName:
            "w-[min(24rem,calc(100vw-1.5rem))] flex-col items-stretch gap-3",
          view: <WaitingView waiting={waiting} />,
        }
      : null
  );
  return null;
}

function WaitingView({ waiting }: { waiting: SharedPayload }) {
  return (
    <>
      <div className="flex w-full items-start gap-3">
        <DynamicIslandIcon tone="violet">
          <Send aria-hidden="true" />
        </DynamicIslandIcon>
        <div className="flex min-h-10 min-w-0 flex-1 flex-col justify-center gap-0.5 py-0.5 pr-2">
          <p className="text-sm leading-5 font-medium">
            Choose where to send it
          </p>
          <p className="text-muted-foreground truncate text-xs leading-relaxed">
            {describe(waiting)}
          </p>
          <p className="text-muted-foreground text-xs leading-relaxed">
            Pick a device or group below.
          </p>
        </div>
      </div>
      <Button variant="secondary" size="md" onClick={clearSharedPayload}>
        Discard
      </Button>
    </>
  );
}
