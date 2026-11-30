import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/agent/index.ts", "src/lambda/index.ts", "src/client/index.ts", "src/contract/index.ts"],
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  sourcemap: true,
  minify: false,
  platform: "neutral",
  external: ["@ymjin/core"],
});
