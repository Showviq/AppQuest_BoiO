import type { Metadata, Viewport } from "next";
import { Bricolage_Grotesque, Hind_Siliguri, Tiro_Bangla } from "next/font/google";
import localFont from "next/font/local";
import { LangProvider } from "@/components/i18n";
import { ToastProvider } from "@/components/toast";
import "./globals.css";

const ui = Hind_Siliguri({
  variable: "--font-ui",
  subsets: ["bengali", "latin"],
  weight: ["400", "500", "600", "700"],
});

// Bangla digits only (০–৯): Hind Siliguri draws ১ as a small hook that reads like a comma, so the
// ten digits come from Noto Sans Bengali (OFL), the closest sans match. unicode-range keeps every
// letter in Hind Siliguri; the browser fetches this file only when a Bangla digit is on screen. The file holds
// just those ten, in every weight: fontTools.subset with --unicodes=U+09E6-09EF --layout-features='*'.
const digits = localFont({
  src: "../fonts/noto-sans-bengali-digits.woff2",
  variable: "--font-digits",
  weight: "100 900",
  display: "swap",
  preload: false,
  adjustFontFallback: false,
  declarations: [{ prop: "unicode-range", value: "U+09E6-09EF" }],
});

const book = Tiro_Bangla({
  variable: "--font-book",
  subsets: ["bengali", "latin"],
  weight: "400",
});

// Same family, so `italic` finds it. Apart because few pages use it: a page that does not never fetches it.
const bookItalic = Tiro_Bangla({
  variable: "--font-book-italic",
  subsets: ["bengali", "latin"],
  weight: "400",
  style: "italic",
  preload: false,
});

const display = Bricolage_Grotesque({
  variable: "--font-display-face",
  subsets: ["latin"],
  weight: ["600", "800"],
});

export const metadata: Metadata = {
  title: "Boi-O",
  description: "Track, rate and discover Bangla and English books.",
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f4f2ea" },
    { media: "(prefers-color-scheme: dark)", color: "#0e161d" },
  ],
};

// Applies the saved theme and accessibility prefs before paint to avoid a flash.
// Keys must match components/settings/a11y.ts.
const themeScript = `try{var d=document.documentElement.dataset,t=localStorage.getItem("boio-theme");if(t==="light"||t==="dark")d.theme=t;var a=JSON.parse(localStorage.getItem("boio-a11y")||"{}");if(a.font)d.font="dyslexic";if(a.contrast)d.contrast="high";if(a.text&&a.text!=="md")d.text=a.text;var q=matchMedia("(prefers-reduced-motion: reduce)"),m=function(){var v;try{v=JSON.parse(localStorage.getItem("boio-a11y")||"{}").motion}catch(e){}d.motion=v===true||v==="off"?"off":v==="on"||!q.matches?"full":"reduce"};m();q.addEventListener("change",m);var l=localStorage.getItem("boio-lang");if(l==="bn"||l==="en")document.documentElement.lang=l}catch(e){}`;

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body className={`${digits.variable} ${ui.variable} ${book.variable} ${bookItalic.variable} ${display.variable} antialiased`}>
        <LangProvider>
          <ToastProvider>{children}</ToastProvider>
        </LangProvider>
      </body>
    </html>
  );
}
