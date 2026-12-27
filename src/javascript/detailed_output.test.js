import { describe, expect, test, vi } from "vitest";
import { Base64 } from "js-base64";
import { Abracadabra } from "./main.js";
import { Enc, ADVANCED_ENC_MAGIC } from "./CoreHandler.js";
import * as EncryptHelper from "./EncryptHelper.js";
import { WenyanSimulator } from "./ChineseMappingHelper.js";
import {
  stringToUint8Array,
  packFlexibleTransferConfig,
  AddPadding,
  RemovePadding,
  insertEncryptMarks,
} from "./Misc.js";

const utf8ByteLength = (str) => new TextEncoder().encode(str).byteLength;
const codePointLength = (str) => Array.from(str).length;

function makeRawWenyanText(payloadStr, key = "ABRACADABRA") {
  const sim = new WenyanSimulator(key);
  return sim.enMap(payloadStr, true, 50, [20, 80], false, false, false);
}

function makeFlexSegment(
  base64Payload,
  messageID,
  serialNumber,
  useAONT,
  key = "ABRACADABRA"
) {
  return insertEncryptMarks(
    base64Payload,
    null,
    packFlexibleTransferConfig,
    { MessageID: messageID, RecursionSeqNum: serialNumber, UseAONT: useAONT },
    key
  );
}

function makeValidFlexPlainSegment(
  bytes,
  messageID,
  serialNumber,
  useAONT = false,
  key = "ABRACADABRA",
  adv = undefined
) {
  const res = Enc(
    { output: bytes },
    key,
    { PunctuationMark: true, RandomIndex: 50, RandomParagraphing: [20, 80] },
    adv || { Enable: false }
  );
  const sim = new WenyanSimulator(key);
  const base64 = sim.deMap(res.StringData, key);
  const marked = makeFlexSegment(base64, messageID, serialNumber, useAONT, key);
  return makeRawWenyanText(marked, key);
}

function makeTamperedHMACFlexSegment(
  bytes,
  messageID,
  serialNumber,
  key = "ABRACADABRA"
) {
  const res = Enc(
    { output: bytes },
    key,
    { PunctuationMark: true, RandomIndex: 50, RandomParagraphing: [20, 80] },
    {
      Enable: true,
      UseStrongIV: true,
      UseHMAC: true,
      UsePBKDF2: false,
      UseTOTP: false,
    }
  );
  const sim = new WenyanSimulator(key);
  const raw = sim.deMap(res.StringData, key);
  const idx = raw.indexOf(ADVANCED_ENC_MAGIC);
  const withoutMagic = raw.slice(0, idx) + raw.slice(idx + 2);
  const buf = Base64.toUint8Array(AddPadding(withoutMagic));
  buf[0] ^= 0xff;
  const tamperedB64 = RemovePadding(Base64.fromUint8Array(buf));
  const withMagic = ADVANCED_ENC_MAGIC + tamperedB64;
  const marked = makeFlexSegment(
    withMagic,
    messageID,
    serialNumber,
    false,
    key
  );
  return makeRawWenyanText(marked, key);
}

function assertStatsMath(stats, expectedInputBytes) {
  expect(stats).not.toBeNull();
  expect(Object.keys(stats).sort()).toEqual([
    "BitsPerCharacter",
    "BitsPerPayloadCharacter",
    "ExpansionRatio",
    "InputByteLength",
    "OutputByteLength",
    "OutputCharacterCount",
    "PayloadCharacterCount",
    "PayloadRatio",
  ]);
  expect(stats.InputByteLength).toBe(expectedInputBytes);
  expect(stats.OutputCharacterCount).toBeGreaterThan(0);
  expect(stats.PayloadCharacterCount).toBeGreaterThan(0);
  expect(stats.PayloadRatio).toBe(
    stats.PayloadCharacterCount / stats.OutputCharacterCount
  );
  expect(stats.BitsPerCharacter).toBe(
    (8 * stats.InputByteLength) / stats.OutputCharacterCount
  );
  expect(stats.BitsPerPayloadCharacter).toBe(
    (8 * stats.InputByteLength) / stats.PayloadCharacterCount
  );
  expect(stats.ExpansionRatio).toBe(
    expectedInputBytes === 0
      ? null
      : stats.OutputByteLength / expectedInputBytes
  );
}

