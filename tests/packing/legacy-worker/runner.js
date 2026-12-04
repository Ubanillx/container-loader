/* eslint-disable @typescript-eslint/no-require-imports */
/*
 * worker_threads 垫片：把旧版浏览器 Worker 脚本跑在 Node 里。
 * 旧脚本使用 `self.onmessage` / `self.postMessage`，并自行声明 `const window = {}`，
 * 因此这里只需要提供 self，不提供 document（用于保证 job 路径不触 DOM）。
 */
"use strict";

const { parentPort, workerData } = require("node:worker_threads");
const path = require("node:path");

globalThis.self = {
  onmessage: null,
  postMessage(message) {
    parentPort.postMessage({ __shim: "message", message });
  },
};

require(path.resolve(workerData.script));

if (typeof globalThis.self.onmessage !== "function") {
  parentPort.postMessage({ __shim: "fatal", error: "self.onmessage was not installed" });
} else {
  try {
    globalThis.self.onmessage({ data: workerData.job });
  } catch (err) {
    parentPort.postMessage({ __shim: "fatal", error: String((err && err.stack) || err) });
  }
}

parentPort.postMessage({ __shim: "done" });
