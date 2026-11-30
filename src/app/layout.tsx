import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { GeistMono } from "geist/font/mono";
import "./globals.css";
import { ToastProvider } from "@/components/toast";
import { RegisterSW } from "@/components/register-sw";

export const metadata: Metadata = {
  title: { default: "Viral Studio AI", template: "%s · Viral Studio AI" },
  description: "Analise, otimize e prepare seus vídeos para Reels, TikTok e Shorts — com IA, FFmpeg e privacidade por padrão.",
  applicationName: "Viral Studio AI",
  appleWebApp: { capable: true, title: "Viral Studio", statusBarStyle: "black-translucent" },
  icons: { icon: "/icon.svg", apple: "/apple-icon.png" },
};
export const viewport: Viewport = { themeColor: "#09080d", width: "device-width", initialScale: 1, viewportFit: "cover", colorScheme: "dark" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR" className={`${GeistSans.variable} ${GeistMono.variable}`}>
      <body>
        <ToastProvider>{children}</ToastProvider>
        <RegisterSW />
      </body>
    </html>
  );
}
