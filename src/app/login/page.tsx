import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getT, getViewer } from "@/lib/auth";
import { publicReadEnabled } from "@/lib/session-token";
import { needsSetup } from "@/lib/setup";
import { signupsOpen } from "@/lib/accounts";
import { AuthShell } from "@/components/auth-shell";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (needsSetup()) redirect("/setup");
  const viewer = await getViewer();
  const { next } = await searchParams;
  // Only paths on this site: "//host" and "/\host" would leave it.
  const target = typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/";
  if (viewer && !viewer.anonymous) redirect(target);
  const t = await getT();

  return (
    <AuthShell
      below={
        <div className="mt-4 space-y-2 text-center text-sm">
          {signupsOpen() && (
            <p>
              <Link href="/join" className="font-semibold text-felt hover:underline">
                {t("New here? Create an account")}
              </Link>
            </p>
          )}
          {publicReadEnabled() && (
            <p>
              <Link href="/" className="text-muted hover:text-felt hover:underline">
                {t("Continue as guest (read-only)")}
              </Link>
            </p>
          )}
        </div>
      }
    >
      <LoginForm next={target} />
    </AuthShell>
  );
}
