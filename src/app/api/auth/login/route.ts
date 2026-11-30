import { z } from "zod";
import { open, readJson, HttpError, json } from "@/server/http";
import { clearRate, rateLimit, startSession, verifyLogin } from "@/server/auth";

const Body = z.object({ email: z.string().trim().toLowerCase().max(160), password: z.string().max(200) });

export const POST = open(async (req) => {
  const b = Body.parse(await readJson(req));
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  const key = `login:${ip}:${b.email}`;
  if (!rateLimit(key)) throw new HttpError(429, "Muitas tentativas de login. Aguarde alguns minutos.");
  const user = await verifyLogin(b.email, b.password);
  if (!user) throw new HttpError(401, "E-mail ou senha incorretos.");
  clearRate(key);
  await startSession(user.id);
  return json({ user: { id: user.id, name: user.name, email: user.email } });
});
