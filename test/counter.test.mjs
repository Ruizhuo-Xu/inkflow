import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const page = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const source = page.match(/<script id="counter">([\s\S]*?)<\/script>/);
assert.ok(source, "页面中缺少计数函数");
const countText = runInNewContext(source[1] + "\ncountText");

for (const [title, text, practice, han, visible] of [
  ["空文本", "", 0, 0, 0],
  ["换行、制表和全角空格", " \n\t　", 0, 0, 0],
  ["中英文混排和小数", "春雨，logo 12.5！", 4, 2, 12],
  ["标点、空白与表情", "『星』 ✨🌙", 1, 1, 5],
  ["扩展区汉字", "𠮷，〇。", 2, 2, 4],
  ["英文连字符和撇号", "it's well-known", 2, 0, 14],
  ["千分位和小数", "1,234.50 元", 2, 1, 9],
  ["长文本", "春风。".repeat(5000), 10000, 10000, 15000],
]) {
  test(title, () => {
    assert.deepEqual({ ...countText(text) }, { practice, han, visible });
  });
}

const wordGoal = runInNewContext(source[1] + "\nwordGoal");
test("字数范围含上下限，进度按上限计算", () => {
  const goal = count => wordGoal(count, 80, 130);
  assert.equal(goal(59).message, "还差 21 字");
  assert.equal(goal(80).message, "已达标 · 还可写 50 字");
  assert.equal(goal(95).message, "已达标 · 还可写 35 字");
  assert.equal(goal(130).message, "已达标 · 正好达到上限");
  assert.equal(goal(135).message, "超出 5 字");
  assert.equal(goal(135).over, true);
  assert.equal(goal(135).progress, 100);
  assert.equal(goal(65).progress, 50);
  assert.match(wordGoal(80, 80, 80).message, /已达标/);
});

test("只设下限、只设上限和不限字数", () => {
  assert.equal(wordGoal(40, 80, null).progress, 50);
  assert.equal(wordGoal(0, 80, null).message, "还差 80 字");
  assert.equal(wordGoal(200, 80, null).message, "已达标");
  assert.equal(wordGoal(200, 80, null).progress, 100);
  assert.equal(wordGoal(0, null, 150).message, "还可写 150 字");
  assert.equal(wordGoal(150, null, 150).message, "正好达到上限");
  assert.equal(wordGoal(155, null, 150).message, "超出 5 字");
  assert.equal(wordGoal(200, null, null).message, "不限字数");
  assert.equal(wordGoal(200, null, null).progress, 0);
});

test("范围颠倒、非正整数或输入未完成时不误报达标", () => {
  assert.equal(wordGoal(90, 130, 80).message, "下限不能高于上限");
  for (const bound of [0, -1, 2.5, NaN, Infinity, Number.MAX_SAFE_INTEGER + 1]) {
    assert.equal(wordGoal(90, bound, 130).invalid, true);
    assert.equal(wordGoal(90, 80, bound).invalid, true);
  }
});

const analyzeSentences = runInNewContext(source[1] + "\nanalyzeSentences");
function parts(text) {
  return Array.from(analyzeSentences(text).sentences, ({ start, end }) => text.slice(start, end));
}

test("保留连续标点与右引号，尾句允许没有标点", () => {
  assert.deepEqual(parts("  她问：“还走吗？！”   他点头。\n天黑了"), [
    "她问：“还走吗？！”",
    "他点头。",
    "天黑了",
  ]);
});

test("小数点不分句，英文句点可以分句", () => {
  const text = "共 1,234.50 元。 Rain! 3.5. 何时回来？";
  const stats = analyzeSentences(text);
  assert.deepEqual(parts(text), ["共 1,234.50 元。", "Rain!", "3.5.", "何时回来？"]);
  assert.deepEqual(
    Array.from(stats.sentences, (s) => s.length),
    [3, 1, 1, 4],
  );
  assert.equal(stats.average, 2.25);
  assert.equal(stats.longest, 4);
});

test("略去空段与纯标点，不生成零字句", () => {
  const stats = analyzeSentences(" \r\n？！……\n  ");
  assert.equal(stats.sentences.length, 0);
  assert.equal(stats.average, 0);
  assert.equal(stats.longest, 0);
});

test("省略号和换行分句，逗号与分号保留在句内", () => {
  assert.deepEqual(parts("雨停了……\r\n风起，云开；月升\n\n回家吧"), [
    "雨停了……",
    "风起，云开；月升",
    "回家吧",
  ]);
});

test("同一句出现两次，定位各自的原文位置，兼容扩展区汉字", () => {
  const text = "  𠮷。\n𠮷。";
  const { sentences } = analyzeSentences(text);
  assert.deepEqual(
    Array.from(sentences, (s) => [s.start, s.end, s.length]),
    [
      [2, 5, 1],
      [6, 9, 1],
    ],
  );
});

test("较长章节的句长之和与练习字数一致", () => {
  const text = "晨光穿过窗棂。有人来了？！\n".repeat(3000);
  const { sentences } = analyzeSentences(text);
  assert.equal(sentences.length, 6000);
  assert.equal(
    sentences.reduce((sum, s) => sum + s.length, 0),
    countText(text).practice,
  );
});

