import fs from "node:fs";
import path from "node:path";
import { db, now } from "./db";
import { getRow, rowToDto, updateProject } from "./projects";
import { paths, rmrf, ensureDir } from "./storage";
import { Cancelled } from "./media/run";
import { probeMedia } from "./media/probe";
import { analyzeAudio, detectScenes, extractFrames, makeThumbnail, pickFrameTimes } from "./media/analyze";
import { inspectMetadata } from "./metadata/inspect";
import { cleanVideo } from "./metadata/clean";
import { transcribeVideo } from "./ai/transcribe";
import { ocrAvailable, ocrFrames, type OcrLine } from "./ai/ocr";
import { analyzeVideo, generateContent, mergeContent, resolveLanguage } from "./ai/engine";
import { computeScoring, computeSignalStats } from "./scoring";
import { getPlatformRules } from "./platforms";
import { DEFAULT_SETTINGS, type UserSettings } from "./auth";
import type { Signals, Step } from "@/lib/types";

const STEP_DEFS: { id: string; label: string; weight: number }[] = [
  { id: "probe", label: "Lendo e validando o vídeo", weight: 3 },
  { id: "metadata", label: "Inspecionando metadados", weight: 3 },
  { id: "thumb", label: "Gerando miniatura", weight: 2 },
  { id: "scenes", label: "Detectando cenas e cortes", weight: 14 },
  { id: "audio", label: "Analisando áudio (loudness e silêncio)", weight: 10 },
  { id: "frames", label: "Extraindo quadros-chave", weight: 6 },
  { id: "ocr", label: "Lendo texto na tela (OCR local)", weight: 5 },
  { id: "transcribe", label: "Transcrevendo a fala", weight: 14 },
  { id: "analysis", label: "Analisando conteúdo com IA multimodal", weight: 18 },
  { id: "content", label: "Gerando títulos, legendas, hashtags e CTAs", weight: 14 },
  { id: "clean", label: "Removendo metadados privados e verificando", weight: 14 },
  { id: "score", label: "Calculando o Viral Potential Score", weight: 2 },
];

class Run {
  steps: Step[] = STEP_DEFS.map((s) => ({ id: s.id, label: s.label, status: "pending" as const }));
  constructor(public id: string, public signal: AbortSignal) {}
  private pct(partial = 0) {
    const total = STEP_DEFS.reduce((a, s) => a + s.weight, 0);
    let done = 0;
    STEP_DEFS.forEach((d, i) => {
      const st = this.steps[i].status;
      if (st === "done" || st === "skipped") done += d.weight;
      else if (st === "running") done += d.weight * partial;
    });
    return Math.min(99, (done / total) * 100);
  }
  persist(stage: string, partial = 0) {
    updateProject(this.id, { steps: this.steps, stage, progress: this.pct(partial) });
  }
  async step<T>(id: string, fn: (progress: (f: number, detail?: string) => void) => Promise<T>, opts: { skipIf?: string } = {}): Promise<T | undefined> {
    if (this.signal.aborted) throw new Cancelled();
    const s = this.steps.find((x) => x.id === id)!;
    if (opts.skipIf) {
      s.status = "skipped";
      s.detail = opts.skipIf;
      this.persist(s.label);
      return undefined;
    }
    s.status = "running";
    this.persist(s.label);
    const t0 = Date.now();
    let last = 0;
    try {
      const out = await fn((f, detail) => {
        if (Date.now() - last < 700) return;
        last = Date.now();
        if (detail) s.detail = detail;
        this.persist(s.label, Math.max(0, Math.min(1, f)));
      });
      s.status = s.status === ("skipped" as Step["status"]) ? "skipped" : "done";
      s.ms = Date.now() - t0;
      this.persist(s.label);
      return out;
    } catch (e) {
      if (!(e instanceof Cancelled)) {
        s.status = "error";
        s.detail = e instanceof Error ? e.message : String(e);
        this.persist(s.label);
      }
      throw e;
    }
  }
}

