import path from "node:path";
import fs from "node:fs";

/**
 * OCR local com Tesseract (https://github.com/tesseract-ocr/tesseract via https://github.com/naptha/tesseract.js — Apache-2.0).
 * Os dados de idioma vêm dos pacotes npm @tesseract.js-data/* (offline, nada é baixado em tempo de execução).
 * Serve de "verdade de terreno" para o texto na tela: ancora a IA (reduz invenção) e alimenta o modo sem IA.
 */
export type OcrLine = { time: number; text: string; confidence: number };

// caminhos a partir da raiz do projeto (o bundler reescreve require.resolve; o servidor sempre roda na raiz — o mesmo vale para scripts/)
const nm = (...p: string[]) => path.join(process.cwd(), "node_modules", ...p);

function langDirs() {
  const dirs: { lang: string; dir: string }[] = [];
  const custom = process.env.TESSDATA_DIR; // opcional: pasta com <lang>.traineddata.gz
  for (const lang of ["por", "eng"]) {
    for (const d of [custom, nm("@tesseract.js-data", lang, "4.0.0_best_int")]) {
      if (d && fs.existsSync(path.join(d, `${lang}.traineddata.gz`))) { dirs.push({ lang, dir: d }); break; }
    }
  }
  return dirs;
}

export function ocrAvailable(): { ok: boolean; detail: string } {
  if (!fs.existsSync(nm("tesseract.js", "package.json"))) return { ok: false, detail: "tesseract.js não instalado (npm install)" };
  const l = langDirs();
  if (!l.length) return { ok: false, detail: "Dados de idioma ausentes (npm i @tesseract.js-data/por @tesseract.js-data/eng)" };
  return { ok: true, detail: `Tesseract · idiomas: ${l.map((x) => x.lang).join("+")} (local)` };
}

