"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTransition } from "react";
import { setTheme } from "@/app/actions/users";
import { useT } from "./i18n";

export type NavItem = {
  href: string;
  label: string;
  icon: keyof typeof ICONS;
  /** The phone's bottom bar: "tab" for a tab (with an optional shorter label), "center" for the raised + button. Others are desktop-only. */
  bottom?: "tab" | "center";
  short?: string;
  /** Other pages that light this item in the bottom bar (e.g. the calendar under Matches). */
  also?: string[];
  /** A red dot: something there needs attention. */
  dot?: boolean;
};

const ICONS = {
  home: "M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z",
  plus: "M12 5v14M5 12h14",
  list: "M8 6h13M8 12h13M8 18h13M3 6h.01M3 12h.01M3 18h.01",
  users: "M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2M9 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M22 21v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75",
  versus: "M14.5 17.5 3 6V3h3l11.5 11.5M13 19l6-6M16 16l4 4M19 21l2-2M9.5 6.5 6 3H3v3l3.5 3.5M5 14l4 4M7 17l-3 3",
  shield: "M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10",
  calendar: "M8 2v4M16 2v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2",
  sun: "M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10M12 1v2M12 21v2M4.2 4.2l1.4 1.4M18.4 18.4l1.4 1.4M1 12h2M21 12h2M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4",
  moon: "M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8",
  sound: "M11 5 6 9H2v6h4l5 4zM15.5 8.5a5 5 0 0 1 0 7M19 5a10 10 0 0 1 0 14",
  mute: "M11 5 6 9H2v6h4l5 4zM22 9l-6 6M16 9l6 6",
  close: "M6 6l12 12M18 6 6 18",
  check: "M4 12.5l5 5L20 6.5",
  play: "M7 4l13 8-13 8z",
  pause: "M8 5v14M16 5v14",
  undo: "M9 14 4 9l5-5M4 9h10a6 6 0 0 1 0 12h-3",
  swap: "M8 3v18M8 3 4 7M8 3l4 4M16 21V3M16 21l-4-4M16 21l4-4",
  turn: "M20 11a8 8 0 1 0-2.3 6.3M20 4v7h-7",
  table: "M3 4h18v16H3zM3 12h18M12 7.5v1M12 15.5v1",
  share: "M12 15V3M12 3 8 7M12 3l4 4M5 12v8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-8",
  user: "M20 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8",
} as const;

export function Icon({ name, className = "h-5 w-5" }: { name: keyof typeof ICONS; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d={ICONS[name]} />
    </svg>
  );
}

function isActive(pathname: string, href: string) {
  if (href === "/") return pathname === "/";
  if (href === "/matches") return pathname === "/matches" || /^\/matches\/\d+/.test(pathname);
  return pathname.startsWith(href);
}

export function TopLinks({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  return (
    <nav className="hidden items-center gap-1 lg:flex">
      {items.map((item) => (
        <Link
          key={item.href}
          href={item.href}
          className={`relative whitespace-nowrap rounded-lg px-2 py-2 xl:px-2.5 text-sm font-semibold transition ${
            isActive(pathname, item.href) ? "bg-felt-soft text-felt" : "text-muted hover:bg-surface-2 hover:text-ink"
          }`}
        >
          {item.label}
          {item.dot && <span className="absolute right-0 top-1.5 h-2 w-2 rounded-full bg-danger" />}
        </Link>
      ))}
    </nav>
  );
}

/** The phone's bottom bar: up to four tabs, with New Match as a raised round button in the middle. */
export function BottomTabs({ items }: { items: NavItem[] }) {
  const pathname = usePathname();
  const tabs = items.filter((i) => i.bottom === "tab");
  const center = items.find((i) => i.bottom === "center");
  const half = Math.ceil(tabs.length / 2);

  const tab = (item: NavItem) => {
    const on = isActive(pathname, item.href) || !!item.also?.some((p) => pathname.startsWith(p));
    return (
      <Link
        key={item.href}
        href={item.href}
        aria-current={on ? "page" : undefined}
        className={`flex min-h-14 min-w-0 flex-1 flex-col items-center justify-center gap-0.5 px-0.5 py-1.5 text-center text-[11px] font-semibold leading-tight short:min-h-11 short:flex-row short:gap-1.5 ${
          on ? "text-felt" : "text-muted"
        }`}
      >
        <Icon name={item.icon} className="h-5 w-5 shrink-0" />
        <span className="truncate">{item.short ?? item.label}</span>
      </Link>
    );
  };

  return (
    <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-surface/95 px-[env(safe-area-inset-left)] pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
      <div className="mx-auto flex max-w-xl items-stretch justify-around">
        {tabs.slice(0, half).map(tab)}
        {center && (
          <div className="flex flex-1 items-start justify-center">
            <Link
              href={center.href}
              aria-label={center.label}
              title={center.label}
              className={`-mt-5 flex h-14 w-14 items-center justify-center rounded-full bg-felt text-on-felt shadow-lg ring-4 ring-bg transition hover:bg-felt-strong active:scale-95 short:-mt-3 short:h-11 short:w-11 ${
                isActive(pathname, center.href) ? "bg-felt-strong" : ""
              }`}
            >
              <Icon name="plus" className="h-7 w-7 short:h-6 short:w-6" />
            </Link>
          </div>
        )}
        {tabs.slice(half).map(tab)}
      </div>
    </nav>
  );
}

/** Light or dark, on this device. */
export function ThemeToggle({ theme }: { theme: "light" | "dark" }) {
  const t = useT();
  const [pending, start] = useTransition();
  const label = theme === "dark" ? t("Switch to light mode") : t("Switch to dark mode");
  return (
    <button
      type="button"
      disabled={pending}
      onClick={() => start(() => setTheme(theme === "dark" ? "light" : "dark"))}
      className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line text-muted hover:border-felt hover:text-felt"
      aria-label={label}
      title={label}
    >
      <Icon name={theme === "dark" ? "sun" : "moon"} className="h-4 w-4" />
    </button>
  );
}