const diffText = runInNewContext(source[1] + "\ndiffText");
function checkDiff(before, after) {
  const { parts, coarse } = diffText(before, after);
  assert.equal(parts.map((p) => p.before).join(""), before);
  assert.equal(parts.map((p) => p.after).join(""), after);
  for (const p of parts) {
    assert.equal(p.before === p.after, p.type === "same");
    assert.ok(p.before || p.after);
  }
  return { edits: Array.from(parts.filter((p) => p.type !== "same"), (p) => ({ ...p })), coarse };
}

test("对照空稿、完全相同、单边增删和替换", () => {
  assert.deepEqual(checkDiff("", "").edits, []);
  assert.deepEqual(checkDiff("夜里。", "夜里。").edits, []);
  assert.deepEqual(checkDiff("", "风").edits, [{ type: "added", before: "", after: "风" }]);
  assert.deepEqual(checkDiff("风", "").edits, [{ type: "removed", before: "风", after: "" }]);
  assert.deepEqual(checkDiff("窗外下雨。", "窗外下雪。").edits, [
    { type: "replaced", before: "雨", after: "雪" },
  ]);
});

test("字数不变也能标出不同位置的改动", () => {
  const a = "猫悄悄走过石桥。", b = "猫走过青石桥头。";
  assert.equal(countText(a).practice, countText(b).practice);
  assert.deepEqual(checkDiff(a, b).edits, [
    { type: "removed", before: "悄悄", after: "" },
    { type: "added", before: "", after: "青" },
    { type: "added", before: "", after: "头" },
  ]);
});

test("拆句保留标点和换行，句长分别计算", () => {
  const a = "她抬头，雨停了。", b = "她抬头。\n雨停了。";
  assert.deepEqual(checkDiff(a, b).edits, [{ type: "replaced", before: "，", after: "。\n" }]);
  assert.equal(analyzeSentences(a).longest, 6);
  assert.equal(analyzeSentences(b).longest, 3);
});

test("扩展汉字与组合表情完整显示", () => {
  const a = "𠮷👩‍💻去", b = "𠮷👩‍🎨去";
  assert.deepEqual(checkDiff(a, b).edits, [{ type: "replaced", before: "👩‍💻", after: "👩‍🎨" }]);
});

test("长文保留相同部分，超出细分预算也能还原两稿", () => {
  const text = "晨雾散尽。".repeat(4000);
  assert.equal(checkDiff("早" + text + "来", "晚" + text + "去").edits.length, 2);
  const large = checkDiff(text + "甲".repeat(900) + text, text + "乙".repeat(900) + text);
  assert.ok(large.coarse);
  assert.equal(large.edits[0].before.length, 900);
});

test("短文本的所有增删组合都能还原，重复字优先保留最长公共子序列", () => {
  const strings = [""];
  for (let i = 0; i < 4; i++) {
    for (const s of strings.filter((t) => t.length === i)) strings.push(s + "甲", s + "乙");
  }
  function cost(a, b) {
    if (!a || !b) return a.length + b.length;
    if (a[0] === b[0]) return cost(a.slice(1), b.slice(1));
    return 1 + Math.min(cost(a.slice(1), b), cost(a, b.slice(1)));
  }
  for (const a of strings) {
    for (const b of strings) {
      const { edits } = checkDiff(a, b);
      assert.equal(edits.reduce((n, p) => n + p.before.length + p.after.length, 0), cost(a, b));
    }
  }
});

const checkParticles = runInNewContext(source[1] + "\ncheckParticles");
for (const [label, original, corrected] of [
  ["名词", "美丽地花朵，我得书包，可爱地小猫，轻轻地脚步声。", "美丽的花朵，我的书包，可爱的小猫，轻轻的脚步声。"],
  ["动作", "她小心翼翼的推开门，慢慢得走进来。", "她小心翼翼地推开门，慢慢地走进来。"],
  ["程度和结果", "跑的很快。写地很认真，笑的合不拢嘴。", "跑得很快。写得很认真，笑得合不拢嘴。"],
  ["重复句和扩展字符", "🌙𠮷！轻轻的走。\n轻轻的走。", "🌙𠮷！轻轻地走。\n轻轻地走。"],
]) {
  test("的地得检查 · " + label, () => {
    const edits = checkParticles(original);
    let text = original;
    for (const { start, end, expected, reason } of edits) {
      assert.equal(end, start + 1);
      assert.ok(reason);
      text = text.slice(0, start) + expected + text.slice(end);
    }
    assert.equal(text, corrected);
    assert.equal(checkParticles(text).length, 0);
  });
}

test("不跨标点、换行，不把常见词里的字当成混用", () => {
  for (const text of [
    "", "他觉得很开心，我得走了。我的目的地就在这片草地上。",
    "她记得很清楚，难得有空，舍不得离开。",
    "他高兴地跳起来。她高兴得跳了起来。开心的笑容，认真的工作态度。",
    "我说的话，桌上的书。他的确做得好。漂亮的花，轻轻的脚步声。",
    "他慢慢的，走了。她写的\n很漂亮。轻轻的……", "他们的笑声。他说的故事，他写的好文章。",
  ]) assert.equal(checkParticles(text).length, 0, text);
});

test("动作方式和结果皆有可能时不指定唯一改法", () => {
  const [hit] = checkParticles("她高兴的跳起来。");
  assert.equal(hit.expected, undefined);
  assert.match(hit.reason, /地.*得/);
});
