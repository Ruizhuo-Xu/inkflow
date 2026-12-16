// Bundle the same model and worker for double-click use without a web server.
import { readFileSync, writeFileSync } from "node:fs";
const read = (name, format = "utf8") => readFileSync(new URL("../docs/" + name, import.meta.url), format);
export function standalone() {
  const binary = read("vendor/jieba_rs_wasm_bg.wasm", "base64");
  const worker = [
    "/*\n" + read("vendor/LICENSE.txt") + "\n*/",
    read("vendor/jieba.mjs"),
    read("segment.mjs"),
    read("worker.mjs").replace(/^import .*;$/gm, "").replace("await init();",
      'initSync({module: Uint8Array.from(atob("' + binary + '"), c => c.charCodeAt(0))});'),
  ].join("\n");
  const html = read("index.html");
  const entry = 'return new Worker("./worker.mjs", { type: "module" });';
  if (!html.includes(entry) || worker.includes("await init();")) throw Error("Check the worker entry point");
  return html.replace(entry, () => `const source = ${JSON.stringify(worker).replaceAll("<", "\\u003c")};
      const url = URL.createObjectURL(new Blob([source], { type: "text/javascript" }));
      return new Worker(url, { type: "module" });`);
}
if (process.argv[1] && import.meta.url === new URL(process.argv[1], "file:").href)
  writeFileSync(process.argv[2] || "Inkflow.html", standalone());
