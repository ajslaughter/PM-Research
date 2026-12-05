import type { MetadataRoute } from "next";

/** Install metadata for "Add to Home Screen" (Android; iOS reads appleWebApp in layout.tsx). */
export default function manifest(): MetadataRoute.Manifest {
    return {
        name: "PM Research",
        short_name: "PM Research",
        description: "Thematic watchlists, live market data and research with PM Scores.",
        start_url: "/",
        display: "standalone",
        background_color: "#0E1216",
        theme_color: "#0E1216",
        icons: [
            { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
            { src: "/icon-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
    };
}
