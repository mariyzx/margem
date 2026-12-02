import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Margem",
    short_name: "Margem",
    description: "Um caderno que te faz lembrar, não só reler.",
    start_url: "/revisar",
    display: "standalone",
    background_color: "#ebe6db",
    theme_color: "#2747d9",
    lang: "pt-BR",
    icons: [
      {
        src: "/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
      },
    ],
  };
}
