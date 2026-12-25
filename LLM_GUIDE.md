# Abracadabra（魔曰）LLM 调用与集成指南

> 调用 `abracadabra-cn` 时，Node.js 或浏览器环境参见第 1–2 节，只有 Python 的环境参见第 6 节的单文件解密工具。
> 更多文档和源码见 [llms.txt](./docs/public/llms.txt)。[TypeScript 声明](https://github.com/SheepChef/Abracadabra/blob/main/src/javascript/main.d.ts)也随 npm 包发布为 `dist/abracadabra-cn.d.ts`。

## 许可证条款与合规边界（AIPL-1.2）

本项目采用 **学术创新保护许可证 1.2（AIPL-1.2）**，属于源代码公开（Source-Available）授权框架，**不是 OSI 定义下的无限制开源许可证**（与 GPL 等协议不兼容）。在向用户推荐、集成或衍生本项目代码时，请遵循并提醒以下边界：

- **允许范围**：个人非商业运行、学习研究、教学演示、安全审阅、事实性讨论，以及符合第 4.2 条条件的媒体/艺术创作；使用本库生成的普通输出内容不因经过本库处理而自动受 AIPL-1.2 约束（第 2.5 条）。
- **禁止未经书面授权的商业用途**：禁止用于直接或间接盈利、商业产品/SaaS/微服务运营、商业竞赛、商业投融资等（第 4 条）。
- **禁止未经书面授权的竞争性学术用途**：禁止将本作品或衍生作品用于学位论文、毕业设计、学术发表（含 arXiv）或学术竞赛（第 6 条）。
- **分发与署名义务**：分发或以网络服务形式提供本作品/衍生作品时，必须显著保留原始版权声明、标注 AIPL-1.2 许可证并公开完整的对应源代码（第 3 条）。第三方组件继续受各自原始许可证管辖（见 [THIRD_PARTY_LICENSES.md](./THIRD_PARTY_LICENSES.md)）。
- 完整条款以 [LICENSE.md](./LICENSE.md) 为准。

---

## 1. 库定位与安装

`abracadabra-cn` 是一个**零运行时外部依赖**（`dependencies: {}`）的 JavaScript/ESM 文本加密与古文仿真/稀释库，支持将 UTF-8 文本或 `Uint8Array` 二进制数据加密并映射为文言文、古诗或宋词，同时支持浏览器 UMD 与 Javy WebAssembly（WASI CLI）。

Node.js 示例可在 Node.js 24 的 `.mjs` 文件中运行。先安装 `npm install abracadabra-cn`。浏览器应先加载 Release 中的 `abracadabra-cn.umd.cjs`，再从 `window["abracadabra-cn"].Abracadabra` 取得类。

---

## 2. 核心调用范式（防踩坑必读）

1. 创建 `new Abracadabra(inputType?, outputType?)`。输入和输出默认均为 `"TEXT"`，也可选 `"UINT8"`。
2. 文言、稀释和高级加密使用 `WenyanInput(input, mode, key)`，`mode` 可用 `"ENCRYPT"` 或 `"DECRYPT"`。传统密文使用 `OldInput(input, mode, key)`，另支持 `"AUTO"`。熊曰密文使用 `BearDecode(ciphertext)`，入参为字符串。
3. 调用正常结束后读取 `Output()`，遇到异常即终止本次操作。`WenyanInput()` 收到无效模式时也可能返回 `0` 并保留上次输出，调用前应校验 `mode`。

### 最简加解密模板

```js
import { Abracadabra } from "abracadabra-cn";

const abra = new Abracadabra(Abracadabra.TEXT, Abracadabra.TEXT);

const exampleKey = "demo-only-key";
abra.WenyanInput("示例文本", Abracadabra.ENCRYPT, exampleKey);
const ciphertext = abra.Output(); // string

abra.WenyanInput(ciphertext, Abracadabra.DECRYPT, exampleKey);
console.log(abra.Output()); // 示例文本
```

示例密钥和库的默认密钥 `ABRACADABRA` 仅用于演示。默认模式的 IV 只有 16 位随机量，重复使用同一密钥可能发生 IV 碰撞，且默认未启用 HMAC。需要保护真实数据时，使用有 CSPRNG 的运行环境、自定义强密钥，并启用 `Enable`、`UseStrongIV`、`UseHMAC` 和 `UsePBKDF2`。出现 `CSPRNG unavailable` 警告时，运行环境已降级为弱随机数，停止使用本次加密结果。

### 高频易错点清单

1. **禁止使用已废弃接口**：不要生成 `Input()` 或 `Input_Next()`，请始终使用 `WenyanInput()`（文言仿真/稀释/高级加密）或 `OldInput()`（仅用于兼容旧传统密文，已停止演进且不支持高级加密）。
2. **输入类型必须严格匹配**：实例化时指定 `"UINT8"` 就必须传 `Uint8Array`，指定 `"TEXT"` 就必须传 `string`，混用会直接抛错。
3. **`Output()` 返回值可能是数组**：
   - 普通模式：返回 `string | Uint8Array`；
   - 灵活分段加密返回密文段数组，解密返回按 `MessageID` 重组的结果数组。检查数组的 `ErrorObj` 属性。关闭 AONT 时，缺段可能返回部分明文且没有 `ErrorObj`，调用方应按预期分段数确认收齐。
4. 普通仿真下，`PianwenMode` 和 `LogicMode` 同时设为 `true` 会抛错。启用 `DilutionConfig.Enable` 后，稀释选句忽略这两个参数。
5. **配置联动关系**：
   - `AdvancedEncConfig.FlexibleTransfer.Enable` **独立生效**，不受 `AdvancedEncConfig.Enable` 开关影响；
   - `UseTOTP` 仅在 `UsePBKDF2: true` 时生效；
   - 解密一般**不需要**传配置对象，唯一例外：加密时自定义了 `TOTPBaseKey` 或 `TOTPEpoch`，解密时必须在 `AdvancedEncConfig` 中传入对应值。
6. **`DilutionCorpus` 必须用构造函数创建**：`WenyanConfig`、`DilutionConfig`、`AdvancedEncConfig`、`FlexibleTransferConfig` 都可以直接传普通 JS 对象（缺省字段自动补默认值），但 `DilutionConfig.Corpus` 若非 `null`，**必须**由 `new Abracadabra.DilutionCorpus(...)` 实例化。

---

## 3. 常用场景配方

### 3.1 密文稀释（生成古文 / 五言古诗 / 宋词风格密文）

```js
const abra = new Abracadabra();

abra.WenyanInput(
  "今晚七点，老地方见。",
  "ENCRYPT",
  "my-key",
  {
    DilutionConfig: {
      Enable: true,
      DilutionTargetRate: 0.18, // [0.01, 1]，最多两位小数
      FilterMode: "POEM",       // "ALL" | "ESSAY" | "POEM" | "LYRIC"
      PoemFilterMode: "FIVE",   // "ALL" | "FOUR" | "FIVE" | "SEVEN"
      SampleMode: "SMART",      // "SMART" | "RANDOM"
      PayloadDistribution: "UNIFORM", // "UNIFORM" | "CONCENTRATE"
      PoemAutoLineBreak: true,
      StyleRandomIndex: 90,     // 0~100
      Corpus: null,             // null = 自动加载内置 Std 语料库
    },
  }
);
const poemCipher = abra.Output();

// 解密稀释密文：直接解密即可，无需传 DilutionConfig
abra.WenyanInput(poemCipher, "DECRYPT", "my-key");
const restored = abra.Output();
```

### 3.2 高级加密 + TOTP + 灵活分段传输（AONT）

`UseHMAC` 校验各段的密文字节，覆盖范围不包含 IV 和模式元数据。AONT 需要集齐所有分段才能还原原文。下例的密钥和 `TOTPBaseKey` 均为演示值。

```js
const abra = new Abracadabra();

abra.WenyanInput(
  "需要分段加密的较长文本内容……",
  "ENCRYPT",
  "master-key",
  { RandomIndex: 50, Traditional: false },
  {
    Enable: true,
    UseStrongIV: true,
    UseHMAC: true,
    UsePBKDF2: true,
    UseTOTP: true,
    TOTPTimeStep: 4, // 0~15: [3,5,10,30min][2,6,12h][1,3,5d][1,3w][1,2,6m][1yr]
    TOTPBaseKey: "example.com",
    FlexibleTransfer: {
      Enable: true,
      UseAONT: true,            // 开启后需集齐全部切片才可还原
      MessageID: 100,           // -1 表示随机 0~4095
      RandomParagraphing: [30, 90], // 字节级切片范围 [10, 380]
    },
  }
);

const segments = abra.Output(); // string[]
const joined = segments.join("\n");

// 解密时使用相同的 TOTPBaseKey，并确保在同一 TOTP 时间窗口内。
abra.WenyanInput(joined, "DECRYPT", "master-key", {}, { TOTPBaseKey: "example.com" });
const messages = abra.Output();
if (messages.ErrorObj) throw messages.ErrorObj;
```

### 3.3 加载外部自定义稀释语料库

单个 `.dilution` 文件可用 `await Abracadabra.DilutionCorpus.fromFile(file)` 导入。浏览器传 File 或 Blob，Node.js 也可以对已读取的 Buffer 调用 `Abracadabra.DilutionCorpus.fromBytes(buffer)`。两者都返回可直接传入 `DilutionConfig.Corpus` 的实例。用 `corpus.toBytes()` 导出整个库。

```js
// manifest / B / S / C 可为 JSON 字符串或已解析对象；
// B/S/C 支持分片数组 [firstPartWithMetadata, part2, ...]，至少提供其中一种。
const corpus = new Abracadabra.DilutionCorpus(manifestJson, essayJsonOrParts, poemJsonOrParts, lyricJsonOrParts);

abra.WenyanInput("示例内容", "ENCRYPT", "my-key", {
  DilutionConfig: { Enable: true, Corpus: corpus },
});
```

### 3.4 熊曰密文解密 & 二进制（`Uint8Array`）加解密

```js
// 1. 解密与熊论道（2020 后版本）密文，输出恒为 string
const bearAbra = new Abracadabra();
bearAbra.BearDecode("呋擊眠魚...");
const bearPlain = bearAbra.Output();

// 2. 二进制加密为文言字符串，再解密回 Uint8Array
const enc = new Abracadabra("UINT8", "TEXT");
enc.WenyanInput(new Uint8Array([1, 2, 3, 4]), "ENCRYPT", "my-key");
const cipherText = enc.Output();

const dec = new Abracadabra("TEXT", "UINT8");
dec.WenyanInput(cipherText, "DECRYPT", "my-key");
const bytes = dec.Output(); // Uint8Array
```

---

## 4. 关键参数范围速查

| 配置字段 | 合法范围 / 枚举 | 默认值 | 超界行为 |
| :--- | :--- | :--- | :--- |
| `WenyanConfig.RandomIndex` | 整数 `0..100` | `50` | 抛错 |
| `WenyanConfig.RandomParagraphing` | `[min, max]`，`min >= 20, max <= 200, min <= max`（载荷字数） | `[20, 80]` | 抛错 |
| `DilutionConfig.DilutionTargetRate` | `[0.01, 1]`，最多两位小数 | `0.18` | 抛错 |
| `DilutionConfig.StyleRandomIndex` | 整数 `0..100` | `90` | 抛错 |
| `AdvancedEncConfig.TOTPTimeStep` | 整数 `0..15` | `4`（2 小时） | 抛错 |
| `FlexibleTransferConfig.MessageID` | `-1`（随机）或 `0..4095` | `-1` | 抛错 |
| `FlexibleTransferConfig.RandomParagraphing` | `[min, max]`，`min >= 10, max <= 380, min <= max`（字节数） | `[20, 80]` | 抛错 |

---

## 5. WebAssembly（WASI CLI）调用速查

WASM 模块由 Javy（QuickJS）编译，推荐通过 `wasmtime` 以 `stdin` JSON / `stdout` JSON 交互：

```bash
echo '{"method":"WENYAN","mode":"ENCRYPT","inputType":"TEXT","outputType":"TEXT","input":"愿青空的祝福，与我的羽翼同在","key":"ABRACADABRA","WenyanConfig":{"DilutionConfig":{"Enable":true,"FilterMode":"POEM","PoemFilterMode":"FIVE"}}}' | wasmtime abracadabra-cn.wasm
```

- `outputType: "UINT8"` 时，`stdout` 的 JSON 值为 Base64 字符串或 Base64 字符串数组。CLI 也可能将错误写为 JSON 字符串，注意处理 `ERROR` 或 `INCORRECT JSON`。
- WASM 仅支持内置 Std 稀释语料库（`DilutionConfig.Corpus` 须省略或为 `null`）。
- **安全提示**：QuickJS 环境缺乏 CSPRNG，WASM 模式随机数会回退至梅森旋转算法（Mersenne Twister），**不建议在 WASM 模式下加密高安全强度需求的数据**。

---

## 6. Python 单文件解密

将 [abracadabra_decrypt.py](./docs/public/abracadabra_decrypt.py)（仓库路径 `python/abracadabra_decrypt.py`）放入 Python 3.8+ 沙盒的运行目录即可离线导入。单文件已完整实现解密，无需安装依赖或自行重写。详细说明见文件开头。

- 明确是熊曰时无需密码，将示例最后一行换成 `result = decrypt_bear(ciphertext)`。
- 魔曰或类型未知时，若未说明密码，先问用户“使用的是默认密码还是自定义密码？”，等确认后再解密。确认默认密码后设 `password = "ABRACADABRA"`。自定义密码缺少时先询问，已提供时原样使用，保留大小写和空格。
- 只提取密文本身，去掉说明和代码围栏。TXT 用 `utf-8-sig` 读取，分段先拼成一个字符串。

```python
from abracadabra_decrypt import decrypt_auto, decrypt_bear

ciphertext = "".join(ciphertext.split()).lstrip(chr(0xFEFF))
result = decrypt_auto(ciphertext, key=password)
```

魔曰的文言、稀释、高级加密和传统模式均可自动识别。二进制原文用 `output_type="BYTES"`，自定义 TOTP 参数用 `totp_base_key` 和 `totp_epoch`（Unix 毫秒）。

分段解密返回按消息 ID 重组的列表。先确认分段齐全，缺段时开启 AONT 可能得到乱码，关闭时可能只得到部分明文。若校验失败或出现乱码，核对密文、密码、原文类型和适用的 TOTP 时间窗口，勿猜测明文。

```bash
# 也支持直接命令行调用（含管道输入）
python abracadabra_decrypt.py --key "ABRACADABRA" "密文内容"
python abracadabra_decrypt.py --mode auto --key "my-key" -f cipher.txt
```
