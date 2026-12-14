import babel from "@rolldown/plugin-babel";
import tailwindcss from "@tailwindcss/vite";
import { devtools } from "@tanstack/devtools-vite";
import { tanstackRouter } from "@tanstack/router-plugin/vite";
import viteReact, { reactCompilerPreset } from "@vitejs/plugin-react";
import { defineConfig, loadEnv } from "vite";

import { apiDevPort, backofficePort } from "../../infra/ports.ts";

const DEVTOOLS_BUS_PORT = 4207;

const config = defineConfig(({ mode }) => ({
  resolve: { tsconfigPaths: true },
  optimizeDeps: {
    include: ["react/compiler-runtime"],
  },
  plugins: [
    devtools({ eventBusConfig: { port: DEVTOOLS_BUS_PORT } }),
    tailwindcss(),
    tanstackRouter({ target: "react", autoCodeSplitting: true }),
    viteReact(),
    babel({ presets: [reactCompilerPreset()] }),
  ],
  server: {
    port: backofficePort,
    proxy: {
      "/auth": {
        target:
          process.env.ALCHEMY_CLOUDFLARE_VITE_INJECTED === "1"
            ? `http://localhost:${apiDevPort}`
            : process.env.VITE_API_URL ||
              loadEnv(mode, process.cwd(), "VITE_").VITE_API_URL ||
              "http://localhost:4000",
        changeOrigin: true,
      },
    },
  },
}));

export default config;
