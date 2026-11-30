import { redirect } from "next/navigation";
import { getUser, registrationOpen } from "@/server/auth";
import { AuthForm } from "@/components/auth-form";

export const dynamic = "force-dynamic";
export const metadata = { title: "Entrar" };

export default async function LoginPage() {
  if (await getUser()) redirect("/");
  return <AuthForm allowRegistration={registrationOpen()} />;
}
