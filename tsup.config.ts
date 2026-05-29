import { defineConfig } from "tsup";
import { readFileSync } from "node:fs";

const pkg = JSON.parse(readFileSync("./package.json", "utf-8"));

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["esm"],
  target: "node18",
  clean: true,
  sourcemap: true,
  // The bin entry needs a shebang; tsup prepends it so source files stay clean.
  banner: { js: "#!/usr/bin/env node" },
  define: {
    PKG_VERSION: JSON.stringify(pkg.version),
  },
});
