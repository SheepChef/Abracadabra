import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = __dirname;
const docsDir = path.join(rootDir, "docs");
const publicDir = path.join(docsDir, "public");

const REPO_URL = "https://github.com/SheepChef/Abracadabra";
const SOURCE_BASE = `${REPO_URL}/blob/main`;

const pkg = JSON.parse(
  fs.readFileSync(path.join(rootDir, "package.json"), "utf8")
);
const VERSION = pkg.version;

// 按官网文档侧边栏顺序整理核心文档元数据
const DOC_SECTIONS = [
  {
    heading: "快速入口与部署",
    items: [
      {
        title: "快速开始",
        file: "docs/document/quick-start.md",
        url: "/document/quick-start.html",
        desc: "项目简介、在线 Demo、浏览器插件、Android 客户端与使用入口",
      },
      {
        title: "JavaScript 部署与完整 API",
        file: "docs/document/js-deploy.md",
        url: "/document/js-deploy.html",
        desc: "npm 安装、ESM/UMD 引入、WenyanInput/OldInput/BearDecode/Output 与全部配置对象说明",
      },
      {
        title: "WebAssembly (CLI) 部署",
        file: "docs/document/wasm-deploy.md",
        url: "/document/wasm-deploy.html",
        desc: "Javy WASM 模块的 WASI JSON 输入输出格式、wasmtime CLI 与 Python 调用示例",
      },
      {
        title: "前端页面和浏览器插件",
        file: "docs/document/frontend-deploy.md",
        url: "/document/frontend-deploy.html",
        desc: "静态页面托管与浏览器扩展部署方式",
      },
      {
        title: "功能对比",
        file: "docs/document/comparison.md",
        url: "/document/comparison.html",
        desc: "文言仿真、密文稀释与传统模式的能力对比",
      },
      {
        title: "密文兼容性",
        file: "docs/document/compatibility.md",
        url: "/document/compatibility.html",
        desc: "历史版本密文与向后兼容性说明",
      },
    ],
  },
  {
    heading: "技术细节与算法原理",
    items: [
      {
        title: "压缩和校验",
        file: "docs/document/luhn-compress.md",
        url: "/document/luhn-compress.html",
        desc: "Unishox2 / GZIP (pako) 压缩策略与 Luhn 校验机制",
      },
      {
        title: "加密和混淆",
        file: "docs/document/enc.md",
        url: "/document/enc.html",
        desc: "AES-256-CTR、强 IV、PBKDF2、TOTP 盐、HMAC 签名与字节混淆原理",
      },
      {
        title: "灵活分段传输",
        file: "docs/document/flexible.md",
        url: "/document/flexible.html",
        desc: "字节级切片、MessageID 重组与 AONT 全有或全无转换机制",
      },
      {
        title: "字符映射",
        file: "docs/document/character.md",
        url: "/document/character.html",
        desc: "Base64 到汉字字符表的映射设计",
      },
      {
        title: "文言文仿真",
        file: "docs/document/wenyan.md",
        url: "/document/wenyan.html",
        desc: "散文、骈文、论说文言句式仿真机制",
      },
      {
        title: "密文稀释",
        file: "docs/document/dilution.md",
        url: "/document/dilution.html",
        desc: "基于古籍语料库的载荷率控制、古文/诗词文体选择与自定义语料加载",
      },
    ],
  },
  {
    heading: "使用指引与常见问题",
    items: [
      {
        title: "最佳操作实践",
        file: "docs/document/best-practise.md",
        url: "/document/best-practise.html",
        desc: "不同安全等级场景下的参数选择建议",
      },
      {
        title: "常见问题和使用提示",
        file: "docs/document/FAQ.md",
        url: "/document/FAQ.html",
        desc: "常见报错、密钥管理与兼容性问答",
      },
    ],
  },
];

/**
 * 清理 VitePress 专有语法，保留纯 Markdown 内容供 LLM 高信噪比读取
 */
