import { authed, HttpError, json } from "@/server/http";
import { getRow } from "@/server/projects";
import { cancelProject } from "@/server/queue";
import { isSafeId } from "@/server/storage";

export const POST = authed<{ id: string }>(async (_req, { user, params }) => {
  if (!isSafeId(params.id) || !getRow(user.id, params.id)) throw new HttpError(404, "Projeto não encontrado");
  return json({ cancelled: cancelProject(params.id) });
});
