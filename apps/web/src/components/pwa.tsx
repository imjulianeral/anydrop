import { useSyncExternalStore } from "react";

import { useIslandActivity } from "#/components/island-host.tsx";
import { Button } from "#/components/motion/button/base.tsx";
import { DynamicIslandIcon } from "#/components/motion/dynamic-island.tsx";
import { Download } from "#/components/rune-icons.tsx";
import { ISLAND_PRIORITY, island } from "#/lib/island.ts";
import {
  applyUpdate,
  dismissUpdate,
  getPwaState,
  promptInstall,
  subscribePwa,
} from "#/lib/pwa.ts";

export const usePwa = () =>
  useSyncExternalStore(subscribePwa, getPwaState, getPwaState);

export function PwaUpdateIsland() {
  const { updateReady } = usePwa();
  useIslandActivity(
    "pwa-update",
    updateReady
      ? {
          id: "pwa-update",
          priority: ISLAND_PRIORITY.update,
          viewClassName:
            "w-[min(24rem,calc(100vw-1.5rem))] flex-col items-stretch gap-3",
          view: <UpdateView />,
        }
      : null
  );
  return null;
}

function UpdateView() {
  return (
    <>
      <div className="flex w-full items-start gap-3">
        <DynamicIslandIcon tone="blue">
          <Download aria-hidden="true" />
        </DynamicIslandIcon>
        <div className="flex min-h-10 min-w-0 flex-1 flex-col justify-center gap-0.5 py-0.5 pr-2">
          <p className="text-sm leading-5 font-medium">Update ready</p>
          <p className="text-muted-foreground text-xs leading-relaxed">
            A new version of Phemera is ready. Reloading takes a moment; finish
            any transfer first.
          </p>
        </div>
      </div>
      <div className="grid w-full grid-cols-2 gap-2">
        <Button variant="secondary" size="md" onClick={dismissUpdate}>
          Later
        </Button>
        <Button variant="primary" size="md" onClick={applyUpdate}>
          Reload
        </Button>
      </div>
    </>
  );
}

export function InstallAppButton({ className }: { className?: string }) {
  const { installable } = usePwa();
  if (!installable) {
    return null;
  }
  return (
    <Button
      aria-label="Install app"
      className={className}
      size="icon"
      variant="ghost"
      whileHover={{}}
      onClick={() => {
        void promptInstall().then((installed) => {
          if (installed) {
            island.success(
              "Phemera installed",
              "Open it from your home screen or app list."
            );
          }
        });
      }}
    >
      <Download className="size-5" />
    </Button>
  );
}
