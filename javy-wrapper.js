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

// 这是WASM入口文件，通过此入口打包之后，Javy可以将其编译成WASM

/*

传入的参数应当是JSON

{
  "method":"", // WENYAN | OLD
  "inputType":"", // TEXT | UINT8
  "outputType":"", // TEXT | UINT8
  "input":"",  // 输入的数据，如果是TEXT请直接输入纯文本，如果是任意字节，请输入Base64编码字符串
  "mode":"",   // ENCRYPT | DECRYPT | AUTO   // AUTO 仅在 method 指定 OLD 时合法 
  "key":"",    // 加密密钥，一个字符串 //如果缺省，自动使用默认值
  "q":bool,    // OLD模式下，决定是否添加标志位
  "WenyanConfig":{...}, //文言文生成配置(可含 DilutionConfig，仅支持内置 Std 语料库)，详情见JavaScript接口定义。
  "AdvancedEncConfig":{...} //高级加密配置，详情见JavaScript接口定义。
}

*/

import { Abracadabra } from "./src/javascript/main.js";
import { Base64 } from "js-base64";

if (typeof console !== "undefined" && typeof console.warn !== "function") {
  console.warn =
    typeof console.error === "function"
      ? console.error.bind(console)
      : function () {};
}

function base64ToUint8Array(base64) {
  return Base64.toUint8Array(base64);
}

function uint8ArrayToBase64(uint8Array) {
  return Base64.fromUint8Array(uint8Array);
}

// Read input from stdin
const Javyinput = JavyreadInput();
// Call the function with the input
const Javyresult = index(Javyinput);
// Write the result to stdout
JavywriteOutput(Javyresult);

// The main function.
function index(input) {
  if (input === "ERROR") {
    return "INCORRECT JSON";
  }

  let Abra;
  try {
    Abra = new Abracadabra(input.inputType, input.outputType);
  } catch (e) {
    return `ERROR inputType or outputType${e.toString()}`;
  }

  let decodedInput = input.input;
  if (input.inputType === "UINT8") {
    decodedInput = base64ToUint8Array(input.input);
  }

  try {
    if (input.method === "WENYAN") {
      const dilutionConfig =
        input.WenyanConfig &&
        typeof input.WenyanConfig === "object" &&
        !Array.isArray(input.WenyanConfig)
          ? input.WenyanConfig.DilutionConfig
          : undefined;
      if (
        dilutionConfig &&
        typeof dilutionConfig === "object" &&
        !Array.isArray(dilutionConfig) &&
        dilutionConfig.Corpus != null
      ) {
        throw new Error(
          "Custom DilutionCorpus is not supported in WASM. Omit Corpus or set it to null to use the built-in Std corpus."
        );
      }
      Abra.WenyanInput(
        decodedInput,
        input.mode,
        input.key,
        input.WenyanConfig,
        input.AdvancedEncConfig
      );
    } else if (input.method === "OLD") {
      Abra.OldInput(decodedInput, input.mode, input.key, input.q);
    } else if (input.method === "BEAR") {
      Abra.BearDecode(decodedInput);
    } else {
      return "ERROR method";
    }

    let Output = Abra.Output();

    if (input.outputType === "UINT8") {
      if (Array.isArray(Output)) {
        Output = Output.map((arr) => uint8ArrayToBase64(arr));
      } else {
        Output = uint8ArrayToBase64(Output);
      }
    }

    return Output;
  } catch (e) {
    return "ERROR: " + (e.message || e.toString());
  }
}

// Read input from stdin
function JavyreadInput() {
  const chunkSize = 1024;
  const inputChunks = [];
  let totalBytes = 0;

  // Read all the available bytes
  while (1) {
    const buffer = new Uint8Array(chunkSize);
    // Stdin file descriptor
    const fd = 0;
    const bytesRead = Javy.IO.readSync(fd, buffer);

    totalBytes += bytesRead;
    if (bytesRead === 0) {
      break;
    }
    inputChunks.push(buffer.subarray(0, bytesRead));
  }

  // Assemble input into a single Uint8Array
  const { finalBuffer } = inputChunks.reduce(
    (context, chunk) => {
      context.finalBuffer.set(chunk, context.bufferOffset);
      context.bufferOffset += chunk.length;
      return context;
    },
    { bufferOffset: 0, finalBuffer: new Uint8Array(totalBytes) }
  );

  const InputDecoded = new TextDecoder().decode(finalBuffer);
  try {
    return JSON.parse(InputDecoded);
  } catch {
    return "ERROR";
  }
}

// Write output to stdout
function JavywriteOutput(output) {
  const encodedOutput = new TextEncoder().encode(JSON.stringify(output));
  const buffer = new Uint8Array(encodedOutput);
  // Stdout file descriptor
  const fd = 1;
  Javy.IO.writeSync(fd, buffer);
}
