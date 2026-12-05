import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { getViewer } from "@/lib/auth";
import { publicReadEnabled } from "@/lib/session-token";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  const viewer = await getViewer();
  const { next } = await searchParams;
  // Only paths on this site: "//host" and "/\host" would leave it.
  const target = typeof next === "string" && /^\/(?![/\\])/.test(next) ? next : "/";
  if (viewer && !viewer.anonymous) redirect(target);

  return (
    <div className="mx-auto mt-10 max-w-sm sm:mt-20">
      <div className="mb-8 text-center">
        <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-2xl bg-felt text-2xl text-on-felt">
          ⚀
        </div>
        <h1 className="text-2xl font-bold tracking-tight">Tavli Score</h1>
        <p className="mt-1 text-sm text-muted">Portes · Plakoto · Fevga</p>
      </div>
      <div className="card p-6">
        <LoginForm next={target} />
      </div>
      {publicReadEnabled() && (
        <p className="mt-4 text-center text-sm">
          <Link href="/" className="text-muted hover:text-felt hover:underline">
            Continue as guest (read-only)
          </Link>
        </p>
      )}
    </div>
  );
}
