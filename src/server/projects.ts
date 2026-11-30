import fs from "node:fs";
import path from "node:path";
import { db, now } from "./db";
import { newId, paths, secureRmProject, ensureDir } from "./storage";
import type { ProjectDTO, ProjectSummary, Scoring, Step } from "@/lib/types";

type Row = Record<string, any>;
const j = <T,>(s: string | null | undefined, d: T | null = null): T | null => {
  if (!s) return d;
  try { return JSON.parse(s) as T; } catch { return d; }
};

export function rowToDto(r: Row): ProjectDTO {
  const files = j<Record<string, string>>(r.files, {}) ?? {};
  return {
    id: r.id, name: r.name, version: r.version, parentId: r.parent_id, status: r.status, stage: r.stage, progress: r.progress,
    steps: j<Step[]>(r.steps, []) ?? [], platforms: j<string[]>(r.platforms, []) ?? [], options: j(r.options, {}) ?? {},
    originalName: r.original_name, size: r.size, media: j(r.media), metadataBefore: j(r.metadata_report),
    cleanReport: j(r.clean_report), signals: j(r.signals), transcript: j(r.transcript), analysis: j(r.analysis), scoring: j(r.scoring), content: j(r.content),
    warnings: j<string[]>(r.warnings, []) ?? [], error: r.error,
    files: { original: !!files.original && !r.files_expired, clean: !!files.clean && !r.files_expired, thumb: !!files.thumb },
    filesExpired: !!r.files_expired, createdAt: r.created_at, updatedAt: r.updated_at, processedAt: r.processed_at,
  };
}

export function getRow(userId: string, id: string): Row | undefined {
  return db().prepare("SELECT * FROM projects WHERE id = ? AND user_id = ?").get(id, userId) as Row | undefined;
}
export function getProject(userId: string, id: string): ProjectDTO | null {
  const r = getRow(userId, id);
  return r ? rowToDto(r) : null;
}

export function listProjects(userId: string, opts: { q?: string; status?: string; limit?: number } = {}): ProjectSummary[] {
  const where = ["user_id = @uid"];
  const params: Record<string, unknown> = { uid: userId, limit: opts.limit ?? 200 };
  if (opts.status) { where.push("status = @status"); params.status = opts.status; }
  if (opts.q) { where.push("name LIKE @q ESCAPE '\\'"); params.q = `%${opts.q.replace(/[%_\\]/g, "\\$&")}%`; }
  const rows = db()
    .prepare(
      `SELECT id,name,version,status,stage,progress,platforms,created_at,processed_at,files,files_expired,size,scoring,media
       FROM projects WHERE ${where.join(" AND ")} ORDER BY created_at DESC LIMIT @limit`,
    )
    .all(params) as Row[];
  return rows.map(summary);
}

function summary(r: Row): ProjectSummary {
  const files = j<Record<string, string>>(r.files, {}) ?? {};
  const scoring = j<Scoring>(r.scoring);
  const media = j<{ duration: number }>(r.media);
  return {
    id: r.id, name: r.name, version: r.version, status: r.status, stage: r.stage, progress: r.progress,
    platforms: j<string[]>(r.platforms, []) ?? [], createdAt: r.created_at, processedAt: r.processed_at, size: r.size,
    files: { original: !!files.original && !r.files_expired, clean: !!files.clean && !r.files_expired, thumb: !!files.thumb },
    filesExpired: !!r.files_expired, score: scoring ? scoring.total : null, duration: media?.duration ?? null,
  };
}

const JSON_COLS = new Set(["steps", "platforms", "options", "media", "metadata_report", "clean_report", "signals", "transcript", "analysis", "scoring", "content", "warnings", "files"]);
export function updateProject(id: string, patch: Record<string, unknown>) {
  const keys = Object.keys(patch);
  if (!keys.length) return;
  const sets = keys.map((k) => `${k} = @${k}`).join(", ");
  const vals = Object.fromEntries(keys.map((k) => [k, JSON_COLS.has(k) && patch[k] !== null ? JSON.stringify(patch[k]) : patch[k]]));
  db().prepare(`UPDATE projects SET ${sets}, updated_at = @__now WHERE id = @__id`).run({ ...vals, __now: now(), __id: id });
}

export function createProject(opts: { userId: string; name: string; originalName: string; ext: string; size: number; sha256: string; platforms: string[]; options: object; parentId?: string; version?: number }) {
  const id = newId();
  const t = now();
  db()
    .prepare(
      `INSERT INTO projects (id,user_id,parent_id,version,name,status,platforms,options,original_name,ext,size,sha256,created_at,updated_at)
       VALUES (?,?,?,?,?,'queued',?,?,?,?,?,?,?,?)`,
    )
    .run(id, opts.userId, opts.parentId ?? null, opts.version ?? 1, opts.name, JSON.stringify(opts.platforms), JSON.stringify(opts.options), opts.originalName, opts.ext, opts.size, opts.sha256, t, t);
  ensureDir(paths.project(opts.userId, id));
  return id;
}

export function deleteProject(userId: string, id: string) {
  const r = getRow(userId, id);
  if (!r) return false;
  db().prepare("DELETE FROM jobs WHERE project_id = ?").run(id);
  db().prepare("DELETE FROM projects WHERE id = ? AND user_id = ?").run(id, userId);
  secureRmProject(paths.project(userId, id));
  return true;
}

export function userStats(userId: string) {
  const rows = db().prepare("SELECT status, size, scoring, media FROM projects WHERE user_id = ?").all(userId) as Row[];
  let done = 0, inProgress = 0, scoreSum = 0, scored = 0, seconds = 0, bytes = 0;
  const bandCounts: Record<string, number> = {};
  for (const r of rows) {
    bytes += r.size;
    if (r.status === "done") done++;
    if (r.status === "queued" || r.status === "processing") inProgress++;
    const s = j<Scoring>(r.scoring);
    if (s) { scoreSum += s.total; scored++; bandCounts[s.band] = (bandCounts[s.band] ?? 0) + 1; }
    seconds += j<{ duration: number }>(r.media)?.duration ?? 0;
  }
  return { total: rows.length, done, inProgress, avgScore: scored ? Math.round(scoreSum / scored) : null, seconds, bytes, bandCounts };
}

export const fileOf = (userId: string, id: string, name: string) => path.join(paths.project(userId, id), name);
export const exists = (p: string) => fs.existsSync(p);
