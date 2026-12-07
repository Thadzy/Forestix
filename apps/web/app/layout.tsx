import type { Metadata } from "next";
import localFont from "next/font/local";
import "maplibre-gl/dist/maplibre-gl.css";
import "./globals.css";

const latin = localFont({
  src: [
    { path: "../../../node_modules/@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-latin-400-normal.woff2", weight: "400" },
    { path: "../../../node_modules/@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-latin-500-normal.woff2", weight: "500" },
    { path: "../../../node_modules/@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-latin-600-normal.woff2", weight: "600" },
  ], variable: "--plex-latin", display: "swap", adjustFontFallback: false,
});
const thai = localFont({
  src: [
    { path: "../../../node_modules/@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-thai-400-normal.woff2", weight: "400" },
    { path: "../../../node_modules/@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-thai-500-normal.woff2", weight: "500" },
    { path: "../../../node_modules/@fontsource/ibm-plex-sans-thai/files/ibm-plex-sans-thai-thai-600-normal.woff2", weight: "600" },
  ], variable: "--plex-thai", display: "swap", adjustFontFallback: false,
});
const mono = localFont({
  src: [
    { path: "../../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2", weight: "400" },
    { path: "../../../node_modules/@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-500-normal.woff2", weight: "500" },
  ], variable: "--plex-mono", display: "swap", adjustFontFallback: false,
});

export const metadata: Metadata = {
  title: { default: "WoodSense", template: "%s | WoodSense" },
  description: "ตรวจสอบแหล่งที่มาข้าวโพดเลี้ยงสัตว์ ด้วยหลักฐานเชิงพื้นที่",
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="th" className={`${latin.variable} ${thai.variable} ${mono.variable}`}><body>{children}</body></html>;
}
