import { defineConfig } from "vite";

// Vite serves the src/ folder and builds it into src/dist for Tauri to bundle.
export default defineConfig({
  root: "src",
  build: {
    outDir: "dist",
    emptyOutDir: true,
  },
  server: {
    port: 1420,
    strictPort: true,
  },
  clearScreen: false,
});
