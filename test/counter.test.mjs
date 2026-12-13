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
