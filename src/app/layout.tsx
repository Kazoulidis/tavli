import type { Metadata, Viewport } from "next";
import Link from "next/link";
import { Geist, Geist_Mono } from "next/font/google";
import { adminToolsOn, canPlay, getLang, getTheme, getViewer, isAdmin } from "@/lib/auth";
import { translator } from "@/lib/i18n";
import { ROLE_NAME } from "@/lib/constants";
import { LangProvider } from "@/components/i18n";
import { logout } from "@/app/actions/auth";
import { countNeedingNames } from "@/lib/user-ops";
import { mayHaveQuestions } from "@/lib/questions";
import { ApprovalPopup } from "@/components/approvals";
import { UsernameNotice } from "@/components/username-notice";
import { BottomTabs, Icon, ThemeToggle, TopLinks, type NavItem } from "@/components/nav-links";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin", "latin-ext"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: { default: "Tavli Score", template: "%s · Tavli Score" },
  description: "Score tracking for Portes, Plakoto and Fevga.",
  appleWebApp: { capable: true, title: "Tavli", statusBarStyle: "default" },
};

/** The browser bar matches the page colour. */
export async function generateViewport(): Promise<Viewport> {
  const theme = await getTheme();
  return {
    width: "device-width",
    initialScale: 1,
    viewportFit: "cover",
    themeColor: theme === "dark" ? "#15120e" : "#f5f0e6",
  };
}

export default async function RootLayout({ children }: LayoutProps<"/">) {
  const viewer = await getViewer();
  const theme = await getTheme();
  const tools = await adminToolsOn(viewer);
  const lang = await getLang();
  const t = translator(lang);

  // Accounts from before 1.8 whose first and last name an admin still has to fill in.
  const toName = isAdmin(viewer) ? countNeedingNames() : 0;

  const items: NavItem[] = [
    { href: "/", label: t("Home"), icon: "home", bottom: "tab" },
    ...(canPlay(viewer) ? [{ href: "/matches/new", label: t("New Match"), icon: "plus", bottom: "center" } as NavItem] : []),
    { href: "/matches", label: t("Match History"), short: t("Matches"), icon: "list", bottom: "tab", also: ["/calendar"] },
    { href: "/players", label: t("Players"), icon: "users", bottom: "tab" },
    { href: "/opponents", label: t("Head-to-Head"), icon: "versus", bottom: "tab" },
    // On a phone the calendar opens from Match History, and the Admin Panel from the header.
    { href: "/calendar", label: t("Calendar"), icon: "calendar" },
    ...(isAdmin(viewer) ? [{ href: "/admin", label: t("Admin Panel"), icon: "shield", dot: toName > 0 } as NavItem] : []),
  ];

  return (
    <html lang={lang} data-theme={theme} className={`${geistSans.variable} ${geistMono.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <LangProvider lang={lang}>
        {viewer && (
          <header className="sticky top-0 z-30 border-b border-line bg-bg/95 pt-[env(safe-area-inset-top)] backdrop-blur">
            <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-3 px-[max(1rem,env(safe-area-inset-left))] short:h-11">
              <Link href="/" className="flex min-w-0 items-center gap-2 font-bold tracking-tight">
                <Logo />
                <span className="truncate">Tavli Score</span>
              </Link>
              <TopLinks items={items} />
              <div className="flex shrink-0 items-center gap-2 text-sm">
                <ThemeToggle theme={theme} />
                {isAdmin(viewer) && (
                  <Link
                    href="/admin"
                    className="relative flex h-9 w-9 items-center justify-center rounded-full border border-line text-muted hover:border-felt hover:text-felt lg:hidden"
                    aria-label={toName ? t("Admin Panel: some players need their names filled in") : t("Admin Panel")}
                    title={t("Admin Panel")}
                  >
                    <Icon name="shield" className="h-4 w-4" />
                    {toName > 0 && <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full border-2 border-bg bg-danger" />}
                  </Link>
                )}
                {tools && (
                  <Link
                    href="/admin"
                    className="rounded-full bg-wood-soft px-2.5 py-1 text-xs font-bold text-wood"
                    title={t("Admin tools are showing on match pages")}
                  >
                    {t("Admin tools on")}
                  </Link>
                )}
                {viewer.anonymous ? (
                  <Link href="/login" className="btn-secondary min-h-9 px-3 py-1.5">
                    {t("Sign in")}
                  </Link>
                ) : (
                  <>
                    <Link
                      href="/account"
                      className="flex h-9 w-9 items-center justify-center rounded-full border border-line hover:border-felt hover:text-felt lg:hidden"
                      aria-label={t("Your account")}
                    >
                      <Icon name="user" className="h-4 w-4" />
                    </Link>
                    <Link href="/account" className="hidden text-right leading-tight hover:text-felt lg:block">
                      <span className="block max-w-32 truncate font-semibold">{viewer.name}</span>
                      <span className="block text-xs text-muted">{t(ROLE_NAME[viewer.role])}</span>
                    </Link>
                    <form action={logout} className="hidden sm:block">
                      <button className="btn-secondary min-h-9 px-3 py-1.5">{t("Sign out")}</button>
                    </form>
                  </>
                )}
              </div>
            </div>
          </header>
        )}
        <main
          className={`mx-auto w-full max-w-6xl flex-1 px-[max(1rem,env(safe-area-inset-left))] py-5 short:py-3 ${
            viewer ? "pb-28 lg:pb-10" : ""
          }`}
        >
          {viewer?.usernameNotice && <UsernameNotice tag={viewer.usernameNotice} />}
          {children}
        </main>
        {viewer && <BottomTabs items={items} />}
        {mayHaveQuestions(viewer) && <ApprovalPopup />}
        </LangProvider>
      </body>
    </html>
  );
}

function Logo() {
  return (
    <svg viewBox="0 0 32 32" className="h-7 w-7 shrink-0" aria-hidden>
      <rect x="1" y="1" width="30" height="30" rx="7" className="fill-felt" />
      <path d="M5 6l3.5 9L12 6M13.5 6l3.5 9 3.5-9M22 6l3.5 9L29 6" className="fill-none stroke-wood-soft" strokeWidth="1.6" />
      <circle cx="11" cy="23" r="3" className="fill-white" />
      <circle cx="21" cy="23" r="3" className="fill-[#2a2118]" stroke="white" strokeWidth="1" />
    </svg>
  );
}
