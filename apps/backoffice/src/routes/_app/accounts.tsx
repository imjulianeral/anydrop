import { createFileRoute, useRouterState } from "@tanstack/react-router";

import { AccountsPage } from "#/components/accounts/accounts.tsx";
import { asOperator } from "#/lib/access.ts";
import { PLAN_IDS, getAccounts } from "#/lib/backoffice.ts";
import type { AccountsQuery, PlanId } from "#/lib/backoffice.ts";

const MAX_SEARCH_LENGTH = 120;

interface AccountsSearch {
  q?: string;
  plan?: PlanId;
  page?: number;
}

const toQuery = (search: AccountsSearch): AccountsQuery => ({
  q: search.q ?? "",
  plan: search.plan ?? "all",
  page: search.page ?? 1,
});

const toSearch = ({ q, plan, page }: AccountsQuery): AccountsSearch => ({
  q: q === "" ? undefined : q,
  plan: plan === "all" ? undefined : plan,
  page: page === 1 ? undefined : page,
});

const parsePage = (value: unknown) => {
  const page = Number(value);
  return Number.isInteger(page) && page >= 1 ? page : 1;
};

export const Route = createFileRoute("/_app/accounts")({
  validateSearch: (search: Record<string, unknown>): AccountsSearch =>
    toSearch({
      q:
        typeof search.q === "string"
          ? search.q.slice(0, MAX_SEARCH_LENGTH)
          : "",
      plan: PLAN_IDS.find((plan) => plan === search.plan) ?? "all",
      page: parsePage(search.page),
    }),
  loaderDeps: ({ search }) => toQuery(search),
  loader: ({ deps }) => asOperator(getAccounts(deps)),
  staleTime: 30_000,
  component: Accounts,
  head: () => ({ meta: [{ title: "Accounts · Phemera Backoffice" }] }),
});

function Accounts() {
  const data = Route.useLoaderData();
  const query = toQuery(Route.useSearch());
  const navigate = Route.useNavigate();
  const loading = useRouterState({ select: (state) => state.isLoading });

  return (
    <AccountsPage
      data={data}
      loading={loading}
      query={query}
      onQueryChange={(next) =>
        void navigate({
          search: (current) => toSearch({ ...toQuery(current), ...next }),
          replace: true,
        })
      }
    />
  );
}
