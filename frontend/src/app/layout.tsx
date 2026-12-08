
import type { Metadata } from "next";
import "./globals.css";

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
      <body className="min-h-full">
        {children}
      </body>
    </html>
  );
}
