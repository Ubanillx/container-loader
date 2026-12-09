import { mkdir, rename, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { rolldown } from "rolldown";

const root = fileURLToPath(new URL("../", import.meta.url));
const output = path.join(root, "generated", "packing-worker.cjs");
const temporary = `${output}.${process.pid}.tmp`;

try {
  const bundle = await rolldown({
    input: path.join(root, "src/lib/server/packingWorker.ts"),
    platform: "node",
    resolve: { alias: { "@": path.join(root, "src") } },
  });
  try {
    const { output: [chunk] } = await bundle.generate({ format: "cjs", codeSplitting: false });
    if (chunk?.type !== "chunk") throw new Error("Missing packing worker entry chunk");
    await mkdir(path.dirname(output), { recursive: true });
    await writeFile(temporary, chunk.code);
    await rename(temporary, output);
  } finally {
    await bundle.close();
    await rm(temporary, { force: true });
  }
  if (process.argv.includes("--verbose")) console.log("Built generated/packing-worker.cjs");
} catch (error) {
  console.error("Packing worker build failed:", error);
  process.exitCode = 1;
}
