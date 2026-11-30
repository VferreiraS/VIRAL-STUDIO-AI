import type { MediaInfo } from "./media/probe";
import type { Analysis, Criterion, CriterionId, Scoring, Signals, Transcript } from "@/lib/types";
import { fmt, platformFit, type PlatformRule } from "./platforms";

/**
 * VIRAL POTENTIAL SCORE — metodologia documentada em docs/SCORING.md.
 * É uma estimativa de QUALIDADE DE PREPARO do conteúdo, baseada em medições do arquivo e em avaliação
 * qualitativa por IA. NÃO é uma previsão estatística de viralização.
 */
export const WEIGHTS: Record<CriterionId, number> = {
  hook: 20, retention: 15, clarity: 15, pacing: 12, interest: 12, platformFit: 10, shareability: 8, avQuality: 8,
};
export const LABELS: Record<CriterionId, string> = {
  hook: "Força do gancho inicial", retention: "Potencial de retenção", clarity: "Clareza da mensagem", pacing: "Ritmo do conteúdo",
  interest: "Interesse do assunto", platformFit: "Adequação à plataforma", shareability: "Potencial de compartilhamento", avQuality: "Qualidade audiovisual",
};
export const METHOD =
  "Nota = média ponderada de 8 critérios (pesos: gancho 20, retenção 15, clareza 15, ritmo 12, interesse 12, plataforma 10, compartilhamento 8, qualidade A/V 8). " +
  "Critérios MEDIDOS vêm do FFmpeg (cortes, loudness, silêncio, resolução, duração…). Critérios QUALITATIVOS (gancho, interesse, compartilhamento) vêm da avaliação da IA sobre quadros e transcrição. " +
  "Clareza, ritmo e retenção combinam medição e IA.";
export const DISCLAIMER =
  "Estimativa baseada em critérios de preparo e boas práticas de conteúdo. Não é previsão estatística nem garantia de alcance: o desempenho real depende do algoritmo de cada plataforma, do público, do momento e da distribuição.";

const clamp = (n: number, a = 0, b = 100) => Math.max(a, Math.min(b, n));
const avg = (xs: [number, number][]) => {
  const w = xs.reduce((a, x) => a + x[1], 0);
  return w ? xs.reduce((a, x) => a + x[0] * x[1], 0) / w : 50;
};

export function band(total: number) {
  return total >= 90 ? "Excelente" : total >= 75 ? "Muito bom" : total >= 60 ? "Bom" : total >= 40 ? "Razoável" : "Precisa de ajustes";
}

export function computeSignalStats(cuts: { t: number; score: number }[], duration: number) {
  const shotCount = cuts.length + 1;
  return {
    shotCount,
    avgShotLength: duration / shotCount,
    cutsPerMinute: duration > 0 ? (cuts.length / duration) * 60 : 0,
    firstCutAt: cuts.length ? cuts[0].t : null,
  };
}

// ── medições individuais (cada uma 0–100) ─────────────────────────────────────
export const loudnessScore = (lufs: number | null) => {
  if (lufs === null) return null;
  const d = lufs < -18 ? -18 - lufs : lufs > -11 ? lufs - -11 : 0;
  return clamp(100 - d * 8, 15, 100);
};
export const silenceScore = (ratio: number) => (ratio <= 0.1 ? 100 : clamp(100 - ((ratio - 0.1) / 0.4) * 70, 30, 100));
export function shotLengthScore(asl: number, duration: number) {
  if (duration < 8 && asl >= duration * 0.9) return 70; // vídeo curtíssimo de plano único
  if (asl < 1) return 70; // caótico
  if (asl <= 1.5) return 88;
  if (asl <= 4.5) return 100;
  if (asl <= 7) return 85;
  if (asl <= 12) return 65;
  return 45;
}
export const resolutionScore = (shortSide: number) => (shortSide >= 1080 ? 100 : shortSide >= 720 ? 80 : shortSide >= 540 ? 60 : shortSide >= 480 ? 45 : 25);

type Inputs = {
  info: MediaInfo;
  signals: Pick<Signals, "avgShotLength" | "cutsPerMinute" | "firstCutAt" | "shotCount" | "audio">;
  transcript: Transcript | null;
  analysis: Analysis;
  platforms: PlatformRule[];
  primary: PlatformRule;
};

