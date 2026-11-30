/**
 * Feedback tátil. Android: navigator.vibrate. iOS Safari não expõe a Vibration API, mas o iOS 18+
 * dispara um "tick" háptico ao alternar <input type="checkbox" switch>; usamos esse recurso (precisa de um gesto do usuário).
 * Em aparelhos/versões sem suporte, simplesmente não acontece nada.
 */
let label: HTMLLabelElement | null = null;
export function haptic(kind: "light" | "success" | "error" = "light") {
  if (typeof document === "undefined") return;
  try {
    if (typeof navigator.vibrate === "function") {
      navigator.vibrate(kind === "light" ? 8 : kind === "success" ? [12, 40, 12] : [30, 40, 30]);
      return;
    }
    if (!label) {
      label = document.createElement("label");
      label.setAttribute("aria-hidden", "true");
      label.style.cssText = "position:fixed;left:-9999px;top:0;width:1px;height:1px;opacity:0;pointer-events:none";
      const input = document.createElement("input");
      input.type = "checkbox";
      input.setAttribute("switch", "");
      label.appendChild(input);
      document.body.appendChild(label);
    }
    label.click();
    if (kind !== "light") setTimeout(() => label?.click(), 70);
  } catch { /* sem háptico */ }
}
