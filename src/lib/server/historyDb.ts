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

const MAX_HISTORY_PER_CLIENT = 100;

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
  const write = db.prepare(`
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

export function createHistoryRecord(input: CreateHistoryInput): HistorySummary {
  const db = getDb();
  const cid = sanitizeClientId(input.clientId);
  const id = (input.id || "").trim().slice(0, 64) || crypto.randomUUID();
  const now = Number.isFinite(input.createdAt) && (input.createdAt ?? 0) > 0 ? Math.floor(input.createdAt!) : Date.now();
  const title = (input.title || "").trim().slice(0, 120) || input.containerName || "40HQ";
  const pinned = input.pinned ? 1 : 0;
  const mode = input.mode === "manual" ? "manual" : "auto";
  const containerName = (input.containerName || "40HQ").trim().slice(0, 40);
  const skuCount = Math.max(0, Math.floor(Number(input.skuCount) || 0));
  const boxCount = Math.max(0, Math.floor(Number(input.boxCount) || 0));
  const containerCount = Math.max(0, Math.floor(Number(input.containerCount) || 0));
  const fillRate = Number.isFinite(input.fillRate) ? Number(input.fillRate.toFixed(2)) : 0;
  const totalWeightKg = Number.isFinite(input.totalWeightKg) ? Number(input.totalWeightKg.toFixed(2)) : 0;
  const payloadJson = JSON.stringify(input.payload);

  db.prepare(`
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
  `).run(
    id,
    cid,
    title,
    pinned,
    mode,
    containerName,
    skuCount,
    boxCount,
    containerCount,
    fillRate,
    totalWeightKg,
    now,
    now,
    payloadJson
  );

  // Trim old unpinned records beyond cap
  db.prepare(`
    DELETE FROM history_records
    WHERE client_id = ? AND pinned = 0 AND id NOT IN (
      SELECT id FROM history_records
      WHERE client_id = ?
      ORDER BY pinned DESC, created_at DESC
      LIMIT ?
    )
  `).run(cid, cid, MAX_HISTORY_PER_CLIENT);

  return {
    id,
    title,
    pinned: Boolean(pinned),
    mode,
    containerName,
    skuCount,
    boxCount,
    containerCount,
    fillRate,
    totalWeightKg,
    createdAt: now,
    updatedAt: now,
  };
}

export function updateHistoryRecord(
  clientId: string,
  id: string,
  patch: { title?: string; pinned?: boolean }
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

  const title = patch.title !== undefined ? patch.title.trim().slice(0, 120) || String(existing.title) : String(existing.title);
  const pinned = patch.pinned !== undefined ? (patch.pinned ? 1 : 0) : Number(existing.pinned) ? 1 : 0;
  const updatedAt = Date.now();

  db.prepare("UPDATE history_records SET title = ?, pinned = ?, updated_at = ? WHERE id = ? AND client_id = ?").run(
    title,
    pinned,
    updatedAt,
    id,
    cid
  );

  return mapSummary({ ...existing, title, pinned, updated_at: updatedAt });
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
