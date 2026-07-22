"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { signOut } from "@/lib/auth-client";
import { EdgehogLogo } from "@/components/EdgehogLogo";

export function AppHeader({ userName }: { userName: string }) {
  const pathname = usePathname();
  const router = useRouter();

  const linkCls = (href: string) =>
    `rounded px-3 py-1.5 text-sm transition-colors ${
      pathname.startsWith(href) ? "bg-quill/10 text-quill" : "text-fog hover:text-ink"
    }`;

  return (
    <header className="sticky top-0 z-40 border-b border-edge bg-void/85 backdrop-blur">
      <div className="mx-auto flex max-w-[1600px] items-center justify-between px-4 py-2.5">
        <div className="flex items-center gap-5">
          <Link href="/" className="flex items-center gap-2.5">
            <EdgehogLogo className="h-7 w-11" />
            <span className="font-display text-sm font-bold tracking-wide text-ink">QUILL</span>
          </Link>
          <nav className="flex items-center gap-1">
            <Link href="/terminal" className={linkCls("/terminal")}>
              Terminal
            </Link>
            <Link href="/research" className={linkCls("/research")}>
              Research
            </Link>
          </nav>
        </div>
        <div className="flex items-center gap-3 text-xs">
          <span className="hidden text-fog sm:inline">{userName}</span>
          <button
            type="button"
            onClick={async () => {
              await signOut();
              router.push("/");
              router.refresh();
            }}
            className="rounded border border-edge px-3 py-1.5 text-fog transition-colors hover:border-ember/50 hover:text-ember"
          >
            Sign out
          </button>
        </div>
      </div>
    </header>
  );
}
