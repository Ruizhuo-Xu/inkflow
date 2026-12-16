import init, { tag } from "./vendor/jieba.mjs";
import { segment } from "./segment.mjs";

async function start() {
  await init();
  tag("中文分词", true); // Warm up the dictionary before reporting readiness.
  self.onmessage = ({ data: { id, version, text } }) => {
    const tokens = segment(text, tag);
    self.postMessage({ id, version, tokens });
  };
  self.postMessage({ ready: true });
}
start().catch(() => self.postMessage({ failed: true }));
