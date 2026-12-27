// 保留原测试文件中 readFileSync、DilutionCorpus、DilutionConfig、Abracadabra 等导入。

import { expect, test, bench } from "vitest";

import { Abracadabra } from "./main";
import { DilutionConfig } from "./CoreHandler";
import { DilutionCorpus } from "./ChineseDilutionHelper";

let DilutionTestCorpus = null;

function GetDilutionTestCorpus() {
  return new DilutionCorpus();
}

const DilutionTestStyles = [
  ["ALL", "ALL"],
  ["ESSAY", "ALL"],
  ["LYRIC", "ALL"],
  ["POEM", "ALL"],
  ["POEM", "FOUR"],
  ["POEM", "FIVE"],
  ["POEM", "SEVEN"],
];

const DilutionTestInputs = [
  "测试。",
  "中文、English、123。",
  "换行测试：第一行\n第二行。",
  "繁简与标点：天地玄黄，宇宙洪荒！",
  "混合输入：中文、English、123、emoji 🌙。\n再来一行。",
];

test("Dilution 默认配置与文档一致", () => {
  expect(new DilutionConfig()).toMatchObject({
    Enable: false,
    DilutionTargetRate: 0.18,
    PoemAutoLineBreak: false,
    StyleRandomIndex: 90,
  });
});

// 每种文体组合都覆盖采样、载荷分布、标点、繁体四个开关的全部组合。
const StyleCount = DilutionTestStyles.length;
test.each(Array.from({ length: StyleCount * 16 }, (_, Round) => Round))(
  "Dilution Roundtrip #%i",
  { timeout: 30000 },
  (Round) => {
    const [FilterMode, PoemFilterMode] = DilutionTestStyles[Round % StyleCount];
    const Flags = Math.floor(Round / StyleCount);
    const SampleMode = Flags & 1 ? "RANDOM" : "SMART";
    const PayloadDistribution = Flags & 2 ? "CONCENTRATE" : "UNIFORM";
    const Input = `Round ${Round}: ${
      DilutionTestInputs[Round % DilutionTestInputs.length]
    }`;
    const Password = "DILUTION-TEST";

    const Encoder = new Abracadabra();
    let DliutionConfigObj = new DilutionConfig(
      true,
      [0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8][Math.floor(Round) % 9],
      FilterMode,
      PoemFilterMode,
      SampleMode,
      PayloadDistribution,
      GetDilutionTestCorpus(),
      Math.floor(Round / 24) % 2 === 0,
      50
    );
    DliutionConfigObj.ForceFallBackSearch = Math.floor(Round / 24) % 2 === 0;
    Encoder.WenyanInput(Input, "ENCRYPT", Password, {
      PunctuationMark: (Flags & 4) === 0,
      Traditional: (Flags & 8) !== 0,
      RandomIndex: [0, 25, 50, 75, 100][Math.floor(Round / 5) % 5],
      RandomParagraphing: [20, 40],
      DilutionConfig: DliutionConfigObj,
    });

    const Ciphertext = Encoder.Output();
    expect(Ciphertext.length).toBeGreaterThan(0);

    const Decoder = new Abracadabra();
    Decoder.WenyanInput(Ciphertext, "DECRYPT", Password);
    expect(Decoder.Output()).toBe(Input);
  }
);

test("Dilution 和 FlexibleTransfer 联合测试", () => {
  const Corpus = GetDilutionTestCorpus();
  expect(Corpus instanceof DilutionCorpus).toBe(true);
  expect(Object.getPrototypeOf(Corpus)).toBe(DilutionCorpus.prototype);
  expect(Object.getPrototypeOf(DilutionCorpus.prototype)).toBeNull();

  const Input =
    "57004cf6-c72a-4f99-96bb-c9b14f67b53b50669cfc-1811-45e0-9ff3-db122101aac9037e47c3-9361-4eb4-925e-8dcb63812c9df426eec7-ebe8-4166-93b2-f4d51c3337b8c7131e27-7382-4f5f-b2db-894f2fed9e5b";
  const Password = "PLAIN-CONFIG-TEST";

  const PlainEnc = new Abracadabra();
  PlainEnc.WenyanInput(Input, "ENCRYPT", Password, {
    DilutionConfig: {
      Enable: true,
      DilutionTargetRate: 0.25,
      FilterMode: "POEM",
      PoemFilterMode: "FIVE",
    },
  });
  const PlainCipher = PlainEnc.Output();
  const PlainDec = new Abracadabra();
  PlainDec.WenyanInput(PlainCipher, "DECRYPT", Password);
  expect(PlainDec.Output()).toBe(Input);

  const FlexEnc = new Abracadabra();
  FlexEnc.WenyanInput(
    Input.repeat(5),
    "ENCRYPT",
    Password,
    {
      DilutionConfig: { Enable: true, Corpus },
    },
    {
      FlexibleTransfer: {
        Enable: true,
        UseAONT: true,
        RandomParagraphing: [10, 30],
      },
    }
  );
  const FlexCipher = FlexEnc.Output().join("");
  const FlexDec = new Abracadabra();
  FlexDec.WenyanInput(FlexCipher, "DECRYPT", Password);
  expect(FlexDec.Output()).toEqual([Input.repeat(5)]);

  const BadConfigs = [
    { Enable: "yes" },
    { Enable: true, DilutionTargetRate: 0.123 },
    { Enable: true, DilutionTargetRate: 0 },
    { Enable: true, FilterMode: "BAD" },
    { Enable: true, PoemFilterMode: "SIX" },
    { Enable: true, SampleMode: "OTHER" },
    { Enable: true, PayloadDistribution: "OTHER" },
    { Enable: true, PoemAutoLineBreak: 1 },
    { Enable: true, StyleRandomIndex: 101 },
    {
      Enable: true,
      Corpus: { Tier: Corpus.Tier, B: Corpus.B, S: Corpus.S, C: Corpus.C },
    },
  ];

  for (const BadConfig of BadConfigs) {
    expect(() =>
      PlainEnc.WenyanInput(Input, "ENCRYPT", Password, {
        DilutionConfig: BadConfig,
      })
    ).toThrow();
  }
});
