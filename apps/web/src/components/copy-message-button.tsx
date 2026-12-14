import { useEffect, useRef, useState } from "react";

import { ActionSwapCascadeButton } from "#/components/motion/action-swap-cascade.tsx";
import type {
  ActionSwapCascadeButtonProps,
  ActionSwapItem,
} from "#/components/motion/action-swap-cascade.tsx";
import { Check, Copy } from "#/components/rune-icons.tsx";
import { island } from "#/lib/island.ts";

const COPY_MESSAGE_ITEMS: ActionSwapItem[] = [
  {
    id: "copy",
    label: "Copy message",
    icon: <Copy className="size-4" />,
    ariaLabel: "Copy message",
  },
  {
    id: "copied",
    label: "Copied",
    icon: <Check className="size-4" />,
    ariaLabel: "Message copied",
  },
];

const COPIED_MS = 2000;

export function CopyMessageButton({
  text,
  variant = "outline",
  ...rest
}: Omit<
  ActionSwapCascadeButtonProps,
  "items" | "value" | "cycle" | "onClick"
> & { text: string }) {
  const [value, setValue] = useState("copy");
  const timeoutRef = useRef(0);

  useEffect(
    () => () => {
      clearTimeout(timeoutRef.current);
    },
    []
  );

  return (
    <ActionSwapCascadeButton
      type="button"
      {...rest}
      cycle={false}
      items={COPY_MESSAGE_ITEMS}
      value={value}
      variant={variant}
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(text);
          setValue("copied");
          clearTimeout(timeoutRef.current);
          timeoutRef.current = window.setTimeout(() => {
            setValue("copy");
          }, COPIED_MS);
        } catch {
          island.error("Could not copy the message");
        }
      }}
    />
  );
}
