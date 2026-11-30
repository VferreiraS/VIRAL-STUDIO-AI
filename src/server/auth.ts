import crypto from "node:crypto";
import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { db, now } from "./db";
import { config } from "./config";
import { newId } from "./storage";

export type UserSettings = {
  defaultPlatform: string;
  contentLanguage: "auto" | "pt-BR" | "en" | "es";
  retentionDays: number; // 0 = manter até eu excluir
  consentAt?: number;
};
export type User = { id: string; email: string; name: string; settings: UserSettings };

export const COOKIE = "vs_session";
const SESSION_DAYS = 14;
export const DEFAULT_SETTINGS: UserSettings = {
  defaultPlatform: "instagram_reels",
  contentLanguage: "auto",
  retentionDays: config.defaultRetentionDays,
};

const sha = (s: string) => crypto.createHash("sha256").update(s).digest("hex");

/** Cadastro liberado? Em modo "first", só enquanto não existe nenhum usuário (o dono cria a conta e o servidor fecha sozinho). */
export function registrationOpen(): boolean {
  if (config.registration === "closed") return false;
  if (config.registration === "open") return true;
  return (db().prepare("SELECT COUNT(*) c FROM users").get() as { c: number }).c === 0;
}

export function validatePassword(pw: string) {
  if (pw.length < 10) return "A senha precisa ter pelo menos 10 caracteres";
  if (pw.length > 200) return "Senha longa demais";
  if (!/[A-Za-z]/.test(pw) || !/\d/.test(pw)) return "Use letras e números na senha";
  return null;
}

export async function createUser(email: string, name: string, password: string): Promise<User> {
  const id = newId();
  const hash = await bcrypt.hash(password, 12);
  db()
    .prepare("INSERT INTO users (id,email,name,password_hash,settings,created_at) VALUES (?,?,?,?,?,?)")
    .run(id, email.toLowerCase(), name, hash, JSON.stringify({ ...DEFAULT_SETTINGS, consentAt: now() }), now());
  return { id, email: email.toLowerCase(), name, settings: { ...DEFAULT_SETTINGS, consentAt: now() } };
}

// hash fixo para equalizar o tempo de resposta quando o e-mail não existe
const DUMMY_HASH = bcrypt.hashSync("dummy-password-for-timing", 12);

export async function verifyLogin(email: string, password: string): Promise<User | null> {
  const row = db().prepare("SELECT * FROM users WHERE email = ?").get(email.toLowerCase()) as
    | { id: string; email: string; name: string; password_hash: string; settings: string }
    | undefined;
  const ok = await bcrypt.compare(password, row?.password_hash ?? DUMMY_HASH);
  if (!row || !ok) return null;
  return rowToUser(row);
}

function rowToUser(r: { id: string; email: string; name: string; settings: string }): User {
  return { id: r.id, email: r.email, name: r.name, settings: { ...DEFAULT_SETTINGS, ...JSON.parse(r.settings || "{}") } };
}

export async function startSession(userId: string) {
  const token = crypto.randomBytes(32).toString("base64url");
  const expires = now() + SESSION_DAYS * 86400_000;
  db().prepare("INSERT INTO sessions (token_hash,user_id,expires_at,created_at) VALUES (?,?,?,?)").run(sha(token), userId, expires, now());
  (await cookies()).set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production" && process.env.INSECURE_COOKIES !== "1",
    path: "/",
    expires: new Date(expires),
  });
}

export async function endSession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) db().prepare("DELETE FROM sessions WHERE token_hash = ?").run(sha(token));
  jar.delete(COOKIE);
}

export async function getUser(): Promise<User | null> {
  const token = (await cookies()).get(COOKIE)?.value;
  if (!token) return null;
  const row = db()
    .prepare(
      `SELECT u.* FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ? AND s.expires_at > ?`,
    )
    .get(sha(token), now()) as { id: string; email: string; name: string; settings: string } | undefined;
  return row ? rowToUser(row) : null;
}

export function updateSettings(userId: string, patch: Partial<UserSettings>) {
  const row = db().prepare("SELECT settings FROM users WHERE id = ?").get(userId) as { settings: string };
  const merged = { ...DEFAULT_SETTINGS, ...JSON.parse(row.settings || "{}"), ...patch };
  db().prepare("UPDATE users SET settings = ? WHERE id = ?").run(JSON.stringify(merged), userId);
  return merged as UserSettings;
}

// ── rate limit simples em memória (login/registro) ──
const attempts = new Map<string, { n: number; reset: number }>();
export function rateLimit(key: string, max = 8, windowMs = 15 * 60_000) {
  const t = now();
  const a = attempts.get(key);
  if (!a || a.reset < t) {
    attempts.set(key, { n: 1, reset: t + windowMs });
    return true;
  }
  a.n++;
  return a.n <= max;
}
export const clearRate = (key: string) => attempts.delete(key);
