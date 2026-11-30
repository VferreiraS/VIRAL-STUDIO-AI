import Link from "next/link";

export default function NotFound() {
  return (
    <div className="grid min-h-dvh place-items-center px-6 text-center">
      <div><p className="num text-6xl font-semibold sheen-text">404</p><h1 className="mt-3 text-xl font-semibold">Não encontramos esta página</h1><p className="mt-1 text-sm text-fg-dim">O projeto pode ter sido excluído ou pertencer a outra conta.</p><Link href="/" className="btn btn-primary mt-6">Voltar ao início</Link></div>
    </div>
  );
}
