import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { runInNewContext } from "node:vm";

const html = readFileSync(new URL("../docs/index.html", import.meta.url), "utf8");
const source = html.match(/<script id="writingTools">([\s\S]*?)<\/script>/)[1];
function tools(context = {}) {
  return runInNewContext(source + "\n({formatDuration, writingTimer, copyEditor})", context);
}

test("按经过时间计时，暂停的时间不计入，跨小时和归零", () => {
  const { writingTimer, formatDuration } = tools();
  const timer = writingTimer();
  assert.equal(timer.running, false);
  timer.toggle(1000);
  assert.equal(formatDuration(timer.elapsed(60999)), "00:00:59");
  timer.toggle(61500);
  assert.equal(timer.elapsed(90000), 60500);
  timer.toggle(100000);
  assert.equal(formatDuration(timer.elapsed(3700500)), "01:01:01");
  timer.reset();
  assert.equal(timer.running, false);
  assert.equal(formatDuration(timer.elapsed()), "00:00:00");
  assert.equal(formatDuration(360000000), "100:00:00");
});

test("同一标签页刷新后恢复运行和暂停状态，归零移除记录", () => {
  let saved = null;
  const { writingTimer } = tools({ sessionStorage: {
    getItem: () => saved,
    setItem: (_, data) => { saved = data; },
    removeItem: () => { saved = null; },
  }});
  writingTimer().toggle(1000);
  assert.equal(writingTimer().elapsed(7000), 6000);
  writingTimer().toggle(7500);
  assert.equal(writingTimer().running, false);
  assert.equal(writingTimer().elapsed(9000), 6500);
  writingTimer().reset();
  assert.equal(saved, null);
});

test("存储被禁用或损坏时仍能使用计时器", () => {
  for (const data of ["{", '{"started":false}', '{"accumulated":-1,"started":null}']) {
    const timer = tools({sessionStorage: {getItem: () => data}}).writingTimer();
    assert.equal(timer.elapsed(), 0);
    timer.toggle(1000);
    assert.equal(timer.elapsed(4000), 3000);
  }
});

test("复制全文保留空格、换行和标点，不写入空稿", async () => {
  const writes = [];
  const { copyEditor } = tools({ navigator: { clipboard: {writeText: text => writes.push(text)} } });
  const value = "　风过竹林。\n\n他抬起手。  \n";
  assert.equal(await copyEditor({value, selectionStart: 2, selectionEnd: 3}), true);
  assert.equal(await copyEditor({value: ""}), false);
  assert.deepEqual(writes, [value]);
});

test("备用复制成功后还原选区和滚动位置，失败时不误报", async () => {
  const input = {
    value: "茶碗和信", selectionStart: 1, selectionEnd: 3, selectionDirection: "backward", scrollTop: 50,
    getClientRects: () => [{}], focus() {},
    select() { this.selectionStart = this.scrollTop = 0; this.selectionEnd = this.value.length; },
    setSelectionRange(a, b, dir) { this.selectionStart = a; this.selectionEnd = b; this.selectionDirection = dir; },
  };
  const document = { execCommand: name => name === "copy" && input.selectionEnd === 4 };
  const { copyEditor } = tools({ document });
  assert.equal(await copyEditor(input), true);
  assert.deepEqual([input.selectionStart, input.selectionEnd, input.scrollTop], [1, 3, 50]);
  document.execCommand = () => false;
  assert.equal(await copyEditor(input), false);
});
