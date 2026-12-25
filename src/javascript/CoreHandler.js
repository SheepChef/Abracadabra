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
import { Base64 } from "js-base64";
import structuredClone from "@ungap/structured-clone";
import { OldMapper, WenyanSimulator } from "./ChineseMappingHelper.js";
import { Compress, Decompress } from "./CompressionHelper.js";
import { DeAONT, Decrypt, EnAONT, Encrypt } from "./EncryptHelper.js";
import { DilutionCorpus } from "./ChineseDilutionHelper.js";

import {
  Uint8ArrayTostring,
  GetLuhnBit,
  RemovePadding,
  CheckLuhnBit,
  packByte,
  unpackByte,
  GetRandomIndex,
  distributeFlexibleTransfer,
  insertStringAtIndex,
  packFlexibleTransferConfig,
  unpackFlexibleTransferConfig,
  insertEncryptMarks,
  AddPadding,
  stringToUint8Array,
} from "./Misc.js";

export class WenyanConfig {
  /**
   * 魔曰 文言文加密参数
   *
   * @param{bool}PunctuationMark 指定是否为密文添加标点符号，默认 true/添加;
   * @param{int}RandomIndex 密文算法的随机程度，越大随机性越强，默认 50，最大100，超过100将会出错。启用稀释功能时，用于控制上下文随机性;
   * @param{DilutionConfig}DilutionConfigObj 控制文言文密文的稀释配置;
   * @param{[number, number]}RandomParagraphing 密文所使用的分段函数每段载荷上下限。传入 min 和 max，默认 20/80。min 小于 20, max 大于 200, 或者 max < min 将会出错;
   * @param{bool}PianwenMode 指定是否强制生成骈文密文，默认 false;
   * @param{bool}LogicMode 指定是否强制生成逻辑密文，默认 false;
   */
  constructor(
    PunctuationMark = true,
    RandomIndex = 50,
    DilutionConfigObj = new DilutionConfig(),
    RandomParagraphing = [20, 80],
    PianwenMode = false,
    LogicMode = false,
    Traditional = false
  ) {
    this.PunctuationMark = PunctuationMark;
    this.RandomIndex = RandomIndex;
    this.DilutionConfig = DilutionConfigObj;
    this.RandomParagraphing = RandomParagraphing;
    this.PianwenMode = PianwenMode;
    this.LogicMode = LogicMode;
    this.Traditional = Traditional;
  }
}

export class DilutionConfig {
  /**
   * 魔曰 文言文稀释配置
   *
   * @param{boolean}Enable 指定是否启用密文稀释功能，默认 false/不开启;
   * @param{number}DilutionTargetRate 指定用户期望的目标密文载荷率，范围 [0.01,1]，精度为两位小数，默认 0.18。实际生成的密文载荷率允许存在必要误差;
   * @param{"ALL" | "ESSAY" | "POEM" | "LYRIC"}FilterMode 文体过滤配置，ESSAY 为仅使用一般古文，POEM 为仅使用古诗，LYRIC 为仅使用宋词，ALL 为不特别过滤，默认 ALL;
   * @param{"ALL" | "FOUR" | "FIVE" | "SEVEN"}PoemFilterMode 古诗过滤配置，FOUR/FIVE/SEVEN 分别为四言/五言/七言，ALL 为不特别过滤，默认 ALL。若不启用古诗则此配置无效;
   * @param{"SMART" | "RANDOM"}SampleMode 采样模式，SMART 为自适应算法采样，RANDOM 为简单随机采样，默认 SMART;
   * @param{"UNIFORM" | "CONCENTRATE"}PayloadDistribution 段内载荷分配模式，UNIFORM 为均匀，CONCENTRATE 为集中，默认 UNIFORM;
   * @param{DilutionCorpus | null}Corpus 指定用于稀释的语料库对象，默认 null，使用内置语料库;
   * @param{boolean}PoemAutoLineBreak 古诗词每条模板后自动换行，默认 false；不影响古文和段落分隔;
   * @param{number}StyleRandomIndex 每次生成，在选择文体时的随机性，应当是[0~100]之间的整数。此参数越低，文体的选择将越与载荷率的取值、语料库的载荷率分布相关，默认 90。
   * @constructor
   */
  constructor(
    Enable = false,
    DilutionTargetRate = 0.18,
    FilterMode = "ALL",
    PoemFilterMode = "ALL",
    SampleMode = "SMART",
    PayloadDistribution = "UNIFORM",
    Corpus = null,
    PoemAutoLineBreak = false,
    StyleRandomIndex = 90
  ) {
    if (typeof Enable !== "boolean") {
      throw new Error("Invalid Dilution Enable.");
    }
    if (
      typeof DilutionTargetRate !== "number" ||
      !Number.isFinite(DilutionTargetRate) ||
      DilutionTargetRate < 0.01 ||
      DilutionTargetRate > 1 ||
      Math.abs(
        DilutionTargetRate * 100 - Math.round(DilutionTargetRate * 100)
      ) > 1e-8
    ) {
      throw new Error("Invalid Dilution Target Rate.");
    }
    if (
      !["ALL", "ESSAY", "POEM", "LYRIC"].includes(FilterMode) ||
      !["ALL", "FOUR", "FIVE", "SEVEN"].includes(PoemFilterMode) ||
      !["SMART", "RANDOM"].includes(SampleMode) ||
      !["UNIFORM", "CONCENTRATE"].includes(PayloadDistribution)
    ) {
      throw new Error("Invalid Dilution Sampling Mode.");
    }
    if (typeof PoemAutoLineBreak !== "boolean") {
      throw new Error("Invalid Dilution PoemAutoLineBreak.");
    }
    if (
      typeof StyleRandomIndex !== "number" ||
      !Number.isFinite(StyleRandomIndex) ||
      StyleRandomIndex < 0 ||
      StyleRandomIndex > 100
    ) {
      throw new Error("Invalid Dilution StyleRandomIndex.");
    }
    if (Corpus != null && !(Corpus instanceof DilutionCorpus)) {
      throw new Error("Invalid Dilution Corpus.");
    }

    if (Enable && Corpus == null) {
      Corpus = new DilutionCorpus();
    }
    this.Enable = Enable;
    this.DilutionTargetRate = DilutionTargetRate;
    this.FilterMode = FilterMode;
    this.PoemFilterMode = PoemFilterMode;
    this.SampleMode = SampleMode;
    this.PayloadDistribution = PayloadDistribution;
    this.Corpus = Corpus;
    this.PoemAutoLineBreak = PoemAutoLineBreak;
    this.StyleRandomIndex = StyleRandomIndex;
  }
}

