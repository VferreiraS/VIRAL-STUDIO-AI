"use client";
import { CheckCircle2, Copyright, FileSearch, Fingerprint, MapPin, ShieldCheck, Smartphone, CalendarClock, Cpu, UserRound, Package, CircleAlert } from "lucide-react";
import type { Finding, ProjectDTO } from "@/lib/types";
import { fmtBytes } from "@/lib/format";

const CAT: Record<string, [string, typeof MapPin]> = {
  location: ["Localização", MapPin], device: ["Dispositivo / câmera", Smartphone], datetime: ["Datas e horários", CalendarClock], software: ["Software / codificador", Cpu],
  identity: ["Identidade / textos", UserRound], embedded: ["EXIF · XMP · IPTC · dados embutidos", Package], rights: ["Direitos autorais", Copyright], technical: ["Estrutura do arquivo", FileSearch], other: ["Outros", FileSearch],
};

export function MetadataSection({ p }: { p: ProjectDTO }) {
  const before = p.metadataBefore, rep = p.cleanReport;
  if (!before) return null;
  const removedSig = new Set((rep?.removed ?? []).map((f) => `${f.category}|${f.key}|${f.value}`));
  const status = (f: Finding) => (f.level === "rights" ? "Preservado" : f.level === "technical" ? "Estrutural" : rep ? (removedSig.has(`${f.category}|${f.key}|${f.value}`) ? "Removido" : "Mantido") : "Detectado");
  const groups = Object.entries(CAT).map(([k, [label, Icon]]) => ({ k, label, Icon, items: before.findings.filter((f) => f.category === k) })).filter((g) => g.items.length);
  const priv = before.findings.filter((f) => f.level === "private").length;

  return (
    <div className="card card-pad space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div><h3 className="flex items-center gap-2 text-base font-semibold"><Fingerprint className="h-4 w-4 text-fg-mute" />Limpeza de metadados</h3><p className="mt-1 text-xs text-fg-mute">Inspeção real e verificação independente: {before.tools?.length ? before.tools.join(" · ") : "FFprobe · leitura de atoms"} (EXIF, XMP, IPTC, QuickTime).</p></div>
        {rep && <span className={`chip ${rep.remaining.length ? "!border-warn/30 !text-warn" : "!border-ok/30 !bg-ok/10 !text-ok"}`}>{rep.remaining.length ? <CircleAlert className="h-3.5 w-3.5" /> : <ShieldCheck className="h-3.5 w-3.5" />}{rep.remaining.length ? "Verificação com pendências" : "Verificado"}</span>}
      </div>

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[["Privados detectados", priv, "text-fg"], ["Removidos", rep?.removed.length ?? 0, "text-ok"], ["Restantes após limpeza", rep?.remaining.length ?? "–", rep && rep.remaining.length ? "text-bad" : "text-ok"], ["Preservados (direitos)", rep?.preserved.length ?? 0, "text-iris"]].map(([k, v, c]) => (
          <div key={String(k)} className="rounded-xl border border-white/[0.07] bg-white/[0.02] p-3"><div className="eyebrow leading-tight">{k}</div><div className={`num mt-1.5 text-2xl font-semibold ${c}`}>{v}</div></div>
        ))}
      </div>

      <div className="flex flex-wrap gap-2 text-xs">
        {[["Localização", before.hasLocation], ["Dispositivo", before.hasDevice], ["Datas", before.hasDates], ["EXIF", before.formats.exif], ["XMP", before.formats.xmp], ["IPTC", before.formats.iptc]].map(([k, on]) => (
          <span key={String(k)} className={`chip ${on ? "!border-bad/30 !bg-bad/10 !text-bad" : ""}`}>{k}: {on ? "encontrado" : "não encontrado"}</span>
        ))}
      </div>

      {groups.length === 0 ? <p className="text-sm text-fg-dim">Nenhum metadado encontrado no arquivo.</p> : (
        <div className="space-y-4">
          {groups.map(({ k, label, Icon, items }) => (
            <div key={k}>
              <h4 className="eyebrow mb-1.5 flex items-center gap-1.5"><Icon className="h-3 w-3" />{label}</h4>
              <ul className="divide-y divide-white/[0.05] rounded-xl border border-white/[0.07] bg-white/[0.015]">
                {items.map((f, i) => {
                  const st = status(f);
                  return (
                    <li key={i} className="flex flex-col gap-0.5 px-3 py-2 sm:flex-row sm:items-center sm:gap-3">
                      <span className="num min-w-0 flex-1 truncate text-[12px] text-fg-dim" title={f.key}>{f.key}</span>
                      <span className="num min-w-0 flex-[1.4] break-all text-[12px]" title={f.value}>{f.value}</span>
                      <span className={`self-start rounded-full border px-2 py-0.5 text-[10.5px] font-medium sm:self-auto ${st === "Removido" ? "border-ok/30 bg-ok/10 text-ok" : st === "Preservado" ? "border-iris/30 bg-iris/10 text-iris" : st === "Mantido" ? "border-bad/30 bg-bad/10 text-bad" : "border-white/15 bg-white/5 text-fg-mute"}`}>{st}</span>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
        </div>
      )}

      {rep && (
        <div className="space-y-3 border-t border-white/[0.06] pt-4">
          <h4 className="eyebrow">Integridade audiovisual</h4>
          <ul className="grid gap-2 text-[13px] sm:grid-cols-2">
            {[
              [rep.method === "copy", rep.method === "copy" ? "Remux sem perdas (cópia dos fluxos, sem recodificar)" : `Recodificado: ${rep.reason ?? "formato incompatível"}`],
              [rep.integrity.sameDimensions, "Mesma resolução e orientação"],
              [rep.integrity.durationDelta < 0.25, `Duração preservada (Δ ${rep.integrity.durationDelta.toFixed(2)} s)`],
              [rep.integrity.videoPackets[0] === rep.integrity.videoPackets[1] || rep.method === "transcode", `Pacotes de vídeo: ${rep.integrity.videoPackets[0]} → ${rep.integrity.videoPackets[1]}`],
              [rep.integrity.audioPackets[0] === rep.integrity.audioPackets[1] || rep.method === "transcode", `Pacotes de áudio: ${rep.integrity.audioPackets[0]} → ${rep.integrity.audioPackets[1]}`],
              [rep.integrity.originalUntouched, "Original intacto (SHA-256 conferido)"],
            ].map(([ok, t], i) => <li key={i} className="flex items-start gap-2.5">{ok ? <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-ok" /> : <CircleAlert className="mt-0.5 h-4 w-4 shrink-0 text-warn" />}<span className="text-fg-dim">{t as string}</span></li>)}
          </ul>
          <p className="rounded-xl border border-iris/25 bg-iris/10 px-3.5 py-2.5 text-xs leading-relaxed text-fg-dim"><b className="text-fg">O que NÃO é removido:</b> avisos de copyright/licença, marcas d’água, créditos e qualquer informação de procedência. A ferramenta protege sua privacidade — não serve para contornar regras de plataformas ou direitos de terceiros.</p>
          <details className="text-xs text-fg-mute">
            <summary className="cursor-pointer select-none py-1 hover:text-fg">Detalhes técnicos</summary>
            <div className="num mt-2 space-y-1.5 break-all">
              <div>SHA-256 do original: {rep.integrity.originalSha256}</div>
              <div>Saída: {rep.outputFormat} · {fmtBytes(rep.outputSize)}</div>
              <code className="block rounded-lg bg-ink-850 p-2.5 text-[11px] leading-relaxed text-fg-dim">{rep.ffmpegArgs}</code>
            </div>
          </details>
        </div>
      )}
    </div>
  );
}