export function computeScoring({ info, signals, transcript, analysis, platforms, primary }: Inputs): Scoring {
  const ai = analysis.engine === "ai";
  const audio = signals.audio;
  const fit: Scoring["platformFit"] = {};
  for (const p of platforms) fit[p.id] = platformFit(info, p);
  if (!fit[primary.id]) fit[primary.id] = platformFit(info, primary);

  const rated = (id: keyof Analysis["ratings"]) => analysis.ratings[id];
  const aiScore = (id: keyof Analysis["ratings"]) => clamp(rated(id).score * 10);
  const merge = (...lists: string[][]) => [...new Set(lists.flat().filter(Boolean))].slice(0, 6);

  const crits: Omit<Criterion, "headroom">[] = [];
  const push = (c: Omit<Criterion, "headroom" | "weight" | "label">) => crits.push({ ...c, weight: WEIGHTS[c.id], label: LABELS[c.id] });

  // ── qualidade audiovisual (100% medida) ──
  {
    const short = Math.min(info.width, info.height);
    const parts: [number, number][] = [];
    const m: string[] = [], s: string[] = [], w: string[] = [], imp: string[] = [];
    const rs = resolutionScore(short);
    parts.push([rs, 0.35]);
    m.push(`Resolução ${info.width}×${info.height} (${info.vcodec}${info.fps ? `, ${info.fps.toFixed(0)} fps` : ""})`);
    (rs >= 80 ? s : w).push(rs >= 80 ? `Resolução ${short}p adequada` : `Resolução baixa (${short}p)`);
    if (rs < 80) imp.push("Exporte em pelo menos 1080×1920 a partir da fonte original, sem reduzir a qualidade.");
    parts.push([info.fps >= 30 ? 100 : info.fps >= 24 ? 85 : 50, 0.1]);
    const ls = loudnessScore(audio?.integratedLufs ?? null);
    if (info.hasAudio && ls !== null) {
      parts.push([ls, 0.3]);
      m.push(`Loudness integrado ${audio!.integratedLufs!.toFixed(1)} LUFS (alvo −18 a −11)`);
      if (ls >= 85) s.push("Volume dentro do padrão das plataformas");
      else {
        w.push(audio!.integratedLufs! < -18 ? "Áudio baixo para o padrão das plataformas" : "Áudio alto demais (risco de distorção)");
        imp.push(audio!.integratedLufs! < -18 ? "Normalize o áudio para cerca de −14 LUFS." : "Reduza o ganho: o áudio está acima de −11 LUFS.");
      }
      const tp = audio!.truePeakDb;
      if (tp !== null) {
        parts.push([tp <= -1 ? 100 : tp <= 0 ? 70 : 40, 0.1]);
        m.push(`Pico real ${tp.toFixed(1)} dBFS`);
        if (tp > 0) { w.push("Picos acima de 0 dBFS (clipping)"); imp.push("Aplique limitador de pico em −1 dBFS."); }
      }
    } else {
      parts.push([40, 0.4]);
      m.push("Sem faixa de áudio");
      w.push("Vídeo sem áudio: perde música/narração e reduz o engajamento");
      imp.push("Adicione narração, música ou som ambiente.");
    }
    const bpp = info.bitrate / Math.max(1, info.width * info.height * Math.max(1, info.fps));
    parts.push([bpp >= 0.05 ? 100 : bpp >= 0.03 ? 80 : bpp >= 0.015 ? 55 : 35, 0.15]);
    m.push(`Taxa de bits ${(info.bitrate / 1e6).toFixed(1)} Mbps`);
    if (bpp < 0.015) { w.push("Taxa de bits baixa: risco de blocos/artefatos"); imp.push("Reexporte com taxa de bits maior (≥ 8 Mbps em 1080p)."); }
    push({ id: "avQuality", score: Math.round(avg(parts)), source: "measured", confidence: "alta", measures: m, strengths: s, weaknesses: w, improvements: imp });
  }

  // ── adequação à plataforma (100% medida) ──
  {
    const f = fit[primary.id];
    const bad = f.checks.filter((c) => c.status !== "ok");
    push({
      id: "platformFit", score: f.score, source: "measured", confidence: "alta",
      measures: f.checks.map((c) => `${c.label}: ${c.detail}`),
      strengths: f.checks.filter((c) => c.status === "ok").map((c) => `${c.label} OK para ${primary.short}`),
      weaknesses: bad.map((c) => `${c.label}: ${c.detail}`),
      improvements: bad.map((c) => `Ajuste ${c.label.toLowerCase()} para ${primary.short}: ${c.detail}`),
    });
  }

  // ── ritmo (medido + IA) ──
  const shotS = shotLengthScore(signals.avgShotLength, info.duration);
  const silS = silenceScore(audio?.silenceRatio ?? 0);
  const pacingMeasured = clamp(shotS * 0.75 + silS * 0.25);
  {
    const m = [`${signals.shotCount} plano(s); duração média ${signals.avgShotLength.toFixed(1)} s; ${signals.cutsPerMinute.toFixed(1)} cortes/min`];
    if (audio) m.push(`Silêncio: ${(audio.silenceRatio * 100).toFixed(0)}% do vídeo`);
    const s: string[] = [], w: string[] = [], imp: string[] = [];
    if (shotS >= 85) s.push("Troca de planos em ritmo saudável para vídeo curto");
    if (signals.avgShotLength > 7 && info.duration > 15) { w.push("Planos longos: pouca variação visual"); imp.push("Adicione cortes, zooms ou b-roll a cada 2–4 s para renovar a atenção."); }
    if (signals.avgShotLength < 1) { w.push("Cortes muito rápidos podem cansar"); imp.push("Dê ao espectador pelo menos ~1 s para ler cada plano."); }
    if (audio && audio.silenceRatio > 0.25) { w.push(`${(audio.silenceRatio * 100).toFixed(0)}% de silêncio`); imp.push("Corte as pausas longas e os silêncios no início/fim."); }
    const score = ai ? pacingMeasured * 0.6 + aiScore("pacing") * 0.4 : pacingMeasured;
    push({ id: "pacing", score: Math.round(score), source: ai ? "blend" : "measured", confidence: ai ? "alta" : "média", measures: m, strengths: merge(s, ai ? rated("pacing").strengths : []), weaknesses: merge(w, ai ? rated("pacing").weaknesses : []), improvements: merge(imp, ai ? rated("pacing").improvements : []) });
  }

  // ── clareza (medida + IA) ──
  {
    const parts: [number, number][] = [];
    const m: string[] = [], s: string[] = [], w: string[] = [], imp: string[] = [];
    const ls = loudnessScore(audio?.integratedLufs ?? null);
    if (info.hasAudio && audio) {
      if (ls !== null) { parts.push([ls, 0.35]); m.push(`Loudness ${audio.integratedLufs!.toFixed(1)} LUFS`); }
      parts.push([silS, 0.3]);
      const lra = audio.loudnessRange;
      if (lra !== null) {
        parts.push([lra <= 10 ? 100 : clamp(100 - (lra - 10) * 6, 40, 100), 0.15]);
        m.push(`Variação de volume ${lra.toFixed(1)} LU`);
        if (lra > 14) { w.push("Volume muito irregular (partes baixas e altas)"); imp.push("Aplique compressão/normalização para estabilizar o volume."); }
      }
      if (transcript?.status === "ok" && transcript.wordsPerMinute > 0) {
        const wpm = transcript.wordsPerMinute;
        parts.push([wpm >= 110 && wpm <= 190 ? 100 : wpm < 110 ? clamp(60 + (wpm - 60), 40, 100) : clamp(100 - (wpm - 190) * 1.2, 40, 100), 0.2]);
        m.push(`Fala a ${wpm.toFixed(0)} palavras/min`);
        if (wpm > 200) { w.push("Fala muito rápida"); imp.push("Reduza a velocidade da fala ou corte trechos para melhorar a compreensão."); }
        else if (wpm >= 110) s.push("Velocidade de fala confortável");
      }
      if (transcript?.status === "no_speech") m.push("Sem fala detectada (conteúdo visual/musical)");
    } else {
      parts.push([50, 1]);
      m.push("Sem áudio: clareza depende de texto na tela");
    }
    const measured = avg(parts);
    if (silS >= 85 && ls !== null && ls >= 85) s.push("Áudio limpo e com pouco silêncio");
    const score = ai ? measured * 0.5 + aiScore("clarity") * 0.5 : measured;
    push({ id: "clarity", score: Math.round(score), source: ai ? "blend" : "measured", confidence: ai ? "alta" : "média", measures: m, strengths: merge(s, ai ? rated("clarity").strengths : []), weaknesses: merge(w, ai ? rated("clarity").weaknesses : []), improvements: merge(imp, ai ? rated("clarity").improvements : []) });
  }

  // ── gancho (IA + medido) ──
  {
    const hs = primary.hookSeconds;
    const lead = audio?.silence.find((x) => x.start < 0.3);
    const leadSilence = lead ? lead.end - lead.start : 0;
    let measured = 50;
    const m: string[] = [], s: string[] = [], w: string[] = [], imp: string[] = [];
    if (info.hasAudio) {
      if (leadSilence >= 1) { measured -= 15; w.push(`${leadSilence.toFixed(1)} s de silêncio no início`); imp.push("Comece o áudio/fala no primeiro quadro; corte o silêncio inicial."); m.push(`Silêncio inicial de ${leadSilence.toFixed(1)} s`); }
      else { measured += 20; s.push("Áudio começa imediatamente"); m.push("Áudio começa nos primeiros instantes"); }
    }
    if (transcript?.firstSpeechAt != null) {
      const fs = transcript.firstSpeechAt;
      m.push(`Primeira fala em ${fs.toFixed(1)} s`);
      if (fs <= 1.5) { measured += 15; s.push("Fala logo no início"); }
      else if (fs > hs) { measured -= 10; w.push(`Fala começa só em ${fs.toFixed(1)} s`); imp.push(`Traga a promessa principal para antes dos ${hs} s iniciais.`); }
    }
    const fc = signals.firstCutAt;
    if (fc !== null && fc <= 4) { measured += 15; m.push(`Primeira mudança de cena em ${fc.toFixed(1)} s`); }
    else if (info.duration > 8) m.push(fc === null ? "Sem cortes de cena detectados" : `Primeira mudança de cena em ${fc.toFixed(1)} s`);
    measured = clamp(measured);
    const score = ai ? measured * 0.3 + aiScore("hook") * 0.7 : measured;
    push({ id: "hook", score: Math.round(score), source: ai ? "blend" : "estimated", confidence: ai ? "alta" : "baixa", measures: m, strengths: merge(s, ai ? rated("hook").strengths : []), weaknesses: merge(w, ai ? rated("hook").weaknesses : []), improvements: merge(imp, ai ? rated("hook").improvements : []) });
  }

  // ── retenção (IA + medida) ──
  {
    const dur = fit[primary.id].checks.find((c) => c.id === "duration")?.points ?? 70;
    const measured = clamp(dur * 0.4 + pacingMeasured * 0.3 + silS * 0.3);
    const m = [`Duração vs. faixa ideal de ${primary.short}: ${dur}/100`, `Ritmo medido: ${Math.round(pacingMeasured)}/100`];
    const imp: string[] = [], w: string[] = [], s: string[] = [];
    if (dur < 70) { w.push("Duração fora da faixa ideal"); imp.push(`Ajuste a duração para ${fmt(primary.idealDuration[0])}–${fmt(primary.idealDuration[1])}.`); }
    if (dur >= 90) s.push("Duração na faixa ideal da plataforma");
    const score = ai ? measured * 0.4 + aiScore("retention") * 0.6 : measured;
    push({ id: "retention", score: Math.round(score), source: ai ? "blend" : "estimated", confidence: ai ? "média" : "baixa", measures: m, strengths: merge(s, ai ? rated("retention").strengths : []), weaknesses: merge(w, ai ? rated("retention").weaknesses : []), improvements: merge(imp, ai ? rated("retention").improvements : []) });
  }

  // ── interesse e compartilhamento (somente IA; sem IA = neutro, declarado) ──
  for (const id of ["interest", "shareability"] as const) {
    if (ai) {
      const r = rated(id);
      push({ id, score: Math.round(aiScore(id)), source: "ai", confidence: "média", measures: ["Avaliação qualitativa da IA sobre quadros, fala e contexto"], strengths: r.strengths, weaknesses: r.weaknesses, improvements: r.improvements });
    } else {
      push({ id, score: 50, source: "estimated", confidence: "baixa", measures: ["Sem IA configurada: valor neutro (50). Configure ANTHROPIC_API_KEY para avaliar este critério."], strengths: [], weaknesses: ["Não avaliado sem IA"], improvements: ["Configure a IA multimodal e reanalise o vídeo."] });
    }
  }

  const order: CriterionId[] = ["hook", "retention", "clarity", "pacing", "interest", "platformFit", "shareability", "avQuality"];
  const sorted = order.map((id) => crits.find((c) => c.id === id)!);
  const criteria: Criterion[] = sorted.map((c) => ({ ...c, score: clamp(Math.round(c.score)), headroom: Math.round(((100 - clamp(c.score)) * c.weight) / 100 * 10) / 10 }));
  const total = Math.round(criteria.reduce((a, c) => a + (c.score * c.weight) / 100, 0));
  const topImprovements = [...criteria]
    .filter((c) => c.headroom >= 1 && c.improvements.length)
    .sort((a, b) => b.headroom - a.headroom)
    .slice(0, 4)
    .map((c) => ({ criterion: c.label, gain: c.headroom, tip: c.improvements[0] }));

  return { total, band: analysis.engine === "ai" ? band(total) : `${band(total)} · parcial (sem IA)`, engine: analysis.engine, criteria, topImprovements, platformFit: fit, disclaimer: DISCLAIMER, method: METHOD };
}
