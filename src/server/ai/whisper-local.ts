import fs from "node:fs";
import path from "node:path";
import { config } from "../config";
import { run } from "../media/run";

/**
 * Transcrição local com faster-whisper (https://github.com/SYSTRAN/faster-whisper, MIT) — o áudio NUNCA sai do servidor.
 * Requer Python + `pip install faster-whisper` (veja requirements-local.txt). O modelo é baixado do Hugging Face na 1ª execução.
 */
const SCRIPT = path.join(process.cwd(), "scripts", "transcribe_local.py");

export function pythonBin(): string | null {
  if (config.transcribe.local.python) return config.transcribe.local.python;
  const venv = path.join(process.cwd(), ".venv", "bin", "python");
  return fs.existsSync(venv) ? venv : null;
}

let probe: { at: number; ok: boolean; detail: string } | null = null;
/** Verifica (com cache de 60 s) se o Python tem faster-whisper instalado. */
export async function localWhisperAvailable(): Promise<{ ok: boolean; detail: string }> {
  if (probe && Date.now() - probe.at < 60_000) return probe;
  const py = pythonBin() ?? (config.transcribe.provider === "local" ? "python3" : null);
  let res = { ok: false, detail: "Python com faster-whisper não encontrado (veja requirements-local.txt)." };
  if (py && fs.existsSync(SCRIPT)) {
    const r = await run(py, ["-I", "-c", "import faster_whisper,sys;print(faster_whisper.__version__)"], { timeoutMs: 20_000 }).catch(() => null);
    if (r?.code === 0) res = { ok: true, detail: `faster-whisper ${r.stdout.trim()} · modelo ${config.transcribe.local.model} (${config.transcribe.local.device}/${config.transcribe.local.computeType})` };
  }
  probe = { at: Date.now(), ...res };
  return res;
}

export type LocalSegment = { start: number; end: number; text: string; no_speech_prob?: number; avg_logprob?: number };

export async function runLocalWhisper(wavs: string[], segmentSec: number, signal: AbortSignal | undefined, onProgress?: (f: number) => void): Promise<{ language?: string; segments: LocalSegment[] }> {
  const py = pythonBin() ?? "python3";
  const L = config.transcribe.local;
  const args = ["-I", SCRIPT, ...wavs, "--segment-sec", String(segmentSec), "--model", L.model, "--device", L.device, "--compute-type", L.computeType, "--threads", String(L.threads), "--model-dir", path.join(config.dataDir, "models")];
  const r = await run(py, args, {
    signal, timeoutMs: 3 * 3600_000, maxBuffer: 64 * 1024 * 1024,
    onStderrLine: (l) => { const m = l.match(/^PROGRESS ([\d.]+)/); if (m) onProgress?.(Number(m[1])); },
  });
  if (r.code !== 0) throw new Error("Whisper local falhou: " + (r.stderr.split("\n").filter((x) => x && !x.startsWith("PROGRESS")).pop() ?? `código ${r.code}`));
  const j = JSON.parse(r.stdout);
  return { language: j.language, segments: j.segments };
}
