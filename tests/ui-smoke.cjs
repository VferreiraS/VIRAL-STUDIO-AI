// Teste de interface real (Chromium) — desktop e celular. Uso: BASE=... VIDEO=... SHOTS=pasta node tests/ui-smoke.cjs [mobile]
const { chromium, devices } = require("playwright");
const assert = require("node:assert/strict");
const BASE = process.env.BASE || "http://localhost:3000";
const VIDEO = process.env.VIDEO || ".tmp/fx/sample.mp4";
const SHOTS = process.env.SHOTS || ".tmp/shots";
const mobile = process.argv.includes("mobile");
const tag = mobile ? "m" : "d";
const ok = (m) => console.log("  ✓", m);

(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext({ ...(mobile ? devices["iPhone 14"] : { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }), permissions: ["clipboard-read", "clipboard-write"], acceptDownloads: true });
  const page = await ctx.newPage();
  const problems = [];
  page.on("console", (m) => { if (["error", "warning"].includes(m.type()) && !/Download the React DevTools/.test(m.text())) problems.push(`console.${m.type()}: ${m.text()}`); });
  page.on("pageerror", (e) => problems.push("pageerror: " + e.message));
  page.on("response", (r) => { if (r.status() >= 400 && !/\/api\/(auth\/me)/.test(r.url())) problems.push(`HTTP ${r.status()} ${r.url()}`); });
  const noOverflow = async (name) => {
    const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    assert.ok(w[0] <= w[1] + 1, `overflow horizontal em ${name}: ${w}`);
  };
  const shot = (n, full = false) => page.screenshot({ path: `${SHOTS}/${tag}-${n}.png`, fullPage: full });

  console.log(mobile ? "— iPhone 14" : "— Desktop 1440");
  await page.goto(BASE + "/login"); await page.waitForTimeout(700); await shot("01-login"); await noOverflow("login");
  await page.getByRole("tab", { name: "Criar conta" }).click();
  await page.getByLabel("Nome").fill("Vitor Ferreira");
  await page.getByLabel("E-mail").fill(`ui${Date.now()}${tag}@example.com`);
  await page.getByLabel("Senha").fill("senhaforte123");
  await page.getByRole("button", { name: /Criar conta/ }).last().isDisabled().then((d) => assert.ok(d, "botão deve exigir consentimento"));
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: /Criar conta/ }).last().click();
  await page.waitForURL(BASE + "/"); ok("cadastro e login pela interface");
  await page.getByRole("heading", { name: /Olá, Vitor/ }).waitFor(); await page.waitForTimeout(800); await shot("02-dashboard"); await noOverflow("dashboard");

  await page.goto(BASE + "/new");
  await page.setInputFiles('input[type=file]', "tests/fixtures-bad.txt").catch(() => {});
  await page.setInputFiles('input[type=file]', VIDEO);
  await page.locator("video").first().waitFor();
  await page.getByText("sample.mp4").waitFor();
  await page.waitForFunction(() => /0:10/.test(document.body.innerText)); ok("pré-visualização + duração/tamanho/formato");
  await page.waitForTimeout(600); await shot("03-new-preview"); await noOverflow("new");
  await page.getByRole("button", { name: /TikTok/ }).click();
  await page.getByLabel("Nome do projeto").fill("Vídeo de teste UI");
  await page.getByRole("button", { name: /Analisar e otimizar/ }).click();
  await page.waitForURL(/\/projects\/[\w-]+$/, { timeout: 30000 }); ok("upload concluído → página do projeto");
  await shot("04-processing");
  await page.getByRole("button", { name: /Como calculamos/ }).waitFor({ timeout: 120000 }); ok("processamento terminou e resultados renderizados");
  await page.waitForTimeout(1200);
  await shot("05-results-top"); await shot("06-results-full", true); await noOverflow("resultado");

  // cópia
  await page.getByRole("button", { name: "Copiar título" }).first().click();
  const t = await page.evaluate(() => navigator.clipboard.readText());
  assert.ok(t.length > 5, "clipboard vazio"); ok(`copiar título → "${t.slice(0, 50)}"`);
  await page.getByRole("button", { name: "Copiar hashtags" }).click();
  assert.match(await page.evaluate(() => navigator.clipboard.readText()), /#\w+/); ok("copiar hashtags");
  await page.getByRole("button", { name: "Copiar tudo" }).first().click();
  const all = await page.evaluate(() => navigator.clipboard.readText());
  assert.match(all, /Viral Potential Score/); assert.match(all, /TÍTULOS/); ok("copiar tudo (relatório completo)");

  // regenerar
  const before = await page.locator("ul >> text=/título \\d+/").first().innerText().catch(() => "");
  await page.getByRole("button", { name: "Regenerar Títulos" }).click();
  await page.waitForFunction((b) => !document.body.innerText.includes(b) || !b, before, { timeout: 20000 }); ok("regenerar títulos");
  // plataformas
  await page.getByRole("tab", { name: /TikTok/ }).first().click();
  await page.getByRole("button", { name: /Adicionar YouTube Shorts/ }).click();
  await page.getByRole("tab", { name: /YouTube Shorts/ }).waitFor({ timeout: 20000 }); ok("adicionar plataforma YouTube Shorts");
  // download
  const [dl] = await Promise.all([page.waitForEvent("download"), page.getByRole("link", { name: /Baixar vídeo otimizado/ }).click()]);
  assert.match(dl.suggestedFilename(), /sem-metadados\.mp4$/); ok("download do vídeo otimizado: " + dl.suggestedFilename());
  // player do vídeo limpo
  const dur = await page.evaluate(async () => { const v = document.querySelector("video"); await new Promise((r) => (v.readyState >= 1 ? r() : v.addEventListener("loadedmetadata", r))); return v.duration; });
  assert.ok(dur > 9 && dur < 11); ok("player reproduz o vídeo limpo (duração " + dur.toFixed(1) + "s)");
  // timeline seek
  await page.locator("svg[role=img]").first().click({ position: { x: 100, y: 50 } }).catch(() => {});

  // metadados
  await page.getByText("Limpeza de metadados").scrollIntoViewIfNeeded(); await shot("07-metadata");
  assert.ok(await page.getByText("Verificado").first().isVisible()); ok("relatório de metadados com verificação");

  // biblioteca
  await page.goto(BASE + "/projects"); await page.getByText("Vídeo de teste UI").waitFor(); await page.waitForTimeout(700); await shot("08-library"); await noOverflow("biblioteca");
  await page.getByRole("button", { name: "Mais ações" }).first().click();
  await page.getByRole("button", { name: "Renomear" }).click();
  await page.getByLabel("Novo nome").fill("Renomeado na UI"); await page.keyboard.press("Enter");
  await page.getByText("Renomeado na UI").waitFor(); ok("renomear na biblioteca");
  await page.goto(BASE + "/settings"); await page.waitForTimeout(700); await shot("09-settings"); await noOverflow("settings");
  await page.getByText("Integrações do servidor").waitFor();
  await page.goto(BASE + "/projects");
  await page.getByRole("button", { name: "Mais ações" }).first().click();
  await page.getByRole("button", { name: "Excluir" }).click();
  await page.getByRole("button", { name: "Excluir definitivamente" }).click();
  await page.getByText("Sua biblioteca está vazia").waitFor(); ok("excluir projeto");

  console.log(problems.length ? "PROBLEMAS:\n" + [...new Set(problems)].join("\n") : "  ✓ sem erros de console / rede");
  await browser.close();
  if (problems.length) process.exit(1);
})().catch((e) => { console.error("FALHOU:", e.message); process.exit(1); });
