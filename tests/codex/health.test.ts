import { afterEach, expect, it, vi } from "vitest";
import { GET } from "@/app/api/health/route";
import { checkHistoryDbHealth } from "@/lib/server/historyDb";

vi.mock("@/lib/server/historyDb", () => ({ checkHistoryDbHealth: vi.fn() }));
afterEach(() => vi.resetAllMocks());

it("checks SQLite without requiring origin or Codex authentication", async () => {
  const response = GET();
  expect(checkHistoryDbHealth).toHaveBeenCalledOnce();
  expect(response.status).toBe(200);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ ok: true, db: "ok" });
});

it("returns a non-cacheable 500 without disclosing database details", async () => {
  vi.mocked(checkHistoryDbHealth).mockImplementation(() => { throw new Error("private database path"); });
  const response = GET();
  expect(response.status).toBe(500);
  expect(response.headers.get("cache-control")).toBe("no-store");
  expect(await response.json()).toEqual({ ok: false, db: "error" });
});
