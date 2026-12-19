import { defineConfig } from "vite";

export default defineConfig({
  server: {
    fs: {
      deny: ["**/.env", "**/.env.*", "**/*.{crt,pem}", "**/.git/**", "**/.native/**", "**/src-tauri/**"],
    },
    watch: { ignored: ["**/.native/**", "**/src-tauri/**"] },
  },
});
