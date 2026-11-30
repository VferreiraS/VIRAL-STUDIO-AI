import fs from "node:fs";
import path from "node:path";
import { db, now } from "./db";
import { config } from "./config";
import { newId, paths, secureDelete } from "./storage";
import { processProject } from "./pipeline";
import { updateProject } from "./projects";

type State = { running: Map<string, AbortController>; started: boolean; timer?: NodeJS.Timeout; maint?: NodeJS.Timeout };
declare global {
  // eslint-disable-next-line no-var
  var __vsQueue: State | undefined;
}
const state = (): State => (globalThis.__vsQueue ??= { running: new Map(), started: false });

/** Enfileira um job persistente (sobrevive a reinícios do servidor). */
export function enqueue(projectId: string, type: "process" = "process", payload: object = {}) {
  const id = newId();
  db().prepare("INSERT INTO jobs (id,project_id,type,payload,status,created_at) VALUES (?,?,?,?,?,?)").run(id, projectId, type, JSON.stringify(payload), "queued", now());
  updateProject(projectId, { status: "queued", stage: "Na fila", progress: 0, error: null });
  startWorker();
  kick();
  return id;
}

/** Cancela um projeto: aborta o ffmpeg/IA em execução ou remove o job da fila. */
export function cancelProject(projectId: string) {
  const s = state();
  const jobs = db().prepare("SELECT id,status FROM jobs WHERE project_id = ? AND status IN ('queued','running')").all(projectId) as { id: string; status: string }[];
  for (const job of jobs) {
    if (job.status === "queued") {
      db().prepare("UPDATE jobs SET status='cancelled', finished_at=? WHERE id=?").run(now(), job.id);
      updateProject(projectId, { status: "cancelled", stage: "Cancelado" });
    } else {
      db().prepare("UPDATE jobs SET status='cancelling' WHERE id=?").run(job.id);
      s.running.get(job.id)?.abort();
    }
  }
  return jobs.length > 0;
}

function kick() {
  const s = state();
  while (s.running.size < config.workerConcurrency) {
    const job = db().prepare("SELECT * FROM jobs WHERE status='queued' ORDER BY created_at LIMIT 1").get() as { id: string; project_id: string; type: string } | undefined;
    if (!job) return;
    db().prepare("UPDATE jobs SET status='running', started_at=? WHERE id=?").run(now(), job.id);
    const ac = new AbortController();
    s.running.set(job.id, ac);
    processProject(job.project_id, ac.signal)
      .then(() => db().prepare("UPDATE jobs SET status = CASE WHEN status='cancelling' THEN 'cancelled' ELSE 'done' END, finished_at=? WHERE id=?").run(now(), job.id))
      .catch((e) => {
        console.error("[worker] job falhou", job.id, e);
        db().prepare("UPDATE jobs SET status='failed', error=?, finished_at=? WHERE id=?").run(String(e?.message ?? e), now(), job.id);
        updateProject(job.project_id, { status: "failed", stage: "Falhou", error: "Erro inesperado no processamento." });
      })
      .finally(() => {
        s.running.delete(job.id);
        kick();
      });
  }
}

/** Remove arquivos de mídia de projetos cujo prazo de retenção venceu e uploads abandonados. */
export function runMaintenance() {
  const rows = db().prepare("SELECT id, settings FROM users").all() as { id: string; settings: string }[];
  for (const u of rows) {
    const days = Number(JSON.parse(u.settings || "{}").retentionDays ?? config.defaultRetentionDays);
    if (days > 0) {
      const cutoff = now() - days * 86400_000;
      const exp = db()
        .prepare("SELECT id FROM projects WHERE user_id=? AND files_expired=0 AND status IN ('done','failed','cancelled') AND COALESCE(processed_at, updated_at) < ?")
        .all(u.id, cutoff) as { id: string }[];
      for (const p of exp) expireProjectFiles(u.id, p.id);
    }
    // uploads parciais abandonados (> 24 h)
    const stale = db().prepare("SELECT id FROM uploads WHERE user_id=? AND status='uploading' AND created_at < ?").all(u.id, now() - 86400_000) as { id: string }[];
    for (const up of stale) {
      fs.rmSync(paths.upload(u.id, up.id), { force: true });
      db().prepare("DELETE FROM uploads WHERE id=?").run(up.id);
    }
  }
  db().prepare("DELETE FROM sessions WHERE expires_at < ?").run(now());
}

export function expireProjectFiles(userId: string, projectId: string) {
  const dir = paths.project(userId, projectId);
  // apaga a mídia (original/limpo) e arquivos temporários; mantém miniatura e resultados de texto
  if (fs.existsSync(dir)) {
    for (const f of fs.readdirSync(dir)) {
      const full = path.join(dir, f);
      if (f.startsWith("original.") || f.startsWith("clean.")) secureDelete(full);
      else if (f === "frames" || f === "work") fs.rmSync(full, { recursive: true, force: true });
    }
  }
  db().prepare("UPDATE projects SET files_expired=1, updated_at=? WHERE id=?").run(now(), projectId);
}

export function startWorker() {
  const s = state();
  if (s.started) return;
  s.started = true;
  // recuperação após reinício: jobs interrompidos voltam para a fila
  db().prepare("UPDATE jobs SET status='queued' WHERE status IN ('running','cancelling')").run();
  db().prepare("UPDATE projects SET status='queued', stage='Na fila (retomado)' WHERE status='processing'").run();
  s.timer = setInterval(kick, 5000);
  s.timer.unref?.();
  runMaintenance();
  s.maint = setInterval(runMaintenance, 3600_000);
  s.maint.unref?.();
  kick();
}
