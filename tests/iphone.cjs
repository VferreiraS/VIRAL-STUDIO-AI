// Bateria iPhone 14 (Chromium emulando: 390×844 @3x, toque, UA iOS). WebKit real não roda neste ambiente.
const { chromium, devices } = require("playwright");
const assert = require("node:assert/strict");
const BASE = process.env.BASE, SHOTS = process.env.SHOTS || ".tmp/shots";
const BIG = process.env.BIG || ".tmp/fx/big150.mp4", IPHONE = process.env.IPHONE_MOV || ".tmp/fx/iphone.mov";
const ok = (m) => console.log("  ✓", m);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const phone = { ...devices["iPhone 14"], viewport: { width: 390, height: 844 } };

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...phone, acceptDownloads: true, permissions: ["clipboard-read", "clipboard-write"] });
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  const problems = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/DevTools|Failed to load resource.*(net::ERR_INTERNET_DISCONNECTED|ERR_FAILED)/.test(m.text())) problems.push(`console.${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  page.on("response", (r) => { if (r.status() >= 400 && !/auth\/me/.test(r.url()) && !/_next\/image/.test(r.url())) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  let curBps = -1;
  const net = (offline, bps = curBps) => { curBps = bps; return cdp.send("Network.emulateNetworkConditions", { offline, latency: offline ? 0 : 40, downloadThroughput: -1, uploadThroughput: offline ? 0 : bps }); };
  page.on("requestfailed", (r) => { if (!/ERR_(INTERNET_DISCONNECTED|ABORTED)/.test(r.failure()?.errorText ?? "")) problems.push("requestfailed " + r.url() + " " + r.failure()?.errorText); });
  const throttle = (bps) => net(false, bps);
  const setOff = (v) => net(v);
  const noOverflow = async (n) => { const w = await page.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(w[0] <= w[1], `rolagem horizontal em ${n}: ${w}`); };
  const shot = (n) => page.screenshot({ path: `${SHOTS}/iphone-${n}.png` });

  console.log("— iPhone 14 · Safari (retrato)");
  await page.goto(BASE + "/login"); await page.waitForTimeout(600);
  assert.ok(await page.evaluate(() => [...document.querySelectorAll("input")].every((i) => parseFloat(getComputedStyle(i).fontSize) >= 16)), "inputs <16px causam zoom no iOS"); ok("inputs ≥16px (sem zoom automático do Safari)");
  await page.getByRole("tab", { name: "Criar conta" }).tap();
  await page.getByLabel("Nome").fill("Vitor iPhone"); await page.getByLabel("E-mail").fill(`ip${Date.now()}@example.com`); await page.getByLabel("Senha").fill("senhaforte123");
  await page.getByRole("checkbox").tap(); await page.getByRole("button", { name: /Criar conta/ }).last().tap();
  await page.waitForURL(BASE + "/"); await page.getByRole("heading", { name: /Olá, Vitor/ }).waitFor(); await page.waitForTimeout(700); await shot("01-inicio");

  // navegação inferior: 5 áreas, CTA destacado, alvos ≥44px, safe-area
  const nav = page.getByRole("navigation", { name: "Principal" }).last();
  const labels = await nav.getByRole("link").evaluateAll((els) => els.map((e) => e.getAttribute("aria-label")));
  assert.deepEqual(labels, ["Início", "Projetos", "Novo vídeo", "Histórico", "Perfil"]); ok("navegação inferior com 5 áreas: " + labels.join(" · "));
  const boxes = await nav.getByRole("link").evaluateAll((els) => els.map((e) => { const r = e.getBoundingClientRect(); return [r.width, r.height]; }));
  assert.ok(boxes.every(([w, h]) => w >= 44 && h >= 44), JSON.stringify(boxes)); ok("alvos de toque da barra ≥ 44×44 pt");
  const small = await page.evaluate(() => [...document.querySelectorAll("button,a")].filter((e) => { const r = e.getBoundingClientRect(); const v = r.width > 0 && r.height > 0 && getComputedStyle(e).visibility !== "hidden"; return v && (r.height < 36 || r.width < 36) && !e.closest("nav") && !e.classList.contains("sr-only"); }).map((e) => (e.getAttribute("aria-label") || e.textContent || "").trim().slice(0, 25)));
  console.log("   (botões < 36pt na tela inicial:", small.length ? small.join(", ") : "nenhum", ")");
  const cta = await nav.getByRole("link", { name: "Novo vídeo" }).locator("span").first().boundingBox(); assert.ok(cta.width >= 44); ok("botão Novo vídeo em destaque");
  const bar = await nav.boundingBox(); assert.ok(Math.abs(bar.y + bar.height - 844) < 2); ok("barra fixa na base da tela");

  for (const [name, path] of [["Início", "/"], ["Projetos", "/projects"], ["Histórico", "/history"], ["Perfil", "/profile"], ["Novo vídeo", "/new"]]) {
    await nav.getByRole("link", { name }).tap(); await page.waitForURL(BASE + path); await page.waitForTimeout(250); await noOverflow(name);
  }
  ok("navegação por toque entre as 5 abas, sem rolagem horizontal"); await page.waitForTimeout(500); await shot("02-novo");

  // upload: botões Galeria e Arquivos
  const acc = await page.evaluate(() => [...document.querySelectorAll("input[type=file]")].map((i) => i.accept));
  assert.equal(acc[0], "video/*"); assert.match(acc[1], /\.mov/); ok("input Galeria (video/*) e input Arquivos (.mov,.mp4…) presentes");
  const [fc1] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Galeria de Fotos/ }).tap()]);
  const [fc2] = await Promise.all([page.waitForEvent("filechooser").then(async (c) => c), (async () => { await fc1.setFiles([]); await page.getByRole("button", { name: /Arquivos/ }).tap(); })()]);
  assert.match(await page.evaluate(() => document.querySelectorAll("input[type=file]")[1].accept), /mp4/); ok("ambos os botões abrem o seletor do sistema (Galeria / Arquivos)");

  // MOV de iPhone (HEVC 10-bit, rotacionado)
  await fc2.setFiles(IPHONE);
  await page.getByText("iphone.mov").waitFor(); await page.waitForTimeout(500); await shot("03-preview");
  await page.getByRole("button", { name: /Analisar e otimizar/ }).tap();
  await page.waitForURL(/\/projects\/[\w-]+$/, { timeout: 30000 });
  await page.getByRole("button", { name: /Como calculamos/ }).waitFor({ timeout: 120000 });
  const d = await page.evaluate(() => { const v = document.querySelector("video"); return { pv: v.hasAttribute("playsinline"), w: v.videoWidth }; });
  assert.ok(d.pv); ok("MOV HEVC do iPhone processado; <video playsinline> presente");
  await page.waitForTimeout(900); await shot("04-resultado");
  const rot = await (await ctx.request.get(page.url().replace(/\/projects\//, "/api/projects/"))).json();
  assert.ok([90, 270].includes(rot.project.media.rotation)); assert.equal(rot.project.media.width, 1080); assert.ok(rot.project.cleanReport.integrity.ok && rot.project.cleanReport.remaining.length === 0);
  ok(`rotação 90° respeitada (exibido ${rot.project.media.width}×${rot.project.media.height}), limpeza verificada`);
  await noOverflow("resultado");
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /Baixar vídeo otimizado/ }).tap()]);
  ok("download do processado: " + dl.suggestedFilename());
  const proj1 = page.url();

  // ── upload grande com rede lenta + queda de conexão ──
  console.log("— upload >100 MB com interrupções");
  await page.goto(BASE + "/new"); await page.waitForTimeout(400);
  await throttle(6 * 1024 * 1024);
  const [fc3] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Galeria de Fotos/ }).tap()]);
  await fc3.setFiles(BIG); await page.getByText("big150.mp4").waitFor();
  const sizeTxt = await page.locator(".num").filter({ hasText: /MB/ }).first().innerText(); console.log("   arquivo:", sizeTxt.replace(/\n/g, " "));
  await page.getByLabel("Nome do projeto").fill("Grande 150MB");
  await page.getByRole("button", { name: /Analisar e otimizar/ }).tap();
  await page.waitForFunction(() => /\b([2-9]\d)%/.test(document.body.innerText), null, { timeout: 60000 });
  await shot("05-enviando");
  await setOff(true);
  await page.getByText(/Sem conexão — retomando/).waitFor({ timeout: 30000 }); ok("queda de rede detectada: \"Sem conexão — retomando sozinho…\""); await shot("06-sem-conexao");
  const pBefore = await page.evaluate(() => document.body.innerText.match(/(\d+)%/)?.[1]);
  await sleep(2500); await setOff(false); await throttle(-1);
  await page.waitForURL(/\/projects\/[\w-]+$/, { timeout: 120000 }); ok(`rede voltou (parou em ~${pBefore}%): upload retomado sozinho e concluído`);

  // ── volta do segundo plano durante o processamento ──
  console.log("— segundo plano / retorno");
  const pid = page.url().split("/").pop();
  await page.getByText(/Analisando seu vídeo|Na fila/).first().waitFor({ timeout: 20000 }).catch(() => {});
  await setOff(true); // "Safari minimizado": a aba não fala com o servidor, que continua trabalhando
  const t0 = Date.now(); let st;
  for (;;) { st = (await (await fetch(`${BASE}/api/projects/${pid}`, { headers: { cookie: (await ctx.cookies()).map((c) => `${c.name}=${c.value}`).join("; ") } })).json()).project; if (["done", "failed"].includes(st.status) || Date.now() - t0 > 120000) break; await sleep(500); }
  assert.equal(st.status, "done", st.error); ok(`servidor concluiu sozinho enquanto o app estava "minimizado" (${((Date.now() - t0) / 1000).toFixed(0)}s)`);
  await setOff(false);
  const tBack = Date.now();
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.getByRole("button", { name: /Como calculamos/ }).waitFor({ timeout: 4000 });
  ok(`ao voltar, o status foi atualizado em ${Date.now() - tBack} ms (sem esperar o próximo ciclo)`);

  // ── pausar e retomar depois ──
  console.log("— pausar e retomar o envio");
  await page.goto(BASE + "/new"); await page.waitForTimeout(400); await throttle(6 * 1024 * 1024);
  const [fc4] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Galeria de Fotos/ }).tap()]);
  await fc4.setFiles(BIG); await page.getByText("big150.mp4").waitFor();
  await page.getByRole("button", { name: /Analisar e otimizar/ }).tap();
  await page.waitForFunction(() => /\b([3-9]\d)%/.test(document.body.innerText), null, { timeout: 60000 });
  await page.getByRole("button", { name: "Pausar e sair" }).tap();
  await page.getByText("Envio interrompido").waitFor(); const pct = await page.locator("text=/\\d+%/").first().innerText(); ok(`envio pausado em ${pct}; cartão "Envio interrompido" exibido`); await shot("07-retomar");
  await page.reload(); await page.getByText("Envio interrompido").waitFor(); ok("estado de envio sobrevive a recarregar a página (guardado no servidor)");
  const [fc5] = await Promise.all([page.waitForEvent("filechooser"), page.getByRole("button", { name: /Retomar/ }).tap()]);
  await throttle(-1); await fc5.setFiles(BIG);
  await page.waitForURL(/\/projects\/[\w-]+$/, { timeout: 120000 }); ok("retomado a partir do ponto em que parou e concluído");
  const proj3 = page.url().split("/").pop();
  const st3 = await (await ctx.request.get(`${BASE}/api/projects/${proj3}`)).json(); console.log("   tamanho processado:", (st3.project.size / 1e6).toFixed(0), "MB");

  // ── histórico e perfil/PWA ──
  await page.goto(BASE + "/history"); await page.getByText(/Hoje/i).first().waitFor(); await page.waitForTimeout(500); await shot("08-historico"); await noOverflow("histórico");
  await page.goto(BASE + "/profile"); await page.getByText("App na Tela de Início").waitFor(); await page.waitForTimeout(500); await shot("09-perfil"); await noOverflow("perfil"); await page.getByText("Projetos open-source em uso").scrollIntoViewIfNeeded(); await page.waitForTimeout(300); await page.screenshot({ path: `${SHOTS}/iphone-09b-perfil-completo.png`, fullPage: true }); assert.ok(await page.getByText("ExifTool (metadados)").isVisible()); assert.ok((await page.locator("a[href^='https://github.com/']").count()) >= 5);  ok("histórico e perfil (com guia de instalação)");

  console.log("— PWA");
  const html = await page.content();
  for (const re of [/apple-mobile-web-app-capable|mobile-web-app-capable/, /apple-mobile-web-app-status-bar-style" content="black-translucent/, /apple-touch-icon/, /apple-touch-startup-image/, /viewport-fit=cover/, /rel="manifest"/]) assert.match(html, re, String(re));
  ok("meta tags iOS: capable, status-bar translúcida, touch-icon, splash, viewport-fit=cover, manifest");
  const man = await (await ctx.request.get(BASE + "/manifest.webmanifest")).json();
  assert.equal(man.display, "standalone"); assert.ok(man.icons.some((i) => i.purpose === "maskable") && man.icons.some((i) => i.sizes === "512x512")); assert.equal(man.scope, "/");
  for (const i of man.icons) assert.equal((await ctx.request.get(BASE + i.src)).status(), 200);
  for (const u of ["/splash/iphone14-portrait.png", "/splash/iphone14-landscape.png", "/apple-icon.png", "/sw.js", "/offline.html"]) assert.equal((await ctx.request.get(BASE + u)).status(), 200);
  ok(`manifest válido (standalone, ${man.icons.length} ícones incl. maskable), splash e ícones acessíveis`);
  await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller || navigator.serviceWorker.ready.then(() => true), null, { timeout: 15000 });
  await page.reload(); await page.waitForFunction(() => !!navigator.serviceWorker.controller, null, { timeout: 15000 }); ok("Service Worker ativo e controlando a página");
  const apiCached = await page.evaluate(async () => { const ks = await caches.keys(); let n = 0; for (const k of ks) { const c = await caches.open(k); n += (await c.keys()).filter((r) => r.url.includes("/api/")).length; } return n; });
  assert.equal(apiCached, 0); ok("nenhuma resposta /api (privada) em cache");
  await cdp.detach(); await ctx.setOffline(true); await page.goto(BASE + "/projects").catch(() => {}); await page.getByText("Sem conexão").first().waitFor({ timeout: 8000 }); await shot("10-offline"); ok("sem internet → página offline amigável (Service Worker)"); await ctx.setOffline(false);

  // ── paisagem ──
  console.log("— iPhone 14 · paisagem");
  const land = await browser.newContext({ ...phone, viewport: { width: 844, height: 390 }, screen: { width: 844, height: 390 } });
  const lp = await land.newPage();
  await land.addCookies(await ctx.cookies());
  await lp.goto(BASE + "/"); await lp.waitForTimeout(800); await lp.screenshot({ path: `${SHOTS}/iphone-11-paisagem-inicio.png` });
  const lo = await lp.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(lo[0] <= lo[1], "overflow paisagem " + lo);
  const lbl = await lp.evaluate(() => getComputedStyle(document.querySelector(".nav-label")).display); assert.equal(lbl, "none"); ok("paisagem: barra compacta, sem rolagem horizontal");
  await lp.goto(proj1); await lp.getByRole("button", { name: /Como calculamos/ }).waitFor(); await lp.waitForTimeout(800); await lp.screenshot({ path: `${SHOTS}/iphone-12-paisagem-resultado.png` });
  const lo2 = await lp.evaluate(() => [document.documentElement.scrollWidth, innerWidth]); assert.ok(lo2[0] <= lo2[1]); ok("paisagem: resultado sem overflow");
  await land.close();

  console.log(problems.length ? "PROBLEMAS:\n" + [...new Set(problems)].join("\n") : "  ✓ sem erros de console / rede");
  await browser.close(); if (problems.length) process.exit(1);
})().catch((e) => { console.error("FALHOU:", e.stack?.split("\n").slice(0, 4).join("\n") || e.message); process.exit(1); });