export function normalizeDilutionConfig(RawConfig) {
  if (
    RawConfig == null ||
    typeof RawConfig !== "object" ||
    Array.isArray(RawConfig)
  ) {
    return new DilutionConfig();
  }

  const Normalized = new DilutionConfig(
    RawConfig.Enable,
    RawConfig.DilutionTargetRate,
    RawConfig.FilterMode,
    RawConfig.PoemFilterMode,
    RawConfig.SampleMode,
    RawConfig.PayloadDistribution,
    RawConfig.Corpus,
    RawConfig.PoemAutoLineBreak,
    RawConfig.StyleRandomIndex
  );

  if (RawConfig.ForceFallBackSearch !== undefined) {
    Normalized.ForceFallBackSearch = Boolean(RawConfig.ForceFallBackSearch);
  }
  return Normalized;
}

export class FlexibleTransferConfig {
  /**
   * 魔曰 灵活传输参数
   *
   * @param{bool}Enable 指定是否启用灵活传输功能，默认 false/不开启
   * @param{bool}UseAONT 指定是否启用全有或全无转换(AONT)，默认 true/开启，开启后必须获得所有密文才可以解密完整内容，但是会导致密文变长，解密速度变缓慢
   * @param{number}MessageID  指定临时消息ID，有助于防止混淆不同发送方的消息，默认-1为随机选择(0~4095)
   * @param{[number, number]}RandomParagraphing 指定分段加密每段字节数量上下限。传入 min 和 max，默认 20/80。min 小于 10, max 大于 380, 或者 max < min 将会出错;
   */
  constructor(
    Enable = false,
    UseAONT = true,
    MessageID = -1,
    RandomParagraphing = [20, 80]
  ) {
    this.Enable = Enable;
    this.UseAONT = UseAONT;
    this.MessageID = MessageID;
    this.RandomParagraphing = RandomParagraphing;
    if (
      RandomParagraphing[0] < 10 ||
      RandomParagraphing[1] > 380 ||
      RandomParagraphing[1] < RandomParagraphing[0]
    ) {
      throw new Error("Invalid Flexible Transfer Argument.");
    }
    this.isRecursion = false; //初始化递归状态
    this.RecursionSeqNum = 0;
  }
}
export class AdvancedEncConfig {
  /**
   * 魔曰 高级加密参数
   *
   * @param{bool}Enable 指定是否打开高级加密功能，默认 false/不开启;
   * @param{bool}UseStrongIV 指定是否使用完整16字节IV，默认 true/开启;
   * @param{bool}UseHMAC 指定是否使用HMAC对消息签名，默认 false/不开启;
   * @param{bool}UsePBKDF2 指定是否对密钥加盐并使用密钥衍生函数 false/不开启;
   * @param{bool}UseTOTP 指定是否使用TOTP作为密钥衍生的盐值，默认 false/不开启，若不使用密钥衍生函数，则不生效;
   * @param{number}TOTPTimeStep 指定TOTP时间窗口，取值范围 0~15 对应 [3 5 10 30 min] [2 6 12 h] [1 3 5 d] [1 3 Week] [1 2 6 Month] [1 yr], 默认4;
   * @param{number}TOTPEpoch 指定用于TOTP加密的Unix时间戳记，以毫秒为单位(JS标准)，默认为系统时间;
   * @param{string}TOTPBaseKey 指定用于TOTP加密的预共享密钥，默认为加密主密钥;
   * @param{FlexibleTransferConfig}FlexibleTransfer 指定灵活传输配置，若此项不是一个Object则默认不启用，高级加密的Enable参数，对灵活传输不生效;
   */
  constructor(
    Enable = false,
    UseStrongIV = true,
    UseHMAC = false,
    UsePBKDF2 = false,
    UseTOTP = false,
    TOTPTimeStep = 4,
    TOTPEpoch = Date.now(),
    TOTPBaseKey = null,
    FlexibleTransfer = new FlexibleTransferConfig()
  ) {
    this.Enable = Enable;
    this.UseStrongIV = UseStrongIV;
    this.UseHMAC = UseHMAC;
    this.UsePBKDF2 = UsePBKDF2;
    this.UseTOTP = UseTOTP;
    this.TOTPTimeStep = TOTPTimeStep;
    this.TOTPEpoch = TOTPEpoch;
    this.TOTPBaseKey = TOTPBaseKey;
    this.FlexibleTransfer = FlexibleTransfer;
  }
}

