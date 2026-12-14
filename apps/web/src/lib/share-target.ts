import { ignoreFailure } from "./best-effort.ts";

const SHARE_CACHE = "phemera-share";
const META_URL = "/__share/meta";
const fileUrl = (index: number) => `/__share/file/${index}`;
const MAX_AGE_MS = 60 * 60 * 1000;
const MAX_FILES = 100;

export interface SharedPayload {
  files: File[];
  text: string;
}

interface ShareMeta {
  at: number;
  text: string;
  files: { name: string; type: string }[];
}

export const sharedText = (
  title: string | null,
  text: string | null,
  url: string | null
): string => {
  const body = text?.trim() ?? "";
  const link = url?.trim() ?? "";
  const parts = [body || (title?.trim() ?? "")];
  if (link && !body.includes(link)) {
    parts.push(link);
  }
  return parts.filter(Boolean).join("\n");
};

const field = (form: FormData, name: string) => {
  const value = form.get(name);
  return typeof value === "string" ? value : null;
};

export const storeShare = async (form: FormData): Promise<void> => {
  const files = form
    .getAll("files")
    .filter((value): value is File => value instanceof File && value.size > 0)
    .slice(0, MAX_FILES);
  const meta: ShareMeta = {
    at: Date.now(),
    text: sharedText(
      field(form, "title"),
      field(form, "text"),
      field(form, "url")
    ),
    files: files.map((file) => ({ name: file.name, type: file.type })),
  };
  await caches.delete(SHARE_CACHE);
  const cache = await caches.open(SHARE_CACHE);
  await Promise.all(
    files.map((file, index) => cache.put(fileUrl(index), new Response(file)))
  );
  await cache.put(META_URL, Response.json(meta));
};

export const takeShare = async (
  now = Date.now()
): Promise<SharedPayload | null> => {
  if (!("caches" in globalThis) || !(await caches.has(SHARE_CACHE))) {
    return null;
  }
  try {
    const cache = await caches.open(SHARE_CACHE);
    const metaResponse = await cache.match(META_URL);
    if (!metaResponse) {
      return null;
    }
    const meta = (await metaResponse.json()) as ShareMeta;
    if (now - meta.at > MAX_AGE_MS) {
      return null;
    }
    const files = await Promise.all(
      meta.files.map(async ({ name, type }, index) => {
        const response = await cache.match(fileUrl(index));
        const blob = response ? await response.blob() : null;
        return blob ? new File([blob], name, { type }) : null;
      })
    );
    const payload = {
      files: files.filter((file): file is File => file !== null),
      text: meta.text,
    };
    return payload.files.length > 0 || payload.text ? payload : null;
  } finally {
    await caches.delete(SHARE_CACHE);
  }
};

let current: SharedPayload | null = null;
let loaded = false;
const listeners = new Set<() => void>();

const publish = (next: SharedPayload | null) => {
  current = next;
  for (const listener of listeners) {
    listener();
  }
};

export const subscribeSharedPayload = (listener: () => void) => {
  listeners.add(listener);
  if (!loaded) {
    loaded = true;
    void takeShare()
      .then((payload) => {
        if (payload) {
          publish(payload);
        }
      })
      .catch(ignoreFailure);
  }
  return () => {
    listeners.delete(listener);
  };
};

export const getSharedPayload = () => current;

export const clearSharedPayload = () => publish(null);
