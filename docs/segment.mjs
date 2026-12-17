// Jieba's tags are lexical hints, not a syntactic parse. Keep source offsets in
// UTF-16 units so punctuation, emoji and supplementary Han match the textarea.
export function segment(text, tag) {
  const tokens = [];
  for (const match of text.matchAll(/[\p{Script=Han}]+/gu)) {
    const run = match[0];
    let start = match.index;
    for (const { word, tag: pos } of tag(run, true)) {
      const end = start + word.length;
      if (!text.startsWith(word, start)) break;
      // Jieba sometimes fuses the number with its measure (两副), or reads
      // 撮 as a verb even in 一撮葱花. Split only the familiar number forms.
      const pair = word.match(/^([零〇一二两三四五六七八九十百千万亿几]+)([副幅双盏张只把颗棵支枝匹辆封座根撮])$/u);
      if (pair) {
        tokens.push({ word: pair[1], pos: "m", start, end: end - 1 });
        tokens.push({ word: pair[2], pos: "q", start: end - 1, end });
      } else {
        const last = tokens.at(-1);
        const pinch = word === "撮" && last?.pos === "m" && last.end === start &&
          /^(葱花|细盐|盐|茶叶)/.test(text.slice(end, end + 2));
        const label = /^([一两几])小撮$/.test(word) ? "mq" : pinch ? "q" : pos;
        tokens.push({ word, pos: label, start, end });
      }
      start = end;
    }
  }
  return tokens;
}
