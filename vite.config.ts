import { defineConfig, type Plugin } from "vite";
import { cpSync, existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";

/** Ships pdf.js fonts, character maps and decoders so PDFs render offline. */
function pdfAssets(): Plugin {
  const root = resolve(__dirname, "node_modules/pdfjs-dist");
  const parts = ["standard_fonts", "cmaps", "wasm"];
  return {
    name: "pdfjs-assets",
    configureServer(server) {
      server.middlewares.use("/pdfjs", (req, res, next) => {
        const file = resolve(root, "." + decodeURIComponent(req.url ?? ""));
        if (!file.startsWith(root) || !existsSync(file)) return next();
        res.setHeader("Content-Type", "application/octet-stream");
        res.end(readFileSync(file));
      });
    },
    writeBundle(options) {
      for (const part of parts)
        cpSync(resolve(root, part), resolve(options.dir ?? "dist", "pdfjs", part), {
          recursive: true,
        });
    },
  };
}

export default defineConfig({
  plugins: [pdfAssets()],
  server: {
    fs: {
      deny: ["**/.env", "**/.env.*", "**/*.{crt,pem}", "**/.git/**", "**/.native/**", "**/src-tauri/**"],
    },
    watch: { ignored: ["**/.native/**", "**/src-tauri/**"] },
  },
});
