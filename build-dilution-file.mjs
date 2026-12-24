/*
 * Copyright (C) 2025-2026 SheepChef (a.k.a. Haruka Hokuto)
 *
 * 这是一个源代码公开的软件。
 * 在遵守AIPL-1.2许可证的前提下，
 * 你可以自由复制，修改，分发，使用它。
 *
 * 查阅 Academic Innovation Protection License(AIPL) 来了解更多 .
 * 本作品应随附一份完整的 AIPL-1.2 许可证全文。
 *
 */

// 用法：
//   npm run pack:dilution                           -> 打包 dilution_corpus 到 dist-corpus/Std.dilution
//   npm run pack:dilution -- <语料目录> [输出目录或文件]
//   传入包含多个 Tier 子目录的路径（如 dilution_rulesets）时，自动打包全部子目录。

import { createHash } from "node:crypto";
import { access, mkdir, readdir, readFile, writeFile } from "node:fs/promises";
import { basename, dirname, join } from "node:path";
import { gzipSync } from "node:zlib";

async function hasManifest(dir) {
  try {
    await access(join(dir, "manifest.json"));
    return true;
  } catch {
    return false;
  }
}

async function resolveTierDirs(inputDir) {
  if (await hasManifest(inputDir)) return [inputDir];
  const entries = await readdir(inputDir, { withFileTypes: true });
  const dirs = [];
  for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
    if (
      (entry.isDirectory() || entry.isSymbolicLink()) &&
      (await hasManifest(join(inputDir, entry.name)))
    ) {
      dirs.push(join(inputDir, entry.name));
    }
  }
  if (!dirs.length) throw new Error(`No manifest.json found in: ${inputDir}`);
  return dirs;
}

async function packTier(tierDir, outputTarget, isExplicitFile, seenTiers) {
  const manifestRaw = await readFile(join(tierDir, "manifest.json"));
  const manifest = JSON.parse(manifestRaw.toString("utf8"));
  const files = manifest?.Storage?.Files;
  if (
    typeof manifest?.Tier !== "string" ||
    !/^[A-Za-z0-9._-]+$/.test(manifest.Tier) ||
    !files
  ) {
    throw new Error(`Invalid Dilution manifest in: ${tierDir}`);
  }
  if (!isExplicitFile && seenTiers.has(manifest.Tier)) {
    throw new Error(`Duplicate Dilution Tier: ${manifest.Tier}`);
  }
  seenTiers.add(manifest.Tier);

  // 直接把 manifest 与各 B/S/C（含分片）原始 JSON 各自 gzip 压缩后拼包
  const entries = [["manifest", gzipSync(manifestRaw)]];
  for (const type of ["B", "S", "C"]) {
    const entry = files[type];
    if (!entry) continue;
    const specs = Array.isArray(entry.Shards)
      ? [...entry.Shards].sort((a, b) => (a.Index ?? 0) - (b.Index ?? 0))
      : [entry];

    for (const spec of specs) {
      if (typeof spec?.File !== "string" || basename(spec.File) !== spec.File) {
        throw new Error(`Invalid Dilution file path: ${spec?.File}`);
      }
      const data = await readFile(join(tierDir, spec.File));
      if (
        (spec.ByteSize !== undefined && data.length !== spec.ByteSize) ||
        (spec.SHA256 !== undefined &&
          createHash("sha256").update(data).digest("hex") !== spec.SHA256)
      ) {
        throw new Error(`Dilution file size or SHA256 mismatch: ${spec.File}`);
      }
      entries.push([type, gzipSync(data)]);
    }
  }
  if (entries.length < 2) {
    throw new Error(`No valid B/S/C entries in: ${tierDir}`);
  }

  const headerBuf = Buffer.from(
    JSON.stringify({
      Tier: manifest.Tier,
      Parts: entries.map(([Name, data]) => ({ Name, Size: data.length })),
    }),
    "utf8"
  );
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32LE(headerBuf.length, 0);

  const outFile = isExplicitFile
    ? outputTarget
    : join(outputTarget, `${manifest.Tier}.dilution`);
  await mkdir(dirname(outFile), { recursive: true });
  const bundle = Buffer.concat([lenBuf, headerBuf, ...entries.map(([, d]) => d)]);
  await writeFile(outFile, bundle);

  console.log(
    `[Dilution Pack] ${manifest.Tier}: ${entries.length} parts, ${(
      bundle.length / 1048576
    ).toFixed(2)} MiB -> ${outFile}`
  );
}

const [, , inputDir = "dilution_corpus", outputTarget = "dist-corpus"] =
  process.argv;
const isExplicitFile = outputTarget.endsWith(".dilution");
const tierDirs = await resolveTierDirs(inputDir);

if (isExplicitFile && tierDirs.length > 1) {
  throw new Error("Output must be a directory when packing multiple tiers.");
}

const seenTiers = new Set();
for (const tierDir of tierDirs) {
  await packTier(tierDir, outputTarget, isExplicitFile, seenTiers);
}
