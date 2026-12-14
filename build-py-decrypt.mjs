import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import * as OpenCC from "opencc-js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = __dirname;

const mappingHelperPath = path.join(
  rootDir,
  "src/javascript/ChineseMappingHelper.js"
);
const xiongyuePath = path.join(rootDir, "src/javascript/XiongyueDecHelper.js");
const pySourcePath = path.join(rootDir, "python/abracadabra_decrypt.py");
const pyPublicPath = path.join(rootDir, "docs/public/abracadabra_decrypt.py");

// 1. 从 ChineseMappingHelper.js 提取文言与传统密码表（确保与运行时 100% 一致）
const mappingSrc = fs.readFileSync(mappingHelperPath, "utf8");
const wenyanMatch = mappingSrc.match(/this\.Map =\s*'([\s\S]*?)';/);
const oldMatch = mappingSrc.match(/const Map =\s*'([\s\S]*?)';/);
if (!wenyanMatch || !oldMatch) {
  throw new Error("Failed to extract mapping JSON from ChineseMappingHelper.js");
}
const wenyanMap = JSON.parse(wenyanMatch[1]);
const oldMap = JSON.parse(oldMatch[1]);

const LETTERS = "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ";
const NUMSYM = "0123456789+/=";
const COMPAT_TABLE = { q: ["褔"] };

const wenyanInv = {};
const payloadSet = new Set();

for (const ch of LETTERS) {
  for (const pos of ["N", "A", "V"]) {
    const hz = wenyanMap.Actual[pos].alphabet[ch];
    wenyanInv[hz] = ch;
    payloadSet.add(hz);
  }
  if (COMPAT_TABLE[ch]) {
    for (const hz of COMPAT_TABLE[ch]) {
      wenyanInv[hz] = ch;
      payloadSet.add(hz);
    }
  }
  if (wenyanMap.Actual.A.alphabet[ch] !== wenyanMap.Actual.AD.alphabet[ch]) {
    const hz = wenyanMap.Actual.AD.alphabet[ch];
    wenyanInv[hz] = ch;
    payloadSet.add(hz);
  }
}

for (const ch of NUMSYM) {
  for (const pos of ["N", "A", "V"]) {
    const hz = wenyanMap.Actual[pos].numbersymbol[ch];
    wenyanInv[hz] = ch;
    payloadSet.add(hz);
  }
  if (
    wenyanMap.Actual.A.numbersymbol[ch] !==
    wenyanMap.Actual.AD.numbersymbol[ch]
  ) {
    const hz = wenyanMap.Actual.AD.numbersymbol[ch];
    wenyanInv[hz] = ch;
    payloadSet.add(hz);
  }
}

// 2. 使用 opencc-js 提取仅覆盖密码表载荷字的最小 hk->cn 单字映射表
const hk2cn = OpenCC.Converter({ from: "hk", to: "cn" });
const hkToPayload = {};
// 扫描 BMP 汉字区与扩展 B/C 常用区间
for (let cp = 0x2e80; cp <= 0xffff; cp++) {
  const ch = String.fromCharCode(cp);
  const converted = hk2cn(ch);
  if (converted !== ch && payloadSet.has(converted)) {
    hkToPayload[ch] = converted;
  }
}
for (let cp = 0x20000; cp <= 0x2ffff; cp++) {
  const ch = String.fromCodePoint(cp);
  const converted = hk2cn(ch);
  if (converted !== ch && payloadSet.has(converted)) {
    hkToPayload[ch] = converted;
  }
}

// 3. 提取 OldMapper 逆映射表
const oldInv = {};
for (const [k, arr] of Object.entries(oldMap.basic.alphabet)) {
  for (const hz of arr) oldInv[hz] = k;
}
for (const [k, arr] of Object.entries(oldMap.basic.numbersymbol)) {
  for (const hz of arr) oldInv[hz] = k;
}

