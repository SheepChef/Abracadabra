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

/*
 * ACKNOWLEDGEMENT
 *
 * This project uses code from Unishox2 as a compression library,
 * with certain modifications made to achieve specific purposes.
 *
 * Unishox2 is licensed under the Apache License, Version 2.0.
 * Copyright (C) 2020 Siara Logics (cc)
 *
 * Special thanks to Arundale Ramanathan, the author of Unishox2,
 * who genuinely answered my enquiries and helped me to debug.
 *
 * 本作品中包含的 Unishox2 不适用 AIPL-1.2 许可证。
 * 使用 Unishox2 须遵守其原始许可证。
 *
 */

import structuredClone from "@ungap/structured-clone";
import * as Core from "./CoreHandler.js";
import { DilutionCorpus } from "./ChineseDilutionHelper.js";
import { preCheck_OLD, PreCheckResult, stringToUint8Array } from "./Misc.js";
import { AdvancedEncConfig } from "./CoreHandler.js";
import { decryptXiongyueSync } from "./XiongyueDecHelper.js";
export class Abracadabra {
  //主类

  static WenyanConfig = Core.WenyanConfig;
  static AdvancedEncConfig = Core.AdvancedEncConfig;
  static FlexibleTransferConfig = Core.FlexibleTransferConfig;
  static DilutionConfig = Core.DilutionConfig;
  static DilutionCorpus = DilutionCorpus;
  static CallbackObj = Core.CallbackObj;

  static TEXT = "TEXT"; //常量方便调用
  static UINT8 = "UINT8";

  static ENCRYPT = "ENCRYPT";
  static DECRYPT = "DECRYPT";
  static AUTO = "AUTO";

  #input = ""; //输入类型，可以是 UINT8 或者 TEXT
  #output = ""; //输出类型，可以是 UINT8 或者 TEXT

  #res = null; // 输出的结果
  #LastOperation = null;
  #LastFormat = null;
  #HasValidDetailedResult = false;

