import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { DatabaseSync } from "node:sqlite";

export interface HistorySummary {
  id: string;
  title: string;
  pinned: boolean;
  mode: "auto" | "manual";
  containerName: string;
  skuCount: number;
  boxCount: number;
  containerCount: number;
  fillRate: number;
  totalWeightKg: number;
  createdAt: number;
  updatedAt: number;
}

export interface HistoryRecord extends HistorySummary {
  payload: unknown;
}

export interface WorkspaceRow {
  clientId: string;
  updatedAt: number;
  payload: unknown;
}

export const MAX_HISTORY_PER_CLIENT = 100;
export const PINNED_HISTORY_LIMIT_MESSAGE = `已置顶历史方案已达上限（${MAX_HISTORY_PER_CLIENT} 条），请先取消置顶或删除旧方案后再保存`;
export const HISTORY_RETENTION_MESSAGE = "历史方案超出保留范围，请调整历史方案后再保存";

export class HistoryOwnershipError extends Error {
  constructor() { super("该历史方案 ID 已属于其他工作台"); }
}

let dbInstance: DatabaseSync | null = null;
let dbInitError: Error | null = null;

export function closeHistoryDb(): void {
  dbInstance?.close();
  dbInstance = null;
  dbInitError = null;
}

function resolveDbPath(): string {
  const custom = (process.env.HISTORY_DB_PATH || "").trim();
  if (custom) return path.resolve(custom);
  return path.join(process.cwd(), "data", "container-loader.db");
}

