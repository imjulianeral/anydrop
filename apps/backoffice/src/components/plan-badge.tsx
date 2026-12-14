import type { PlanId } from "#/lib/backoffice.ts";
import { planLabels } from "#/lib/format.ts";
import { cn } from "#/lib/utils.ts";

export const planColors: Record<PlanId, string> = {
  free: "var(--chart-line-tertiary)",
  pro: "var(--series-blue)",
  team: "var(--series-violet)",
  multi_team: "var(--series-magenta)",
  enterprise: "var(--series-yellow)",
};

export function PlanBadge({
  plan,
  className,
}: {
  plan: PlanId;
  className?: string;
}) {
  return (
    <span
      className={cn(
        "border-border/70 inline-flex h-5 shrink-0 items-center gap-1.5 rounded-full border px-2 text-xs font-medium whitespace-nowrap",
        plan === "free" && "text-muted-foreground",
        className
      )}
    >
      <span
        aria-hidden="true"
        className="size-2 shrink-0 rounded-full bg-(--swatch)"
        style={{ "--swatch": planColors[plan] }}
      />
      {planLabels[plan]}
    </span>
  );
}
