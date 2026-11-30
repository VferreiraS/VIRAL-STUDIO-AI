import { z } from "zod";
import { open, readJson, HttpError, json } from "@/server/http";
import { createUser, rateLimit, startSession, validatePassword } from "@/server/auth";
import { config } from "@/server/config";
import { db } from "@/server/db";

const Body = z.object({ name: z.string().trim().min(2, "Informe seu nome").max(80), email: z.string().trim().toLowerCase().email("E-mail inválido").max(160), password: z.string(), consent: z.literal(true, { errorMap: () => ({ message: "É necessário aceitar a Política de Privacidade" }) }) });

export const POST = open(async (req) => {
  if (!config.allowRegistration) throw new HttpError(403, "Cadastros estão desativados neste servidor.");
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (!rateLimit(`reg:${ip}`, 10, 60 * 60_000)) throw new HttpError(429, "Muitas tentativas. Tente novamente mais tarde.");
  const b = Body.parse(await readJson(req));
  const pwErr = validatePassword(b.password);
  if (pwErr) throw new HttpError(400, pwErr);
  if (db().prepare("SELECT 1 FROM users WHERE email = ?").get(b.email)) throw new HttpError(409, "Este e-mail já está cadastrado.");
  const user = await createUser(b.email, b.name, b.password);
  await startSession(user.id);
  return json({ user: { id: user.id, name: user.name, email: user.email } }, { status: 201 });
});
