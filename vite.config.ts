import { defineConfig } from "vitest/config";

export default defineConfig({
  clearScreen: false,
  server: {
    port: 5173,
    strictPort: true
  },
  build: {
    target: "es2022",
    outDir: "dist",
    sourcemap: false
  },
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"]
  }
});