function cleanVitePressMarkdown(content, pageUrl) {
  const text = content.replace(/\r\n/g, "\n").replace(/^---\n[\s\S]*?\n---\n*/, "");
  // 只处理围栏外的正文，保留示例里的 HTML 和换行。
  const fence = /^[ \t]*(`{3,}|~{3,})[^\n]*\n[\s\S]*?^[ \t]*\1[ \t]*(?=\n|$)/gm;
  const parts = [];
  let offset = 0;
  for (const block of text.matchAll(fence)) {
    parts.push(cleanProse(text.slice(offset, block.index), pageUrl), block[0]);
    offset = block.index + block[0].length;
  }
  parts.push(cleanProse(text.slice(offset), pageUrl));
  return parts.join("").trim();
}

function cleanProse(text, pageUrl) {
  return text
    .replace(/<(script|style)\b[^>]*>[\s\S]*?<\/\1>[ \t]*\n?/gi, "")
    .replace(
      /^:::[ \t]*(tip|warning|danger|info|details)(?:[ \t]+([^\n]*))?[ \t]*$/gim,
      (_, kind, title) => `> **[${kind.toUpperCase()}]${title ? ` ${title.trim()}` : ""}**`
    )
    .replace(/^:::[ \t]*$/gm, "")
    .replace(/\]\(((?:\.{1,2}\/|\/(?!\/))[^)\s]+|LICENSE\.md)\)/g, (_, target) => {
      if (target.startsWith("./docs/public/")) {
        return `](${target.replace("./docs/public/", "./")})`;
      }
      if (pageUrl.startsWith("/")) {
        const link = path.posix.resolve(path.posix.dirname(pageUrl), target);
        return `](${link.replace(/\.md(?=[?#]|$)/, ".html")})`;
      }
      return `](${new URL(target, pageUrl).href})`;
    })
    .replace(/\n{3,}/g, "\n\n");
}

function buildLlmsTxt() {
  const lines = [
    `# Abracadabra（魔曰） v${VERSION}`,
    "",
    "> Abracadabra（`abracadabra-cn`）是零运行时依赖的文本加密与古文仿真/稀释库，支持将文本或二进制数据通过 AES-256 及可选高级加密套件加密为文言文、古诗或宋词，提供 ESM / UMD / Javy WASM 产物。",
    ">",
    "> **许可证与合规边界（AIPL-1.2）**：本项目采用学术创新保护许可证 1.2（Source-Available，非 OSI 无限制开源协议，与 GPL 不兼容）。允许个人非商业使用、学习研究、教学演示、安全审阅及符合第 4.2 条的媒体/艺术创作；未经著作权人书面授权，禁止商业用途（第 4 条）与竞争性学术用途（含学位论文、学术发表与学术竞赛，第 6 条）。分发或提供衍生网络服务须保留版权声明、标注 AIPL-1.2 并公开完整对应源代码（第 3 条）。第三方依赖受各自原始许可证约束。",
    "",
    "## 按任务开始",
    "",
    "- [调用与集成指南](./llm-guide.txt): 可运行的 JavaScript 示例、密文模式选择、参数与常见错误",
    "- [Python 单文件解密器](./abracadabra_decrypt.py): 在 Python 环境解密已有密文，调用示例见集成指南第 6 节",
    `- [源码入口](${SOURCE_BASE}/src/javascript/main.js): 查看公开方法与调用流程`,
    `- [TypeScript 类型声明](${SOURCE_BASE}/src/javascript/main.d.ts): 查看公开方法签名和配置接口`,
    `- [完整许可证 (LICENSE.md)](${SOURCE_BASE}/LICENSE.md): AIPL-1.2 许可证全文`,
    `- [第三方许可证清单 (THIRD_PARTY_LICENSES.md)](${SOURCE_BASE}/THIRD_PARTY_LICENSES.md): 静态打包第三方组件许可证声明`,
    "",
  ];

  for (const section of DOC_SECTIONS) {
    lines.push(`## ${section.heading}`, "");
    for (const item of section.items) {
      lines.push(`- [${item.title}](${item.url}): ${item.desc}`);
    }
    lines.push("");
  }

  lines.push(
    "## 仓库与在线资源",
    "",
    `- [GitHub 仓库](${REPO_URL})`,
    "- [官方网站](/)",
    `- [在线离线 Demo](https://abra.js.org)`,
    `- [npm 包](https://www.npmjs.com/package/abracadabra-cn)`,
    "",
    "## Optional",
    "",
    "- [全量纯文本手册 (llms-full.txt)](./llms-full.txt): 一次读取调用指南、官网核心文档和 TypeScript 类型声明",
    ""
  );

  return lines.join("\n");
}

function buildLlmsFullTxt(llmGuide) {
  const parts = [
    [
      "# Abracadabra（魔曰）完整参考手册（LLM Full Context）",
      "",
      `- 版本：\`v${VERSION}\``,
      "- [官网](/)",
      `- 仓库：${REPO_URL}`,
      "- [精简索引](./llms.txt)",
      "",
      "---",
      "",
      "",
    ].join("\n"),
    llmGuide,
    "\n\n---\n\n",
  ];

  // 追加官网核心文档（按侧边栏顺序）
  for (const section of DOC_SECTIONS) {
    for (const item of section.items) {
      const fullPath = path.join(rootDir, item.file);
      if (!fs.existsSync(fullPath)) continue;
      const raw = fs.readFileSync(fullPath, "utf8");
      const cleaned = cleanVitePressMarkdown(raw, item.url);
      parts.push(
        `<!-- Source: ${item.file} | ${item.url} -->\n\n${cleaned}\n\n---\n\n`
      );
    }
  }

  // 末尾附完整 TypeScript 类型声明
  const dts = fs.readFileSync(
    path.join(rootDir, "src/javascript/main.d.ts"),
    "utf8"
  );
  parts.push(
    "## 附录：完整 TypeScript 类型声明（`src/javascript/main.d.ts`）\n\n```ts\n" +
      dts.trim() +
      "\n```\n"
  );

  return parts.join("");
}

fs.mkdirSync(publicDir, { recursive: true });

const llmsTxt = buildLlmsTxt();
const llmGuide = cleanVitePressMarkdown(
  fs.readFileSync(path.join(rootDir, "LLM_GUIDE.md"), "utf8"),
  `${SOURCE_BASE}/LLM_GUIDE.md`
);
const llmsFullTxt = buildLlmsFullTxt(llmGuide);

// VitePress 为 TXT 返回 text/plain，浏览器需要 BOM 来识别 UTF-8。
const utf8Bom = "\uFEFF";
fs.writeFileSync(path.join(publicDir, "llms.txt"), utf8Bom + llmsTxt, "utf8");
fs.writeFileSync(path.join(publicDir, "llm-guide.txt"), `${utf8Bom}${llmGuide}\n`, "utf8");
fs.writeFileSync(path.join(publicDir, "llms-full.txt"), utf8Bom + llmsFullTxt, "utf8");

console.log("[build-llms-txt] Generated llms.txt, llm-guide.txt and llms-full.txt in docs/public");
