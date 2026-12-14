import { useEffect, useRef, useState } from "react";

import { LinkBrandPanel } from "#/components/link-brand-panel.tsx";
import { Loader } from "#/components/motion/loader.tsx";
import { Tabs, TabsList, TabsTrigger } from "#/components/motion/tabs.tsx";
import { Eye, Monitor, Smartphone } from "#/components/rune-icons.tsx";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "#/components/ui/dialog.tsx";
import type { LinkDesign } from "#/lib/link-design.ts";
import {
  isLinkPreviewReady,
  LINK_PREVIEW_DESIGN,
  LINK_PREVIEW_PATH,
} from "#/lib/link-preview.ts";
import { cn } from "#/lib/utils.ts";

const DEVICES = {
  mobile: { width: 390, height: 844, frame: "rounded-[1.75rem]" },
  desktop: { width: 1440, height: 900, frame: "rounded-xl" },
} as const;

type Device = keyof typeof DEVICES;

const isDevice = (value: string): value is Device => value in DEVICES;

export function LinkPagePreview({ design }: { design: LinkDesign }) {
  const [open, setOpen] = useState(false);
  const [device, setDevice] = useState<Device>("mobile");

  return (
    <div className="relative">
      <LinkBrandPanel
        design={design}
        split
        preview
        className="border-border h-44 rounded-2xl border"
      />
      <button
        type="button"
        aria-label="Preview link page"
        className="bg-background/40 absolute inset-0 flex cursor-pointer items-center justify-center rounded-2xl opacity-0 backdrop-blur-xs transition-opacity duration-200 hover:opacity-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-offset-2"
        onClick={() => setOpen(true)}
      >
        <span className="bg-background/85 text-foreground inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-sm font-medium shadow-sm">
          <Eye aria-hidden="true" className="size-4" />
          Preview
        </span>
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent
          surface="background"
          overlayClassName="z-[100]"
          className="z-[100] max-h-[calc(100dvh-2rem)] min-w-0 grid-cols-[minmax(0,1fr)] sm:max-w-5xl"
        >
          <div className="min-w-0 pr-10">
            <DialogHeader>
              <DialogTitle>Link page preview</DialogTitle>
              <DialogDescription>
                How people see your team’s links, including unsaved changes.
              </DialogDescription>
            </DialogHeader>
          </div>
          <Tabs
            variant="segment"
            value={device}
            className="justify-self-center"
            onValueChange={(next) => {
              if (isDevice(next)) {
                setDevice(next);
              }
            }}
          >
            <TabsList>
              <TabsTrigger value="mobile" className="gap-1.5">
                <Smartphone aria-hidden="true" className="size-4" />
                Mobile
              </TabsTrigger>
              <TabsTrigger value="desktop" className="gap-1.5">
                <Monitor aria-hidden="true" className="size-4" />
                Desktop
              </TabsTrigger>
            </TabsList>
          </Tabs>
          <DeviceFrame device={device} design={design} />
        </DialogContent>
      </Dialog>
    </div>
  );
}

function DeviceFrame({
  device,
  design,
}: {
  device: Device;
  design: LinkDesign;
}) {
  const stageRef = useRef<HTMLDivElement>(null);
  const frameRef = useRef<HTMLIFrameElement>(null);
  const [stage, setStage] = useState({ width: 0, height: 0 });
  const [ready, setReady] = useState(false);
  const { width, height, frame } = DEVICES[device];
  const scale = Math.min(stage.width / width, stage.height / height, 1);

  useEffect(() => {
    const node = stageRef.current;
    if (!node) {
      return;
    }
    const observer = new ResizeObserver(([entry]) => {
      if (entry) {
        setStage({
          width: entry.contentRect.width,
          height: entry.contentRect.height,
        });
      }
    });
    observer.observe(node);
    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin === globalThis.location.origin &&
        event.source === frameRef.current?.contentWindow &&
        isLinkPreviewReady(event.data)
      ) {
        setReady(true);
      }
    };
    globalThis.addEventListener("message", onMessage);
    return () => {
      globalThis.removeEventListener("message", onMessage);
    };
  }, []);

  useEffect(() => {
    if (ready) {
      frameRef.current?.contentWindow?.postMessage(
        { type: LINK_PREVIEW_DESIGN, design },
        globalThis.location.origin
      );
    }
  }, [ready, design]);

  return (
    <div
      ref={stageRef}
      className="bg-muted/60 flex h-[min(68dvh,44rem)] min-w-0 items-center justify-center overflow-hidden rounded-2xl p-4 sm:p-6"
    >
      <div
        className={cn(
          "bg-background ring-foreground/10 relative shrink-0 overflow-hidden shadow-xl ring-1",
          frame,
          scale > 0 ? "opacity-100" : "opacity-0"
        )}
        // oxlint-disable-next-line shadcn/no-inline-styles -- The frame's size follows the measured stage.
        style={{ width: width * scale, height: height * scale }}
      >
        {/* oxlint-disable-next-line react/iframe-missing-sandbox -- Our own page: it must run scripts and share the origin to load its modules and theme, which a sandbox can't restrict. */}
        <iframe
          ref={frameRef}
          src={LINK_PREVIEW_PATH}
          title={`${device === "mobile" ? "Mobile" : "Desktop"} preview of your link page`}
          tabIndex={-1}
          inert
          className={cn(
            "pointer-events-none absolute top-0 left-0 origin-top-left border-0 transition-opacity duration-300",
            ready ? "opacity-100" : "opacity-0"
          )}
          // oxlint-disable-next-line shadcn/no-inline-styles -- Rendered at the device's viewport, then scaled to the frame.
          style={{ width, height, transform: `scale(${scale})` }}
        />
        {ready ? null : (
          <div className="absolute inset-0 flex items-center justify-center">
            <Loader label="Loading preview" variant="dots" size={24} />
          </div>
        )}
      </div>
    </div>
  );
}
