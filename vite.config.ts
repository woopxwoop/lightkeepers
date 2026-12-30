import adapter from "@sveltejs/adapter-node";
import { sentrySvelteKit } from "@sentry/sveltekit/vite";
import { sveltekit } from "@sveltejs/kit/vite";
import { defineConfig } from "vite";
import tailwindcss from "@tailwindcss/vite";

export default defineConfig({
  plugins: [
    sentrySvelteKit({
      org: "andrew-lou",
      project: "lightkeepers",
      authToken: process.env.SENTRY_AUTH_TOKEN,
    }),
    tailwindcss(),
    sveltekit({
      compilerOptions: { experimental: { async: true } },
      version: {
        // Poll for new deployments so client-side navigations hard-reload before stale chunks 404.
        pollInterval: 60_000,
      },

      // paths: {
      //   base: process.argv.includes("dev") ? "" : process.env.BASE_PATH,
      // },
      adapter: adapter({
        out: "build",
        precompress: true,
      }),
      tracing: { server: true },
    }),
  ],
  server: {
    // Added to SvelteKit's own list. Without it `vite dev` refuses the clips.
    fs: { allow: ["patch-notes"] },
    watch: {
      // The data pipeline (own repo) holds ~40k generated files; watching them
      // stalls dev startup for minutes. The app never imports from it.
      ignored: ["**/scripts/**"],
    },
  },
  build: {
    sourcemap: true,
  },
});
