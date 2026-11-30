"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Atualiza os dados do servidor enquanto há projetos em processamento. */
export function LiveRefresh({ active, every = 2500 }: { active: boolean; every?: number }) {
  const router = useRouter();
  useEffect(() => {
    if (!active) return;
    const t = setInterval(() => { if (!document.hidden) router.refresh(); }, every);
    return () => clearInterval(t);
  }, [active, every, router]);
  return null;
}
