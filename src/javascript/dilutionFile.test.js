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

import { expect, test } from "vitest";
import { gzipSync } from "node:zlib";
import { Abracadabra } from "./main.js";

const Corpus = Abracadabra.DilutionCorpus;
const sentence = "1/5/0.20/S/春/眠/不/觉/N";

function makeBundle(headerObj, rawParts) {
  const headerBuf = Buffer.from(JSON.stringify(headerObj), "utf8");
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32LE(headerBuf.length, 0);
  return Buffer.concat([lenBuf, headerBuf, ...rawParts]);
}

test(
  "Std 单文件无损保留全部 12 万条句式和运行时元数据",
  { timeout: 30000 },
  async () => {
    const source = new Corpus();
    const bytes = source.toBytes();
    const loaded = await Corpus.fromFile(new File([bytes], "Std.dilution"));
    expect(loaded).toBeInstanceOf(Corpus);
    expect(loaded).toEqual(source);
    const config = new Abracadabra.DilutionConfig(
      true,
      0.18,
      "ALL",
      "ALL",
      "SMART",
      "UNIFORM",
      loaded
    );
    expect(config.Corpus).toBe(loaded);
  }
);

test("支持分片打包与合并，未提供的文体仍为 null", () => {
  const m = gzipSync(JSON.stringify({ Tier: "Mini" }));
  const s1 = gzipSync(
    JSON.stringify({
      Metadata: { Tier: "Mini", SentenceType: "S", SentenceCount: 2 },
      Sentences: [sentence],
    })
  );
  const s2 = gzipSync(
    JSON.stringify({ Sentences: ["1/5/0.20/S/处/处/闻/啼/N"] })
  );
  const bundle = makeBundle(
    {
      Tier: "Mini",
      Extra: "ignored",
      Parts: [
        { Name: "manifest", Size: m.length },
        { Name: "S", Size: s1.length },
        { Name: "S", Size: s2.length },
        { Name: "FutureType", Size: 0 },
      ],
    },
    [m, s1, s2]
  );

  const loaded = Corpus.fromBytes(bundle);
  expect(loaded.Tier).toBe("Mini");
  expect(loaded.B).toBeNull();
  expect(loaded.C).toBeNull();
  expect(loaded.S.Sentences).toEqual([sentence, "1/5/0.20/S/处/处/闻/啼/N"]);
});

test("支持 Buffer 子视图、ArrayBuffer、Blob 与旧式 arrayBuffer", async () => {
  const source = new Corpus({ Tier: "Mini" }, null, {
    Metadata: { Tier: "Mini", SentenceType: "S", SentenceCount: 1 },
    Sentences: [sentence],
  });
  const data = Buffer.from(source.toBytes());
  const view = Buffer.concat([Buffer.from([0]), data, Buffer.from([0])]).subarray(1, -1);

  expect(Corpus.fromBytes(view)).toEqual(source);
  expect(Corpus.fromBytes(Uint8Array.from(view).buffer)).toEqual(source);
  expect(await Corpus.fromFile(view)).toEqual(source);
  expect(await Corpus.fromFile(new Blob([view]))).toEqual(source);
  expect(
    await Corpus.fromFile({ arrayBuffer: async () => Uint8Array.from(view).buffer })
  ).toEqual(source);
});

test("拒绝损坏、截断或附加数据的包，不触发 Std 回落", async () => {
  const source = new Corpus({ Tier: "Mini" }, null, {
    Metadata: { Tier: "Mini", SentenceType: "S", SentenceCount: 1 },
    Sentences: [sentence],
  });
  const data = Buffer.from(source.toBytes());
  const corrupt = Buffer.from(data);
  corrupt[corrupt.length - 1] ^= 1;

  const validS = gzipSync(
    JSON.stringify({
      Metadata: { Tier: "Mini", SentenceType: "S", SentenceCount: 1 },
      Sentences: [sentence],
    })
  );
  const validM = gzipSync(JSON.stringify({ Tier: "Mini" }));
  const emptyM = gzipSync("{}");

  for (const input of [
    Buffer.alloc(0),
    Buffer.from("{}"),
    corrupt,
    data.subarray(0, -1),
    Buffer.concat([data, Buffer.from([0])]),
    makeBundle({ Parts: [] }, []),
    makeBundle({ Parts: [{ Name: "manifest", Size: 2 }] }, [gzipSync("{}")]),
    // 空 Manifest 不可静默回落到 Std
    makeBundle(
      {
        Tier: "Mini",
        Parts: [
          { Name: "manifest", Size: emptyM.length },
          { Name: "S", Size: validS.length },
        ],
      },
      [emptyM, validS]
    ),
    // Header.Tier 与 Manifest.Tier 不一致
    makeBundle(
      {
        Tier: "Ultra",
        Parts: [
          { Name: "manifest", Size: validM.length },
          { Name: "S", Size: validS.length },
        ],
      },
      [validM, validS]
    ),
    // 重复 Manifest
    makeBundle(
      {
        Tier: "Mini",
        Parts: [
          { Name: "manifest", Size: validM.length },
          { Name: "manifest", Size: validM.length },
          { Name: "S", Size: validS.length },
        ],
      },
      [validM, validM, validS]
    ),
  ]) {
    expect(() => Corpus.fromBytes(input)).toThrow();
    await expect(Corpus.fromFile(new Blob([input]))).rejects.toThrow();
  }
  await expect(Corpus.fromFile("Std.dilution")).rejects.toThrow(TypeError);
  expect(new Corpus({ Tier: "Mini" }).Tier).toBe("Std");
});
