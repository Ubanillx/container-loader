import { mkdtempSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { CodexClient } from "@/lib/codex/client";
import { ProcessManager, readCodexConfigFingerprint } from "@/lib/codex/process-manager";

const childScript = String.raw`
const rl = require('node:readline').createInterface({input:process.stdin});
const emit = (data) => console.log(JSON.stringify(data));
const gen = process.env.TEST_GEN || '1';
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') emit({id:msg.id,result:{userAgent:'codex/0.174.0'}});
  if (msg.method === 'model/list') {
    emit({id:msg.id,result:{data:[{id:'m-' + gen,model:'m-' + gen,displayName:'Model ' + gen,isDefault:true,hidden:false,inputModalities:['text']}],nextCursor:null}});
  }
  if (msg.method === 'config/read') {
    emit({id:msg.id,result:{config:{model:'m-' + gen,model_reasoning_effort:'high'}}});
  }
  if (msg.method === 'mcpServerStatus/list') {
    emit({id:msg.id,result:{data:[{name:'container_loader',runtimeStatus:'connected',tools:{get_workspace_state:{}}}]}});
  }
  if (msg.method === 'account/read') {
    emit({id:msg.id,result:{account:null,requiresOpenaiAuth:false}});
  }
});
`;

const managers: ProcessManager[] = [];
const tempDirs: string[] = [];

afterEach(() => {
  for (const manager of managers.splice(0)) manager.dispose();
  for (const dir of tempDirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function makeManager(getFingerprint: () => string) {
  let generation = 0;
  const manager = new ProcessManager({
    readConfigFingerprint: getFingerprint,
    createClient: (endpoint) => {
      generation += 1;
      process.env.TEST_GEN = String(generation);
      return new CodexClient(endpoint, { bin: process.execPath, args: ["-e", childScript] });
    },
  });
  managers.push(manager);
  return { manager, getGeneration: () => generation };
}

describe("ProcessManager config auto-reload", () => {
  it("recycles idle codex app-server and bypasses status cache when config fingerprint changes", async () => {
    let fingerprint = "v1";
    const { manager, getGeneration } = makeManager(() => fingerprint);
    const url = "http://127.0.0.1:3000/api/mcp";

    const status1 = await manager.getStatus(url);
    expect(status1.configAutoReload).toBe(true);
    expect(status1.model).toBe("m-1");
    expect(status1.models.map((m) => m.model)).toEqual(["m-1"]);
    expect(getGeneration()).toBe(1);

    // Same fingerprint reuses the existing process and cached status.
    const status1Again = await manager.getStatus(url);
    expect(status1Again.model).toBe("m-1");
    expect(getGeneration()).toBe(1);

    // Fingerprint change while idle recycles immediately.
    fingerprint = "v2";
    const status2 = await manager.getStatus(url);
    expect(status2.model).toBe("m-2");
    expect(status2.models.map((m) => m.model)).toEqual(["m-2"]);
    expect(getGeneration()).toBe(2);
  });

  it("defers recycling while work is active and recycles as soon as active work finishes", async () => {
    let fingerprint = "v1";
    const { manager, getGeneration } = makeManager(() => fingerprint);
    const url = "http://127.0.0.1:3000/api/mcp";

    const client1 = await manager.getClient(url);
    expect(getGeneration()).toBe(1);

    const release = manager.trackWork();
    fingerprint = "v2";

    // Must not interrupt active work.
    expect(manager.recycleIfStale()).toBe(false);
    expect(await manager.getClient(url)).toBe(client1);
    expect(client1.connected).toBe(true);
    expect(getGeneration()).toBe(1);

    // Releasing the last active unit recycles the stale process immediately.
    release();
    expect(client1.connected).toBe(false);

    const client2 = await manager.getClient(url);
    expect(client2).not.toBe(client1);
    expect(getGeneration()).toBe(2);
    expect((await manager.getStatus(url)).model).toBe("m-2");
  });

  it("tracks changes to both config.toml and its referenced model_catalog_json", () => {
    const dir = mkdtempSync(join(tmpdir(), "cl-codex-fp-"));
    tempDirs.push(dir);
    const catalogPath = join(dir, "custom-models.json");
    const configPath = join(dir, "config.toml");

    writeFileSync(catalogPath, JSON.stringify({ models: [{ slug: "a" }] }));
    writeFileSync(configPath, `model = "a"\nmodel_catalog_json = ${JSON.stringify(catalogPath)}\n`);
    const fp1 = readCodexConfigFingerprint(dir);

    // Updating the referenced catalog changes the fingerprint even when config.toml is untouched.
    writeFileSync(catalogPath, JSON.stringify({ models: [{ slug: "a" }, { slug: "b" }] }));
    const future = new Date(Date.now() + 5_000);
    utimesSync(catalogPath, future, future);
    const fp2 = readCodexConfigFingerprint(dir);
    expect(fp2).not.toBe(fp1);

    // Updating config.toml also changes the fingerprint.
    writeFileSync(configPath, `model = "b"\nmodel_catalog_json = ${JSON.stringify(catalogPath)}\n`);
    utimesSync(configPath, new Date(Date.now() + 10_000), new Date(Date.now() + 10_000));
    const fp3 = readCodexConfigFingerprint(dir);
    expect(fp3).not.toBe(fp2);
  });
});
