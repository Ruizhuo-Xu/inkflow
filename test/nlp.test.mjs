import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext, Script } from "node:vm";
import { initSync, tag } from "../docs/vendor/jieba.mjs";
import { segment } from "../docs/segment.mjs";
import { standalone } from "../scripts/standalone.mjs";

const read = (file, format) => readFileSync(new URL("../docs/" + file, import.meta.url), format);
initSync({ module: read("vendor/jieba_rs_wasm_bg.wasm") });
const html = read("index.html", "utf8");
const core = html.match(/<script id="counter">([\s\S]*?)<\/script>/)[1];
const { checkParticles, selectionTags } = runInNewContext(core + "\n({checkParticles, selectionTags})");

test("选区显示词性，位置与含 emoji 和换行的原文一致", () => {
  const text = "🪭𠮷！\n他慢慢的踱进屋。";
  const tokens = segment(text, tag);
  for (const { start, end, word } of tokens) assert.equal(text.slice(start, end), word);
  const i = text.indexOf("慢慢");
  assert.equal(selectionTags(tokens, i, i + 4), "慢慢（副词） 的（助词） 踱（动词）");
  assert.equal(selectionTags(tokens, i, i + 1), "");
  assert.equal(checkParticles(text, tokens)[0].start, i + 2);
});

for (const [text, expected] of [
  ["他慢慢的踱进屋。", "地"],
  ["陡峭地山坡。", "的"],
  ["他描绘的十分细腻。", "得"],
  ["她优雅的旋转着。", "地"],
  ["女孩呆呆的伫立着。", "地"],
]) {
  test("使用真实分词和词性扩展检查 · " + text, () => {
    assert.equal(checkParticles(text).length, 0);
    const hits = checkParticles(text, segment(text, tag));
    assert.equal(hits.length, 1);
    assert.equal(hits[0].expected, expected);
    const corrected = text.slice(0, hits[0].start) + expected + text.slice(hits[0].end);
    assert.equal(checkParticles(corrected, segment(corrected, tag)).length, 0);
  });
}

test("不把词内字、跨行片段和可成立的用法判为错误", () => {
  for (const text of ["我的目的地就在这片草地上。我得走了。", "她高兴地跳起来，他高兴得跳起来。",
    "他慢慢的，踱进屋。她优雅的\n旋转着。", "她的研究很精彩。认真的工作态度。轻轻的脚步声。",
    "她耐心的讲解帮了我。他觉得很舒服。", "她的确记得很清楚。"]) {
    assert.equal(checkParticles(text, segment(text, tag)).length, 0, text);
  }
});

test("双击版内嵌模块无需请求网络也能分词", async () => {
  const page = standalone();
  for (const script of page.matchAll(/<script[^>]*>([\s\S]*?)<\/script>/g)) new Script(script[1]);
  const code = JSON.parse(page.match(/const source = (".+");\n/)[1]);
  const messages = [];
  const saved = globalThis.self;
  try {
    globalThis.self = { postMessage: data => messages.push(data) };
    await import("data:text/javascript;base64," + Buffer.from(code).toString("base64"));
    assert.ok(messages[0].ready);
    const text = "他慢慢的踱进屋。";
    self.onmessage({data:{ id: "revision", version: 9, text }});
    assert.deepEqual(messages[1], { id: "revision", version: 9, tokens: segment(text, tag) });
  } finally {
    globalThis.self = saved;
  }
});

const { checkMeasures, checkUsage } = runInNewContext(core + "\n({checkMeasures, checkUsage})");

test("量词提示覆盖不同数字写法，只标量词，不影响原文位置", () => {
  const text = "🪭桌上有两幅碗筷。\n墙上挂着十２ 副 山水画，２颗柳树，几棵星星。那只骏马跑了。";
  const issues = checkMeasures(text);
  assert.deepEqual(Array.from(issues, x => text.slice(x.start, x.end)), ["幅", "副", "颗", "棵", "只"]);
  assert.deepEqual(Array.from(issues, x => x.expected), ["副", "幅", "棵", "颗", "匹"]);
  assert.match(issues[0].reason, /两副碗筷/);
  assert.match(issues[1].reason, /十２幅山水画/);
});

test("多种合法搭配、长词和跨句片段保持原样", () => {
  const text = "两副碗筷，一双筷子，一根筷子，一双手套，一副手套，一枝笔，一支笔，一只笔筒，一只马蜂，一张信纸，一副画家派头。一幅\n碗筷。";
  assert.equal(checkMeasures(text).length, 0);
  assert.equal(checkMeasures("一幅画，一副眼镜，一撮葱花。").length, 0);
  assert.equal(checkMeasures("一".repeat(50000)).length, 0);
});

test("常用器物、车马和书信的易混搭配", () => {
  const input = "一幅眼镜，一副地图，一坐山，一匹马车，一张宝剑，一只毛笔，一张家书，一本车票，一幅筷子，一张油灯。";
  assert.equal(checkMeasures(input).map(x => x.expected).join(""), "副幅座辆把支封张双盏");
});

test("分词前后，两类提示都按书写顺序出现，手动修改后消失", () => {
  const text = "两幅碗筷。她轻轻的走来，又放下一幅碗筷。";
  for (const tokens of [[], segment(text, tag)]) {
    const issues = checkUsage(text, tokens);
    assert.equal(issues.map(x => x.expected).join(""), "副地副");
    let corrected = text;
    for (const issue of issues)
      corrected = corrected.slice(0, issue.start) + issue.expected + corrected.slice(issue.end);
    assert.equal(checkUsage(corrected, segment(corrected, tag)).length, 0);
  }
});

test("选中副、幅、撮能看到参考量词词性", () => {
  for (const text of ["两副碗筷", "一幅画", "一撮葱花"]) {
    assert.equal(selectionTags(segment(text, tag), 1, 2), text[1] + "（量词）");
  }
  assert.equal(selectionTags(segment("一小撮葱花", tag), 0, 3), "一小撮（数量词）");
});
