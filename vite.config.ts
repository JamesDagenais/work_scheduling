import { defineConfig } from "vitest/config";
import { svelte } from "@sveltejs/vite-plugin-svelte";
import { viteSingleFile } from "vite-plugin-singlefile";

// Builds one self-contained HTML file (dist/Dienstplaner.html) that opens
// directly from disk via double-click, without a server or internet.
export default defineConfig({
  plugins: [svelte(), viteSingleFile()],
  build: {
    outDir: "dist",
    emptyOutDir: true,
    rollupOptions: { input: "Dienstplaner.html" },
  },
  test: {
    include: ["src/**/*.test.ts"],
  },
});
