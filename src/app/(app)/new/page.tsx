import { getUser } from "@/server/auth";
import { UploadPanel } from "@/components/upload-panel";

export const metadata = { title: "Novo projeto" };

export default async function NewProject() {
  const user = (await getUser())!;
  return (
    <div className="animate-rise space-y-6">
      <header>
        <p className="eyebrow">Novo projeto</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight sm:text-3xl">Envie seu vídeo</h1>
        <p className="mt-1.5 max-w-xl text-sm text-fg-dim">O arquivo é enviado em partes, direto do seu dispositivo, e fica privado na sua conta. O original nunca é alterado.</p>
      </header>
      <UploadPanel defaultPlatform={user.settings.defaultPlatform} />
    </div>
  );
}
