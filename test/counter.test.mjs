import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const page = readFileSync(new URL("../index.html", import.meta.url), "utf8");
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