export class FlexibleTransferDataObj {
  /**
   * 魔曰 灵活传输数据对象
   *
   * 在解密时候，如果检测到当前密文使用了灵活传输，则介入并利用该对象封装数据和必须的参数。
   *
   * @param{bool}UseAONT 是否启用全有或全无转换(AONT)
   * @param{number}MessageID 消息ID
   * @param{string}DataInBase64 Base64编码后的加密Data
   * @param{number}SerialNumber 消息序号
   */
  constructor(UseAONT, MessageID, DataInBase64, SerialNumber) {
    this.UseAONT = UseAONT;
    this.MessageID = MessageID;
    this.SerialNumber = SerialNumber;
    this.DataInBase64 = DataInBase64;
  }
}

function CountCodePoints(Str) {
  let Count = 0;
  for (const _ of Str) Count++;
  return Count;
}

function BuildPayloadStatistics(
  InputByteLength,
  OutputByteLength,
  OutputCharacterCount,
  PayloadCharacterCount
) {
  return {
    InputByteLength: InputByteLength,
    OutputByteLength: OutputByteLength,
    OutputCharacterCount: OutputCharacterCount,
    PayloadCharacterCount: PayloadCharacterCount,
    PayloadRatio:
      OutputCharacterCount === 0
        ? null
        : PayloadCharacterCount / OutputCharacterCount,
    BitsPerCharacter:
      OutputCharacterCount === 0
        ? null
        : (8 * InputByteLength) / OutputCharacterCount,
    BitsPerPayloadCharacter:
      PayloadCharacterCount === 0
        ? null
        : (8 * InputByteLength) / PayloadCharacterCount,
    ExpansionRatio:
      InputByteLength === 0 ? null : OutputByteLength / InputByteLength,
  };
}

function IsSameEncryptionMetadata(A, B) {
  return (
    A.Advanced === B.Advanced &&
    A.UseStrongIV === B.UseStrongIV &&
    A.UsePBKDF2 === B.UsePBKDF2 &&
    A.UseTOTP === B.UseTOTP &&
    A.TOTPTimeStep === B.TOTPTimeStep &&
    A.UseHMAC === B.UseHMAC
  );
}

export class EncResultDataObj {
  /**
   * 魔曰 加密结果数据对象
   *
   * 加密的数据结果
   *
   * @param{string}StringData 字符串Data
   * @param{Uint8Array}BufferData 字节Data
   * @param{object|null}PayloadStatistics 载荷统计信息
   */
  constructor(StringData, BufferData, PayloadStatistics = null) {
    this.StringData = StringData;
    this.BufferData = BufferData;
    this.PayloadStatistics = PayloadStatistics;
  }
}

export class DecResultDataObj {
  /**
   * 魔曰 解密结果数据对象
   *
   * 解密的数据结果
   *
   * @param{string}StringData 字符串Data
   * @param{Uint8Array}BufferData 字节Data
   * @param{object|null}Metadata 解密元数据
   * @param{Array}Issues 分段诊断问题
   * @param{object|null}PayloadStatistics 载荷统计信息
   */
  constructor(
    StringData,
    BufferData,
    Metadata = null,
    Issues = [],
    PayloadStatistics = null
  ) {
    this.StringData = StringData;
    this.BufferData = BufferData;
    this.Metadata = Metadata;
    this.Issues = Issues;
    this.PayloadStatistics = PayloadStatistics;
  }
}

//标头，用于自动识别高级加密数据，理论上需要附加正常加密/解密时绝不可能在开头出现的Base64编码范围内字符
export const ADVANCED_ENC_MAGIC = "+=";
//标头，用于自动识别灵活传输数据
export const FLEXIBLE_TRANSFER_MAGIC = "/=";

