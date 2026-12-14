import { useTheme } from "next-themes";

import { ShaderBackground } from "#/components/motion/shader-background.tsx";
import { PhemeraLogo } from "#/components/phemera-logo.tsx";
import {
  DEFAULT_LINK_DESIGN,
  DEFAULT_LINK_TITLE,
  linkShaderProps,
} from "#/lib/link-design.ts";
import type { LinkDesign } from "#/lib/link-design.ts";
import { cn } from "#/lib/utils.ts";

const PANEL_MAX_PIXELS = 1440 * 900;

export function LinkBrandPanel({
  design,
  split,
  preview = false,
  className,
}: {
  design: LinkDesign | null | undefined;
  split: boolean;
  preview?: boolean;
  className?: string;
}) {
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";
  const current = design ?? DEFAULT_LINK_DESIGN;
  const imageBackground =
    current.background === "image" ? current.background_image_url : null;

  return (
    <aside
      className={cn(
        "bg-muted relative isolate flex min-h-0 flex-col justify-between overflow-hidden px-6 py-4",
        !preview && "md:h-full md:p-10 lg:p-14",
        split || preview ? "h-full" : "h-[clamp(4rem,13dvh,7rem)]",
        className
      )}
    >
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10"
      >
        {imageBackground ? (
          <img
            alt=""
            className="absolute inset-0 size-full object-cover"
            decoding="async"
            src={imageBackground}
          />
        ) : (
          <ShaderBackground
            className="absolute inset-0"
            maxPixelCount={PANEL_MAX_PIXELS}
            {...linkShaderProps(
              current.background === "image"
                ? "neuro-noise"
                : current.background,
              current.color,
              isLight
            )}
          />
        )}
        <div className="from-background/80 absolute inset-0 bg-linear-to-b via-transparent to-transparent" />
        <div className="from-background via-background/10 absolute inset-0 bg-linear-to-t to-transparent" />
      </div>
      <BrandMark logoUrl={current.logo_url} preview={preview} />
      <div
        className={cn(
          "flex flex-col gap-3",
          !preview && "md:gap-5 md:pb-6",
          preview || split ? "max-md:gap-2" : "max-md:hidden"
        )}
      >
        <p
          className={cn(
            "leading-display max-w-sm font-medium tracking-tight text-balance [overflow-wrap:anywhere]",
            preview ? "text-2xl" : "text-2xl md:text-5xl lg:text-6xl"
          )}
        >
          {current.title ?? DEFAULT_LINK_TITLE}
        </p>
        {current.title ? null : (
          <p
            className={cn(
              "text-muted-foreground max-w-xs text-sm leading-relaxed",
              preview ? "hidden" : "hidden md:block"
            )}
          >
            A simple way to send something from your world to someone else’s.
          </p>
        )}
      </div>
    </aside>
  );
}

function BrandMark({
  logoUrl,
  preview,
}: {
  logoUrl: string | null;
  preview: boolean;
}) {
  if (logoUrl) {
    return (
      <img
        alt="Sender logo"
        className="h-8 w-auto max-w-40 self-start object-contain object-left"
        decoding="async"
        src={logoUrl}
      />
    );
  }
  if (preview) {
    return <PhemeraLogo className="h-5 w-auto self-start" />;
  }
  return (
    <a
      className="w-fit rounded-sm focus-visible:outline-2 focus-visible:outline-offset-4"
      href="/"
    >
      <PhemeraLogo className="h-5 w-auto md:h-6" />
    </a>
  );
}
