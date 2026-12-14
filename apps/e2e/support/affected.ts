import nodePath from "node:path";

import type {
  TestFilter,
  TestFilterCandidate,
  TestFilterContext,
  TestFilterResult,
} from "e2e";

type Tag =
  | "account"
  | "backoffice"
  | "dashboard"
  | "devices"
  | "groups"
  | "link-page"
  | "links"
  | "nearby"
  | "pricing"
  | "public"
  | "shell"
  | "team";

interface TagRule {
  readonly path: RegExp;
  readonly tags: readonly Tag[];
}

const UNREACHABLE_FROM_A_BROWSER: readonly RegExp[] = [
  /\.mdx?$/u,
  /^(?:docs|vendors|infra|scripts|\.agents|\.claude|\.fx|\.grok|\.pi|\.vscode|\.zed)\//u,
  /^(?:alchemy\.run|oxfmt\.config|oxlint\.config|vitest\.config)\.ts$/u,
  /^(?:skills-lock\.json|\.mcp\.json|\.eslintignore|\.prettierignore|\.gitignore)$/u,
  /\.test\.tsx?$/u,
  /\.test-utils\.ts$/u,
  /^apps\/web\/src\/lib\/[^/]+\.fixture\.json$/u,
  /^apps\/(?:web|backoffice)\/vitest\.config\.ts$/u,
  /^apps\/backend\/(?:test|rel)\//u,
  /^apps\/backend\/(?:Dockerfile|\.env\.example|config\/prod\.exs)$/u,
  /^apps\/backend\/lib\/phemera\/release\.ex$/u,
];

const SOURCE_ROOT = /^apps\/(?:web|backoffice|backend)\//u;

const TAG_RULES: readonly TagRule[] = [
  { path: /^apps\/backoffice\//u, tags: ["backoffice"] },
  { path: /backoffice/u, tags: ["backoffice"] },
  { path: /\/components\/charts\//u, tags: ["dashboard", "backoffice"] },
  { path: /dashboard|links-activity-chart/u, tags: ["dashboard"] },
  { path: /audience/u, tags: ["dashboard", "links"] },
  { path: /team|\/routes\/join\./u, tags: ["team", "link-page"] },
  {
    path: /link[-_]design|link-page|link-brand|custom[-_]domain/u,
    tags: ["link-page"],
  },
  { path: /group/u, tags: ["groups"] },
  {
    path: /device|assistant-access|\/components\/agents\//u,
    tags: ["devices", "links", "nearby"],
  },
  {
    path: /short[-_]link|link-(?:details|history|qr|keys|label|preview|events)|create-link|qr-code|\/routes\/s\.|password-options|sharing|moderation|retention/u,
    tags: ["links"],
  },
  {
    path: /secret|expir|zip|upload|object_store|local_blob/u,
    tags: ["links", "nearby"],
  },
  {
    path: /peer|room|transfer|nearby|composer|send-|message-notifications|copy-message|share-(?:target|shaders)|self-card|sound|audio|pulse-dot/u,
    tags: ["nearby"],
  },
  {
    path: /\/components\/account\/|account-(?:avatar|menu)|confirm-email|reset-password/u,
    tags: ["account"],
  },
  { path: /mailer/u, tags: ["account", "team"] },
  {
    path: /billing|plan-catalog|plan-showcase|\/components\/pricing\/|\/routes\/pricing/u,
    tags: ["pricing", "account"],
  },
  {
    path: /\/components\/docs\/|doc-page|\/routes\/(?:about|privacy|security|terms|es\/)|legal/u,
    tags: ["public"],
  },
  { path: /app-dock|theme-switch/u, tags: ["shell"] },
];

type Impact =
  | { readonly kind: "none" }
  | { readonly kind: "tags"; readonly tags: readonly Tag[] }
  | { readonly kind: "file"; readonly file: string }
  | { readonly kind: "everything"; readonly reason: string };

const toPosix = (path: string): string => path.split(nodePath.sep).join("/");

const impactOf = (file: string, projectDir: string): Impact => {
  if (projectDir !== "" && file.startsWith(`${projectDir}/`)) {
    const inProject = file.slice(projectDir.length + 1);
    if (inProject.startsWith("test/")) {
      return { file: inProject, kind: "file" };
    }
    return { kind: "everything", reason: `${file} is part of the e2e harness` };
  }
  if (UNREACHABLE_FROM_A_BROWSER.some((pattern) => pattern.test(file))) {
    return { kind: "none" };
  }
  if (!SOURCE_ROOT.test(file)) {
    return { kind: "everything", reason: `${file} is outside the mapped apps` };
  }
  const tags = TAG_RULES.filter((rule) => rule.path.test(file)).flatMap(
    (rule) => rule.tags
  );
  if (tags.length === 0) {
    return { kind: "everything", reason: `${file} is not mapped to a feature` };
  }
  return { kind: "tags", tags };
};

const keepAll = (reason: string): TestFilterResult => ({
  exclude: {},
  note: `runs everything: ${reason}`,
});

const judge = (
  tests: readonly TestFilterCandidate[],
  { changes, projectRoot }: TestFilterContext
): TestFilterResult => {
  const projectDir = toPosix(nodePath.relative(changes.root, projectRoot));
  const touchedTags = new Set<string>();
  const touchedFiles = new Set<string>();
  for (const file of changes.files) {
    const impact = impactOf(file, projectDir);
    if (impact.kind === "everything") {
      return keepAll(impact.reason);
    }
    if (impact.kind === "file") {
      touchedFiles.add(impact.file);
    }
    if (impact.kind === "tags") {
      for (const tag of impact.tags) {
        touchedTags.add(tag);
      }
    }
  }
  const exclude: Record<string, string> = {};
  const relevance: Record<string, number> = {};
  for (const test of tests) {
    const affected =
      touchedFiles.has(test.file) ||
      test.tags.some((tag) => touchedTags.has(tag));
    if (affected) {
      relevance[test.id] = 1;
    } else {
      exclude[test.id] =
        `no change touches ${test.tags.join(", ") || "its feature"}`;
    }
  }
  const areas =
    [...touchedTags, ...touchedFiles].join(", ") || "nothing a browser reaches";
  return { exclude, note: `changed areas: ${areas}`, relevance };
};

export const affectedTests: TestFilter = {
  filter: judge,
  name: "affected-features",
};
