"use client";
import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { copyText, cn } from "@/lib/format";
import { useToast } from "./toast";

export function CopyButton({ text, label, className, size = "icon", toastLabel }: { text: string | (() => string); label?: string; className?: string; size?: "icon" | "sm"; toastLabel?: string }) {
  const [done, setDone] = useState(false);
  const { toast } = useToast();
  async function go(e: React.MouseEvent) {
    e.stopPropagation();
    const value = typeof text === "function" ? text() : text;
    if (!value.trim()) return toast("Nada para copiar", "info");
    const ok = await copyText(value);
    if (ok) {
      setDone(true);
      toast(toastLabel ? `${toastLabel} copiado` : "Copiado para a área de transferência");
      setTimeout(() => setDone(false), 1600);
    } else toast("Não foi possível copiar. Selecione o texto manualmente.", "err");
  }
  const Icon = done ? Check : Copy;
  return (
    <button
      type="button"
      onClick={go}
      aria-label={label ?? "Copiar"}
      title={label ?? "Copiar"}
      className={cn("btn btn-quiet shrink-0", size === "icon" ? "btn-icon min-h-[40px] min-w-[40px]" : "btn-sm", done && "!text-ok", className)}
    >
      <Icon className="h-4 w-4" />
      {size === "sm" && <span>{done ? "Copiado" : label ?? "Copiar"}</span>}
    </button>
  );
}