function assertMetadataWhitelist(meta) {
  expect(Object.keys(meta).sort()).toEqual([
    "ByteLength",
    "Encryption",
    "FlexibleTransfer",
    "HMACStatus",
  ]);
  if (meta.Encryption !== null) {
    expect(Object.keys(meta.Encryption).sort()).toEqual([
      "Advanced",
      "TOTPTimeStep",
      "UseHMAC",
      "UsePBKDF2",
      "UseStrongIV",
      "UseTOTP",
    ]);
  }
  if (meta.FlexibleTransfer !== null) {
    expect(Object.keys(meta.FlexibleTransfer).sort()).toEqual([
      "FailedSerialNumbers",
      "MessageID",
      "ReceivedSerialNumbers",
      "UseAONT",
    ]);
  }
}

describe("Output({ Detailed: true }) & Metadata & PayloadStatistics", () => {
  test(
    "legacy Output() ignores non-true Detailed options",
    { timeout: 100000 },
    () => {
      const abra = new Abracadabra();
      abra.WenyanInput("hello", "ENCRYPT", "KEY");
      const baseline = abra.Output();
      expect(typeof baseline).toBe("string");
      for (const opt of [
        undefined,
        null,
        true,
        {},
        { Detailed: false },
        { Detailed: 1 },
        { Detailed: "true" },
      ]) {
        expect(abra.Output(opt)).toBe(baseline);
      }
    }
  );

  test("empty text, CJK + emoji, surrogate pairs, and invalid UTF-8 bytes", () => {
    const textAbra = new Abracadabra();
    for (const sample of ["", "天地玄黄🌙🚀", "𠮷野家"]) {
      textAbra.WenyanInput(sample, "ENCRYPT", "K1");
      const cipher = textAbra.Output();
      const encDetail = textAbra.Output({ Detailed: true });
      expect(encDetail.Operation).toBe("ENCRYPT");
      expect(encDetail.Format).toBe("WENYAN");
      expect(encDetail.Items).toHaveLength(1);
      expect(encDetail.Items[0].Data).toBe(cipher);
      expect(encDetail.Items[0].Metadata).toBeNull();
      expect(encDetail.Items[0].Issues).toEqual([]);
      assertStatsMath(
        encDetail.Items[0].PayloadStatistics,
        utf8ByteLength(sample)
      );
      expect(encDetail.Items[0].PayloadStatistics.OutputByteLength).toBe(
        utf8ByteLength(cipher)
      );
      expect(encDetail.Items[0].PayloadStatistics.OutputCharacterCount).toBe(
        codePointLength(cipher)
      );
      expect(encDetail.PayloadStatistics).toEqual(
        encDetail.Items[0].PayloadStatistics
      );
      expect(encDetail.PayloadStatistics).not.toBe(
        encDetail.Items[0].PayloadStatistics
      );

      textAbra.WenyanInput(cipher, "DECRYPT", "K1");
      const plain = textAbra.Output();
      expect(plain).toBe(sample);
      const decDetail = textAbra.Output({ Detailed: true });
      expect(decDetail.Operation).toBe("DECRYPT");
      expect(decDetail.Format).toBe("WENYAN");
      expect(decDetail.Items[0].Data).toBe(sample);
      expect(decDetail.Items[0].Metadata.ByteLength).toBe(
        utf8ByteLength(sample)
      );
      if (sample.length > 0) {
        expect(decDetail.Items[0].Metadata.ByteLength).not.toBe(sample.length);
      }
      assertMetadataWhitelist(decDetail.Items[0].Metadata);
      assertStatsMath(
        decDetail.Items[0].PayloadStatistics,
        utf8ByteLength(sample)
      );
      expect(decDetail.PayloadStatistics).toEqual(
        decDetail.Items[0].PayloadStatistics
      );
      expect(decDetail.PayloadStatistics).not.toBe(
        decDetail.Items[0].PayloadStatistics
      );
    }

    const invalidUtf8 = new Uint8Array([0xff, 0xfe, 0x80, 0x00, 0xc0, 0xaf]);
    const binAbra = new Abracadabra("UINT8", "UINT8");
    binAbra.WenyanInput(invalidUtf8, "ENCRYPT", "K2");
    const cipherBytes = binAbra.Output();
    binAbra.WenyanInput(cipherBytes, "DECRYPT", "K2");
    const legacyOut = binAbra.Output();
    expect(legacyOut).toStrictEqual(invalidUtf8);
    const decDetail = binAbra.Output({ Detailed: true });
    expect(decDetail.Items[0].Data).toStrictEqual(invalidUtf8);
    expect(decDetail.Items[0].Data).not.toBe(legacyOut);
    expect(decDetail.Items[0].Metadata.ByteLength).toBe(invalidUtf8.byteLength);
    assertStatsMath(
      decDetail.Items[0].PayloadStatistics,
      invalidUtf8.byteLength
    );
  });

  test(
    "basic, advanced without HMAC, advanced with HMAC, and TOTP step 0",
    { timeout: 100000 },
    () => {
      const abra = new Abracadabra();
      const cases = [
        {
          name: "basic",
          adv: { Enable: false },
          expectedEnc: {
            Advanced: false,
            UseStrongIV: false,
            UsePBKDF2: false,
            UseTOTP: false,
            TOTPTimeStep: null,
            UseHMAC: false,
          },
          expectedHMAC: "NOT_USED",
        },
        {
          name: "advanced no HMAC",
          adv: {
            Enable: true,
            UseStrongIV: false,
            UseHMAC: false,
            UsePBKDF2: false,
            UseTOTP: false,
          },
          expectedEnc: {
            Advanced: true,
            UseStrongIV: false,
            UsePBKDF2: false,
            UseTOTP: false,
            TOTPTimeStep: null,
            UseHMAC: false,
          },
          expectedHMAC: "NOT_USED",
        },
        {
          name: "advanced with HMAC and TOTP step 0",
          adv: {
            Enable: true,
            UseStrongIV: true,
            UseHMAC: true,
            UsePBKDF2: true,
            UseTOTP: true,
            TOTPTimeStep: 0,
            TOTPEpoch: 1767928233717,
            TOTPBaseKey: "https://example.test",
          },
          expectedEnc: {
            Advanced: true,
            UseStrongIV: true,
            UsePBKDF2: true,
            UseTOTP: true,
            TOTPTimeStep: 0,
            UseHMAC: true,
          },
          expectedHMAC: "VERIFIED",
        },
      ];

      for (const c of cases) {
        abra.WenyanInput("same plaintext", "ENCRYPT", "SECRET-KEY", {}, c.adv);
        const cipher = abra.Output();
        abra.WenyanInput(cipher, "DECRYPT", "SECRET-KEY", undefined, {
          TOTPEpoch: c.adv.TOTPEpoch,
          TOTPBaseKey: c.adv.TOTPBaseKey,
        });
        const detail = abra.Output({ Detailed: true });
        const meta = detail.Items[0].Metadata;
        assertMetadataWhitelist(meta);
        expect(meta.Encryption).toEqual(c.expectedEnc);
        expect(meta.HMACStatus).toBe(c.expectedHMAC);
        expect(meta.FlexibleTransfer).toBeNull();
        expect(JSON.stringify(meta)).not.toContain("SECRET-KEY");
        expect(JSON.stringify(meta)).not.toContain("example.test");
      }
    }
  );

  test("alternating instances and defensive cloning isolation", () => {
    const a1 = new Abracadabra("UINT8", "UINT8");
    const a2 = new Abracadabra("UINT8", "UINT8");
    const payload = new Uint8Array([1, 2, 3, 4, 5]);

    a1.WenyanInput(payload, "ENCRYPT", "K1", {}, { Enable: false });
    const c1 = a1.Output();
    a2.WenyanInput(
      payload,
      "ENCRYPT",
      "K2",
      {},
      { Enable: true, UseStrongIV: true, UseHMAC: true }
    );
    const c2 = a2.Output();

    a1.WenyanInput(c1, "DECRYPT", "K1");
    a2.WenyanInput(c2, "DECRYPT", "K2");

    const d1 = a1.Output({ Detailed: true });
    const d2 = a2.Output({ Detailed: true });

    expect(d1.Items[0].Metadata.Encryption.Advanced).toBe(false);
    expect(d1.Items[0].Metadata.HMACStatus).toBe("NOT_USED");
    expect(d2.Items[0].Metadata.Encryption.Advanced).toBe(true);
    expect(d2.Items[0].Metadata.HMACStatus).toBe("VERIFIED");

    d1.Items[0].Data[0] = 99;
    d1.Items[0].Metadata.Encryption.Advanced = true;
    d1.Items[0].PayloadStatistics.InputByteLength = 999;
    d1.Items[0].Issues.push({ Code: "SEGMENT_FAILED", SerialNumber: 7 });

    const d1Again = a1.Output({ Detailed: true });
    expect(d1Again.Items[0].Data[0]).toBe(1);
    expect(d1Again.Items[0].Metadata.Encryption.Advanced).toBe(false);
    expect(d1Again.Items[0].PayloadStatistics.InputByteLength).toBe(5);
    expect(d1Again.Items[0].Issues).toEqual([]);

    a1.WenyanInput(new Uint8Array([9, 8]), "ENCRYPT", "K1");
    expect(d1Again.Items[0].Data).toStrictEqual(payload);
    expect(d1Again.Items[0].Metadata.ByteLength).toBe(5);
  });

  test(
    "failure invalidates detailed output while preserving legacy behavior",
    { timeout: 100000 },
    () => {
      const fresh = new Abracadabra();
      expect(() => fresh.Output({ Detailed: true })).toThrow();

      fresh.WenyanInput("ok", "ENCRYPT", "K");
      const cipher = fresh.Output();
      expect(() => fresh.WenyanInput("bad", "DECRYPT", "K")).toThrow();
      expect(fresh.Output()).toBe(cipher);
      expect(() => fresh.Output({ Detailed: true })).toThrow();

      expect(() => fresh.WenyanInput(123, "ENCRYPT", "K")).toThrow();
      expect(() => fresh.Output({ Detailed: true })).toThrow();

      fresh.WenyanInput("ok", "INVALID_MODE", "K");
      expect(() => fresh.Output({ Detailed: true })).toThrow();

      fresh.WenyanInput(cipher, "DECRYPT", "K");
      expect(fresh.Output({ Detailed: true }).Items[0].Data).toBe("ok");
    }
  );

  test("FlexibleTransfer encrypt global stats sum base metrics for AONT on/off", () => {
    const data = new Uint8Array(260);
    for (let i = 0; i < data.length; i++) {
      data[i] = (i * 73 + 41) & 0xff;
    }
    const abra = new Abracadabra("UINT8", "UINT8");

    for (const useAONT of [false, true]) {
      abra.WenyanInput(
        data,
        "ENCRYPT",
        "FK",
        { RandomIndex: 50 },
        {
          Enable: true,
          UseHMAC: true,
          FlexibleTransfer: {
            Enable: true,
            UseAONT: useAONT,
            MessageID: 42,
            RandomParagraphing: [20, 40],
          },
        }
      );
      const segments = abra.Output();
      const detail = abra.Output({ Detailed: true });
      expect(detail.Operation).toBe("ENCRYPT");
      expect(detail.Format).toBe("WENYAN");
      expect(detail.Items.length).toBe(segments.length);
      expect(detail.Items.length).toBeGreaterThan(1);

      let sumOutBytes = 0;
      let sumOutChars = 0;
      let sumPayloadChars = 0;
      detail.Items.forEach((item, idx) => {
        expect(item.Data).toStrictEqual(segments[idx]);
        expect(item.Metadata).toBeNull();
        expect(item.Issues).toEqual([]);
        expect(item.PayloadStatistics).not.toBeNull();
        sumOutBytes += item.PayloadStatistics.OutputByteLength;
        sumOutChars += item.PayloadStatistics.OutputCharacterCount;
        sumPayloadChars += item.PayloadStatistics.PayloadCharacterCount;
      });

      const globalStats = detail.PayloadStatistics;
      expect(globalStats.InputByteLength).toBe(data.byteLength);
      expect(globalStats.OutputByteLength).toBe(sumOutBytes);
      expect(globalStats.OutputCharacterCount).toBe(sumOutChars);
      expect(globalStats.PayloadCharacterCount).toBe(sumPayloadChars);
      expect(globalStats.PayloadRatio).toBe(sumPayloadChars / sumOutChars);
      expect(globalStats.BitsPerCharacter).toBe(
        (8 * data.byteLength) / sumOutChars
      );
      expect(globalStats.BitsPerPayloadCharacter).toBe(
        (8 * data.byteLength) / sumPayloadChars
      );
      expect(globalStats.ExpansionRatio).toBe(sumOutBytes / data.byteLength);
    }
  });

  test(
    "FlexibleTransfer decrypt: multi-group, out-of-order, duplicates, mixed config, and failures",
    { timeout: 100000 },
    () => {
      const abra = new Abracadabra();

      const g1s0 = makeValidFlexPlainSegment(
        stringToUint8Array("hello "),
        10,
        0,
        false,
        "FK",
        { Enable: true, UseStrongIV: true, UseHMAC: true }
      );
      const g1s1 = makeValidFlexPlainSegment(
        stringToUint8Array("world"),
        10,
        1,
        false,
        "FK",
        { Enable: true, UseStrongIV: true, UseHMAC: false }
      );
      const g2s0 = makeValidFlexPlainSegment(
        stringToUint8Array("partA"),
        20,
        0,
        false,
        "FK",
        { Enable: false }
      );
      const g2Bad1 = makeRawWenyanText(
        makeFlexSegment("A".repeat(16), 20, 1, false, "FK"),
        "FK"
      );
      const g2Bad2 = makeTamperedHMACFlexSegment(
        stringToUint8Array("bad"),
        20,
        2,
        "FK"
      );

      const combined = g2Bad2 + g1s1 + g2s0 + g2Bad1 + g1s0 + g1s0;
      abra.WenyanInput(combined, "DECRYPT", "FK");
      const legacy = abra.Output();
      const detail = abra.Output({ Detailed: true });

      expect(detail.PayloadStatistics).toBeNull();
      expect(detail.Items.map((x) => x.Data)).toEqual(Array.from(legacy));
      expect(legacy.ErrorObj).toBeInstanceOf(Error);

      const itemG1 = detail.Items.find(
        (i) => i.Metadata.FlexibleTransfer.MessageID === 10
      );
      const itemG2 = detail.Items.find(
        (i) => i.Metadata.FlexibleTransfer.MessageID === 20
      );
      expect(itemG1.PayloadStatistics).toBeNull();
      expect(itemG2.PayloadStatistics).toBeNull();
      expect(itemG1.Metadata.FlexibleTransfer.ReceivedSerialNumbers).toEqual([
        0, 0, 1,
      ]);
      expect(itemG1.Metadata.FlexibleTransfer.FailedSerialNumbers).toEqual([]);
      expect(itemG1.Metadata.Encryption).toBeNull();
      expect(itemG1.Metadata.HMACStatus).toBe("PENDING");
      expect(itemG1.Issues).toEqual([]);

      expect(itemG2.Metadata.FlexibleTransfer.ReceivedSerialNumbers).toEqual([
        0, 1, 2,
      ]);
      expect(itemG2.Metadata.FlexibleTransfer.FailedSerialNumbers).toEqual([
        1, 2,
      ]);
      expect(itemG2.Issues).toEqual([
        { Code: "SEGMENT_FAILED", SerialNumber: 1 },
        { Code: "SEGMENT_FAILED", SerialNumber: 2 },
      ]);
      expect(itemG2.Metadata.Encryption).toBeNull();
      expect(itemG2.Metadata.HMACStatus).toBe("INVALID");

      const g3s0 = makeValidFlexPlainSegment(
        stringToUint8Array("ok"),
        30,
        0,
        false,
        "FK",
        { Enable: false }
      );
      const g3Bad = makeRawWenyanText(
        makeFlexSegment("A".repeat(16), 30, 1, false, "FK"),
        "FK"
      );
      abra.WenyanInput(g3s0 + g3Bad, "DECRYPT", "FK");
      const nonHmacDetail = abra.Output({ Detailed: true });
      expect(nonHmacDetail.Items[0].Metadata.HMACStatus).toBe("PENDING");
      expect(nonHmacDetail.Items[0].Metadata.Encryption).toBeNull();
      expect(nonHmacDetail.Items[0].Issues).toEqual([
        { Code: "SEGMENT_FAILED", SerialNumber: 1 },
      ]);

      const aontAbra = new Abracadabra();
      let seed = 1337;
      let incompressibleText = "";
      for (let i = 0; i < 260; i++) {
        seed = (seed * 1664525 + 1013904223) >>> 0;
        incompressibleText += String.fromCharCode(33 + (seed % 90));
      }
      aontAbra.WenyanInput(
        incompressibleText,
        "ENCRYPT",
        "AK",
        {},
        {
          Enable: true,
          FlexibleTransfer: {
            Enable: true,
            UseAONT: true,
            MessageID: 55,
            RandomParagraphing: [20, 40],
          },
        }
      );
      const aontSegs = aontAbra.Output();
      expect(aontSegs.length).toBeGreaterThan(1);
      const corrupt = makeRawWenyanText(
        makeFlexSegment("B".repeat(16), 55, 0, true, "AK"),
        "AK"
      );
      const aontSpy = vi
        .spyOn(EncryptHelper, "DeAONT")
        .mockImplementationOnce(() => {
          throw new Error("AONT failed");
        });
      try {
        expect(() =>
          aontAbra.WenyanInput(
            aontSegs.slice(1).join("") + corrupt,
            "DECRYPT",
            "AK"
          )
        ).toThrow("AONT failed");
        expect(() => aontAbra.Output({ Detailed: true })).toThrow();
      } finally {
        aontSpy.mockRestore();
      }
    }
  );

  test(
    "OldInput AUTO and BearDecode metadata and null fields",
    { timeout: 100000 },
    () => {
      const abra = new Abracadabra();
      abra.OldInput("legacy text", "AUTO", "OK");
      const oldEnc = abra.Output({ Detailed: true });
      expect(oldEnc.Operation).toBe("ENCRYPT");
      expect(oldEnc.Format).toBe("OLD");
      expect(oldEnc.PayloadStatistics).toBeNull();
      expect(oldEnc.Items[0].Metadata).toBeNull();
      expect(oldEnc.Items[0].PayloadStatistics).toBeNull();
      expect(oldEnc.Items[0].Issues).toEqual([]);

      abra.OldInput(oldEnc.Items[0].Data, "AUTO", "OK");
      const oldDec = abra.Output({ Detailed: true });
      expect(oldDec.Operation).toBe("DECRYPT");
      expect(oldDec.Format).toBe("OLD");
      expect(oldDec.Items[0].Data).toBe("legacy text");
      expect(oldDec.Items[0].Metadata).toBeNull();
      expect(oldDec.Items[0].PayloadStatistics).toBeNull();

      const bearCipher =
        "呋擊眠魚堅笨唬咬呱洞物沒呦山誒註歡動笨意非覺呆誘嘿吖盜噗嗥溫沒洞魚啽和現現很哞呦蜜呱和出偶人嗷誒訴偶冬果果很森喜嗅噤很覺家森類雜拙呆意雜常吃";
      abra.BearDecode(bearCipher);
      const bearDetail = abra.Output({ Detailed: true });
      expect(bearDetail.Operation).toBe("DECRYPT");
      expect(bearDetail.Format).toBe("BEAR");
      expect(bearDetail.Items[0].Data).toBe(
        "我能看见，有些东西就在遥远的另一边"
      );
      expect(bearDetail.Items[0].Metadata).toBeNull();
      expect(bearDetail.Items[0].PayloadStatistics).toBeNull();
      expect(bearDetail.PayloadStatistics).toBeNull();
    }
  );
});
