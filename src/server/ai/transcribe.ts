import fs from "node:fs";
import { config, transcriptionConfigured } from "../config";
import { extractKeywords, detectLangFromText } from "./keywords";
import { extractAudioSegments } from "../media/analyze";
import type { Transcript, TranscriptSegment } from "@/lib/types";

const empty = (status: Transcript["status"], message: string): Transcript => ({
  status, message, text: "", segments: [], wordCount: 0, wordsPerMinute: 0, firstSpeechAt: null, keywords: [],
});

type WhisperSeg = { start: number; end: number; text: string; no_speech_prob?: number; avg_logprob?: number };

async function transcribeFile(file: string, signal?: AbortSignal) {
  const form = new FormData();
  form.append("file", await fs.openAsBlob(file, { type: "audio/mpeg" }), "audio.mp3");
  form.append("model", config.transcribe.model);
  form.append("response_format", "verbose_json");
  form.append("temperature", "0");
  const res = await fetch(`${config.transcribe.baseURL}/audio/transcriptions`, {
    method: "POST",
    headers: { Authorization: `Bearer ${config.transcribe.apiKey}` },
    body: form,
    signal,
  });
  if (!res.ok) {
    const body = (await res.text()).slice(0, 300);
    throw new Error(`Transcrição falhou (HTTP ${res.status}): ${body}`);
  }
  return (await res.json()) as { language?: string; text?: string; segments?: WhisperSeg[] };
}

export async function transcribeVideo(file: string, workDir: string, hasAudio: boolean, signal?: AbortSignal): Promise<Transcript> {
  if (!hasAudio) return empty("no_speech", "O vídeo não possui faixa de áudio.");
  if (!transcriptionConfigured()) {
    return empty("unavailable", "Transcrição desativada: configure TRANSCRIBE_API_KEY (API compatível com OpenAI Whisper).");
  }
  try {
    const parts = await extractAudioSegments(file, workDir, 600, signal);
    const segments: TranscriptSegment[] = [];
    let language: string | undefined;
    for (const p of parts) {
      let json;
      for (let attempt = 0; ; attempt++) {
        try {
          json = await transcribeFile(p.file, signal);
          break;
        } catch (e) {
          if (signal?.aborted || attempt >= 2) throw e;
          await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
        }
      }
      language ??= json.language;
      for (const s of json.segments ?? []) {
        if ((s.no_speech_prob ?? 0) > 0.6 && (s.avg_logprob ?? 0) < -0.8) continue; // alucinação em silêncio/música
        const text = s.text.trim();
        if (text) segments.push({ start: s.start + p.offset, end: s.end + p.offset, text });
      }
    }
    if (!segments.length) return { ...empty("no_speech", "Nenhuma fala detectada."), language };
    const text = segments.map((s) => s.text).join(" ");
    const wordCount = text.split(/\s+/).filter(Boolean).length;
    const speechSec = segments.reduce((a, s) => a + (s.end - s.start), 0);
    const lang = normalizeLang(language) ?? detectLangFromText(text);
    return {
      status: "ok", language: lang, text, segments, wordCount,
      wordsPerMinute: speechSec > 1 ? (wordCount / speechSec) * 60 : 0,
      firstSpeechAt: segments[0].start,
      keywords: extractKeywords(text, lang),
      provider: `${new URL(config.transcribe.baseURL).host} · ${config.transcribe.model}`,
    };
  } catch (e) {
    if (signal?.aborted) throw e;
    return empty("error", e instanceof Error ? e.message : "Erro na transcrição");
  }
}

const LANG_NAMES: Record<string, string> = { portuguese: "pt", english: "en", spanish: "es", french: "fr", german: "de", italian: "it" };
function normalizeLang(l?: string) {
  if (!l) return undefined;
  const k = l.toLowerCase();
  return LANG_NAMES[k] ?? (k.length <= 3 ? k : undefined);
}
