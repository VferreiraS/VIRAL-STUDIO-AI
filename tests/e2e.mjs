// Teste de ponta a ponta contra um servidor em execução (BASE=http://localhost:3000 VIDEO=arquivo.mp4 node tests/e2e.mjs)
import fs from "node:fs";
import assert from "node:assert/strict";

const BASE = process.env.BASE || "http://localhost:3000";
const VIDEO = process.env.VIDEO || ".tmp/fx/sample.mp4";
const EXPECT_AI = process.env.EXPECT_AI === "1";

class Client {
  jar = "";
  async req(path, { method = "GET", json, body, headers = {}, raw } = {}) {
    const res = await fetch(BASE + path, {
      method, body: json !== undefined ? JSON.stringify(json) : body, redirect: "manual", duplex: "half",
      headers: { ...(json !== undefined ? { "Content-Type": "application/json" } : {}), ...(this.jar ? { cookie: this.jar } : {}), ...headers },
    });
    const sc = res.headers.getSetCookie?.() ?? [];
    for (const c of sc) { const kv = c.split(";")[0]; if (kv.endsWith("=")) this.jar = ""; else this.jar = kv; }
    if (raw) return res;
    const data = await res.json().catch(() => ({}));
    return { status: res.status, data };
  }
}
const ok = (name) => console.log("  ✓", name);

const email = `t${Date.now()}@example.com`;
const a = new Client();

console.log("— autenticação");
assert.equal((await a.req("/api/projects")).status, 401); ok("sem login → 401");
assert.equal((await a.req("/api/auth/register", { method: "POST", json: { name: "Ana Teste", email, password: "curta", consent: true } })).status, 400); ok("senha fraca rejeitada");
assert.equal((await a.req("/api/auth/register", { method: "POST", json: { name: "Ana Teste", email, password: "senhaforte123", consent: false } })).status, 400); ok("sem consentimento LGPD rejeitado");
let r = await a.req("/api/auth/register", { method: "POST", json: { name: "Ana Teste", email, password: "senhaforte123", consent: true } });
assert.equal(r.status, 201); ok("cadastro");
assert.equal((await a.req("/api/auth/me")).data.user.email, email); ok("sessão ativa");
assert.equal((await a.req("/api/auth/register", { method: "POST", json: { name: "Ana", email, password: "senhaforte123", consent: true }, headers: {} })).status, 409); ok("e-mail duplicado");
const evil = await a.req("/api/projects/xxxxxxxxxxxx", { method: "PATCH", json: { name: "x" }, headers: { origin: "https://evil.example" } });
assert.equal(evil.status, 403); ok("CSRF: origem externa bloqueada");

console.log("— upload");
const file = fs.readFileSync(VIDEO);
assert.equal((await a.req("/api/uploads", { method: "POST", json: { filename: "x.exe", size: 100 } })).status, 422); ok("extensão proibida → 422");
// arquivo de texto disfarçado de mp4
const fake = Buffer.from("#!/bin/sh\necho pwned\n");
let up = await a.req("/api/uploads", { method: "POST", json: { filename: "fake.mp4", size: fake.length } });
await a.req(`/api/uploads/${up.data.id}`, { method: "PUT", body: fake, headers: { "x-upload-offset": "0" } });
r = await a.req(`/api/uploads/${up.data.id}/complete`, { method: "POST", json: { platforms: ["tiktok"] } });
assert.equal(r.status, 422); ok("conteúdo não-vídeo disfarçado → 422: " + r.data.error);

up = await a.req("/api/uploads", { method: "POST", json: { filename: "Meu Vídeo.mp4", size: file.length } });
assert.equal(up.status, 201);
const id = up.data.id;
const CH = 400_000;
let off = 0, first = true;
while (off < file.length) {
  const end = Math.min(off + CH, file.length);
  if (!first) { // chunk com offset errado deve ser recusado (retomada)
    const bad = await a.req(`/api/uploads/${id}`, { method: "PUT", body: file.subarray(off, end), headers: { "x-upload-offset": String(off + 1) } });
    assert.equal(bad.status, 409);
  }
  const p = await a.req(`/api/uploads/${id}`, { method: "PUT", body: file.subarray(off, end), headers: { "x-upload-offset": String(off) } });
  assert.equal(p.status, 200, JSON.stringify(p.data));
  off = end; first = false;
}
assert.equal((await a.req(`/api/uploads/${id}`)).data.received, file.length); ok(`${Math.ceil(file.length / CH)} chunks recebidos, retomada validada`);
r = await a.req(`/api/uploads/${id}/complete`, { method: "POST", json: { name: "Teste E2E", platforms: ["instagram_reels", "tiktok"], instructions: "tom descontraído" } });
assert.equal(r.status, 201, JSON.stringify(r.data));
const pid = r.data.projectId; ok("upload concluído → projeto " + pid);

