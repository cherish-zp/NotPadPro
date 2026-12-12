import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

/**
 * 「星夜流心」统一视觉系统契约。
 *
 * 这些测试锁定的不是排版细节，而是主题能否全局生效的硬约束：
 * 令牌齐全、根节点透明、工具类不泄漏到别的皮肤、动效节奏、无障碍降级。
 * 星夜流心的全部样式集中在 src/skins/starryFlow.css，index.css 只保留全局基础。
 */
const skinCss = readFileSync(new URL("./skins/starryFlow.css", import.meta.url), "utf8");
const indexCss = readFileSync(new URL("./index.css", import.meta.url), "utf8");

type Doc = { code: string; blockOf: (selector: string, last?: boolean) => string; token: (block: string, name: string) => string };

function load(css: string): Doc {
  /** 去掉注释，避免注释里的文字干扰选择器/令牌断言 */
  const code = css.replace(/\/\*[\s\S]*?\*\//g, "");
  /** 取出某个选择器块（默认第一个匹配；last=true 取最后一个，用于 :root 这类分散多处的块）的声明体 */
  const blockOf = (selector: string, last = false): string => {
    const idx = last ? code.lastIndexOf(selector + " {") : code.indexOf(selector + " {");
    if (idx < 0) return "";
    const start = code.indexOf("{", idx);
    let depth = 0;
    for (let i = start; i < code.length; i++) {
      if (code[i] === "{") depth++;
      else if (code[i] === "}") {
        depth--;
        if (depth === 0) return code.slice(start + 1, i);
      }
    }
    return "";
  };
  /** 某块内一条自定义属性的值 */
  const token = (block: string, name: string): string => {
    const m = block.match(new RegExp(`${name.replace(/-/g, "\\-")}\\s*:\\s*([^;]+);`));
    return m ? m[1].trim() : "";
  };
  return { code, blockOf, token };
}

/** 列出所有规则选择器（支持 @media 嵌套） */
function allSelectors(code: string): string[] {
  const out: string[] = [];
  const re = /([^{}]+)\{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(code))) out.push(m[1].trim());
  return out;
}

const skinDoc = load(skinCss);
const indexDoc = load(indexCss);
const skin = skinDoc.blockOf(".skin-starry-flow");
const token = (name: string) => skinDoc.token(skin, name);

