import {
  createFileRoute,
  useRouter,
  useRouterState,
} from "@tanstack/react-router";

import {
  OverviewPage,
  OverviewSkeleton,
} from "#/components/overview/overview.tsx";
import { asOperator } from "#/lib/access.ts";
import {
  DEFAULT_RANGE,
  OVERVIEW_RANGES,
  getOverview,
} from "#/lib/backoffice.ts";
import type { OverviewRange } from "#/lib/backoffice.ts";

const parseRange = (value: unknown): OverviewRange =>
  OVERVIEW_RANGES.find((days) => days === Number(value)) ?? DEFAULT_RANGE;

const toSearch = (range: OverviewRange): { days?: OverviewRange } => ({
  days: range === DEFAULT_RANGE ? undefined : range,
});

export const Route = createFileRoute("/_app/")({
  validateSearch: (search: Record<string, unknown>) =>
    toSearch(parseRange(search.days)),
  loaderDeps: ({ search }) => ({ days: search.days ?? DEFAULT_RANGE }),
  loader: ({ deps }) => asOperator(getOverview(deps.days)),
  staleTime: 30_000,
  component: Overview,
  pendingComponent: OverviewSkeleton,
});

function Overview() {
  const data = Route.useLoaderData();
  const navigate = Route.useNavigate();
  const router = useRouter();
  const range = useRouterState({
    select: (state) =>
      parseRange(new URLSearchParams(state.location.searchStr).get("days")),
  });
  const refreshing = useRouterState({ select: (state) => state.isLoading });

  return (
    <OverviewPage
      data={data}
      range={range}
      refreshing={refreshing}
      onRangeChange={(days) =>
        void navigate({ search: toSearch(days), replace: true })
      }
      onRefresh={() => void router.invalidate()}
    />
  );
}
