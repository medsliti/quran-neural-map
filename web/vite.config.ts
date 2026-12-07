import { defineConfig } from "vite";

// GitHub Pages serves this project from /quran-neural-map/, so the base is
// absolute rather than "./": a relative base breaks on deep links such as
// /quran-neural-map/#/root/<root>, where the browser would resolve assets
// against the wrong directory.
export default defineConfig({
  base: "/quran-neural-map/",
  build: { outDir: "dist", sourcemap: true },
});