describe("星夜流心 · 统一颜色变量", () => {
  it("主背景午夜深蓝 #0B1530 / 文字 #DCE7FA + 辅助 #8C9CBF（2.0）", () => {
    expect(token("--bg-solid")).toMatch(/#0B1530/i);
    expect(token("--text-primary")).toBe("#dce7fa");
    expect(token("--text-secondary")).toBe("#8c9cbf");
    expect(token("--text-tertiary")).toBe("#5e7099");
  });

  it("主强调极光蓝 / 流心色星河紫 / 辅助星河青 / 边框低透明度蓝紫（2.0）", () => {
    expect(token("--accent-purple")).toBe("#a78bfa");
    expect(token("--accent-cyan")).toBe("#7cd9ff");
    expect(token("--accent")).toBe("#6bbfff");
    expect(token("--sf-border")).toMatch(/rgb\(160 200 255/i);
  });

  it("面板令牌全部半透明（让星空从面板后面透出）", () => {
    // --bg-primary 透明：html/body/#root 与各面板不再铺实色
    expect(token("--bg-primary")).toBe("transparent");
    for (const name of ["--bg-secondary", "--bg-tertiary", "--bg-surface", "--glass-bg", "--glass-bg-strong"]) {
      expect(token(name), name).toMatch(/rgb\([^)]*\/\s*0?\.\d+\)/);
    }
  });
});

describe("星夜流心 · 语法高亮令牌", () => {
  it("关键字淡紫 / 字符串青绿 / 数字淡蓝 / 注释灰蓝（辅助文字同族）/ 普通文字浅灰白", () => {
    expect(token("--hl-keyword")).toBe("#c4b5fd");
    expect(token("--hl-string")).toBe("#7cdcc8");
    expect(token("--hl-number")).toBe("#8ab4ff");
    expect(token("--hl-comment")).toBe("#7e8fb4");
    expect(token("--hl-variable")).toBe("#dfe4f2");
  });

  it("补齐 novaHighlight 用到但原先缺失的 5 个令牌（meta/class/property/function/regexp）", () => {
    for (const name of ["--hl-meta", "--hl-class", "--hl-property", "--hl-function", "--hl-regexp"]) {
      expect(token(name), name).not.toBe("");
      // 浅色主题同样缺失（light 下这 5 类高亮会失效），一并补齐
      expect(indexDoc.token(indexDoc.blockOf(":root", true), name), `:root ${name}`).not.toBe("");
    }
  });
});

describe("星夜流心 · 背景层能透出来", () => {
  it("html 保留不透明午夜蓝兜底，body/#root 透明", () => {
    expect(skinDoc.token(skinDoc.blockOf("html.skin-starry-flow"), "background")).toMatch(/--bg-solid/i);
    expect(skinDoc.blockOf("html.skin-starry-flow body")).toContain("background: transparent");
    expect(skinDoc.blockOf("html.skin-starry-flow #root")).toContain("background: transparent");
  });

  it("换行符标记的「强调色上的文字」用不透明实色（本皮肤下 --bg-primary 是透明的）", () => {
    expect(skinDoc.token(skinDoc.blockOf(".skin-starry-flow .cm-le-lf"), "color")).toMatch(/--bg-solid/);
  });
});

describe("星夜流心 · 工具类作用域与关键帧", () => {
  it("所有 sf- 工具类都限定在 .skin-starry-flow 作用域内（切走皮肤零残留）", () => {
    for (const [file, code] of [["starryFlow.css", skinDoc.code], ["index.css", indexDoc.code]] as const) {
      const leaking = allSelectors(code).filter((s) => s.includes(".sf-") && !s.includes(".skin-starry-flow"));
      expect(leaking, `${file} 未限定作用域: ${leaking.join(" | ")}`).toEqual([]);
    }
  });

  it("index.css 不再含星夜流心的规则 / 旧的未限定作用域工具类（它们会泄漏到默认/少女粉皮肤）", () => {
    expect(indexDoc.code).not.toContain("skin-starry-flow");
    for (const legacy of [".glass-panel", ".neon-border", ".glow-focus", ".btn-hero", ".press-scale", ".hover-lift", ".resizer-streak"]) {
      expect(allSelectors(indexDoc.code).some((s) => s.startsWith(legacy)), legacy).toBe(false);
    }
  });

  it("定义了全套动效关键帧", () => {
    for (const kf of [
      "sf-streak-fall",
      "sf-border-flow",
      "sf-line-flow",
      "sf-glow-breathe",
      "sf-indicator-breathe",
      "sf-indicator-flow",
      "sf-ripple",
      "sf-dot-breathe",
      "sf-enter",
      "sf-switch",
      "sf-nebula-drift",
      "sf-cursor-breathe",
    ]) {
      expect(skinDoc.code, kf).toContain(`@keyframes ${kf}`);
    }
    // 侧栏展开动画原先引用了不存在的 slideInLeft（所有皮肤共用，放在 index.css）
    expect(indexDoc.code).toContain("@keyframes slideInLeft");
  });
});

describe("星夜流心 · 流心竖条（1:1 圣手运河 resizer-streak）", () => {
  it("自上而下无缝循环：translateY(-100%) → translateY(100%)，4.5s linear infinite", () => {
    const kf = skinDoc.blockOf("@keyframes sf-streak-fall");
    expect(kf).toMatch(/0%\s*\{[^}]*translateY\(-100%\)/);
    expect(kf).toMatch(/100%\s*\{[^}]*translateY\(100%\)/);
    expect(skinDoc.blockOf(".skin-starry-flow .sf-streak::after")).toMatch(/animation:\s*sf-streak-fall 4\.5s linear infinite/);
  });

  it("亮头在下（78% 纯白）、尾迹拖上（62% 起渐隐），并有 ::before 静态轨道", () => {
    const after = skinDoc.blockOf(".skin-starry-flow .sf-streak::after");
    expect(after).toMatch(/#fff 78%/);
    expect(after).toMatch(/62%/);
    expect(skinDoc.blockOf(".skin-starry-flow .sf-streak::before")).toContain("content");
  });
});

describe("星夜流心 2.0 · 全局背景统一", () => {
  it("统一暗化遮罩是均匀色（不是渐变）：所有面板共享同一张 veil，整窗亮度一致", () => {
    const veil = token("--sf-veil");
    expect(veil).toMatch(/^rgb\(9 18 42 \/ 0\.52\)$/);
    // 工具栏 / 顶栏 / 状态栏引用同一令牌或同一色值；侧栏内容面板比 veil 再降一档（分区靠明度差）
    expect(skinDoc.blockOf(".skin-starry-flow .sf-rail")).toContain("background: var(--sf-veil)");
    expect(skinDoc.blockOf(".skin-starry-flow .sf-panel")).toContain("rgb(9 18 42 / 0.58)");
    expect(skinDoc.blockOf(".skin-starry-flow .sf-titlebar")).toContain("rgb(9 18 42 / 0.6)");
    expect(skinDoc.blockOf(".skin-starry-flow .sf-statusbar")).toContain("rgb(9 18 42 / 0.62)");
  });

  it("已移除流光着色层的痕迹：无 baseOpacity / transparentBase 残留组件引用", () => {
    const main = readFileSync(new URL("./components/Layout/MainLayout.tsx", import.meta.url), "utf8");
    expect(main).not.toContain("transparentBase");
    expect(main).not.toContain("baseOpacity");
    expect(main).not.toContain("TINT_BASE_OPACITY");
    const backdrop = readFileSync(new URL("./components/Layout/StarryFlowBackdrop.tsx", import.meta.url), "utf8");
    expect(backdrop).not.toContain("baseOpacity");
  });
});

describe("星夜流心 · 动效节奏与降级", () => {
  it("呼吸 3–5s / 按钮反馈 150–300ms / 文件切换 180–300ms", () => {
    const breathe = parseFloat(token("--sf-breathe"));
    expect(breathe).toBeGreaterThanOrEqual(3);
    expect(breathe).toBeLessThanOrEqual(5);
    for (const name of ["--sf-dur-fast", "--sf-dur-base"]) {
      const ms = parseFloat(token(name));
      expect(ms, name).toBeGreaterThanOrEqual(150);
      expect(ms, name).toBeLessThanOrEqual(300);
    }
    const sw = parseFloat(token("--sf-dur-switch"));
    expect(sw).toBeGreaterThanOrEqual(180);
    expect(sw).toBeLessThanOrEqual(300);
  });

  it("prefers-reduced-motion 下停用全部星夜动效", () => {
    expect(skinDoc.code).toMatch(/@media \(prefers-reduced-motion: reduce\)\s*\{\s*\.skin-starry-flow \*/);
  });

  it("低性能降级：html.sf-low-perf 关闭全部毛玻璃", () => {
    expect(skinDoc.code).toMatch(/\.skin-starry-flow\.sf-low-perf \*\s*\{[^}]*backdrop-filter:\s*none !important/);
  });

  it("深色模式声明 color-scheme（原生表单控件跟随深色）", () => {
    expect(skin).toContain("color-scheme: dark");
    expect(indexDoc.blockOf(".dark")).toContain("color-scheme: dark");
  });
});
