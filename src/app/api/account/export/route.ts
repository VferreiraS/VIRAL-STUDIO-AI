import { authed } from "@/server/http";
import { db } from "@/server/db";

/** LGPD — portabilidade: exporta todos os dados textuais do usuário (sem os arquivos de vídeo). */
export const GET = authed(async (_req, { user }) => {
  const projects = db().prepare("SELECT id,name,version,status,platforms,options,original_name,size,sha256,media,metadata_report,clean_report,signals,transcript,analysis,scoring,content,warnings,created_at,processed_at FROM projects WHERE user_id=?").all(user.id) as Record<string, any>[];
  const parse = (s: string | null) => { try { return s ? JSON.parse(s) : null; } catch { return s; } };
  const out = {
    exportedAt: new Date().toISOString(),
    user: { id: user.id, name: user.name, email: user.email, settings: user.settings },
    projects: projects.map((p) => Object.fromEntries(Object.entries(p).map(([k, v]) => [k, typeof v === "string" && /^[[{]/.test(v) ? parse(v) : v]))),
  };
  return new Response(JSON.stringify(out, null, 2), { headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="viral-studio-meus-dados.json"' } });
});