export class CallbackObj {
  /**
   * 魔曰 Debug 回调位点对象
   *
   * ENC/DEC_BASE64 (Base64字符串)
   *
   * ROUNDS (转轮状态)
   *
   * ENC_MAPTEMP (映射过程变量)
   *
   * ENC_SENTENCES (组句步骤变量)
   *
   * ENC_PAYLOADS (加密的载荷分配数组)
   *
   * DEC_PAYLOAD (解密提取的有效载荷)
   *
   *
   * @param{string}Type 指定回调参数的Tag
   * @param{string}Value 回调参数的值
   */
  constructor(Type = "NORMAL", Value = null) {
    this.Type = Type;
    this.Value = Value;
  }
}

/**
 * @param{WenyanConfig}WenyanConfigObj 文言文的生成配置;
 * @param{AdvancedEncConfig}AdvancedEncObj 高级加密配置;
 */
export function Enc(
  input,
  key,
  WenyanConfigObj,
  AdvancedEncObj,
  callback = null
) {
  //初始化
  //input.output Uint8Array
  let OriginalData = new Uint8Array();
  OriginalData = input.output;
  const RawInputByteLength = OriginalData.byteLength;

  //如果灵活传输已经激活，则进入递归程序；并避免无限递归。
  if (
    AdvancedEncObj.FlexibleTransfer &&
    AdvancedEncObj.FlexibleTransfer.Enable &&
    !AdvancedEncObj.FlexibleTransfer.isRecursion
  ) {
    /*高级灵活加密需要在两个地方介入
     * 在本函数执行递归和加密标头封装，在转轮函数解密时执行标头判断和拦截，解密主函数需要判断转轮函数返回的数据是否为灵活加密数据。
     * 转轮函数在拦截标头时，需要实时地封装灵活加密数据对象，将对象数组返回上一级，以供判断。
     * 解密主函数需要针对MessageID执行一次分类，再依据各个分类中消息的序号执行排序，最后执行分段解密。若识别到AONT，还需要执行反AONT。
     * 高级加密标头和灵活加密标头将一次性同时插入，下一版本中，高级加密标头允许插入到全段文本的任意位置，由转轮函数执行拦截和提取。
     */

    AdvancedEncObj.FlexibleTransfer = new FlexibleTransferConfig(
      AdvancedEncObj.FlexibleTransfer.Enable !== undefined
        ? AdvancedEncObj.FlexibleTransfer.Enable
        : false,
      AdvancedEncObj.FlexibleTransfer.UseAONT !== undefined
        ? AdvancedEncObj.FlexibleTransfer.UseAONT
        : true,
      AdvancedEncObj.FlexibleTransfer.MessageID !== undefined
        ? AdvancedEncObj.FlexibleTransfer.MessageID
        : -1,
      AdvancedEncObj.FlexibleTransfer.RandomParagraphing !== undefined &&
      Array.isArray(AdvancedEncObj.FlexibleTransfer.RandomParagraphing)
        ? AdvancedEncObj.FlexibleTransfer.RandomParagraphing
        : [20, 80]
    ); //重新组装一个新对象，以自动缺省未传入值

    //有AONT的时候提前压缩，递归时候避免重复压缩。校验码仍然保留。
    if (AdvancedEncObj.FlexibleTransfer.UseAONT) {
      OriginalData = Compress(OriginalData);
    }

    // 开始执行分段，分段采用余弦插值噪声
    let PayloadLengthArray = distributeFlexibleTransfer(
      OriginalData.byteLength,
      AdvancedEncObj.FlexibleTransfer.RandomParagraphing[0],
      AdvancedEncObj.FlexibleTransfer.RandomParagraphing[1]
    );

    //如果启用了AONT，则执行AONT。
    if (AdvancedEncObj.FlexibleTransfer.UseAONT) {
      OriginalData = EnAONT(OriginalData);
    }

    //先计算每段的字节长度，再根据字节长度来切分数组。
    let SlicedDataArray = new Array(PayloadLengthArray.length);
    let offset = 0;
    for (let i = 0; i < PayloadLengthArray.length; i++) {
      let chunkLength = PayloadLengthArray[i];

      SlicedDataArray[i] = OriginalData.slice(offset, offset + chunkLength);
      offset += chunkLength;
    }

    //开始递归，初始化递归标志
    let RecursiveAdvancedEncObj = structuredClone(AdvancedEncObj);
    RecursiveAdvancedEncObj.FlexibleTransfer.isRecursion = true;
    RecursiveAdvancedEncObj.FlexibleTransfer.RecursionSeqNum = 0;

    if (AdvancedEncObj.FlexibleTransfer.MessageID == -1) {
      //随机消息ID
      RecursiveAdvancedEncObj.FlexibleTransfer.MessageID = GetRandomIndex(4096);
    }

    const NormalizedDilutionConfig = normalizeDilutionConfig(
      WenyanConfigObj?.DilutionConfig
    );
    let ResultArray = new Array(SlicedDataArray.length);
    let TotalOutputByteLength = 0;
    let TotalOutputCharacterCount = 0;
    let TotalPayloadCharacterCount = 0;
    for (let i = 0; i < SlicedDataArray.length; i++) {
      const ClonedWenyanConfig = structuredClone({
        ...WenyanConfigObj,
        DilutionConfig: undefined,
      });
      ClonedWenyanConfig.DilutionConfig = NormalizedDilutionConfig;
      ResultArray[i] = Enc(
        { output: SlicedDataArray[i] },
        key,
        ClonedWenyanConfig,
        structuredClone(RecursiveAdvancedEncObj),
        callback
      );
      if (ResultArray[i].PayloadStatistics) {
        TotalOutputByteLength +=
          ResultArray[i].PayloadStatistics.OutputByteLength;
        TotalOutputCharacterCount +=
          ResultArray[i].PayloadStatistics.OutputCharacterCount;
        TotalPayloadCharacterCount +=
          ResultArray[i].PayloadStatistics.PayloadCharacterCount;
      }
      RecursiveAdvancedEncObj.FlexibleTransfer.RecursionSeqNum++;
    }
    Object.defineProperty(ResultArray, "PayloadStatistics", {
      value: BuildPayloadStatistics(
        RawInputByteLength,
        TotalOutputByteLength,
        TotalOutputCharacterCount,
        TotalPayloadCharacterCount
      ),
      enumerable: false,
    });
    return ResultArray;
  }

  let WenyanSimulatorObj = new WenyanSimulator(key, callback);

  let TempS;
  TempS = Uint8ArrayTostring(OriginalData);

  let TempArray = new Uint8Array(OriginalData.byteLength + 1);
  TempArray.set(OriginalData, 0);

  //对未处理的数据计算校验和，放在末尾
  TempArray.set([GetLuhnBit(OriginalData)], OriginalData.byteLength);

  //压缩，这里分段加密必须为假(属性不存在)或者未开启，或者不位于递归状态时，才允许执行压缩
  if (
    !AdvancedEncObj.FlexibleTransfer ||
    !AdvancedEncObj.FlexibleTransfer.Enable ||
    !AdvancedEncObj.FlexibleTransfer.isRecursion
  ) {
    OriginalData = Compress(TempArray);
  } else {
    OriginalData = TempArray;
  }

  try {
    AdvancedEncObj = new AdvancedEncConfig(
      AdvancedEncObj.Enable !== undefined ? AdvancedEncObj.Enable : false,
      AdvancedEncObj.UseStrongIV !== undefined
        ? AdvancedEncObj.UseStrongIV
        : true,
      AdvancedEncObj.UseHMAC !== undefined ? AdvancedEncObj.UseHMAC : false,
      AdvancedEncObj.UsePBKDF2 !== undefined ? AdvancedEncObj.UsePBKDF2 : false,
      AdvancedEncObj.UseTOTP !== undefined ? AdvancedEncObj.UseTOTP : false,
      AdvancedEncObj.TOTPTimeStep !== undefined
        ? AdvancedEncObj.TOTPTimeStep
        : 4,
      AdvancedEncObj.TOTPEpoch !== undefined
        ? AdvancedEncObj.TOTPEpoch
        : Date.now(),
      AdvancedEncObj.TOTPBaseKey !== null &&
      AdvancedEncObj.TOTPBaseKey !== undefined
        ? AdvancedEncObj.TOTPBaseKey
        : key,
      AdvancedEncObj.FlexibleTransfer !== null &&
      AdvancedEncObj.FlexibleTransfer !== undefined
        ? AdvancedEncObj.FlexibleTransfer
        : new FlexibleTransferConfig()
    );
  } catch (err) {
    //遇到错误即AdvancedEncObj是一个null或者某个不可读取属性的非法值，自动缺省
    AdvancedEncObj = new AdvancedEncConfig();
  }
  //加密
  OriginalData = Encrypt(OriginalData, key, AdvancedEncObj);

  if (AdvancedEncObj.Enable) {
    //加上高级加密配置位
    if (AdvancedEncObj.UseTOTP && AdvancedEncObj.TOTPTimeStep > 15) {
      throw new Error("Error Encrypting. Invalid TOTP Timestep.");
    }
    let byte = packByte(
      AdvancedEncObj.UseStrongIV,
      AdvancedEncObj.UseHMAC,
      AdvancedEncObj.UsePBKDF2,
      AdvancedEncObj.UseTOTP,
      AdvancedEncObj.TOTPTimeStep
    );
    let TempArray = new Uint8Array(OriginalData.byteLength + 1);
    TempArray.set(OriginalData, 0);
    TempArray.set([byte], OriginalData.byteLength);

    OriginalData = TempArray; //将高级加密配置位放在末尾
  }

  let OriginStr = RemovePadding(Base64.fromUint8Array(OriginalData)); //转Base64

  if (AdvancedEncObj.Enable) {
    if (
      AdvancedEncObj.FlexibleTransfer &&
      AdvancedEncObj.FlexibleTransfer.Enable &&
      AdvancedEncObj.FlexibleTransfer.isRecursion
    ) {
      //高级加密和灵活传输同时启用
      OriginStr = insertEncryptMarks(
        OriginStr,
        ADVANCED_ENC_MAGIC,
        packFlexibleTransferConfig,
        AdvancedEncObj.FlexibleTransfer,
        key
      );
    } else {
      //只启用高级加密
      OriginStr = insertEncryptMarks(
        OriginStr,
        ADVANCED_ENC_MAGIC,
        null,
        null,
        null
      );
    }
  } else {
    if (
      AdvancedEncObj.FlexibleTransfer &&
      AdvancedEncObj.FlexibleTransfer.Enable &&
      AdvancedEncObj.FlexibleTransfer.isRecursion
    ) {
      //只启用灵活传输
      OriginStr = insertEncryptMarks(
        OriginStr,
        null,
        packFlexibleTransferConfig,
        AdvancedEncObj.FlexibleTransfer,
        key
      );
    }
  }

  try {
    if (callback != null) callback(new CallbackObj("ENC_BASE64", OriginStr));
  } catch (err) {
    // continue regardless of error
  }
  //映射
  let Res = WenyanSimulatorObj.enMap(
    OriginStr,
    WenyanConfigObj.PunctuationMark !== undefined
      ? WenyanConfigObj.PunctuationMark
      : true,
    WenyanConfigObj.RandomIndex !== undefined
      ? WenyanConfigObj.RandomIndex
      : 50,
    WenyanConfigObj.RandomParagraphing !== undefined
      ? WenyanConfigObj.RandomParagraphing
      : [20, 80],
    WenyanConfigObj.PianwenMode !== undefined
      ? WenyanConfigObj.PianwenMode
      : false,
    WenyanConfigObj.LogicMode !== undefined ? WenyanConfigObj.LogicMode : false,
    WenyanConfigObj.Traditional !== undefined
      ? WenyanConfigObj.Traditional
      : false,
    normalizeDilutionConfig(WenyanConfigObj.DilutionConfig)
  );
  let Encoder = new TextEncoder();
  const PayloadCharacterCount = OriginStr.length;
  const EncodedRes = Encoder.encode(Res);
  const PayloadStatistics = BuildPayloadStatistics(
    RawInputByteLength,
    EncodedRes.byteLength,
    CountCodePoints(Res),
    PayloadCharacterCount
  );
  return new EncResultDataObj(Res, EncodedRes, PayloadStatistics);
}

