import { useSyncExternalStore } from "react";

import { backdropPixelBudget } from "#/lib/share-shaders.ts";

const onViewportResize = (notify: () => void) => {
  window.addEventListener("resize", notify);
  return () => window.removeEventListener("resize", notify);
};

const backdropPixels = () =>
  backdropPixelBudget(
    window.innerWidth,
    window.innerHeight,
    window.devicePixelRatio
  );

export function useBackdropPixels() {
  return useSyncExternalStore(onViewportResize, backdropPixels);
}
