"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { authClient } from "@/lib/auth-client";
import { EdgehogLogo } from "@/components/EdgehogLogo";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const router = useRouter();
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    setPending(true);

    const result =
      mode === "register"
        ? await authClient.signUp.email({ name, email, password })
        : await authClient.signIn.email({ email, password });

    setPending(false);
    if (result.error) {
      setError(result.error.message ?? "authentication failed");
      return;
    }
    router.push("/terminal");
    router.refresh();
  }

  const inputCls =
    "w-full rounded border border-edge bg-abyss px-3 py-2.5 text-sm text-ink placeholder:text-mist outline-none transition-colors focus:border-quill/60";

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-6">
      <div className="grid-bg pointer-events-none absolute inset-0" />
      <div className="panel relative z-10 w-full max-w-sm p-8">
        <Link href="/" className="mb-6 flex items-center gap-3">
          <EdgehogLogo className="h-8 w-12" />
          <div className="leading-tight">
            <div className="font-display text-base font-bold tracking-wide text-ink">QUILL</div>
            <div className="text-[9px] uppercase tracking-[0.22em] text-mist">Edgehog Trading</div>
          </div>
        </Link>

        <h1 className="font-display mb-1 text-xl font-bold text-ink">
          {mode === "login" ? "Welcome back" : "Request access"}
        </h1>
        <p className="mb-6 text-xs text-fog">
          {mode === "login" ? "Sign in to the observatory." : "Create a desk account to enter the terminal."}
        </p>

        <form onSubmit={onSubmit} className="space-y-4">
          {mode === "register" && (
            <input
              className={inputCls}
              placeholder="Name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              required
              autoComplete="name"
            />
          )}
          <input
            className={inputCls}
            type="email"
            placeholder="Email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            required
            autoComplete="email"
          />
          <input
            className={inputCls}
            type="password"
            placeholder="Password (8+ characters)"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            required
            minLength={8}
            autoComplete={mode === "login" ? "current-password" : "new-password"}
          />

          {error && (
            <div className="rounded border border-ember/40 bg-ember-deep/40 px-3 py-2 text-xs text-ember">{error}</div>
          )}

          <button
            type="submit"
            disabled={pending}
            className="font-display w-full rounded bg-quill py-2.5 font-bold text-void transition-opacity disabled:opacity-50"
          >
            {pending ? "…" : mode === "login" ? "Sign in" : "Create account"}
          </button>
        </form>

        <p className="mt-5 text-center text-xs text-fog">
          {mode === "login" ? (
            <>
              No account?{" "}
              <Link href="/register" className="text-quill hover:underline">
                Request access
              </Link>
            </>
          ) : (
            <>
              Already on the desk?{" "}
              <Link href="/login" className="text-quill hover:underline">
                Sign in
              </Link>
            </>
          )}
        </p>
      </div>
    </main>
  );
}