// 4. 从 XiongyueDecHelper.js 提取熊曰有序字典
const xiongyueSrc = fs.readFileSync(xiongyuePath, "utf8");
const dictMatch = xiongyueSrc.match(/const xiongyueDict = \[([\s\S]*?)\];/);
if (!dictMatch) {
  throw new Error("Failed to extract xiongyueDict from XiongyueDecHelper.js");
}
const xiongyueChars = [...dictMatch[1].matchAll(/"([^"]+)"/g)].map((m) => m[1]);
if (xiongyueChars.length !== 91) {
  throw new Error(`Expected 91 xiongyueDict chars, got ${xiongyueChars.length}`);
}

/**
 * 将 {汉字: ASCII} 压缩编码为 "a:人关莹诚|b:镜赴畅|..." 格式，再在 Python 端一行展开，体积最小且人类可读
 */
function encodeCharToKeyMap(invObj) {
  const grouped = new Map();
  for (const [hz, sym] of Object.entries(invObj)) {
    if (!grouped.has(sym)) grouped.set(sym, []);
    grouped.get(sym).push(hz);
  }
  return [...grouped.entries()]
    .map(([sym, hzs]) => `${sym}\t${hzs.join("")}`)
    .join("\n");
}

function encodePairMap(pairObj) {
  return Object.entries(pairObj)
    .map(([from, to]) => `${from}${to}`)
    .join("");
}

function pyStrLiteral(str) {
  return JSON.stringify(str);
}

const wenyanCompact = encodeCharToKeyMap(wenyanInv);
const oldCompact = encodeCharToKeyMap(oldInv);
const hkPairs = encodePairMap(hkToPayload);
const xiongyueStr = xiongyueChars.join("");

const generatedBlock = `# >>> AUTO-GENERATED TABLES START >>>
_WENYAN_COMPACT = ${pyStrLiteral(wenyanCompact)}
WENYAN_INVERSE_TABLE: Dict[str, str] = {
    hz: sym
    for line in _WENYAN_COMPACT.split("\\n")
    for sym, hzs in (line.split("\\t", 1),)
    for hz in hzs
}
_HK_TO_CN_PAIRS = ${pyStrLiteral(hkPairs)}
HK_TO_CN_PAYLOAD_TABLE: Dict[str, str] = {
    _HK_TO_CN_PAIRS[i]: _HK_TO_CN_PAIRS[i + 1]
    for i in range(0, len(_HK_TO_CN_PAIRS), 2)
}
_OLD_COMPACT = ${pyStrLiteral(oldCompact)}
OLD_INVERSE_TABLE: Dict[str, str] = {
    hz: sym
    for line in _OLD_COMPACT.split("\\n")
    for sym, hzs in (line.split("\\t", 1),)
    for hz in hzs
}
XIONGYUE_DICT: str = ${pyStrLiteral(xiongyueStr)}
# <<< AUTO-GENERATED TABLES END <<<`;

let pyContent = fs.readFileSync(pySourcePath, "utf8");
const markerRe =
  /# >>> AUTO-GENERATED TABLES START >>>[\s\S]*?# <<< AUTO-GENERATED TABLES END <<</;
if (!markerRe.test(pyContent)) {
  throw new Error("Table markers not found in python/abracadabra_decrypt.py");
}
pyContent = pyContent.replace(markerRe, () => generatedBlock);
fs.writeFileSync(pySourcePath, pyContent, "utf8");

fs.mkdirSync(path.dirname(pyPublicPath), { recursive: true });
fs.writeFileSync(pyPublicPath, pyContent, "utf8");

console.log(
  `[build-py-decrypt] Synced tables (wenyan=${Object.keys(wenyanInv).length}, hk2cn=${Object.keys(hkToPayload).length}, old=${Object.keys(oldInv).length}, bear=${xiongyueChars.length}) -> python/abracadabra_decrypt.py & docs/public/abracadabra_decrypt.py (${Buffer.byteLength(pyContent, "utf8")} bytes)`
);
