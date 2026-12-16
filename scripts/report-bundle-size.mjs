import { readFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";

const workerPath = new URL("../dist/worker/index.js", import.meta.url);
const bundle = await readFile(workerPath);
const gzip = gzipSync(bundle);
const targetBytes = 15 * 1024;
const workerKiB = bundle.byteLength / 1024;
const gzipKiB = gzip.byteLength / 1024;

console.log(
  `Worker bundle (minified, excluding public assets): ${bundle.byteLength} bytes (${workerKiB.toFixed(2)} KiB)`,
);
console.log(
  `Worker bundle gzip: ${gzip.byteLength} bytes (${gzipKiB.toFixed(2)} KiB)`,
);
console.log(
  `Target: < ${targetBytes} bytes (15 KiB) — ${bundle.byteLength < targetBytes ? "met" : "exceeded"}`,
);
