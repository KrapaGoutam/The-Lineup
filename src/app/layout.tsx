import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";

import { THEME_STORAGE_KEY } from "@/hooks/use-theme";

import "./globals.css";

// V2.0.16 Phase 3: Geist Sans and Geist Mono are self-hosted (SIL OFL 1.1,
// see ./fonts/OFL-LICENSE.txt) so no external font request is ever made.
// Variable files cover every weight the design system uses. `swap` shows the
// fallback stack immediately, and the fallback list is metric-compatible
// enough that the swap does not move the layout noticeably.
const geistSans = localFont({
  src: "./fonts/Geist-Variable.woff2",
  variable: "--font-geist-sans",
  weight: "100 900",
  display: "swap",
  fallback: ["Inter", "ui-sans-serif", "system-ui", "sans-serif"],
});

const geistMono = localFont({
  src: "./fonts/GeistMono-Variable.woff2",
  variable: "--font-geist-mono",
  weight: "100 900",
  display: "swap",
  fallback: ["SFMono-Regular", "Consolas", "monospace"],
});

export const metadata: Metadata = {
  title: "ServiceFlow Restaurant Operations",
  description:
    "Restaurant schedules, live table allocation, and time-based tip splitting.",
};

export const viewport: Viewport = {
  colorScheme: "light dark",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf9f6" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0b0d" },
  ],
};

// Runs before first paint so the page never flashes the wrong theme.
// Mirrors use-theme.ts's resolution exactly: an explicit stored choice
// wins, otherwise fall back to the OS preference. Keep this string in sync
// with that hook if the resolution logic ever changes.
const THEME_INIT_SCRIPT = `
(function () {
  try {
    var stored = localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});
    var resolved = stored === "light" || stored === "dark"
      ? stored
      : (window.matchMedia("(prefers-color-scheme: light)").matches ? "light" : "dark");
    document.documentElement.setAttribute("data-theme", resolved);
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`h-full antialiased ${geistSans.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full">{children}</body>
    </html>
  );
}
