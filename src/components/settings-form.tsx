"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { CheckCircle2, Download, ExternalLink, KeyRound, LogOut, ShieldAlert, Trash2, XCircle } from "lucide-react";
import { api, cn } from "@/lib/format";
import { PLATFORMS } from "@/lib/platforms-meta";
import { Dialog, Spinner } from "./ui/primitives";
import { useToast } from "./toast";

type Props = {
  user: { name: string; email: string; settings: { defaultPlatform: string; contentLanguage: string; retentionDays: number } };
  system: {
    ffmpeg: string | null; exiftool: string | null; ocr: { ok: boolean; detail: string };
    transcription: { mode: "local" | "api" | "none"; label: string; detail: string };
    llm: { configured: boolean; provider: "anthropic" | "openai" | null; model: string | null; host: string | null; vision: boolean };
    rulesReviewed: string; maxUploadMb: number; maxDurationMin: number;
  };
};

const CREDITS: [string, string, string, string][] = [
  ["FFmpeg", "FFmpeg/FFmpeg", "Cenas, áudio, quadros, limpeza e remux", "LGPL/GPL"],
  ["ExifTool", "exiftool/exiftool", "Leitura e verificação de EXIF/XMP/IPTC/QuickTime", "Perl/GPL"],
  ["faster-whisper", "SYSTRAN/faster-whisper", "Transcrição local (o áudio não sai do servidor)", "MIT"],
  ["Tesseract", "tesseract-ocr/tesseract", "OCR do texto na tela (via tesseract.js)", "Apache-2.0"],
  ["Ollama / llama.cpp / vLLM", "ollama/ollama", "IA local ou autohospedada via API compatível com OpenAI", "MIT/Apache-2.0"],
  ["Next.js", "vercel/next.js", "Interface e servidor", "MIT"],
];

const RETENTION = [[7, "7 dias"], [30, "30 dias"], [90, "90 dias"], [0, "Até eu excluir"]] as const;

