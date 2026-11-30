import rules from "@/config/platforms.json";

export type PlatformMeta = { id: string; label: string; short: string; color: string; aspect: string };
export const PLATFORMS: PlatformMeta[] = Object.values(rules.platforms).map((p) => ({ id: p.id, label: p.label, short: p.short, color: p.color, aspect: p.aspect }));
export const platformMeta = (id: string) => PLATFORMS.find((p) => p.id === id);
export const EXTENSIONS = ["mp4", "m4v", "mov", "webm", "mkv", "avi", "mpg", "mpeg", "ts", "3gp", "flv", "wmv"];
