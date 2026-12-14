import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import { PageShell, SharedFile } from "#/components/short-link-page.tsx";
import type { ShortLink } from "#/lib/api.ts";
import type { LinkDesign } from "#/lib/link-design.ts";
import {
  LINK_PREVIEW_READY,
  readLinkPreviewDesign,
} from "#/lib/link-preview.ts";
import { privateHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/link-preview")({
  component: LinkPreview,
  head: () => routeHead(privateHead()),
});

const SAMPLE_LIFETIME_MS = 24 * 60 * 60 * 1000;

const now = Date.now();

const SAMPLE_FILE: ShortLink = {
  code: "preview",
  kind: "file",
  filename: "Brand guidelines.pdf",
  byte_size: 4_718_592,
  content_type: "application/pdf",
  track_download: "#",
  view_count: 0,
  download_count: 0,
  created_at: new Date(now).toISOString(),
  expires_at: new Date(now + SAMPLE_LIFETIME_MS).toISOString(),
};

function LinkPreview() {
  const [design, setDesign] = useState<LinkDesign | null>(null);

  useEffect(() => {
    const { parent } = globalThis;
    if (parent === globalThis.window) {
      return;
    }
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== globalThis.location.origin ||
        event.source !== parent
      ) {
        return;
      }
      const next = readLinkPreviewDesign(event.data);
      if (next) {
        setDesign(next);
      }
    };
    globalThis.addEventListener("message", onMessage);
    parent.postMessage(
      { type: LINK_PREVIEW_READY },
      globalThis.location.origin
    );
    return () => {
      globalThis.removeEventListener("message", onMessage);
    };
  }, []);

  if (!design) {
    return null;
  }
  return (
    <PageShell design={design} layout="split">
      <SharedFile drop={SAMPLE_FILE} />
    </PageShell>
  );
}
