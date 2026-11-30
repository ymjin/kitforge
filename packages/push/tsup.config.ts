import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/server/index.ts", "src/client/index.ts", "src/capacitor/index.ts"],
  format: ["esm", "cjs"],
  dts: true,
  clean: true,
  sourcemap: true,
  minify: false,
  platform: "neutral",
  external: ["@capacitor/core", "@capacitor-firebase/messaging"],
});
