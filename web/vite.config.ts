import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Dev: proxy /api to the Express backend on :5173.
// Prod: `vite build` → dist/, served by Express at the same origin (so /api is same-origin).
export default defineConfig({
  plugins: [react()],
  server: { port: 5174, proxy: { "/api": "http://localhost:5173" } },
  build: { outDir: "dist", emptyOutDir: true },
});
