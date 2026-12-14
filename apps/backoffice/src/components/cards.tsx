import NumberFlow from "@number-flow/react";
import type { Format } from "@number-flow/react";
import { ArrowUp } from "lucide-react";
import type { LucideIcon } from "lucide-react";
import type { ReactNode } from "react";

import type { Trend } from "#/lib/overview.ts";
import { cn } from "#/lib/utils.ts";

export function Panel({
  title,
  description,
  action,
  className,
  children,
}: {
  title?: string;
  description?: ReactNode;
  action?: ReactNode;
  className?: string;
  children: ReactNode;
}) {
  return (
    <section
      className={cn(
        "border-border/70 bg-card/40 flex min-w-0 flex-col gap-4 rounded-3xl border p-4 sm:p-5",
        className
      )}
    >
      {title ? (
        <header className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-0.5">
            <h2 className="font-heading text-sm">{title}</h2>
            {description ? (
              <p className="text-muted-foreground text-xs">{description}</p>
            ) : null}
          </div>
          {action}
        </header>
      ) : null}
      {children}
    </section>
  );
}

export function TrendBadge({ trend }: { trend: Trend }) {
  if (trend.direction === "flat") {
    return <span className="text-muted-foreground text-xs">No change</span>;
  }
  const label =
    trend.percent === null ? "New" : `${trend.percent.toLocaleString()}%`;
  return (
    <span
      className={cn(
        "inline-flex items-center gap-0.5 rounded-full px-1.5 py-0.5 text-xs font-medium tabular-nums",
        trend.direction === "up"
          ? "bg-success/12 text-success-text"
          : "bg-destructive/10 text-destructive"
      )}
    >
      <ArrowUp
        aria-hidden="true"
        className={cn("size-3", trend.direction === "down" && "rotate-180")}
      />
      {label}
      <span className="sr-only">
        {trend.direction === "up" ? " more" : " less"} than the period before
      </span>
    </span>
  );
}

export function StatCard({
  label,
  value,
  format,
  icon: Icon,
  color,
  trend,
  hint,
}: {
  label: string;
  value: number | null;
  format?: Format;
  icon: LucideIcon;
  color?: string;
  trend?: Trend | null;
  hint?: string;
}) {
  return (
    <div className="border-border/70 bg-card/40 flex min-w-0 flex-col gap-3 rounded-3xl border p-4">
      <div className="text-muted-foreground flex items-center gap-2 text-xs">
        <span
          aria-hidden="true"
          className={cn(
            "flex size-6 shrink-0 items-center justify-center rounded-lg",
            color && "bg-(--tint)/15 text-(--tint)"
          )}
          style={color ? { "--tint": color } : undefined}
        >
          <Icon className="size-3.5" />
        </span>
        <span className="truncate">{label}</span>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-2">
        <p className="font-heading text-2xl tabular-nums sm:text-3xl">
          {value === null ? (
            <span className="text-muted-foreground">—</span>
          ) : (
            <NumberFlow format={format} locales="en-US" value={value} />
          )}
        </p>
        {trend ? <TrendBadge trend={trend} /> : null}
      </div>
      {hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
    </div>
  );
}

export function Figure({
  label,
  value,
  hint,
  color,
}: {
  label: string;
  value: ReactNode;
  hint?: string;
  color?: string;
}) {
  return (
    <div className="bg-foreground/3 flex min-w-0 flex-col gap-1 rounded-2xl p-3">
      <span className="text-muted-foreground flex items-center gap-1.5 truncate text-xs">
        {color ? (
          <span
            aria-hidden="true"
            className="size-2.5 shrink-0 rounded-full bg-(--swatch)"
            style={{ "--swatch": color }}
          />
        ) : null}
        {label}
      </span>
      <span className="font-heading text-lg tabular-nums">{value}</span>
      {hint ? (
        <span className="text-muted-foreground text-xs">{hint}</span>
      ) : null}
    </div>
  );
}

export function PageHeader({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
      <div className="flex min-w-0 flex-col gap-1">
        <h1 className="font-heading text-2xl tracking-tight">{title}</h1>
        <p className="text-muted-foreground text-sm">{description}</p>
      </div>
      {children ? (
        <div className="flex flex-wrap items-center gap-2">{children}</div>
      ) : null}
    </div>
  );
}