console.log("— processamento (pipeline real)");
let p, t0 = Date.now(), lastStage = "";
for (;;) {
  p = (await a.req(`/api/projects/${pid}`)).data.project;
  if (p.stage !== lastStage) { console.log(`   ${String(Math.round(p.progress)).padStart(3)}% ${p.stage}`); lastStage = p.stage; }
  if (["done", "failed", "cancelled"].includes(p.status)) break;
  if (Date.now() - t0 > 240_000) throw new Error("timeout");
  await new Promise((r) => setTimeout(r, 600));
}
assert.equal(p.status, "done", p.error || "");
console.log("   steps:", p.steps.map((s) => `${s.id}:${s.status}`).join(" "));
console.log("   warnings:", p.warnings);
ok("projeto concluído em " + ((Date.now() - t0) / 1000).toFixed(1) + "s");

assert.ok(p.media.duration > 9 && p.media.width === 720); ok("probe real");
assert.ok(p.metadataBefore.hasLocation && p.metadataBefore.hasDevice && p.metadataBefore.formats.xmp); ok("metadados privados detectados (GPS/dispositivo/XMP)");
assert.equal(p.cleanReport.remaining.length, 0); assert.ok(p.cleanReport.removed.length >= 15); ok(`limpeza: ${p.cleanReport.removed.length} removidos, ${p.cleanReport.remaining.length} restantes, ${p.cleanReport.preserved.length} preservados (copyright)`);
assert.ok(p.cleanReport.integrity.ok && p.cleanReport.integrity.originalUntouched); ok("integridade e original intactos");
assert.ok(p.signals.cuts.length >= 2 && p.signals.audio.silenceRatio > 0.1); ok("cenas e áudio medidos");
assert.ok(p.scoring.total >= 0 && p.scoring.total <= 100 && p.scoring.criteria.length === 8); ok(`score ${p.scoring.total} (${p.scoring.band}) — engine ${p.scoring.engine}`);
for (const pl of ["instagram_reels", "tiktok"]) {
  const c = p.content.byPlatform[pl];
  assert.ok(c.titles.length >= 5 && c.captions.length >= 3 && c.hashtags.niche.length + c.hashtags.broad.length >= 2 && c.tags.length && c.cta.comments.length); 
}
ok(`conteúdo gerado (engine ${p.content.engine}); exemplo: "${p.content.byPlatform.tiktok.titles[0].text}"`);
if (EXPECT_AI) {
  assert.equal(p.analysis.engine, "ai"); assert.equal(p.content.engine, "ai"); assert.equal(p.transcript.status, "ok");
  assert.ok(p.analysis.scenes.length); ok("IA e transcrição acionadas (engine ai)");
} else {
  assert.equal(p.analysis.engine, "local"); assert.ok(p.warnings.some((w) => /IA/.test(w))); ok("fallback local sinalizado ao usuário");
}

console.log("— mídia e controle de acesso");
let m = await a.req(`/api/projects/${pid}/media/clean`, { raw: true, headers: { range: "bytes=0-99" } });
assert.equal(m.status, 206); assert.equal((await m.arrayBuffer()).byteLength, 100); ok("Range → 206");
m = await a.req(`/api/projects/${pid}/media/original?download=1`, { raw: true });
assert.equal(m.status, 200); assert.match(m.headers.get("content-disposition"), /attachment/); assert.equal((await m.arrayBuffer()).byteLength, file.length); ok("download do original");
m = await a.req(`/api/projects/${pid}/media/thumb`, { raw: true }); assert.equal(m.status, 200); assert.equal(m.headers.get("content-type"), "image/jpeg"); ok("miniatura");
m = await a.req(`/api/projects/${pid}/media/..%2F..%2Fetc%2Fpasswd`, { raw: true }); assert.equal(m.status, 404); ok("path traversal → 404");
const b = new Client();
await b.req("/api/auth/register", { method: "POST", json: { name: "Bia Intrusa", email: `b${Date.now()}@example.com`, password: "senhaforte123", consent: true } });
assert.equal((await b.req(`/api/projects/${pid}`)).status, 404);
assert.equal((await b.req(`/api/projects/${pid}/media/clean`, { raw: true })).status, 404);
assert.equal((await b.req(`/api/projects/${pid}`, { method: "DELETE" })).status, 404);
assert.equal((await b.req("/api/projects")).data.projects.length, 0); ok("outro usuário não acessa o projeto (404)");

