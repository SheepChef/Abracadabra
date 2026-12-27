/// <reference types="vitest/config" />
import { defineConfig } from "vite";
import fs from "fs";
import path from "path";

let outDir = "";
let configStore;

const target = {
  main: {
    entry: "./src/javascript/main.js",
    name: "abracadabra-cn",
    fileName: "abracadabra-cn",
  },
  wasm: {
    entry: "./javy-wrapper.js",
    name: "abracadabra-cn-javy",
    fileName: "abracadabra-cn-javy",
    outDir: "dist-javy",
  },
};

const targetName = process.env.BUILD_TARGET || "main";
const current = target[targetName] || target["main"];

export default defineConfig({
  // 配置选项
  test: {
    coverage: {
      exclude: [
        "vite.config.js",
        "dist",
        "javy-wrapper.js",
        "src/javascript/unishox2.js",
        "src/javascript/CSPRNGHelper.js",
        "src/javascript/otplib.d.ts",
        "docs",
        "src/javascript/main.d.ts",
        "src/javascript/utils.js",
        "src/javascript/utils_next.js",
      ],
    },
  },
  build: {
    outDir: current.outDir, // 将打包后的文件输出到 dist 目录
    minify: true,
    sourcemap: true,
    lib: {
      entry: current.entry,
      name: current.name,
      fileName: current.fileName,
    },
    rollupOptions: {
      external: ["crypto"],
    },
  },
  plugins: [
    {
      name: "Abracadabra-Javy-Artifact",
      apply: "build", // 只在生产构建时生效
      configResolved(config) {
        // 保存最终输出目录路径
        outDir = path.resolve(config.root, config.build.outDir);
        configStore = config;
      },
      async closeBundle() {
        // 复制 TypeScript 声明文件到输出目录
        if (current === target.main) {
          const dtsSourcePath = path.join(
            configStore.root,
            "src/javascript/main.d.ts"
          );
          const dtsTargetPath = path.join(outDir, "abracadabra-cn.d.ts");
          fs.copyFileSync(dtsSourcePath, dtsTargetPath);
        } else {
          fs.mkdirSync(path.join(configStore.root, "dist"), {
            recursive: true,
          });
        }
      },
    },
  ],
});
