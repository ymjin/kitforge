import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts", "src/legal/index.ts", "src/consent/index.ts", "src/withdrawal/index.ts", "src/notice/index.ts", "src/react/index.tsx"],
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  sourcemap: true,
  minify: false,
  platform: "neutral",
  external: ["react", "react/jsx-runtime"],
});