function DecryptFlexibleGroup(Row, Key, TOTPEpoch, TOTPBaseKey, Callback) {
  const ReceivedSerialNumbers = [];
  const FailedSerialNumbers = [];
  const Issues = [];
  const SegmentBuffers = [];
  const SegmentEncryptions = [];
  const HMACStatuses = new Set();
  let UseAONT = false;
  let ErrorObj = null;
  let HasInvalidHMAC = false;

  for (const Segment of Row) {
    ReceivedSerialNumbers.push(Segment.SerialNumber);
    if (Segment.UseAONT) UseAONT = true;
    const SegContext = { HMACStatus: null };
    try {
      const SegResult = Dec(
        Segment,
        Key,
        TOTPEpoch,
        TOTPBaseKey,
        Callback,
        SegContext
      );
      SegmentBuffers.push(SegResult.BufferData);
      SegmentEncryptions.push(SegResult.Metadata?.Encryption ?? null);
      HMACStatuses.add(SegResult.Metadata?.HMACStatus ?? null);
    } catch (err) {
      //错误处理只记录一个错误，诊断信息保留全部可恢复失败。
      SegmentBuffers.push(new Uint8Array(0));
      ErrorObj = err;
      if (SegContext.HMACStatus === "INVALID") HasInvalidHMAC = true;
      FailedSerialNumbers.push(Segment.SerialNumber);
      Issues.push({
        Code: "SEGMENT_FAILED",
        SerialNumber: Segment.SerialNumber,
      });
    }
  }

  const TotalLength = SegmentBuffers.reduce((Sum, Arr) => Sum + Arr.length, 0);
  let MergedBytes = new Uint8Array(TotalLength);
  let Offset = 0;
  for (const Buf of SegmentBuffers) {
    MergedBytes.set(Buf, Offset);
    Offset += Buf.length;
  }

  if (UseAONT) {
    if (MergedBytes.byteLength > 1) {
      MergedBytes = DeAONT(MergedBytes);
    }
    MergedBytes = Decompress(MergedBytes);
  }

  const HasFailedSegment = FailedSerialNumbers.length > 0;
  const FirstEnc = SegmentEncryptions[0];
  const GroupEncryption =
    !HasFailedSegment &&
    FirstEnc != null &&
    SegmentEncryptions.every(
      (EncMeta) =>
        EncMeta != null && IsSameEncryptionMetadata(EncMeta, FirstEnc)
    )
      ? { ...FirstEnc }
      : null;

  let GroupHMACStatus = "PENDING";
  if (HasInvalidHMAC) {
    GroupHMACStatus = "INVALID";
  } else if (!HasFailedSegment && HMACStatuses.size === 1) {
    const [OnlyStatus] = HMACStatuses;
    if (OnlyStatus === "VERIFIED" || OnlyStatus === "NOT_USED") {
      GroupHMACStatus = OnlyStatus;
    }
  }

  const Result = new DecResultDataObj(
    Uint8ArrayTostring(MergedBytes),
    MergedBytes,
    {
      ByteLength: MergedBytes.byteLength,
      Encryption: GroupEncryption,
      HMACStatus: GroupHMACStatus,
      FlexibleTransfer: {
        MessageID: Row[0].MessageID,
        UseAONT: UseAONT,
        ReceivedSerialNumbers: ReceivedSerialNumbers,
        FailedSerialNumbers: FailedSerialNumbers,
      },
    },
    Issues,
    null
  );
  return { Result, ErrorObj };
}