function userSettings(userId: string): UserSettings {
  const r = db().prepare("SELECT settings FROM users WHERE id = ?").get(userId) as { settings: string } | undefined;
  return { ...DEFAULT_SETTINGS, ...(r ? JSON.parse(r.settings) : {}) };
}

/** Pipeline completo e real: probe → metadados → cenas → áudio → quadros → transcrição → IA → conteúdo → limpeza → score. */
export async function processProject(projectId: string, signal: AbortSignal) {
  const row = db().prepare("SELECT * FROM projects WHERE id = ?").get(projectId) as Record<string, any> | undefined;
  if (!row) return;
  const userId: string = row.user_id;
  const dir = paths.project(userId, projectId);
  const original = path.join(dir, `original.${row.ext}`);
  const work = path.join(dir, "work");
  const run = new Run(projectId, signal);
  const warnings: string[] = [];
  const settings = userSettings(userId);
  const opts = JSON.parse(row.options || "{}") as { instructions?: string };
  const rules = getPlatformRules();
  const platformIds: string[] = JSON.parse(row.platforms);
  const plats = platformIds.map((id) => rules.platforms[id]).filter(Boolean);
  const primary = plats[0] ?? rules.platforms[settings.defaultPlatform] ?? Object.values(rules.platforms)[0];
  if (!plats.length) plats.push(primary);

  updateProject(projectId, { status: "processing", error: null, steps: run.steps, progress: 0, stage: "Iniciando", warnings: [] });
  rmrf(path.join(dir, "frames"));
  rmrf(work);
  ensureDir(work);

  try {
    if (!fs.existsSync(original)) throw new Error("O arquivo original não está mais disponível (retenção ou exclusão). Envie o vídeo novamente.");

    const probed = (await run.step("probe", async () => {
      const p = await probeMedia(original, signal);
      updateProject(projectId, { media: p.info });
      return p;
    }))!;
    const { raw, info } = probed;

    const before = (await run.step("metadata", async () => {
      const m = await inspectMetadata(original, raw, signal);
      updateProject(projectId, { metadata_report: m });
      return m;
    }))!;

    await run.step("thumb", async () => {
      await makeThumbnail(original, Math.min(Math.max(1, info.duration * 0.1), info.duration / 2), path.join(dir, "thumb.jpg"), signal);
      const files = JSON.parse(getRow(userId, projectId)!.files);
      updateProject(projectId, { files: { ...files, original: row.ext, thumb: "jpg" } });
    });

    const cuts = (await run.step("scenes", (p) => detectScenes(original, signal, (t) => p(t / info.duration, `${t.toFixed(0)}s / ${info.duration.toFixed(0)}s`))))!;
    const audio = await run.step("audio", (p) => analyzeAudio(original, info.duration, signal, (t) => p(t / info.duration, `${t.toFixed(0)}s / ${info.duration.toFixed(0)}s`)), info.hasAudio ? {} : { skipIf: "Vídeo sem áudio" });

    const frames = (await run.step("frames", async () => extractFrames(original, pickFrameTimes(info.duration, cuts, 12), path.join(dir, "frames"), signal)))!;
    if (!frames.length) throw new Error("Não foi possível extrair quadros do vídeo.");

    const ocrAv = ocrAvailable();
    const ocr = await run.step("ocr", async (p) => {
      const lines = await ocrFrames(frames.map((f) => ({ t: f.t, file: f.ocrFile })), signal, (d, n) => p(d / n, `${d}/${n} quadros`));
      const st = run.steps.find((x) => x.id === "ocr")!;
      st.detail = lines.length ? `${lines.length} trecho(s) de texto encontrados` : "Nenhum texto legível";
      return lines;
    }, ocrAv.ok ? {} : { skipIf: ocrAv.detail });
    for (const f of frames) fs.rmSync(f.ocrFile, { force: true }); // quadros de OCR são temporários

    const transcript = (await run.step("transcribe", (p) => transcribeVideo(original, path.join(work, "audio"), info.hasAudio, signal, p), info.hasAudio ? {} : { skipIf: "Vídeo sem áudio" })) ?? null;
    if (transcript && transcript.status === "unavailable") warnings.push(transcript.message!);
    if (transcript && transcript.status === "error") warnings.push(transcript.message!);
    const trStep = run.steps.find((s) => s.id === "transcribe")!;
    if (transcript?.status === "unavailable") { trStep.status = "skipped"; trStep.detail = "Não configurada (instale o faster-whisper ou defina TRANSCRIBE_API_KEY)"; }
    else if (transcript?.status === "no_speech") trStep.detail = transcript.message;
    else if (transcript?.status === "ok") trStep.detail = `${transcript.wordCount} palavras · idioma ${transcript.language} · ${transcript.provider ?? ""}`;

    const stats = computeSignalStats(cuts, info.duration);
    const signals: Signals = { cuts, ...stats, audio: audio ?? null, frames: frames.map((f) => ({ t: f.t, name: path.basename(f.file) })) };
    updateProject(projectId, { signals, transcript });

    const analysisRes = (await run.step("analysis", async () => {
      const r = await analyzeVideo({ name: row.name, info, signals, transcript, frames, ocr: ocrAv.ok ? (ocr as OcrLine[] | undefined) ?? [] : undefined, platforms: plats, instructions: opts.instructions, signal });
      if (r.warning) warnings.push(r.warning);
      return r;
    }))!;
    const analysis = analysisRes.analysis;
    run.steps.find((s) => s.id === "analysis")!.detail = analysis.engine === "ai" ? `IA: ${analysis.model}` : "Motor local (sem IA)";
    updateProject(projectId, { analysis });

    const language = resolveLanguage(settings.contentLanguage, transcript);
    await run.step("content", async () => {
      const r = await generateContent({ name: row.name, analysis, transcript, info, platforms: plats, language, instructions: opts.instructions, signal });
      if (r.warning) warnings.push(r.warning);
      updateProject(projectId, { content: mergeContent(null, r.byPlatform, r.engine, language) });
    });

    await run.step("clean", async () => {
      const res = await cleanVideo({ input: original, ext: row.ext, outDir: dir, raw, info, before, originalSha256: row.sha256, signal });
      const ext = path.extname(res.outFile).slice(1);
      const files = JSON.parse(getRow(userId, projectId)!.files);
      updateProject(projectId, {
        files: { ...files, clean: ext },
        clean_report: {
          method: res.method, reason: res.reason, removed: res.removed, preserved: res.preserved, remaining: res.remaining, integrity: res.integrity,
          ffmpegArgs: res.ffmpegArgs, outputSize: fs.statSync(res.outFile).size, outputFormat: ext.toUpperCase(),
        },
      });
      if (res.remaining.length) warnings.push(`Verificação: ${res.remaining.length} item(ns) de metadado ainda presente(s) no arquivo limpo.`);
      if (!res.integrity.ok) warnings.push("Verificação de integridade: o arquivo limpo difere do original além do esperado — confira o relatório.");
    });

    await run.step("score", async () => {
      const scoring = computeScoring({ info, signals, transcript, analysis, platforms: plats, primary });
      updateProject(projectId, { scoring });
    });

    rmrf(work);
    updateProject(projectId, { status: "done", stage: "Concluído", progress: 100, steps: run.steps, warnings, processed_at: now() });
  } catch (e) {
    rmrf(work);
    const cancelled = e instanceof Cancelled || signal.aborted;
    run.steps.forEach((s) => { if (s.status === "running") s.status = cancelled ? "pending" : "error"; });
    updateProject(projectId, {
      status: cancelled ? "cancelled" : "failed",
      stage: cancelled ? "Cancelado" : "Falhou",
      steps: run.steps, warnings,
      error: cancelled ? null : e instanceof Error ? e.message : String(e),
    });
  }
}

export { rowToDto };
