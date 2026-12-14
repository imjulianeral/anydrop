import { motion, useReducedMotion } from "motion/react";
import { useMemo } from "react";

import { Button } from "#/components/motion/button/index.tsx";
import { Download } from "#/components/rune-icons.tsx";
import { attempt } from "#/lib/attempt.ts";
import { EASE_OUT } from "#/lib/ease.ts";
import { island } from "#/lib/island.ts";
import { qrPngBlob, qrShape, qrSvgFile } from "#/lib/qr-code.ts";
import { cn } from "#/lib/utils.ts";

const AFTERIMAGE = [
  { step: 3, className: "opacity-[0.22]" },
  { step: 2, className: "opacity-[0.45]" },
  { step: 1, className: "opacity-100" },
] as const;
const STEP_PX = 4;
const TARGET_PX = 112;

const saveBlob = (blob: Blob, filename: string) => {
  const href = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = href;
  anchor.download = filename;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
};

export function LinkQrCode({
  url,
  code,
  className,
}: {
  url: string;
  code: string;
  className?: string;
}) {
  const reduce = useReducedMotion();
  const shape = useMemo(() => qrShape(url), [url]);
  const src = useMemo(
    () => `data:image/svg+xml,${encodeURIComponent(qrSvgFile(shape))}`,
    [shape]
  );
  const pixels = shape.size * Math.max(3, Math.round(TARGET_PX / shape.size));
  const address = url.replace(/^https?:\/\//u, "");
  const filename = `phemera-${code.toLowerCase()}`;

  return (
    <div className={cn("flex items-center gap-5", className)}>
      <div className="relative isolate mb-3 ml-3 shrink-0">
        {AFTERIMAGE.map(({ step, className: opacity }) => (
          <motion.span
            key={step}
            aria-hidden="true"
            className={cn("bg-brand-blue absolute inset-0 -z-10", opacity)}
            initial={reduce ? false : { x: 0, y: 0 }}
            animate={{ x: -STEP_PX * step, y: STEP_PX * step }}
            transition={{ duration: 0.6, ease: EASE_OUT, delay: 0.06 * step }}
          />
        ))}
        <img
          alt={`QR code for ${url}`}
          src={src}
          width={pixels}
          height={pixels}
          className="bg-brand-paper ring-border relative block ring-1"
        />
      </div>
      <div className="flex min-w-0 flex-col">
        <p className="text-sm font-medium">Scan to open</p>
        <p className="text-muted-foreground mt-0.5 truncate text-xs">
          {address}
        </p>
        <div className="mt-3 -ml-2 flex flex-wrap gap-1">
          <Button
            size="sm"
            variant="ghost"
            aria-label="Download the QR code as PNG"
            onClick={() =>
              void attempt(
                async () => saveBlob(await qrPngBlob(shape), `${filename}.png`),
                {
                  onError: (caught) =>
                    island.error("Could not save the QR code", caught),
                }
              )
            }
          >
            <Download aria-hidden="true" className="size-4" />
            PNG
          </Button>
          <Button
            size="sm"
            variant="ghost"
            aria-label="Download the QR code as SVG"
            onClick={() =>
              saveBlob(
                new Blob([qrSvgFile(shape)], { type: "image/svg+xml" }),
                `${filename}.svg`
              )
            }
          >
            <Download aria-hidden="true" className="size-4" />
            SVG
          </Button>
        </div>
      </div>
    </div>
  );
}
