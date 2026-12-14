import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";

import {
  GooeyColorPicker,
  toHex,
} from "#/components/ui/gooey-color-picker.tsx";
import { privateHead, routeHead } from "#/lib/seo.ts";

export const Route = createFileRoute("/picker-check")({
  component: PickerCheck,
  head: () => routeHead(privateHead()),
});

function PickerCheck() {
  const [color, setColor] = useState("#47a6ff");
  useEffect(() => {
    const timer = setTimeout(() => {
      for (const button of document.querySelectorAll<HTMLButtonElement>(
        '[data-slot="gooey-color-picker"] > button'
      )) {
        button.click();
      }
    }, 300);
    return () => clearTimeout(timer);
  }, []);
  return (
    <div className="grid grid-cols-2">
      {["light", "dark"].map((theme) => (
        <div
          key={theme}
          className={`${theme} bg-background text-foreground flex h-[460px] items-end justify-center p-8`}
        >
          <div className="flex flex-col items-center gap-2">
            <GooeyColorPicker
              value={color}
              alpha={false}
              label="Accent color"
              onChange={(next) => setColor(toHex(next))}
            />
            <span className="text-sm">
              Accent color{" "}
              <span className="text-muted-foreground font-mono text-xs uppercase">
                {color}
              </span>
            </span>
          </div>
        </div>
      ))}
    </div>
  );
}
