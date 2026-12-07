import { once } from "node:events";
import { afterEach, describe, expect, it } from "vitest";
import { CodexClient } from "@/lib/codex/client";

const childScript = String.raw`
const rl = require('node:readline').createInterface({input:process.stdin});
const emit = (data) => console.log(JSON.stringify(data));
let initialized = false;
rl.on('line', (line) => {
  const msg = JSON.parse(line);
  if (msg.method === 'initialize') emit({id:msg.id,result:{userAgent:'codex/0.174.0'}});
  if (msg.method === 'initialized') {
    initialized = true;
    console.log('ignored non-JSON stdout');
    emit({method:'ready',params:{ok:true}});
    emit({id:'server-1',method:'test/server-request',params:{hello:'world'}});
  }
  if (msg.method === 'echo') setTimeout(() => emit({id:msg.id,result:{initialized,value:msg.params.value}}), msg.params.delay);
  if (msg.method === 'rpcError') emit({id:msg.id,error:{code:-32005,message:'controlled failure'}});
  if (msg.method === 'exit') process.exit(4);
  if (msg.id === 'server-1' && msg.result) emit({method:'responseAccepted',params:msg.result});
  if (msg.method === 'env') emit({id:msg.id,result:{originator:process.env.CODEX_INTERNAL_ORIGINATOR_OVERRIDE}});
  if (msg.method === 'stderr') console.error('ERROR provider query authorization=do-not-return-this');
});
`;

const clients: CodexClient[] = [];
function makeClient() {
  const client = new CodexClient("http://127.0.0.1:3000/api/mcp", { bin: process.execPath, args: ["-e", childScript] });
  clients.push(client);
  return client;
}

afterEach(() => { for (const client of clients.splice(0)) client.close(); });

describe("Codex App Server JSONL client", () => {
  it("handshakes once, emits notifications and answers server requests", async () => {
    const client = makeClient();
    const ready = once(client, "notification");
    const serverRequest = once(client, "serverRequest");
    const init = client.initialize();
    expect(client.initialize()).toBe(init);
    expect(await init).toEqual({ userAgent: "codex/0.174.0" });
    expect(client.version).toBe("0.174.0");
    expect(await ready).toEqual([{ method: "ready", params: { ok: true } }]);
    expect(await serverRequest).toEqual([{ id: "server-1", method: "test/server-request", params: { hello: "world" } }]);
    const accepted = once(client, "notification");
    client.respond("server-1", { result: { accepted: true } });
    expect(await accepted).toEqual([{ method: "responseAccepted", params: { accepted: true } }]);
  });

  it("matches concurrent responses by request ID and preserves RPC error codes", async () => {
    const client = makeClient();
    await client.initialize();
    const slow = client.request("echo", { value: "first", delay: 40 });
    const fast = client.request("echo", { value: "second", delay: 0 });
    expect(await fast).toEqual({ initialized: true, value: "second" });
    expect(await slow).toEqual({ initialized: true, value: "first" });
    await expect(client.request("rpcError")).rejects.toMatchObject({ code: -32005, message: "controlled failure" });
  });

  it("times out an individual request and ignores its late response", async () => {
    const client = makeClient();
    await client.initialize();
    await expect(client.request("echo", { value: "late", delay: 50 }, 10)).rejects.toThrow("timed out");
    await expect(client.request("echo", { value: "next", delay: 70 }, 2000)).resolves.toEqual({ initialized: true, value: "next" });
  });

  it("rejects pending calls and propagates process disconnect only once", async () => {
    const client = makeClient();
    await client.initialize();
    const disconnected = once(client, "disconnect");
    const waiting = expect(client.request("neverResponds")).rejects.toThrow(/退出|断开/);
    client.notify("exit");
    await disconnected;
    await waiting;
    expect(client.connected).toBe(false);
    await expect(client.request("echo")).rejects.toThrow("已断开");
  });

  it("reports stderr categories without disclosing raw credentials", async () => {
    const client = makeClient();
    await client.initialize();
    client.notify("stderr");
    await expect.poll(() => client.diagnostics).toEqual(["身份验证日志"]);
  });

  it("pins CODEX_INTERNAL_ORIGINATOR_OVERRIDE to container_loader regardless of parent env", async () => {
    const previous = process.env.CODEX_INTERNAL_ORIGINATOR_OVERRIDE;
    process.env.CODEX_INTERNAL_ORIGINATOR_OVERRIDE = "T3 Code";
    try {
      const client = makeClient();
      await client.initialize();
      expect(await client.request("env")).toEqual({ originator: "container_loader" });
    } finally {
      if (previous === undefined) delete process.env.CODEX_INTERNAL_ORIGINATOR_OVERRIDE;
      else process.env.CODEX_INTERNAL_ORIGINATOR_OVERRIDE = previous;
    }
  });
});
