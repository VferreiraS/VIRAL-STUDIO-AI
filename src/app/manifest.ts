import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Viral Studio AI",
    short_name: "Viral Studio",
    description: "Análise e otimização de vídeos para redes sociais",
    start_url: "/",
    display: "standalone",
    background_color: "#09080d",
    theme_color: "#09080d",
    orientation: "portrait",
    icons: [
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
