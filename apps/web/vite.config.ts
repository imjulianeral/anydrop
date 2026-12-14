import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";
import { configDefaults } from "vitest/config";

import { apiDevPort } from "../../infra/ports.ts";
import { seo } from "./build/seo.ts";
import { serviceWorker } from "./build/service-worker.ts";

const BROWSER_TESTS = [
  "src/lib/auth-passkeys.test.ts",
  "src/lib/auth.test.ts",
  "src/lib/device-crypto.test.ts",
  "src/lib/legacy-storage.test.ts",
  "src/lib/link-design.test.ts",
  "src/lib/link-keys.test.ts",
  "src/lib/plans.test.ts",
];

const config = defineConfig(({ mode }) => ({
  resolve: { tsconfigPaths: true },
  optimizeDeps: {
    include: [
      "react/compiler-runtime",
      "recharts",
      "hash-wasm",
      "libsodium-wrappers",
    ],
  },
  plugins: [
    devtools(),
    tailwindcss(),
    tanstackRouter({
      target: "react",
      autoCodeSplitting: true,
      codeSplittingOptions: {
        splitBehavior: ({ routeId }) => {
          if (routeId === "/s/$code") {
            return [];
          }
        },
      },
    }),
    viteReact(),
    babel({ presets: [reactCompilerPreset()] }),
    seo(),
    serviceWorker(),
  ],
  test: {
    projects: [
      {
        extends: true,
        test: {
          name: "node",
          environment: "node",
          exclude: [...configDefaults.exclude, ...BROWSER_TESTS],
        },
      },
      {
        extends: true,
        test: {
          name: "browser",
          environment: "happy-dom",
          include: BROWSER_TESTS,
        },
      },
    ],
  },
  server: {
    port: 3000,
    proxy: Object.fromEntries(
      ["/auth", "/media"].map((path) => [
        path,
        {
          target:
            process.env.ALCHEMY_CLOUDFLARE_VITE_INJECTED === "1"
              ? `http://localhost:${apiDevPort}`
              : process.env.VITE_API_URL ||
                loadEnv(mode, process.cwd(), "VITE_").VITE_API_URL ||
                "http://localhost:4000",
          changeOrigin: true,
        },
      ])
    ),
  },
}));

export default config;
