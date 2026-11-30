import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { config } from "./config";

const SAFE_ID = /^[A-Za-z0-9_-]{8,64}$/;
export const newId = () => crypto.randomBytes(12).toString("base64url");
export const isSafeId = (s: string) => SAFE_ID.test(s);

function assertId(id: string) {
  if (!isSafeId(id)) throw new Error("id inválido");
}

/** Todos os caminhos são derivados de IDs validados — nunca de nomes enviados pelo usuário. */
export const paths = {
  user: (uid: string) => (assertId(uid), path.join(config.dataDir, "users", uid)),
  uploads: (uid: string) => path.join(paths.user(uid), "uploads"),
  upload: (uid: string, id: string) => (assertId(id), path.join(paths.uploads(uid), `${id}.part`)),
  project: (uid: string, pid: string) => (assertId(pid), path.join(paths.user(uid), "projects", pid)),
};

export function ensureDir(p: string) {
  fs.mkdirSync(p, { recursive: true, mode: 0o700 });
  return p;
}

export function rmrf(p: string) {
  fs.rmSync(p, { recursive: true, force: true });
}

export function dirSize(p: string): number {
  let total = 0;
  if (!fs.existsSync(p)) return 0;
  for (const e of fs.readdirSync(p, { withFileTypes: true })) {
    const full = path.join(p, e.name);
    if (e.isDirectory()) total += dirSize(full);
    else if (e.isFile()) total += fs.statSync(full).size;
  }
  return total;
}

export function sha256File(file: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const h = crypto.createHash("sha256");
    fs.createReadStream(file).on("data", (d) => h.update(d)).on("error", reject).on("end", () => resolve(h.digest("hex")));
  });
}

/** Sobrescreve com zeros antes de apagar (melhor esforço; SSDs/COW não garantem). */
export function secureDelete(file: string) {
  try {
    const st = fs.statSync(file);
    if (st.isFile() && st.size < 256 * 1024 * 1024) {
      const fd = fs.openSync(file, "r+");
      const buf = Buffer.alloc(1024 * 1024);
      for (let off = 0; off < st.size; off += buf.length) fs.writeSync(fd, buf, 0, Math.min(buf.length, st.size - off), off);
      fs.fsyncSync(fd);
      fs.closeSync(fd);
    }
  } catch {
    /* melhor esforço */
  }
  fs.rmSync(file, { force: true });
}

export function secureRmProject(dir: string) {
  if (!fs.existsSync(dir)) return;
  for (const name of ["original", "clean"]) {
    for (const f of fs.readdirSync(dir)) if (f.startsWith(name + ".")) secureDelete(path.join(dir, f));
  }
  rmrf(dir);
}