/** Texto "plausível" de legenda/título: ignora ruído que o OCR inventa em imagens sem texto. */
export function cleanOcrText(raw: string): string | null {
  const t = raw.replace(/[|_~`´^<>{}\\]/g, " ").replace(/\s+/g, " ").trim();
  if (t.length < 3) return null;
  const letters = (t.match(/\p{L}/gu) ?? []).length;
  if (letters / t.length < 0.6) return null; // muitos símbolos/dígitos soltos = ruído
  const words = t.split(" ").filter((w) => /\p{L}{2,}/u.test(w));
  if (!words.length) return null;
  if (words.length === 1 && t.length < 4) return null;
  return t;
}

type Box = { x0: number; y0: number; x1: number; y1: number };
type Piece = { text: string; confidence: number; bbox: Box };

/** Junta palavras soltas (modo de texto esparso) em linhas e linhas vizinhas de mesma altura de fonte em blocos. */
export function mergeRows(pieces: Piece[]): { text: string; confidence: number }[] {
  const ps = [...pieces].sort((a, b) => (a.bbox.y0 + a.bbox.y1) / 2 - (b.bbox.y0 + b.bbox.y1) / 2);
  const rows: Piece[][] = [];
  for (const p of ps) {
    const cy = (p.bbox.y0 + p.bbox.y1) / 2, h = p.bbox.y1 - p.bbox.y0;
    const row = rows.find((r) => { const q = r[0]; const qh = q.bbox.y1 - q.bbox.y0; return Math.abs((q.bbox.y0 + q.bbox.y1) / 2 - cy) < 0.6 * Math.max(h, qh); });
    if (row) row.push(p); else rows.push([p]);
  }
  // 1) palavras → linhas (quebra onde há um vão horizontal grande: textos distintos na mesma altura)
  type Line = { text: string; conf: number; n: number; bbox: Box };
  const lines: Line[] = [];
  for (const r of rows) {
    r.sort((a, b) => a.bbox.x0 - b.bbox.x0);
    let cur: Piece[] = [];
    const flush = () => {
      if (!cur.length) return;
      lines.push({
        text: cur.map((c) => c.text).join(" "), conf: cur.reduce((a, c) => a + c.confidence, 0) / cur.length, n: cur.length,
        bbox: { x0: Math.min(...cur.map((c) => c.bbox.x0)), y0: Math.min(...cur.map((c) => c.bbox.y0)), x1: Math.max(...cur.map((c) => c.bbox.x1)), y1: Math.max(...cur.map((c) => c.bbox.y1)) },
      });
      cur = [];
    };
    for (const p of r) {
      const h = p.bbox.y1 - p.bbox.y0, last = cur[cur.length - 1];
      if (last && p.bbox.x0 - last.bbox.x1 > 2.5 * h) flush();
      cur.push(p);
    }
    flush();
  }
  // 2) linhas consecutivas com a mesma altura de fonte e pouco espaço entre elas → um bloco (título que quebrou de linha)
  lines.sort((a, b) => a.bbox.y0 - b.bbox.y0);
  const blocks: Line[] = [];
  for (const l of lines) {
    const prev = blocks[blocks.length - 1];
    const hl = l.bbox.y1 - l.bbox.y0, hp = prev ? prev.bbox.y1 - prev.bbox.y0 : 0;
    if (prev && Math.abs(hl - hp) / Math.max(hl, hp) < 0.4 && l.bbox.y0 - prev.bbox.y1 < 0.9 * Math.max(hl, hp)) {
      prev.text += " " + l.text;
      prev.conf = (prev.conf * prev.n + l.conf * l.n) / (prev.n + l.n);
      prev.n += l.n;
      prev.bbox = { x0: Math.min(prev.bbox.x0, l.bbox.x0), y0: prev.bbox.y0, x1: Math.max(prev.bbox.x1, l.bbox.x1), y1: l.bbox.y1 };
    } else blocks.push({ ...l });
  }
  return blocks.map((b) => ({ text: b.text, confidence: b.conf }));
}

/**
 * Lê o texto dos quadros com 2 workers em paralelo e um orçamento de tempo (OCR_BUDGET_SEC, padrão 40 s):
 * em vídeos reais costuma levar poucos segundos; o orçamento evita que quadros muito "sujos" travem o processamento.
 */
export async function ocrFrames(frames: { t: number; file: string }[], signal?: AbortSignal, onProgress?: (done: number, total: number) => void): Promise<OcrLine[]> {
  const av = ocrAvailable();
  if (!av.ok || !frames.length) return [];
  const { createWorker, PSM } = await import("tesseract.js");
  const dirs = langDirs();
  const merged = path.join(process.env.TMPDIR || "/tmp", "vs-tessdata");
  fs.mkdirSync(merged, { recursive: true });
  for (const d of dirs) {
    const dst = path.join(merged, `${d.lang}.traineddata.gz`);
    if (!fs.existsSync(dst)) fs.copyFileSync(path.join(d.dir, `${d.lang}.traineddata.gz`), dst);
  }
  const langs = dirs.map((d) => d.lang).join("+");
  const budgetMs = Number(process.env.OCR_BUDGET_SEC || 40) * 1000;
  const t0 = Date.now();
  const nWorkers = Math.min(2, frames.length);
  const workers = await Promise.all(Array.from({ length: nWorkers }, async () => {
    const w = await createWorker(langs, 1, { langPath: merged, gzip: true, cacheMethod: "none", logger: () => {} });
    await w.setParameters({ tessedit_pageseg_mode: PSM.SPARSE_TEXT });
    return w;
  }));
  const out: OcrLine[] = [];
  let next = 0, done = 0;
  try {
    await Promise.all(workers.map(async (w) => {
      while (next < frames.length && !signal?.aborted && Date.now() - t0 < budgetMs) {
        const i = next++;
        const { data } = await w.recognize(frames[i].file, {}, { blocks: true });
        const pieces: Piece[] = [];
        for (const b of data.blocks ?? []) for (const para of b.paragraphs ?? []) for (const line of para.lines ?? []) {
          if (line.confidence >= 70 && line.text.trim()) pieces.push({ text: line.text.trim(), confidence: line.confidence, bbox: line.bbox });
        }
        for (const row of mergeRows(pieces)) {
          const text = cleanOcrText(row.text);
          if (text) out.push({ time: frames[i].t, text, confidence: Math.round(row.confidence) });
        }
        onProgress?.(++done, frames.length);
      }
    }));
  } finally {
    await Promise.all(workers.map((w) => w.terminate()));
  }
  out.sort((a, b) => a.time - b.time);
  // mesma frase em quadros seguidos vira uma só (mantém o 1º instante)
  const seen = new Map<string, OcrLine>();
  for (const l of out) {
    const k = l.text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");
    if (k && !seen.has(k)) seen.set(k, l);
  }
  return [...seen.values()].slice(0, 30);
}