export function SettingsForm({ user, system }: Props) {
  const router = useRouter();
  const { toast } = useToast();
  const [s, setS] = useState({ name: user.name, ...user.settings });
  const [saving, setSaving] = useState(false);
  const [danger, setDanger] = useState<null | "media" | "account">(null);
  const [pw, setPw] = useState("");
  const [busy, setBusy] = useState(false);

  async function save() {
    setSaving(true);
    try {
      await api("/api/settings", { method: "PATCH", json: { name: s.name, defaultPlatform: s.defaultPlatform, contentLanguage: s.contentLanguage, retentionDays: s.retentionDays } });
      toast("Configurações salvas");
      router.refresh();
    } catch (e) { toast((e as Error).message, "err"); }
    setSaving(false);
  }
  async function wipe() {
    if (!danger) return;
    setBusy(true);
    try {
      await api("/api/account", { method: "DELETE", json: { password: pw, scope: danger } });
      if (danger === "account") { window.location.href = "/login"; return; }
      toast("Todos os vídeos foram apagados definitivamente");
      setDanger(null); setPw(""); router.refresh();
    } catch (e) { toast((e as Error).message, "err"); }
    setBusy(false);
  }
  async function logout() { await api("/api/auth/logout", { method: "POST" }).catch(() => {}); window.location.href = "/login"; }

  const Row = ({ ok, label, detail }: { ok: boolean; label: string; detail: string }) => (
    <li className="flex items-start gap-3 py-3">
      {ok ? <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-ok" /> : <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-fg-mute" />}
      <div className="min-w-0"><div className="text-sm font-medium">{label}</div><div className="text-xs leading-relaxed text-fg-mute">{detail}</div></div>
    </li>
  );

  return (
    <div className="space-y-5">
      <section className="card card-pad space-y-4">
        <h2 className="text-base font-semibold">Perfil e preferências</h2>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label" htmlFor="sn">Nome</label><input id="sn" className="input" value={s.name} onChange={(e) => setS({ ...s, name: e.target.value })} /></div>
          <div><label className="label">E-mail</label><input className="input opacity-60" value={user.email} disabled /></div>
          <div>
            <label className="label" htmlFor="dp">Plataforma padrão</label>
            <select id="dp" className="input" value={s.defaultPlatform} onChange={(e) => setS({ ...s, defaultPlatform: e.target.value })}>{PLATFORMS.map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</select>
          </div>
          <div>
            <label className="label" htmlFor="cl">Idioma dos textos gerados</label>
            <select id="cl" className="input" value={s.contentLanguage} onChange={(e) => setS({ ...s, contentLanguage: e.target.value })}>
              <option value="auto">Automático (idioma do vídeo)</option><option value="pt-BR">Português (Brasil)</option><option value="en">English</option><option value="es">Español</option>
            </select>
          </div>
        </div>
        <button className="btn btn-primary" onClick={save} disabled={saving}>{saving && <Spinner />}Salvar alterações</button>
      </section>

      <section className="card card-pad space-y-4" id="privacidade">
        <div><h2 className="text-base font-semibold">Privacidade e retenção</h2><p className="mt-1 text-sm text-fg-dim">Seus vídeos são privados por padrão — só você acessa. Defina por quanto tempo os arquivos de vídeo ficam guardados; análises em texto permanecem até você excluí-las.</p></div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {RETENTION.map(([d, label]) => (
            <button key={d} aria-pressed={s.retentionDays === d} onClick={() => setS({ ...s, retentionDays: d })} className={cn("min-h-[48px] rounded-xl border px-3 text-sm transition", s.retentionDays === d ? "border-ember/50 bg-ember/10 text-fg" : "border-white/10 text-fg-dim hover:bg-white/[0.04]")}>{label}</button>
          ))}
        </div>
        <p className="text-xs text-fg-mute">Ao vencer o prazo, o original e a versão limpa são apagados automaticamente (a limpeza roda a cada hora). Salve para aplicar.</p>
        <div className="flex flex-wrap gap-2 border-t border-white/[0.06] pt-4">
          <a className="btn btn-ghost btn-sm" href="/api/account/export"><Download className="h-4 w-4" />Exportar meus dados (LGPD)</a>
          <button className="btn btn-danger btn-sm" onClick={() => setDanger("media")}><Trash2 className="h-4 w-4" />Apagar todos os vídeos</button>
          <button className="btn btn-danger btn-sm" onClick={() => setDanger("account")}><ShieldAlert className="h-4 w-4" />Excluir minha conta</button>
          <Link href="/privacidade" className="btn btn-quiet btn-sm">Política de Privacidade</Link>
        </div>
      </section>

      <section className="card card-pad" id="integracoes">
        <h2 className="flex items-center gap-2 text-base font-semibold"><KeyRound className="h-4 w-4 text-fg-mute" />Integrações do servidor</h2>
        <p className="mt-1 text-sm text-fg-dim">Configuradas por variáveis de ambiente no servidor — as chaves nunca chegam ao navegador.</p>
        <ul className="mt-2 divide-y divide-white/[0.06]">
          <Row ok={!!system.ffmpeg} label="FFmpeg / FFprobe" detail={system.ffmpeg ?? "Não encontrado. Instale o FFmpeg ou defina FFMPEG_PATH."} />
          <Row ok={!!system.exiftool} label="ExifTool (metadados)" detail={system.exiftool ? `Versão ${system.exiftool} · segunda verificação independente antes e depois da limpeza` : "Indisponível (requer Perl). A inspeção continua com FFprobe e leitura de atoms."} />
          <Row ok={system.llm.configured} label="IA multimodal" detail={system.llm.configured ? `${system.llm.provider === "anthropic" ? "Anthropic" : "Servidor compatível com OpenAI"} · ${system.llm.model}${system.llm.provider === "openai" ? ` · ${system.llm.host}${system.llm.vision ? "" : " · sem imagens"}` : ""}` : "Desativada. Defina ANTHROPIC_API_KEY ou OPENAI_COMPAT_BASE_URL + OPENAI_COMPAT_MODEL (Ollama, vLLM, Groq, OpenRouter, Gemini…)."} />
          <Row ok={system.transcription.mode !== "none"} label={`Transcrição de áudio — ${system.transcription.label}`} detail={system.transcription.detail} />
          <Row ok={system.ocr.ok} label="OCR do texto na tela" detail={system.ocr.detail} />
          <Row ok label="Regras das plataformas" detail={`Revisadas em ${system.rulesReviewed}. Edite src/config/platforms.json ou DATA_DIR/platform-rules.json para atualizar sem alterar o código.`} />
          <Row ok label="Limites" detail={`Até ${system.maxUploadMb} MB e ${system.maxDurationMin} min por vídeo.`} />
        </ul>
      </section>

      <section className="card card-pad" id="creditos">
        <h2 className="text-base font-semibold">Projetos open-source em uso</h2>
        <p className="mt-1 text-sm text-fg-dim">O Viral Studio AI é construído sobre projetos públicos do GitHub.</p>
        <ul className="mt-3 divide-y divide-white/[0.06]">
          {CREDITS.map(([name, repo, what, lic]) => (
            <li key={name}><a href={`https://github.com/${repo}`} target="_blank" rel="noopener noreferrer" className="flex min-h-[56px] items-center gap-3 py-2.5 active:opacity-70">
              <div className="min-w-0 flex-1"><div className="text-sm font-medium">{name} <span className="num ml-1 text-[11px] font-normal text-fg-mute">{repo}</span></div><div className="text-xs text-fg-mute">{what}</div></div>
              <span className="chip shrink-0 !text-[10.5px]">{lic}</span><ExternalLink className="h-4 w-4 shrink-0 text-fg-mute" />
            </a></li>
          ))}
        </ul>
      </section>

      <button className="btn btn-ghost w-full sm:w-auto" onClick={logout}><LogOut className="h-4 w-4" />Sair desta conta</button>

      <Dialog open={!!danger} onClose={() => !busy && setDanger(null)} title={danger === "account" ? "Excluir conta e todos os dados?" : "Apagar todos os vídeos?"}
        footer={<><button className="btn btn-ghost" onClick={() => setDanger(null)} disabled={busy}>Cancelar</button><button className="btn btn-danger" onClick={wipe} disabled={busy || pw.length < 1}>{busy && <Spinner />}Confirmar exclusão</button></>}>
        <p>{danger === "account" ? "Sua conta, todos os projetos, análises e arquivos serão apagados de forma definitiva e imediata." : "Originais e versões limpas de todos os projetos serão sobrescritos e removidos. Análises e textos são mantidos."} Esta ação não pode ser desfeita.</p>
        <label className="label mt-4" htmlFor="cpw">Confirme sua senha</label>
        <input id="cpw" type="password" className="input" autoComplete="current-password" value={pw} onChange={(e) => setPw(e.target.value)} />
      </Dialog>
    </div>
  );
}