export function Dec(
  input,
  key,
  TOTPEpoch = null,
  TOTPBaseKey = null,
  callback = null,
  InternalContext = null
) {
  //初始化
  //input.output Uint8Array
  let AdvancedEncObj = null;
  let AdvancedMarker = false;
  let WenyanSimulatorObj = new WenyanSimulator(key, callback);
  let OriginStr;
  let TempStr1;
  const IsFlexibleSegment = input instanceof FlexibleTransferDataObj;

  if (!IsFlexibleSegment) {
    OriginStr = Uint8ArrayTostring(input.output);
  } else {
    OriginStr = input.DataInBase64;
  }

  const CiphertextByteLength = !IsFlexibleSegment ? input.output.byteLength : 0;
  const CiphertextCharCount = !IsFlexibleSegment
    ? CountCodePoints(OriginStr)
    : 0;

  //解映射
  if (!IsFlexibleSegment) {
    TempStr1 = WenyanSimulatorObj.deMap(OriginStr, key);
  } else {
    TempStr1 = OriginStr;
  }

  if (Array.isArray(TempStr1)) {
    //如果返回了一个数组，即为识别到启用了分段传输。
    //开始递归解密。先分类，再排序，再解密。

    //开始分类，针对不同的消息ID。
    let groups = {};
    for (let item of TempStr1) {
      if (!groups[item.MessageID]) groups[item.MessageID] = [];
      groups[item.MessageID].push(item);
    }
    let ResultArray = Object.values(groups);

    //分类完成，紧接着排序。

    // 遍历每一行 (row)
    ResultArray.forEach((row) => {
      // 对当前行按照 SerialNumber 从小到大排序
      row.sort((a, b) => a.SerialNumber - b.SerialNumber);
    });

    //对每一行的每个元素执行递归解密，同时按组累计诊断信息，然后执行拼接和AONT。
    let MergedResultArray = new Array(ResultArray.length);
    for (let i = 0; i < ResultArray.length; i++) {
      const { Result, ErrorObj } = DecryptFlexibleGroup(
        ResultArray[i],
        key,
        TOTPEpoch,
        TOTPBaseKey,
        callback
      );
      MergedResultArray[i] = Result;
      if (ErrorObj != null) {
        MergedResultArray.ErrorObj = ErrorObj;
      }
    }

    return MergedResultArray;
  }

  let TempStr2Int = new Uint8Array();
  const PayloadCharacterCount = TempStr1.length;

  if (TempStr1.indexOf(ADVANCED_ENC_MAGIC) !== -1) {
    //检测高级加密标志

    TempStr1 =
      TempStr1.slice(0, TempStr1.indexOf(ADVANCED_ENC_MAGIC)) +
      TempStr1.slice(TempStr1.indexOf(ADVANCED_ENC_MAGIC) + 2); //移除高级加密标志

    AdvancedMarker = true;
  }

  TempStr1 = AddPadding(TempStr1);

  if (!Base64.isValid(TempStr1)) {
    /* v8 ignore next 3 */
    //检查Base64是否合法，如果不合法，那么就没有必要继续处理下去
    throw new Error("Error Decoding. Bad Input or Incorrect Key.");
  }
  const DecryptContext = InternalContext || { HMACStatus: null };
  let EncryptionMeta = null;
  try {
    //取到IV，然后对AES加密后的数据执行解密。
    TempStr2Int = Base64.toUint8Array(TempStr1);

    if (AdvancedMarker) {
      //读取高级加密配置
      let rawconfig = unpackByte(TempStr2Int.at(TempStr2Int.byteLength - 1));
      AdvancedEncObj = new AdvancedEncConfig(
        true,
        rawconfig.flags.b0,
        rawconfig.flags.b1,
        rawconfig.flags.b2,
        rawconfig.flags.b3,
        rawconfig.size,
        TOTPEpoch === null ? Date.now() : TOTPEpoch,
        TOTPBaseKey === null ? key : TOTPBaseKey
      );
      EncryptionMeta = {
        Advanced: true,
        UseStrongIV: Boolean(rawconfig.flags.b0),
        UsePBKDF2: Boolean(rawconfig.flags.b2),
        UseTOTP: Boolean(rawconfig.flags.b3),
        TOTPTimeStep: rawconfig.flags.b3 ? rawconfig.size : null,
        UseHMAC: Boolean(rawconfig.flags.b1),
      };

      //解密
      TempStr2Int = Decrypt(
        TempStr2Int.slice(0, -1),
        key,
        AdvancedEncObj,
        DecryptContext
      );
    } else {
      EncryptionMeta = {
        Advanced: false,
        UseStrongIV: false,
        UsePBKDF2: false,
        UseTOTP: false,
        TOTPTimeStep: null,
        UseHMAC: false,
      };
      TempStr2Int = Decrypt(TempStr2Int, key, AdvancedEncObj, DecryptContext);
    }

    //解压缩，仅在传入的不是FlexibleDataObj时候，或者ANOT未开启的时候，才允许执行。
    if (!IsFlexibleSegment || !input.UseAONT) {
      TempStr2Int = Decompress(TempStr2Int);
    }
  } catch (err) {
    //解压缩/解密失败，丢出错误。
    /* v8 ignore next 6 */
    if (typeof err == "string") {
      throw err;
    } else {
      throw new Error("Error Decoding. Bad Input or Incorrect Key.");
    }
  }

  if (!CheckLuhnBit(TempStr2Int)) {
    /* v8 ignore next 3 */
    //检查密文的校验位是否匹配
    //校验不通过，则丢出错误。
    throw new Error("Error Decrypting. Checksum Mismatch.");
  } else {
    //校验通过，则移除校验位。
    TempStr2Int = TempStr2Int.subarray(0, TempStr2Int.byteLength - 1);
  }

  //到此，TempStr2Int 就是解密的结果，也就是原始数据(UINT8Array)。
  const HMACStatus =
    DecryptContext.HMACStatus === "VERIFIED"
      ? "VERIFIED"
      : DecryptContext.HMACStatus === "NOT_USED"
      ? "NOT_USED"
      : "PENDING";
  const Metadata = {
    ByteLength: TempStr2Int.byteLength,
    Encryption: EncryptionMeta,
    HMACStatus: HMACStatus,
    FlexibleTransfer: null,
  };
  const PayloadStatistics = !IsFlexibleSegment
    ? BuildPayloadStatistics(
        TempStr2Int.byteLength,
        CiphertextByteLength,
        CiphertextCharCount,
        PayloadCharacterCount
      )
    : null;

  return new DecResultDataObj(
    Uint8ArrayTostring(TempStr2Int),
    TempStr2Int,
    Metadata,
    [],
    PayloadStatistics
  );
}

