
import type { Metadata } from "next";
import "./globals.css";

const themeBootstrapScript = `(() => {
  const media = window.matchMedia("(prefers-color-scheme: dark)");
  const applyTheme = () => {
    let savedTheme = null;
    try { savedTheme = localStorage.getItem("roadsight-theme"); } catch {}
    const useDark = savedTheme === "dark" || (savedTheme !== "light" && media.matches);
    document.documentElement.classList.toggle("dark", useDark);
    document.documentElement.style.colorScheme = useDark ? "dark" : "light";
  };
  applyTheme();
  media.addEventListener("change", applyTheme);
  window.addEventListener("storage", applyTheme);
  window.addEventListener("roadsight-theme-change", applyTheme);
})();`;

export const metadata: Metadata = {
  title: {
    default: "RoadSight AI | Intelligent Road Maintenance",
    template: "%s | RoadSight AI",
  },
  description:
    "AI-powered road damage detection, inspection history and intelligent maintenance prioritization.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html
      lang="en"
      className="h-full antialiased"
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeBootstrapScript }} />
      </head>
      <body className="min-h-full">
        {children}
      </body>
    </html>
  );
}
