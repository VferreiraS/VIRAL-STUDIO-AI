"use client";
import { useEffect, useState } from "react";
import { CheckCircle2, PlusSquare, Share } from "lucide-react";

/** iOS não tem "instalar" automático: guia o usuário pelo Compartilhar → Adicionar à Tela de Início. */
export function InstallGuide() {
  const [state, setState] = useState<"unknown" | "installed" | "ios" | "other">("unknown");
  useEffect(() => {
    const standalone = (navigator as unknown as { standalone?: boolean }).standalone === true || window.matchMedia("(display-mode: standalone)").matches;
    const ios = /iPhone|iPad|iPod/.test(navigator.userAgent);
    setState(standalone ? "installed" : ios ? "ios" : "other");
  }, []);
  if (state === "unknown") return null;
  return (
    <section className="card card-pad" id="instalar">
      <h2 className="text-base font-semibold">App na Tela de Início</h2>
      {state === "installed" ? (
        <p className="mt-2 flex items-center gap-2 text-sm text-ok"><CheckCircle2 className="h-4 w-4" />Instalado — você está usando a versão em tela cheia.</p>
      ) : (
        <>
          <p className="mt-1 text-sm text-fg-dim">Instale para abrir em tela cheia, como um app, e voltar rápido aos seus projetos.</p>
          <ol className="mt-3 space-y-2.5 text-sm">
            <li className="flex items-center gap-3"><span className="num grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-xs">1</span>No Safari, toque em <Share className="mx-0.5 inline h-4 w-4 text-iris" /> <b>Compartilhar</b></li>
            <li className="flex items-center gap-3"><span className="num grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-xs">2</span><span>Escolha <PlusSquare className="mx-0.5 inline h-4 w-4 text-iris" /> <b>Adicionar à Tela de Início</b></span></li>
            <li className="flex items-center gap-3"><span className="num grid h-7 w-7 shrink-0 place-items-center rounded-lg border border-white/10 bg-white/[0.04] text-xs">3</span>Toque em <b>Adicionar</b> e abra pelo ícone</li>
          </ol>
          {state === "other" && <p className="mt-3 text-xs text-fg-mute">Dica: este passo a passo vale para o Safari no iPhone.</p>}
        </>
      )}
    </section>
  );
}
