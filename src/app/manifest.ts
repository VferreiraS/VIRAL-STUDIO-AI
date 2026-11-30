import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Viral Studio AI",
    short_name: "Viral Studio",
    description: "Análise e otimização de vídeos para redes sociais",
    id: "/",
    scope: "/",
    lang: "pt-BR",
    start_url: "/?source=pwa",
    categories: ["productivity", "multimedia"],
    display: "standalone",
    background_color: "#09080d",
    theme_color: "#09080d",
    orientation: "any",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Novo vídeo", short_name: "Novo", url: "/new", icons: [{ src: "/icon-192.png", sizes: "192x192" }] }, { name: "Projetos", url: "/projects", icons: [{ src: "/icon-192.png", sizes: "192x192" }] }],
  };
}
