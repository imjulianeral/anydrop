import { readFileSync } from "node:fs";

import { defineConfig } from "oxlint";
import core from "ultracite/oxlint/core";
import landmines from "ultracite/oxlint/landmines";
import react from "ultracite/oxlint/react";
import vitest from "ultracite/oxlint/vitest";

const COMPONENT_LIBRARIES = [
  "apps/web/src/components/ui/**",
  "apps/web/src/components/motion/**",
  "apps/web/src/components/agents/**",
  "apps/web/src/components/crafts/**",
  "apps/backoffice/src/components/ui/**",
  "apps/backoffice/src/components/motion/**",
];

const MOTION_TRANSFORM_KEYS = [
  "x",
  "y",
  "z",
  "scale",
  "scaleX",
  "scaleY",
  "rotate",
  "rotateX",
  "rotateY",
  "rotateZ",
  "originX",
  "originY",
];

const REGISTRY_COPIES = [
  ...COMPONENT_LIBRARIES,
  "apps/web/src/components/charts/**",
  "apps/web/src/components/shimmering-text.tsx",
  "apps/backoffice/src/components/charts/**",
  "apps/backoffice/src/components/shimmering-text.tsx",
];

const NO_COMMENTS = ["error", { allow: [], publicApi: [] }] as const;

const commentBaseline: Record<string, number> = JSON.parse(
  readFileSync(
    new URL("scripts/comments/baseline.json", import.meta.url),
    "utf-8"
  )
);

const BASELINED_FILES = Object.keys(commentBaseline).filter((file) =>
  /\.[cm]?[jt]sx?$/u.test(file)
);

const RATCHET_RUN = process.env.COMMENT_RATCHET === "1";

const TEST_FILES = [
  "**/*.test.ts",
  "**/*.test.tsx",
  "**/*.test-utils.ts",
  "**/*.test-utils.tsx",
  "**/*.fixture.ts",
];

export default defineConfig({
  extends: [core, react, vitest, landmines],
  ignorePatterns: [
    ...(core.ignorePatterns ?? []),
    "vendors/**",
    "apps/backend/**",
    ".*/skills/**",
    "apps/web/.impeccable/**",
    "apps/web/src/components/charts/**",
    "apps/web/src/components/shimmering-text.tsx",
    "apps/web/src/components/motion/number-ticker.tsx",
    "apps/backoffice/src/components/charts/**",
    "apps/backoffice/src/components/shimmering-text.tsx",
    "apps/backoffice/src/components/motion/number-ticker.tsx",
  ],
  jsPlugins: ["@shadcn/lint", ...(landmines.jsPlugins ?? [])],
  rules: {
    "landmines/no-comments": NO_COMMENTS,
    "landmines/no-explicit-return-types": "off",
  },
  overrides: [
    {
      files: TEST_FILES,
      rules: {
        "landmines/no-explicit-return-types": "error",
      },
    },
    {
      files: ["alchemy.run.ts"],
      rules: {
        "func-names": "off",
      },
    },
    {
      files: ["infra/**"],
      rules: {
        "filename-case": "off",
        "func-names": "off",
        "func-style": "off",
        "sort-keys": "off",
        "unicorn/filename-case": "off",
      },
    },
    {
      files: ["apps/web/**", "apps/backoffice/**"],
      rules: {
        "func-style": "off",
        "no-use-before-define": "off",
        "no-void": "off",
        "promise/always-return": ["error", { ignoreLastCallback: true }],
        "promise/avoid-new": "off",
        "promise/prefer-await-to-then": "off",
        "react/function-component-definition": "off",
        "shadcn/no-arbitrary-values": ["error", { allow: ["layout"] }],
        "shadcn/no-inline-styles": ["error", { allow: MOTION_TRANSFORM_KEYS }],
        "shadcn/no-raw-colors": "error",
        "shadcn/no-restyle": ["error", { allow: ["layout"] }],
        "shadcn/no-unknown-classes": "error",
        "shadcn/require-static-classes": "error",
        "sort-keys": "off",
      },
    },
    {
      files: COMPONENT_LIBRARIES,
      rules: {
        "landmines/no-silent-catch": "off",
        "shadcn/no-arbitrary-values": "off",
        "shadcn/no-restyle": "off",
        "shadcn/require-static-classes": "off",
      },
    },
    {
      files: [
        "apps/web/src/components/ui/**",
        "apps/backoffice/src/components/ui/**",
      ],
      rules: {
        "import/consistent-type-specifier-style": "off",
      },
    },
    {
      files: REGISTRY_COPIES,
      rules: {
        "landmines/no-comments": "off",
      },
    },
    ...(RATCHET_RUN || BASELINED_FILES.length === 0
      ? []
      : [
          {
            files: BASELINED_FILES,
            rules: {
              "landmines/no-comments": "off" as const,
            },
          },
        ]),
  ],
  settings: {
    shadcn: {
      ui: "#/components/ui",
    },
  },
});
