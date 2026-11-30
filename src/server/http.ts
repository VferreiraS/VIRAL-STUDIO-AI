import { NextRequest, NextResponse } from "next/server";
import { ZodError } from "zod";
import { getUser, type User } from "./auth";

export class HttpError extends Error {
  constructor(public status: number, message: string, public code?: string) {
    super(message);
  }
}

export const json = (data: unknown, init?: ResponseInit) => NextResponse.json(data, init);

function sameOrigin(req: NextRequest) {
  const origin = req.headers.get("origin");
  if (!origin) return true; // chamadas não-navegador (curl) não carregam cookies de sessão de terceiros
  try {
    const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

type Ctx<P> = { params: Promise<P> };
type Handler<P> = (req: NextRequest, ctx: { user: User; params: P }) => Promise<Response> | Response;

/** Envolve um handler autenticado: valida origem (CSRF), sessão e converte erros em JSON. */
export function authed<P = Record<string, never>>(handler: Handler<P>) {
  return async (req: NextRequest, ctx: Ctx<P>) => {
    try {
      if (!["GET", "HEAD"].includes(req.method) && !sameOrigin(req)) throw new HttpError(403, "Origem não permitida");
      const user = await getUser();
      if (!user) throw new HttpError(401, "Faça login para continuar");
      return await handler(req, { user, params: await ctx.params });
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function open<P = Record<string, never>>(handler: (req: NextRequest, params: P) => Promise<Response> | Response) {
  return async (req: NextRequest, ctx: Ctx<P>) => {
    try {
      if (!["GET", "HEAD"].includes(req.method) && !sameOrigin(req)) throw new HttpError(403, "Origem não permitida");
      return await handler(req, await ctx.params);
    } catch (e) {
      return errorResponse(e);
    }
  };
}

export function errorResponse(e: unknown) {
  if (e instanceof HttpError) return json({ error: e.message, code: e.code }, { status: e.status });
  if (e instanceof ZodError) {
    return json({ error: e.issues[0]?.message || "Dados inválidos", code: "validation" }, { status: 400 });
  }
  console.error("[api]", e);
  return json({ error: "Erro interno. Tente novamente." }, { status: 500 });
}

export async function readJson(req: NextRequest, maxBytes = 64 * 1024): Promise<unknown> {
  const len = Number(req.headers.get("content-length") || 0);
  if (len > maxBytes) throw new HttpError(413, "Requisição grande demais");
  const text = await req.text();
  if (text.length > maxBytes) throw new HttpError(413, "Requisição grande demais");
  try {
    return text ? JSON.parse(text) : {};
  } catch {
    throw new HttpError(400, "JSON inválido");
  }
}
