import { ChevronLeft, ChevronRight, Search, SearchX } from "lucide-react";
import { useEffect, useState } from "react";

import { PageHeader } from "#/components/cards.tsx";
import { EmptyState } from "#/components/empty-state.tsx";
import { Button } from "#/components/motion/button/base.tsx";
import { Input } from "#/components/motion/input.tsx";
import { Tabs, TabsList, TabsTrigger } from "#/components/motion/tabs.tsx";
import { PlanBadge } from "#/components/plan-badge.tsx";
import { Badge } from "#/components/ui/badge.tsx";
import { pageSummary, planNote, signInSummary } from "#/lib/accounts.ts";
import { PLAN_IDS } from "#/lib/backoffice.ts";
import type {
  Account,
  AccountsPage as AccountsData,
  AccountsQuery,
} from "#/lib/backoffice.ts";
import {
  formatAgo,
  formatCount,
  formatDay,
  formatMoney,
  planLabels,
} from "#/lib/format.ts";
import { cn } from "#/lib/utils.ts";

const SEARCH_DELAY_MS = 250;

const ICON_BUTTON = "w-10 px-0";

const planFilters = [
  { value: "all", label: "All" },
  ...PLAN_IDS.map((plan) => ({ value: plan, label: planLabels[plan] })),
] as const;

export function AccountsPage({
  data,
  query,
  loading,
  onQueryChange,
}: {
  data: AccountsData;
  query: AccountsQuery;
  loading: boolean;
  onQueryChange: (next: Partial<AccountsQuery>) => void;
}) {
  const filtered = query.q !== "" || query.plan !== "all";
  const lastPage = Math.max(1, Math.ceil(data.total / data.page_size));

  return (
    <>
      <PageHeader
        description="Everyone with a Phemera account, newest first."
        title="Accounts"
      />

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchField
          key={query.q}
          value={query.q}
          onSearch={(q) => onQueryChange({ q, page: 1 })}
        />
        <Tabs
          className="max-w-full min-w-0"
          value={query.plan}
          onValueChange={(plan) =>
            onQueryChange({ plan: plan as AccountsQuery["plan"], page: 1 })
          }
        >
          <TabsList aria-label="Plan">
            {planFilters.map(({ value, label }) => (
              <TabsTrigger key={value} value={value}>
                {label}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>

      <section
        aria-busy={loading}
        className={cn(
          "border-border/70 bg-card/40 flex min-w-0 flex-col rounded-3xl border transition-opacity",
          loading && "opacity-60"
        )}
      >
        {data.users.length === 0 ? (
          <EmptyState
            action={
              filtered ? (
                <Button
                  variant="outline"
                  onClick={() => onQueryChange({ q: "", plan: "all", page: 1 })}
                >
                  Clear filters
                </Button>
              ) : undefined
            }
            className="py-16"
            description={
              filtered
                ? "Try another name, address or plan."
                : "Accounts appear here as people sign up."
            }
            icon={<SearchX aria-hidden="true" className="size-5" />}
            title={filtered ? "No accounts match" : "No accounts yet"}
          />
        ) : (
          <AccountsTable accounts={data.users} />
        )}
        <footer className="border-border/70 flex items-center justify-between gap-3 border-t px-4 py-3 sm:px-5">
          <p className="text-muted-foreground text-xs tabular-nums">
            {pageSummary(data)}
          </p>
          <div className="flex items-center gap-2">
            <Button
              aria-label="Previous page"
              className={ICON_BUTTON}
              disabled={data.page <= 1}
              variant="outline"
              onClick={() => onQueryChange({ page: data.page - 1 })}
            >
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Button>
            <span className="text-muted-foreground text-xs tabular-nums">
              Page {formatCount(data.page)} of {formatCount(lastPage)}
            </span>
            <Button
              aria-label="Next page"
              className={ICON_BUTTON}
              disabled={data.page >= lastPage}
              variant="outline"
              onClick={() => onQueryChange({ page: data.page + 1 })}
            >
              <ChevronRight aria-hidden="true" className="size-4" />
            </Button>
          </div>
        </footer>
      </section>
    </>
  );
}

function SearchField({
  value,
  onSearch,
}: {
  value: string;
  onSearch: (text: string) => void;
}) {
  const [text, setText] = useState(value);

  useEffect(() => {
    if (text.trim() === value) {
      return;
    }
    const timer = setTimeout(() => onSearch(text.trim()), SEARCH_DELAY_MS);
    return () => clearTimeout(timer);
  }, [text, value, onSearch]);

  return (
    <Input
      aria-label="Search accounts"
      autoComplete="off"
      className="w-full sm:w-80"
      leftIcon={<Search />}
      placeholder="Search by name or email"
      type="search"
      value={text}
      onChange={setText}
    />
  );
}

const HEAD =
  "text-muted-foreground px-3 py-2.5 text-left text-xs font-medium whitespace-nowrap first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5";
const CELL =
  "px-3 py-3 align-top first:pl-4 last:pr-4 sm:first:pl-5 sm:last:pr-5";

function AccountsTable({ accounts }: { accounts: Account[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-xl border-collapse text-sm">
        <thead>
          <tr className="border-border/70 border-b">
            <th className={HEAD} scope="col">
              Account
            </th>
            <th className={HEAD} scope="col">
              Plan
            </th>
            <th className={cn(HEAD, "hidden lg:table-cell")} scope="col">
              Signs in with
            </th>
            <th className={cn(HEAD, "hidden md:table-cell")} scope="col">
              Devices
            </th>
            <th className={cn(HEAD, "text-right")} scope="col">
              Paid
            </th>
            <th className={cn(HEAD, "text-right")} scope="col">
              Joined
            </th>
          </tr>
        </thead>
        <tbody className="divide-border/70 divide-y">
          {accounts.map((account) => (
            <AccountRow account={account} key={account.id} />
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AccountRow({ account }: { account: Account }) {
  const note = planNote(account);
  return (
    <tr>
      <td className={cn(CELL, "max-w-64")}>
        <p className="truncate font-medium">
          {account.name}
          {account.operator ? (
            <Badge className="ml-2 align-middle" variant="secondary">
              Operator
            </Badge>
          ) : null}
        </p>
        <p className="text-muted-foreground truncate text-xs">
          {account.email ?? "No email address"}
        </p>
      </td>
      <td className={CELL}>
        <div className="flex flex-col items-start gap-1">
          <PlanBadge plan={account.plan} />
          {note ? (
            <span className="text-muted-foreground text-xs">{note}</span>
          ) : null}
        </div>
      </td>
      <td className={cn(CELL, "text-muted-foreground hidden lg:table-cell")}>
        {signInSummary(account.sign_in) || "—"}
      </td>
      <td className={cn(CELL, "hidden md:table-cell")}>
        <div className="flex flex-col gap-0.5">
          <span className="tabular-nums">{formatCount(account.devices)}</span>
          {account.last_seen_at ? (
            <span className="text-muted-foreground text-xs whitespace-nowrap">
              Seen {formatAgo(account.last_seen_at)}
            </span>
          ) : null}
        </div>
      </td>
      <td className={cn(CELL, "text-right tabular-nums")}>
        {account.paid_cents > 0 ? (
          formatMoney(account.paid_cents)
        ) : (
          <span className="text-muted-foreground">—</span>
        )}
      </td>
      <td
        className={cn(
          CELL,
          "text-muted-foreground text-right whitespace-nowrap"
        )}
      >
        {formatDay(account.created_at)}
      </td>
    </tr>
  );
}
