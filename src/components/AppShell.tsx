"use client";

import { Activity, CalendarCog, CheckCircle2, CloudOff, Flame, LogOut, Monitor, Moon, Sun, UtensilsCrossed } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";
import { BrandMark } from "@/components/BrandMark";
import { useApp } from "@/components/app/AppProvider";
import { formatDateKey } from "@/lib/dateTime";
import type { ThemePreference } from "@/lib/preferences";

const NAV_ITEMS = [
  { href: "/today", label: "今日执行", shortLabel: "Today", icon: Flame },
  { href: "/foods", label: "食物库", shortLabel: "Foods", icon: UtensilsCrossed },
  { href: "/body", label: "体测与校准", shortLabel: "Body", icon: Activity },
  { href: "/tools", label: "排期与工具", shortLabel: "Tools", icon: CalendarCog },
] as const;

const THEME_CYCLE: ThemePreference[] = ["system", "light", "dark"];

function ThemeButton({
  theme,
  onToggle,
  compact = false,
}: {
  theme: ThemePreference;
  onToggle: () => void;
  compact?: boolean;
}) {
  const Icon = theme === "dark" ? Moon : theme === "light" ? Sun : Monitor;
  const label = theme === "dark" ? "深色" : theme === "light" ? "浅色" : "跟随系统";

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`切换主题，当前：${label}`}
      className={
        compact
          ? "inline-flex h-9 w-9 items-center justify-center rounded-xl border border-line bg-surface text-ink hover:bg-panel"
          : "flex w-full items-center justify-between rounded-xl border border-line bg-panel/60 px-3 py-2 text-xs font-medium text-ink hover:bg-panel"
      }
    >
      <span className="inline-flex items-center gap-2">
        <Icon size={15} />
        {!compact && <span>外观：{label}</span>}
      </span>
      {!compact && <span className="text-[11px] text-muted">切换</span>}
    </button>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const { isLocalMode, preferences, signOut, syncState, today, updatePreferences, user } = useApp();

  const activeItem = NAV_ITEMS.find((item) => pathname.startsWith(item.href)) ?? NAV_ITEMS[0];

  function cycleTheme() {
    const currentIndex = THEME_CYCLE.indexOf(preferences.theme);
    const nextTheme = THEME_CYCLE[(currentIndex + 1) % THEME_CYCLE.length];
    void updatePreferences({ ...preferences, theme: nextTheme });
  }

  const syncBadge =
    syncState === "local"
      ? { label: "本地离线预览", icon: CloudOff, tone: "text-muted" }
      : syncState === "error"
        ? { label: "同步异常", icon: CloudOff, tone: "text-guardrail" }
        : syncState === "loading"
          ? { label: "同步中…", icon: Activity, tone: "text-carbs" }
          : { label: "云端已同步", icon: CheckCircle2, tone: "text-fat" };

  return (
    <div className="min-h-dvh bg-ground text-ink lg:pl-[228px]">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-[228px] flex-col border-r border-line bg-surface px-4 py-6 lg:flex">
        <Link href="/today" className="flex items-center gap-2.5 px-2 pb-6">
          <BrandMark size={32} />
          <div className="min-w-0">
            <p className="text-sm font-bold tracking-tight text-ink">NutriTrain</p>
            <p className="text-[11px] text-muted">科学减脂执行舱</p>
          </div>
        </Link>

        <nav className="flex flex-col gap-1.5" aria-label="主导航">
          {NAV_ITEMS.map((item) => {
            const active = pathname.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-semibold transition-colors ${
                  active
                    ? "bg-ink text-surface"
                    : "text-muted hover:bg-panel hover:text-ink"
                }`}
              >
                <item.icon size={17} />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="mt-auto space-y-2.5 border-t border-line pt-4">
          <ThemeButton theme={preferences.theme} onToggle={cycleTheme} />

          <div className="rounded-xl border border-line bg-panel/50 px-3 py-2.5 text-xs">
            <div className={`flex items-center gap-1.5 font-medium ${syncBadge.tone}`}>
              <syncBadge.icon size={13} />
              <span>{syncBadge.label}</span>
            </div>
            <p className="mt-1 truncate text-[11px] text-muted">
              {isLocalMode ? "LocalStorage 模式" : user.email}
            </p>
          </div>

          {!isLocalMode && (
            <button
              type="button"
              onClick={() => void signOut()}
              className="flex w-full items-center gap-2 rounded-xl px-3 py-2 text-xs font-medium text-muted hover:bg-panel hover:text-ink"
            >
              <LogOut size={14} />
              <span>退出登录</span>
            </button>
          )}
        </div>
      </aside>

      <header className="sticky top-0 z-20 flex h-14 items-center justify-between border-b border-line bg-surface/90 px-4 backdrop-blur lg:hidden">
        <Link href="/today" className="flex items-center gap-2.5">
          <BrandMark size={26} />
          <span className="text-sm font-bold text-ink">{activeItem.label}</span>
        </Link>
        <div className="flex items-center gap-2">
          <span className={`text-[11px] font-medium ${syncBadge.tone}`}>{syncBadge.label}</span>
          <ThemeButton theme={preferences.theme} onToggle={cycleTheme} compact />
        </div>
      </header>

      <main className="mx-auto w-full max-w-[1280px] px-4 py-5 pb-24 lg:px-8 lg:py-7 lg:pb-10">
        <header className="mb-5 hidden items-end justify-between border-b border-line pb-4 lg:flex">
          <div>
            <p className="font-mono text-[11px] uppercase tracking-wider text-muted">{activeItem.shortLabel}</p>
            <h1 className="mt-0.5 text-2xl font-bold tracking-tight text-ink">{activeItem.label}</h1>
          </div>
          <span className="tabular-nums text-sm font-medium text-muted">
            {formatDateKey(today, "zh-CN", { year: "numeric", month: "long", day: "numeric", weekday: "long" })}
          </span>
        </header>
        {children}
      </main>

      <nav
        aria-label="底部导航"
        className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t border-line bg-surface/95 pb-[max(0.35rem,env(safe-area-inset-bottom))] pt-1 backdrop-blur lg:hidden"
      >
        {NAV_ITEMS.map((item) => {
          const active = pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? "page" : undefined}
              className={`flex min-h-12 flex-col items-center justify-center gap-1 rounded-xl mx-1.5 text-[11px] font-semibold transition-colors ${
                active ? "bg-panel text-ink" : "text-muted"
              }`}
            >
              <item.icon size={18} />
              <span>{item.shortLabel}</span>
            </Link>
          );
        })}
      </nav>
    </div>
  );
}
