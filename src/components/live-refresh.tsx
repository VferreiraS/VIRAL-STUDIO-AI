"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Mantém a tela fiel ao servidor: atualiza por intervalo enquanto há projetos em andamento e
 * IMEDIATAMENTE ao voltar do segundo plano (Safari iOS suspende timers com a tela bloqueada).
 */
export function LiveRefresh({ active, every = 2500 }: { active: boolean; every?: number }) {
  const router = useRouter();
  useEffect(() => {
    const go = () => { if (!document.hidden) router.refresh(); };
    const onVis = () => go();
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pageshow", go);
    window.addEventListener("online", go);
    const t = active ? setInterval(go, every) : undefined;
    return () => { document.removeEventListener("visibilitychange", onVis); window.removeEventListener("pageshow", go); window.removeEventListener("online", go); if (t) clearInterval(t); };
  }, [active, every, router]);
  return null;
}
