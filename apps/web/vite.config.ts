import { reactRouter } from "@react-router/dev/vite";
import tailwindcss from "@tailwindcss/vite";
import { defineConfig } from "vite";

export default defineConfig({
  // The React Router plugin can't run inside Vitest; tests don't need it.
  plugins: [tailwindcss(), !process.env.VITEST && reactRouter()],
  server: {
    // `pnpm dev` runs the Worker (wrangler dev, :8787) next to Vite. Same
    // origin through the proxy, so the API's cookies work as in production.
    proxy: { "/api": { target: "http://127.0.0.1:8787", changeOrigin: false } },
  },
});