console.log("— edição");
r = await a.req(`/api/projects/${pid}/regenerate`, { method: "POST", json: { categories: ["titles"], platform: "tiktok" } });
assert.equal(r.status, 200, JSON.stringify(r.data)); 
assert.ok(r.data.content.byPlatform.tiktok.titles.length >= 5);
assert.notDeepEqual(r.data.content.byPlatform.tiktok.titles, p.content.byPlatform.tiktok.titles); ok("regenerar só títulos (TikTok) → novos títulos");
assert.deepEqual(r.data.content.byPlatform.tiktok.tags, p.content.byPlatform.tiktok.tags); ok("outras categorias intactas");
r = await a.req(`/api/projects/${pid}/regenerate`, { method: "POST", json: { platform: "youtube_shorts" } });
assert.equal(r.status, 200); assert.ok(r.data.platforms.includes("youtube_shorts") && r.data.scoring.platformFit.youtube_shorts); ok("adicionar plataforma (YouTube Shorts)");
assert.ok(r.data.content.byPlatform.youtube_shorts.titles.every((t) => t.text.length <= 100)); ok("título respeita limite de 100 caracteres do Shorts");
assert.equal((await a.req(`/api/projects/${pid}`, { method: "PATCH", json: { name: "Renomeado" } })).status, 200);
assert.equal((await a.req(`/api/projects/${pid}`)).data.project.name, "Renomeado"); ok("renomear");
r = await a.req(`/api/projects/${pid}/version`, { method: "POST", json: { platforms: ["facebook_reels"], instructions: "mais formal" } });
assert.equal(r.status, 201); const v2 = r.data.projectId;
for (let i = 0; i < 400; i++) { const s = (await a.req(`/api/projects/${v2}`)).data.project; if (s.status === "done") { assert.equal(s.version, 2); assert.deepEqual(s.platforms, ["facebook_reels"]); break; } if (s.status === "failed") throw new Error(s.error); await new Promise((r) => setTimeout(r, 500)); }
ok("nova versão (v2) processada com outra plataforma");
r = await a.req(`/api/projects/${pid}/reanalyze`, { method: "POST" }); assert.equal(r.status, 200);
await new Promise((r) => setTimeout(r, 300));
r = await a.req(`/api/projects/${pid}/cancel`, { method: "POST" }); 
for (let i = 0; i < 200; i++) { const s = (await a.req(`/api/projects/${pid}`)).data.project; if (["done", "cancelled"].includes(s.status)) { ok(`reanálise ${s.status === "cancelled" ? "cancelada em andamento" : "terminou antes do cancelamento"}`); break; } await new Promise((r) => setTimeout(r, 200)); }
assert.equal((await a.req("/api/projects?q=Renom")).data.projects.length, 2); ok("busca no histórico");

console.log("— LGPD");
assert.equal((await a.req("/api/account/export", { raw: true })).status, 200); ok("exportação de dados");
assert.equal((await a.req("/api/account", { method: "DELETE", json: { password: "errada1234", scope: "account" } })).status, 403); ok("exclusão exige senha");
r = await a.req(`/api/projects/${v2}`, { method: "DELETE" }); assert.equal(r.status, 200); ok("exclusão de projeto");
assert.equal((await a.req(`/api/projects/${v2}`)).status, 404);
assert.equal((await a.req("/api/account", { method: "DELETE", json: { password: "senhaforte123", scope: "account" } })).status, 200); ok("exclusão definitiva da conta");
assert.equal((await a.req("/api/auth/me")).status, 401);
console.log("\nE2E OK");
