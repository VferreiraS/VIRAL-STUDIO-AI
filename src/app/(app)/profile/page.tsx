import { getUser } from "@/server/auth";
import { aiConfigured, config, transcriptionConfigured } from "@/server/config";
import { getPlatformRules } from "@/server/platforms";
import { run } from "@/server/media/run";
import { InstallGuide } from "@/components/install-guide";
import { SettingsForm } from "@/components/settings-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Perfil" };

export default async function SettingsPage() {
  const user = (await getUser())!;
  const v = await run(config.ffmpeg, ["-version"], { timeoutMs: 5000 }).catch(() => null);
  return (
    <div className="space-y-6 animate-rise">
      <header><p className="eyebrow">Conta</p><h1 className="mt-1 text-[28px] font-semibold tracking-tight sm:text-3xl">Perfil</h1></header>
      <InstallGuide />
      <SettingsForm
        user={{ name: user.name, email: user.email, settings: user.settings }}
        system={{
          ffmpeg: v?.code === 0 ? v.stdout.split("\n")[0] : null,
          ai: { configured: aiConfigured(), model: aiConfigured() ? config.anthropic.model : null },
          transcription: { configured: transcriptionConfigured(), model: transcriptionConfigured() ? config.transcribe.model : null, host: new URL(config.transcribe.baseURL).host },
          rulesReviewed: getPlatformRules().lastReviewed,
          maxUploadMb: Math.round(config.maxUploadBytes / 1048576),
          maxDurationMin: Math.round(config.maxDurationSec / 60),
        }}
      />
    </div>
  );
}
