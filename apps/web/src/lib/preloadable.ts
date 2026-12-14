import { lazy } from "react";
import type { ComponentType } from "react";

export function preloadable<Props extends object>(
  load: () => Promise<ComponentType<Props>>
) {
  let loading: Promise<ComponentType<Props>> | undefined;
  const preload = () => {
    loading ??= load();
    return loading;
  };
  const Component = lazy(async () => ({ default: await preload() }));
  return Object.assign(Component, { preload });
}

export function whenIdle(task: () => void) {
  if (typeof window.requestIdleCallback === "function") {
    const id = window.requestIdleCallback(task, { timeout: 4000 });
    return () => window.cancelIdleCallback(id);
  }
  const id = window.setTimeout(task, 1500);
  return () => window.clearTimeout(id);
}
