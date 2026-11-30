import { spawn } from "node:child_process";

export class Cancelled extends Error {
  constructor() {
    super("Processamento cancelado");
  }
}

export type RunResult = { code: number; stdout: string; stderr: string };

/**
 * Executa um binário SEM shell (argumentos nunca são interpretados) com suporte a cancelamento,
 * timeout e leitura linha a linha do stderr (progresso do ffmpeg).
 */
export function run(
  cmd: string,
  args: string[],
  opts: { signal?: AbortSignal; timeoutMs?: number; onStderrLine?: (l: string) => void; onStdoutLine?: (l: string) => void; maxBuffer?: number } = {},
): Promise<RunResult> {
  return new Promise((resolve, reject) => {
    if (opts.signal?.aborted) return reject(new Cancelled());
    const child = spawn(cmd, args, { stdio: ["ignore", "pipe", "pipe"] });
    const max = opts.maxBuffer ?? 8 * 1024 * 1024;
    let stdout = "";
    let stderr = "";
    let outTail = "";
    let errTail = "";
    let timedOut = false;

    const feed = (chunk: string, tail: string, cb?: (l: string) => void) => {
      if (!cb) return "";
      const lines = (tail + chunk).split(/\r|\n/);
      const rest = lines.pop() ?? "";
      for (const l of lines) if (l) cb(l);
      return rest;
    };
    child.stdout.setEncoding("utf8").on("data", (d: string) => {
      if (stdout.length < max) stdout += d;
      outTail = feed(d, outTail, opts.onStdoutLine);
    });
    child.stderr.setEncoding("utf8").on("data", (d: string) => {
      if (stderr.length < max) stderr += d;
      else stderr = stderr.slice(-max / 2) + d; // mantém a cauda (resumos aparecem no fim)
      errTail = feed(d, errTail, opts.onStderrLine);
    });

    const kill = () => child.kill("SIGKILL");
    const onAbort = () => kill();
    opts.signal?.addEventListener("abort", onAbort, { once: true });
    const timer = opts.timeoutMs
      ? setTimeout(() => {
          timedOut = true;
          kill();
        }, opts.timeoutMs)
      : null;

    child.on("error", (e) => {
      if (timer) clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      reject(new Error(`Falha ao executar ${cmd}: ${e.message}`));
    });
    child.on("close", (code) => {
      if (timer) clearTimeout(timer);
      opts.signal?.removeEventListener("abort", onAbort);
      if (opts.signal?.aborted) return reject(new Cancelled());
      if (timedOut) return reject(new Error(`${cmd} excedeu o tempo limite`));
      resolve({ code: code ?? -1, stdout, stderr });
    });
  });
}
