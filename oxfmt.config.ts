import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  ...ultracite,
  ignorePatterns: [
    ...(ultracite.ignorePatterns ?? []),
    "vendors/**",
    "apps/backend/**",
    ".agents/**",
    ".claude/**",
    "apps/web/.impeccable/**",
  ],
});
