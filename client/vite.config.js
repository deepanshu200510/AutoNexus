import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// During development the React app runs on :5173 and forwards every /api
// request to the Express server on :5000, so no CORS setup is needed.
export default defineConfig({
    plugins: [react()],
    server: {
        port: 5173,
        proxy: {
            "/api": {
                target: "http://localhost:5000",
                changeOrigin: true
            }
        }
    },
    build: {
        outDir: "dist",
        sourcemap: false
    }
});
