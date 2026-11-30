import { open, json } from "@/server/http";
import { endSession } from "@/server/auth";

export const POST = open(async () => {
  await endSession();
  return json({ ok: true });
});
