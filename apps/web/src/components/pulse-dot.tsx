import { cn } from "#/lib/utils.ts";

const RING_DELAYS = [
  "[animation-delay:0s]",
  "[animation-delay:0.8s]",
  "[animation-delay:1.6s]",
];

export function PulseDot({
  pulse,
  className,
  dotClassName,
}: {
  pulse: boolean;
  className?: string;
  dotClassName?: string;
}) {
  return (
    <span
      aria-hidden="true"
      className={cn("relative inline-flex size-2 shrink-0", className)}
    >
      {pulse
        ? RING_DELAYS.map((delay) => (
            <span
              key={delay}
              className={cn(
                "animate-sonar absolute inset-0 rounded-full bg-current motion-reduce:hidden",
                delay
              )}
            />
          ))
        : null}
      <span
        className={cn(
          "relative size-full rounded-full bg-current",
          dotClassName
        )}
      />
    </span>
  );
}
