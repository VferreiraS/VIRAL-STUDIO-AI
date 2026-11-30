import { redirect } from "next/navigation";
import Link from "next/link";
import { getUser } from "@/server/auth";
import { BottomNav, Logo, Sidebar } from "@/components/nav";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getUser();
  if (!user) redirect("/login");
  return (
    <div className="min-h-dvh lg:pl-[240px]">
      <Sidebar name={user.name} email={user.email} />
      <header className="sticky top-0 z-30 flex items-center justify-between border-b border-white/[0.06] bg-ink-950/80 px-4 py-2.5 backdrop-blur-xl lg:hidden" style={{ paddingTop: "max(0.625rem, env(safe-area-inset-top))" }}>
        <Link href="/" className="flex min-h-[44px] items-center"><Logo /></Link>
        <Link href="/profile" aria-label="Perfil" className="grid h-9 w-9 place-items-center rounded-full border border-white/10 bg-ink-800 text-sm font-semibold">{user.name.slice(0, 1).toUpperCase()}</Link>
      </header>
      <main className="app-main px-4 pb-[calc(104px+env(safe-area-inset-bottom))] pt-4 sm:px-6 lg:px-10 lg:pb-16 lg:pt-8">
        <div className="mx-auto max-w-[1100px]">{children}</div>
      </main>
      <BottomNav />
    </div>
  );
}