function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  if (dbInitError) throw dbInitError;
  try {
    const dbPath = resolveDbPath();
    fs.mkdirSync(path.dirname(dbPath), { recursive: true });
    const db = new DatabaseSync(dbPath);
    db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS workspace_sessions (
        client_id TEXT PRIMARY KEY,
        updated_at INTEGER NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS history_records (
        id TEXT PRIMARY KEY,
        client_id TEXT NOT NULL,
        title TEXT NOT NULL,
        pinned INTEGER NOT NULL DEFAULT 0,
        mode TEXT NOT NULL,
        container_name TEXT NOT NULL,
        sku_count INTEGER NOT NULL DEFAULT 0,
        box_count INTEGER NOT NULL DEFAULT 0,
        container_count INTEGER NOT NULL DEFAULT 0,
        fill_rate REAL NOT NULL DEFAULT 0,
        total_weight_kg REAL NOT NULL DEFAULT 0,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL,
        payload_json TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS idx_history_client_order
        ON history_records (client_id, pinned DESC, created_at DESC);
    `);
    dbInstance = db;
    return db;
  } catch (err) {
    dbInitError = err instanceof Error ? err : new Error(String(err));
    throw dbInitError;
  }
}

export function checkHistoryDbHealth(): void {
  getDb().prepare("SELECT 1").get();
}

export function withHistoryTransaction<T>(commit: () => T): T {
  const db = getDb();
  const nested = db.isTransaction;
  db.exec(nested ? "SAVEPOINT history_write" : "BEGIN IMMEDIATE");
  try {
    const result = commit();
    db.exec(nested ? "RELEASE history_write" : "COMMIT");
    return result;
  } catch (error) {
    if (db.isTransaction) db.exec(nested ? "ROLLBACK TO history_write; RELEASE history_write" : "ROLLBACK");
    throw error;
  }
}

export function sanitizeClientId(raw: string | null | undefined): string {
  const cleaned = (raw || "").trim().replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 64);
  return cleaned || "default";
}

function mapSummary(row: Record<string, unknown>): HistorySummary {
  return {
    id: String(row.id),
    title: String(row.title),
    pinned: Boolean(row.pinned),
    mode: row.mode === "manual" ? "manual" : "auto",
    containerName: String(row.container_name),
    skuCount: Number(row.sku_count) || 0,
    boxCount: Number(row.box_count) || 0,
    containerCount: Number(row.container_count) || 0,
    fillRate: Number(row.fill_rate) || 0,
    totalWeightKg: Number(row.total_weight_kg) || 0,
    createdAt: Number(row.created_at) || 0,
    updatedAt: Number(row.updated_at) || 0,
  };
}

export function getWorkspaceSession(clientId: string): WorkspaceRow | null {
  const db = getDb();
  const row = db
    .prepare("SELECT client_id, updated_at, payload_json FROM workspace_sessions WHERE client_id = ?")
    .get(sanitizeClientId(clientId)) as Record<string, unknown> | undefined;
  if (!row) return null;
  try {
    return {
      clientId: String(row.client_id),
      updatedAt: Number(row.updated_at) || 0,
      payload: JSON.parse(String(row.payload_json)),
    };
  } catch {
    return null;
  }
}

export function saveWorkspaceSession(clientId: string, updatedAt: number, payload: unknown, expectedUpdatedAt?: number): WorkspaceRow & { accepted: boolean } {
  const db = getDb();
  const cid = sanitizeClientId(clientId);
  const ts = Number.isFinite(updatedAt) && updatedAt > 0 ? Math.floor(updatedAt) : Date.now();
  const json = JSON.stringify(payload);
  const write = expectedUpdatedAt === 0
    ? db.prepare("INSERT OR IGNORE INTO workspace_sessions (client_id, updated_at, payload_json) VALUES (?, ?, ?)").run(cid, ts, json)
    : db.prepare(`
    INSERT INTO workspace_sessions (client_id, updated_at, payload_json)
    VALUES (?, ?, ?)
    ON CONFLICT(client_id) DO UPDATE SET
      updated_at = excluded.updated_at,
      payload_json = excluded.payload_json
    WHERE excluded.updated_at > workspace_sessions.updated_at
      AND (? IS NULL OR workspace_sessions.updated_at = ?)
  `).run(cid, ts, json, expectedUpdatedAt ?? null, expectedUpdatedAt ?? null);
  const incoming = { clientId: cid, updatedAt: ts, payload };
  const accepted = Number(write.changes) > 0;
  return { ...(!accepted ? getWorkspaceSession(cid) ?? incoming : incoming), accepted };
}

export function listHistorySummaries(clientId: string, query?: string, limit = 60): HistorySummary[] {
  const db = getDb();
  const cid = sanitizeClientId(clientId);
  const cap = Math.min(MAX_HISTORY_PER_CLIENT, Math.max(1, Math.floor(limit)));
  const q = (query || "").trim();
  const rows = q
    ? (db
        .prepare(
          `SELECT id, title, pinned, mode, container_name, sku_count, box_count, container_count,
                  fill_rate, total_weight_kg, created_at, updated_at
           FROM history_records
           WHERE client_id = ? AND (title LIKE ? OR container_name LIKE ?)
           ORDER BY pinned DESC, created_at DESC
           LIMIT ?`
        )
        .all(cid, `%${q}%`, `%${q}%`, cap) as Record<string, unknown>[])
    : (db
        .prepare(
          `SELECT id, title, pinned, mode, container_name, sku_count, box_count, container_count,
                  fill_rate, total_weight_kg, created_at, updated_at
           FROM history_records
           WHERE client_id = ?
           ORDER BY pinned DESC, created_at DESC
           LIMIT ?`
        )
        .all(cid, cap) as Record<string, unknown>[]);
  return rows.map(mapSummary);
}

export function listHistoryIds(clientId: string): string[] {
  const rows = getDb().prepare("SELECT id FROM history_records WHERE client_id = ?")
    .all(sanitizeClientId(clientId)) as { id: string }[];
  return rows.map(({ id }) => id);
}

export function listAllHistorySummaries(clientId: string): HistorySummary[] {
  const rows = getDb().prepare(`SELECT id, title, pinned, mode, container_name, sku_count, box_count,
    container_count, fill_rate, total_weight_kg, created_at, updated_at FROM history_records
    WHERE client_id = ? ORDER BY rowid`)
    .iterate(sanitizeClientId(clientId)) as Iterable<Record<string, unknown>>;
  return Array.from(rows, mapSummary);
}

export function getHistoryRecord(clientId: string, id: string): HistoryRecord | null {
  const db = getDb();
  const row = db
    .prepare(
      `SELECT id, title, pinned, mode, container_name, sku_count, box_count, container_count,
              fill_rate, total_weight_kg, created_at, updated_at, payload_json
       FROM history_records
       WHERE id = ? AND client_id = ?`
    )
    .get(id, sanitizeClientId(clientId)) as Record<string, unknown> | undefined;
  if (!row) return null;
  try {
    return {
      ...mapSummary(row),
      payload: JSON.parse(String(row.payload_json)),
    };
  } catch {
    return null;
  }
}

export interface CreateHistoryInput {
  id?: string;
  clientId: string;
  title: string;
  pinned?: boolean;
  mode: "auto" | "manual";
  containerName: string;
  skuCount: number;
  boxCount: number;
  containerCount: number;
  fillRate: number;
  totalWeightKg: number;
  createdAt?: number;
  payload: unknown;
}

export function prepareHistoryRecord(input: CreateHistoryInput): HistorySummary {
  const id = (input.id || "").trim().slice(0, 64) || crypto.randomUUID();
  const now = Number.isFinite(input.createdAt) && (input.createdAt ?? 0) > 0 ? Math.floor(input.createdAt!) : Date.now();
  const title = (input.title || "").trim().slice(0, 120) || input.containerName || "40HQ";
  const pinned = Boolean(input.pinned);
  const mode = input.mode === "manual" ? "manual" : "auto";
  const containerName = (input.containerName || "40HQ").trim().slice(0, 40);
  const skuCount = Math.max(0, Math.floor(Number(input.skuCount) || 0));
  const boxCount = Math.max(0, Math.floor(Number(input.boxCount) || 0));
  const containerCount = Math.max(0, Math.floor(Number(input.containerCount) || 0));
  const fillRate = Number.isFinite(input.fillRate) ? Number(input.fillRate.toFixed(2)) : 0;
  const totalWeightKg = Number.isFinite(input.totalWeightKg) ? Number(input.totalWeightKg.toFixed(2)) : 0;
  return { id, title, pinned, mode, containerName, skuCount, boxCount, containerCount,
    fillRate, totalWeightKg, createdAt: now, updatedAt: now };
}

export function createHistoryRecord(input: CreateHistoryInput): HistorySummary {
  return withHistoryTransaction(() => insertHistoryRecord(input));
}

function insertHistoryRecord(input: CreateHistoryInput): HistorySummary {
  const db = getDb();
  const cid = sanitizeClientId(input.clientId);
  const item = prepareHistoryRecord(input);
  const { id, title, pinned, mode, containerName, skuCount, boxCount, containerCount, fillRate, totalWeightKg, createdAt } = item;
  const payloadJson = JSON.stringify(input.payload);

  if (!pinned && !db.prepare("SELECT 1 FROM history_records WHERE id = ?").get(id)) {
    const count = db.prepare("SELECT COUNT(*) AS count FROM history_records WHERE client_id = ? AND pinned = 1").get(cid);
    if (Number(count?.count) >= MAX_HISTORY_PER_CLIENT) throw new Error(PINNED_HISTORY_LIMIT_MESSAGE);
  }

  const write = db.prepare(`
    INSERT INTO history_records (
      id, client_id, title, pinned, mode, container_name,
      sku_count, box_count, container_count, fill_rate, total_weight_kg,
      created_at, updated_at, payload_json
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      title = excluded.title,
      pinned = excluded.pinned,
      mode = excluded.mode,
      container_name = excluded.container_name,
      sku_count = excluded.sku_count,
      box_count = excluded.box_count,
      container_count = excluded.container_count,
      fill_rate = excluded.fill_rate,
      total_weight_kg = excluded.total_weight_kg,
      updated_at = excluded.updated_at,
      payload_json = excluded.payload_json
    WHERE history_records.client_id = excluded.client_id
  `).run(
    id,
    cid,
    title,
    Number(pinned),
    mode,
    containerName,
    skuCount,
    boxCount,
    containerCount,
    fillRate,
    totalWeightKg,
    createdAt,
    createdAt,
    payloadJson
  );
  if (Number(write.changes) === 0) throw new HistoryOwnershipError();

  // Trim old unpinned records beyond cap
  db.prepare(`
    DELETE FROM history_records
    WHERE client_id = ? AND pinned = 0 AND id NOT IN (
      SELECT id FROM history_records
      WHERE client_id = ?
      ORDER BY pinned DESC, created_at DESC, rowid
      LIMIT ?
    )
  `).run(cid, cid, MAX_HISTORY_PER_CLIENT);

  const retained = db.prepare("SELECT created_at FROM history_records WHERE id = ? AND client_id = ?").get(id, cid);
  if (!retained) throw new Error(HISTORY_RETENTION_MESSAGE);
  return { ...item, createdAt: Number(retained.created_at) };
}

export type HistoryPatch = { title?: string; pinned?: boolean };

export function patchHistorySummary(existing: HistorySummary, patch: HistoryPatch, updatedAt: number): HistorySummary {
  return { ...existing, title: patch.title?.trim().slice(0, 120) || existing.title,
    pinned: patch.pinned ?? existing.pinned, updatedAt };
}

export function updateHistoryRecord(
  clientId: string,
  id: string,
  patch: HistoryPatch,
  updatedAt = Date.now(),
): HistorySummary | null {
  const db = getDb();
  const cid = sanitizeClientId(clientId);
  const existing = db
    .prepare(
      `SELECT id, title, pinned, mode, container_name, sku_count, box_count, container_count,
              fill_rate, total_weight_kg, created_at, updated_at
       FROM history_records WHERE id = ? AND client_id = ?`
    )
    .get(id, cid) as Record<string, unknown> | undefined;
  if (!existing) return null;

  const item = patchHistorySummary(mapSummary(existing), patch, updatedAt);

  db.prepare("UPDATE history_records SET title = ?, pinned = ?, updated_at = ? WHERE id = ? AND client_id = ?").run(
    item.title,
    Number(item.pinned),
    updatedAt,
    id,
    cid
  );

  return item;
}

export function deleteHistoryRecord(clientId: string, id: string): boolean {
  const db = getDb();
  const info = db
    .prepare("DELETE FROM history_records WHERE id = ? AND client_id = ?")
    .run(id, sanitizeClientId(clientId));
  return Number(info.changes) > 0;
}

export function clearUnpinnedHistory(clientId: string): string[] {
  const db = getDb();
  const rows = db.prepare("DELETE FROM history_records WHERE client_id = ? AND pinned = 0 RETURNING id")
    .all(sanitizeClientId(clientId)) as { id: string }[];
  return rows.map(({ id }) => id);
}
