import { ignoreFailure } from "./best-effort.ts";

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
}

export interface PwaState {
  updateReady: boolean;
  installable: boolean;
}

const UPDATE_CHECK_MS = 60 * 60 * 1000;

let state: PwaState = { updateReady: false, installable: false };
let waiting: ServiceWorker | null = null;
let installPrompt: BeforeInstallPromptEvent | null = null;
const listeners = new Set<() => void>();

const publish = (next: Partial<PwaState>) => {
  state = { ...state, ...next };
  for (const listener of listeners) {
    listener();
  }
};

export const subscribePwa = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const getPwaState = () => state;

const setWaiting = (worker: ServiceWorker | null) => {
  if (worker && !navigator.serviceWorker.controller) {
    return;
  }
  waiting = worker;
  publish({ updateReady: worker !== null });
};

const track = (worker: ServiceWorker | null) => {
  worker?.addEventListener("statechange", () => {
    if (worker.state === "installed") {
      setWaiting(worker);
    }
  });
};

const watch = (registration: ServiceWorkerRegistration) => {
  setWaiting(registration.waiting);
  track(registration.installing);
  registration.addEventListener("updatefound", () =>
    track(registration.installing)
  );
  const check = () => registration.update().catch(ignoreFailure);
  void check();
  globalThis.setInterval(() => void check(), UPDATE_CHECK_MS);
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") {
      void check();
    }
  });
};

export const registerServiceWorker = () => {
  globalThis.addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault();
    installPrompt = event as BeforeInstallPromptEvent;
    publish({ installable: true });
  });
  globalThis.addEventListener("appinstalled", () => {
    installPrompt = null;
    publish({ installable: false });
  });

  if (!import.meta.env.PROD || !("serviceWorker" in navigator)) {
    return;
  }
  globalThis.addEventListener("load", () => {
    navigator.serviceWorker.register("/sw.js").then(watch).catch(ignoreFailure);
  });
};

export const applyUpdate = () => {
  if (!waiting) {
    return;
  }
  navigator.serviceWorker.addEventListener(
    "controllerchange",
    () => globalThis.location.reload(),
    { once: true }
  );
  // oxlint-disable-next-line unicorn/require-post-message-target-origin
  waiting.postMessage({ type: "SKIP_WAITING" });
};

export const dismissUpdate = () => publish({ updateReady: false });

export const promptInstall = async (): Promise<boolean> => {
  const prompt = installPrompt;
  if (!prompt) {
    return false;
  }
  installPrompt = null;
  publish({ installable: false });
  await prompt.prompt();
  const { outcome } = await prompt.userChoice;
  return outcome === "accepted";
};
