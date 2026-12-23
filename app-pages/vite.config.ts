import { svelte } from "@sveltejs/vite-plugin-svelte";
import { createReadStream } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

const entry = fileURLToPath(new URL("src/main.svelte.ts", import.meta.url));

const ui = process.env.APP_UI;
const shell = ui || fileURLToPath(new URL("preview/shell", import.meta.url));
const assets = new Map([
  ["/style.css", "app-pages/preview/shell/style.css"],
  ["/Manrope.woff2", "static/fonts/Manrope.woff2"],
  ["/IBMPlexSans-SemiBold.woff2", "static/fonts/IBMPlexSans-SemiBold.woff2"],
  ["/lightkeepers-mark.png", "static/lightkeepers-mark.png"],
  ["/ShinShin.woff2", "src/lib/assets/fonts/ShinShin.woff2"],
  ["/shicon.woff", "src/lib/assets/fonts/shicon.woff"],
  ["/card-overlay.jpg", "src/lib/assets/enka-overlay.jpg"],
  ["/card-shade.svg", "src/lib/assets/enka-shade.svg"],
]);

// One script and one stylesheet, next to the handwritten pages in `app/ui`.
// The app's content policy blocks inline styles, so the CSS must stay a file.
export default defineConfig({
  plugins: [
    svelte({ emitCss: true }),
    {
      // `pnpm app:dev` runs the window's `main.js` with the pages as they are now.
      name: "live-pages",
      apply: "serve",
      enforce: "pre",
      configureServer(server) {
        if (ui) return;
        server.middlewares.use((req, res, next) => {
          const file = assets.get(req.url?.split("?")[0] ?? "");
          if (!file) return next();
          if (file.endsWith(".css")) res.setHeader("Content-Type", "text/css");
          if (file.endsWith(".svg")) res.setHeader("Content-Type", "image/svg+xml");
          const stream = createReadStream(new URL("../" + file, import.meta.url));
          stream.on("error", next);
          stream.pipe(res);
        });
      },
      resolveId: (id) => (id.endsWith("/pages/pages.js") ? entry : null),
    },
  ],
  resolve: { alias: { "@window": shell } },
  publicDir: ui || false,
  build: {
    outDir: ui ? join(ui, "pages") : "dist",
    emptyOutDir: true,
    copyPublicDir: false,
    target: "chrome120",
    lib: { entry, formats: ["es"], fileName: "pages", cssFileName: "pages" },
  },
  server: { fs: { allow: ["..", shell] } },
});
