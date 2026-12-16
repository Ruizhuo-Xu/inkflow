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
      tokens.push({ word, pos, start, end });
      start = end;
    }
  }
  return tokens;
}