export function Enc_OLD(input, key, q) {
  //初始化
  let OldMapperObj = new OldMapper(key);

  let OriginalData = new Uint8Array();
  OriginalData = input.output;

  let TempArray = new Uint8Array(OriginalData.byteLength + 1);
  TempArray.set(OriginalData, 0);

  TempArray.set([GetLuhnBit(OriginalData)], OriginalData.byteLength);
  //压缩
  OriginalData = Compress(TempArray);
  //加密
  OriginalData = Encrypt(OriginalData, key);

  let OriginStr = RemovePadding(Base64.fromUint8Array(OriginalData));
  //映射
  let Res = OldMapperObj.enMap(OriginStr, q);

  return Res;
}

export function Dec_OLD(input, key) {
  //初始化
  let OldMapperObj = new OldMapper(key);
  let OriginStr = Uint8ArrayTostring(input.output);

  //解映射
  let TempStr1 = OldMapperObj.deMap(OriginStr);

  //还原出AES加密之后的Base64 TempStr1

  let TempStr2Int = new Uint8Array();
  let RandomBytes = new Array(2);
  if (!Base64.isValid(TempStr1)) {
    throw new Error("Error Decoding. Bad Input or Incorrect Key.");
  }
  try {
    TempStr2Int = Base64.toUint8Array(TempStr1);

    //解密
    TempStr2Int = Decrypt(TempStr2Int, key);

    //解压缩
    TempStr2Int = Decompress(TempStr2Int);
  } catch (err) {
    throw new Error("Error Decoding. Bad Input or Incorrect Key.");
  }

  //校验数据
  if (!CheckLuhnBit(TempStr2Int)) {
    /* v8 ignore next 9 */
    if (
      TempStr2Int.at(TempStr2Int.byteLength - 1) == 2 &&
      TempStr2Int.at(TempStr2Int.byteLength - 2) == 2 &&
      TempStr2Int.at(TempStr2Int.byteLength - 3) == 2
    ) {
      TempStr2Int = TempStr2Int.subarray(0, TempStr2Int.byteLength - 3);
    } else {
      throw new Error("Error Decrypting. Checksum Mismatch.");
    }
  } else {
    TempStr2Int = TempStr2Int.subarray(0, TempStr2Int.byteLength - 1);
  }

  //到此，TempStr2Int 就是解密的结果，形式为字节码。
  let Res = new Object();

  Res.output = Uint8ArrayTostring(TempStr2Int);
  Res.output_B = TempStr2Int;
  return Res;
}
