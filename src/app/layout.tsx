import type { Metadata, Viewport } from "next";
import { cookies } from "next/headers";
import { preferenceCookieNames, preferencesFromCookies, type PreferenceCookieName } from "@/lib/preferences";
import "./globals.css";

export const metadata: Metadata = {
  title: "NutriTrain · 科学减脂与代谢执行舱",
  description: "三模型 RMR、ACSM 净消耗、14天动态校准与自由生重配餐",
  icons: {
    icon: [{ url: "/icon.svg", type: "image/svg+xml" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f6f7f9" },
    { media: "(prefers-color-scheme: dark)", color: "#0b0f15" },
  ],
};

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const cookieStore = await cookies();
  const cookieValues = Object.fromEntries(
    Object.values(preferenceCookieNames).map((name) => [name, cookieStore.get(name)?.value]),
  ) as Partial<Record<PreferenceCookieName, string>>;
  const preferences = preferencesFromCookies(cookieValues);

  return (
    <html
      lang={preferences.locale}
      data-theme={preferences.theme}
      data-reduce-motion={preferences.reduceMotion == null ? "system" : String(preferences.reduceMotion)}
    >
      <body>{children}</body>
    </html>
  );
}
