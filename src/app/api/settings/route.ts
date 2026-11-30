import { z } from "zod";
import { authed, readJson, json } from "@/server/http";
import { updateSettings } from "@/server/auth";
import { PLATFORM_IDS } from "@/server/platforms";
import { db } from "@/server/db";

const Body = z.object({
  name: z.string().trim().min(2).max(80).optional(),
  defaultPlatform: z.enum(PLATFORM_IDS as [string, ...string[]]).optional(),
  contentLanguage: z.enum(["auto", "pt-BR", "en", "es"]).optional(),
  retentionDays: z.number().int().min(0).max(3650).optional(),
});

export const GET = authed(async (_req, { user }) => json({ user }));

export const PATCH = authed(async (req, { user }) => {
  const { name, ...rest } = Body.parse(await readJson(req));
  if (name) db().prepare("UPDATE users SET name=? WHERE id=?").run(name, user.id);
  const settings = Object.keys(rest).length ? updateSettings(user.id, rest) : user.settings;
  return json({ user: { ...user, name: name ?? user.name, settings } });
});