  #CommitResult(Result, Operation, Format) {
    this.#res = Result;
    this.#LastOperation = Operation;
    this.#LastFormat = Format;
    this.#HasValidDetailedResult = true;
  }

  #SelectSingleData(Item, CloneBinary = false) {
    if (typeof Item === "object" && Item !== null) {
      if (
        Item instanceof Core.DecResultDataObj ||
        Item instanceof Core.EncResultDataObj
      ) {
        if (this.#output == Abracadabra.TEXT) {
          return Item.StringData;
        }
        return CloneBinary ? Uint8Array.from(Item.BufferData) : Item.BufferData;
      }
      if (this.#output == Abracadabra.TEXT) {
        return Item.output;
      }
      if (Item.output_B != null) {
        return CloneBinary ? Uint8Array.from(Item.output_B) : Item.output_B;
      }
      return new TextEncoder().encode(Item.output);
    }
    if (typeof Item === "string") {
      if (this.#output == Abracadabra.TEXT) {
        return Item;
      }
      return new TextEncoder().encode(Item);
    }
    return undefined;
  }

  /**
   * Abracadabra 魔曰加密
   *
   * 创建一个 Abracadabra 实例
   *
   * @param{string}inputType 指定输入数据类型，可以是 TEXT 或者 UINT8，默认TEXT
   * @param{string}outputType 指定输入数据类型，可以是 TEXT 或者 UINT8，默认TEXT
   *
   * @author Haruka Hokuto (SheepChef)
   * @copyright Copyright (C) 2025-2026 SheepChef (a.k.a. Haruka Hokuto)
   * @license AIPL-1.2
   */
  constructor(inputType = Abracadabra.TEXT, outputType = Abracadabra.TEXT) {
    //初始化函数指定一些基本参数
    if (inputType != Abracadabra.TEXT && inputType != Abracadabra.UINT8) {
      throw new Error("Unexpected Argument");
    }
    if (outputType != Abracadabra.TEXT && outputType != Abracadabra.UINT8) {
      throw new Error("Unexpected Argument");
    }

    this.#input = inputType;
    this.#output = outputType;
  }
  /**
   * 魔曰 文言文加密模式
   *
   * @param{string | Uint8Array}input 输入的数据，根据此前指定的输入类型，可能是字符串或字节数组
   * @param{string}mode 指定模式，可以是 ENCRYPT DECRYPT 中的一种;
   * @param{string}key 指定密钥，默认是 ABRACADABRA;
   * @param{WenyanConfig}WenyanConfigObj 文言文的生成配置;
   * @param{AdvancedEncConfig}AdvancedEncObj 指定安全加密特性;
   * @param{function}callback 回调函数，获取执行过程中特定位置的结果数据，调试时使用;
   */
  WenyanInput(
    input,
    mode,
    key = "ABRACADABRA",
    WenyanConfigObj = new Core.WenyanConfig(
      true,
      50,
      new Core.DilutionConfig(),
      [20, 80],
      false,
      false
    ),
    AdvancedEncObj = new Core.AdvancedEncConfig(),
    callback = null
  ) {
    // 失败时保留旧 #res 以维持旧 Output() 行为，仅失效详细输出。
    this.#HasValidDetailedResult = false;
    if (this.#input == Abracadabra.UINT8) {
      //如果指定输入类型是UINT8
      if (Object.prototype.toString.call(input) != "[object Uint8Array]") {
        throw new Error("Unexpected Input Type");
      }
      if (mode == Abracadabra.ENCRYPT) {
        let Nextinput = new Object();
        Nextinput.output = input;
        const Res = Core.Enc(
          Nextinput,
          key,
          WenyanConfigObj,
          AdvancedEncObj,
          callback
        );
        this.#CommitResult(Res, Abracadabra.ENCRYPT, "WENYAN");
      } else if (mode == Abracadabra.DECRYPT) {
        let Nextinput = new Object();
        Nextinput.output = input;
        const Res = Core.Dec(
          Nextinput,
          key,
          AdvancedEncObj.TOTPEpoch,
          AdvancedEncObj.TOTPBaseKey,
          callback
        );
        this.#CommitResult(Res, Abracadabra.DECRYPT, "WENYAN");
      }
      return 0;
    } else if (this.#input == Abracadabra.TEXT) {
      //如果指定输入类型是TEXT
      if (Object.prototype.toString.call(input) != "[object String]") {
        throw new Error("Unexpected Input Type");
      }
      let Nextinput = new Object();
      Nextinput.output = stringToUint8Array(input);
      if (mode == Abracadabra.ENCRYPT) {
        const Res = Core.Enc(
          Nextinput,
          key,
          WenyanConfigObj,
          AdvancedEncObj,
          callback
        );
        this.#CommitResult(Res, Abracadabra.ENCRYPT, "WENYAN");
      } else if (mode == Abracadabra.DECRYPT) {
        const Res = Core.Dec(
          Nextinput,
          key,
          AdvancedEncObj.TOTPEpoch,
          AdvancedEncObj.TOTPBaseKey,
          callback
        );
        this.#CommitResult(Res, Abracadabra.DECRYPT, "WENYAN");
      }
      return 0;
    }
    return 0;
  }

  /**
   * 魔曰 传统加密模式
   *
   * @param{string | Uint8Array}input 输入的数据，根据此前指定的输入类型，可能是字符串或字节数组
   * @param{string}mode 指定模式，可以是 ENCRYPT DECRYPT AUTO 中的一种;
   * @param{string}key 指定密钥，默认是 ABRACADABRA;
   * @param{bool}q 指定是否在加密后省略标志位，默认 false/不省略;
   */
  OldInput(input, mode, key = "ABRACADABRA", q = false) {
    this.#HasValidDetailedResult = false;
    if (this.#input == Abracadabra.UINT8) {
      //如果指定输入类型是UINT8
      if (Object.prototype.toString.call(input) != "[object Uint8Array]") {
        throw new Error("Unexpected Input Type");
      }
      //对于输入UINT8的情况，先尝试将数据转换成字符串进行预检。
      let Decoder = new TextDecoder("utf-8", { fatal: true });
      let NoNeedtoPreCheck = false;
      let inputString = String();
      try {
        inputString = Decoder.decode(input);
      } catch (err) {
        //指定了Fatal，如果在解码时出现错误，则无需再执行预检
        NoNeedtoPreCheck = true;
      }
      let preCheckRes;
      if (!NoNeedtoPreCheck) {
        //如果给定的数据是一个可解码的字符串，那么解码预检
        //此时参照预检结果和指定的模式进行判断
        preCheckRes = preCheck_OLD(inputString);

        if (
          (preCheckRes.isEncrypted && mode != Abracadabra.ENCRYPT) ||
          mode == Abracadabra.DECRYPT
        ) {
          //如果是加密的字符串且没有强制指定要再次加密，或者强制执行解密,自动执行解密
          //如果是加密的字符串,指定AUTO在此处会自动解密
          const Res = Core.Dec_OLD(preCheckRes, key);
          this.#CommitResult(Res, Abracadabra.DECRYPT, "OLD");
        } else {
          const Res = Core.Enc_OLD(preCheckRes, key, q); //在字符串可解码的情况下，加密时不采用文件模式
          this.#CommitResult(Res, Abracadabra.ENCRYPT, "OLD");
        }
      } else {
        //如果给定的数据不可预检(不可能是密文，此时强制解密无效)，直接对数据传递给加密函数
        preCheckRes = new PreCheckResult(input, true);
        const Res = Core.Enc_OLD(preCheckRes, key, q);
        this.#CommitResult(Res, Abracadabra.ENCRYPT, "OLD");
      }
    } else if (this.#input == Abracadabra.TEXT) {
      //如果指定输入类型是TEXT
      if (Object.prototype.toString.call(input) != "[object String]") {
        throw new Error("Unexpected Input Type");
      }
      let preCheckRes = preCheck_OLD(input);
      if (
        (preCheckRes.isEncrypted && mode != Abracadabra.ENCRYPT) ||
        mode == Abracadabra.DECRYPT
      ) {
        //如果是加密的字符串且没有强制指定要再次加密，或者强制执行解密,自动执行解密
        //如果是加密的字符串,指定AUTO在此处会自动解密
        const Res = Core.Dec_OLD(preCheckRes, key);
        this.#CommitResult(Res, Abracadabra.DECRYPT, "OLD");
      } else {
        const Res = Core.Enc_OLD(preCheckRes, key, q); //在字符串可解码的情况下，加密时不采用文件模式
        this.#CommitResult(Res, Abracadabra.ENCRYPT, "OLD");
      }
    }
    return 0;
  }

  /**
   * 魔曰 解密熊曰密文
   *
   * @param{string}input 输入的数据，只能是字符串
   *
   * 解密熊曰加密。
   *
   */

  BearDecode(input) {
    this.#HasValidDetailedResult = false;
    const Decoded = decryptXiongyueSync(input);
    this.#CommitResult({ output: Decoded }, Abracadabra.DECRYPT, "BEAR");
    return 0;
  }

  /**
   * 魔曰 获取加密/解密后的结果
   *
   * @param{object} [Options] 输出选项配置，仅 Detailed === true 时返回详细结果。
   */
  Output(Options = undefined) {
    const IsDetailed =
      Options != null &&
      typeof Options === "object" &&
      Options.Detailed === true;
    if (this.#res == null) {
      throw new Error("Null Output, please input some data at first.");
    }
    if (IsDetailed) {
      if (!this.#HasValidDetailedResult) {
        throw new Error(
          "No valid result available. The last operation failed or did not complete."
        );
      }
      const IsWenyan = this.#LastFormat === "WENYAN";
      const IsWenyanDecrypt =
        IsWenyan && this.#LastOperation === Abracadabra.DECRYPT;
      const IsWenyanEncrypt =
        IsWenyan && this.#LastOperation === Abracadabra.ENCRYPT;
      const IsArray = Array.isArray(this.#res);
      const RawItems = IsArray ? this.#res : [this.#res];

      const Items = RawItems.map((Item) => ({
        Data: this.#SelectSingleData(Item, true),
        Metadata:
          IsWenyanDecrypt && Item.Metadata != null
            ? structuredClone(Item.Metadata)
            : null,
        PayloadStatistics:
          IsWenyan && Item.PayloadStatistics != null
            ? structuredClone(Item.PayloadStatistics)
            : null,
        Issues:
          IsWenyanDecrypt && Array.isArray(Item.Issues)
            ? structuredClone(Item.Issues)
            : [],
      }));

      const TopStats = IsArray
        ? IsWenyanEncrypt
          ? this.#res.PayloadStatistics
          : null
        : IsWenyan
        ? this.#res.PayloadStatistics
        : null;

      return {
        Operation: this.#LastOperation,
        Format: this.#LastFormat,
        Items: Items,
        PayloadStatistics: TopStats != null ? structuredClone(TopStats) : null,
      };
    }

    if (Array.isArray(this.#res)) {
      if (
        this.#res[0] instanceof Core.DecResultDataObj ||
        this.#res[0] instanceof Core.EncResultDataObj
      ) {
        let OutputResult = this.#res.map((Item) =>
          this.#SelectSingleData(Item, false)
        );
        if (this.#res.ErrorObj) {
          OutputResult.ErrorObj = this.#res.ErrorObj;
        }
        return OutputResult;
      }
      return undefined;
    }
    return this.#SelectSingleData(this.#res, false);
  }

  /**
   * 魔曰 传统加密模式
   *
   * **这是一个过时的接口，请尽可能切换到新接口 OldInput()**
   *
   * @param{string | Uint8Array}input 输入的数据，根据此前指定的输入类型，可能是字符串或字节数组
   * @param{string}mode 指定模式，可以是 ENCRYPT DECRYPT AUTO 中的一种;
   * @param{string}key 指定密钥，默认是 ABRACADABRA;
   * @param{bool}q 指定是否在加密后省略标志位，默认 false/不省略;
   */
  /* v8 ignore next 4 */
  get Input() {
    // 使用 getter 属性
    return this.OldInput;
  }

  /**
   * 魔曰 文言文加密模式
   *
   * **这是一个过时的接口，请尽可能切换到新接口 WenyanInput()**
   *
   * @param{string | Uint8Array}input 输入的数据，根据此前指定的输入类型，可能是字符串或字节数组
   * @param{string}mode 指定模式，可以是 ENCRYPT DECRYPT 中的一种;
   * @param{string}key 指定密钥，默认是 ABRACADABRA;
   * @param{bool}q 指定是否为密文添加标点符号，默认 true/添加;
   * @param{int}r 密文算法的随机程度，越大随机性越强，默认 50，最大100，超过100将会出错;
   * @param{bool}p 指定是否强制生成骈文密文，默认 false;
   * @param{bool}l 指定是否强制生成逻辑密文，默认 false;
   */
  /* v8 ignore next 12 */
  Input_Next(
    input,
    mode,
    key = "ABRACADABRA",
    q = true,
    r = 50,
    p = false,
    l = false
  ) {
    let conf = new Core.WenyanConfig(
      q,
      r,
      new Core.DilutionConfig(),
      [35, 80],
      p,
      l
    );
    return this.WenyanInput(input, mode, key, conf);
  }
}
