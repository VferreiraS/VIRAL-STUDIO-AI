import { getUser } from "@/server/auth";
import { integrationsStatus } from "@/server/integrations";
import { InstallGuide } from "@/components/install-guide";
import { SettingsForm } from "@/components/settings-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Perfil" };

export default async function ProfilePage() {
  const user = (await getUser())!;
  const system = await integrationsStatus();
  return (
    <div className="space-y-5 animate-rise">
      <header><p className="eyebrow">Conta</p><h1 className="mt-1 text-[28px] font-semibold tracking-tight sm:text-3xl">Perfil</h1></header>
      <InstallGuide />
      <SettingsForm user={{ name: user.name, email: user.email, settings: user.settings }} system={system} />
    </div>
  );
}
