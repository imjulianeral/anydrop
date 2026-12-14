import { useSyncExternalStore } from "react";

const unsubscribe = (): undefined => undefined;
const subscribe = () => unsubscribe;

export function useHydrated() {
  return useSyncExternalStore(
    subscribe,
    () => true,
    () => false
  );
}
