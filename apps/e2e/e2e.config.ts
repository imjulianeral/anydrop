import { web } from "@e2e-dev/web";
import type { E2EConfig } from "e2e";

import { affectedTests } from "./support/affected.ts";
import { backofficeUrl, testPassword, webUrl } from "./support/stack.config.ts";

const STACK_STARTUP_TIMEOUT_MS = 420_000;

const stack = {
  args: ["support/stack.ts"],
  env: { E2E_PASSWORD: testPassword },
  executable: "nub",
  inheritEnv: ["E2E_DATABASE_URL", "MISE_*", "MIX_*", "HEX_*", "LANG"],
  log: ".e2e/logs/stack.log",
  reuseExisting: true,
  startupTimeout: STACK_STARTUP_TIMEOUT_MS,
};

const engine = web({
  locale: "en-US",
  reducedMotion: "reduce",
  timezoneId: "UTC",
  viewport: { height: 900, width: 1440 },
});

export default {
  actionTimeout: 15_000,
  assertionTimeout: 10_000,
  credentials: {
    free: { password: testPassword, username: "free@e2e.test" },
    operator: { password: testPassword, username: "operator@e2e.test" },
    team: { password: testPassword, username: "team@e2e.test" },
  },
  filters: [affectedTests],
  projectId: "phemera",
  reporters: ["list", "junit"],
  targets: [
    {
      app: {
        command: stack,
        permissions: { "clipboard-read": "grant", "clipboard-write": "grant" },
        readyUrl: backofficeUrl,
        url: webUrl,
      },
      engine,
      name: "web",
    },
  ],
  tests: ["test/**/*.e2e.ts"],
  timeout: 90_000,
} satisfies E2EConfig;
