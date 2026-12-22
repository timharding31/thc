import tailwindcss from "@tailwindcss/vite"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"

export default defineConfig({
  plugins: [react(), tailwindcss()],
  // The page's security policy blocks data: fonts, so never inline them.
  build: { assetsInlineLimit: 0 },
  server: {
    port: 4100,
    host: process.env.THC_DEV_HOST || "127.0.0.1",
    proxy: { "/api": { target: "http://127.0.0.1:4101" } },
  },
})
