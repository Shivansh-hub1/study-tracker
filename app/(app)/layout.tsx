import type { Metadata } from "next";
import { cookies } from "next/headers";
import { getSessionUser, COOKIE } from "@/lib/auth";
import AppShell from "@/components/AppShell";

export const dynamic = "force-dynamic";
export const runtime = "edge";

// App pages need a login, so tell crawlers to stay out.
export const metadata: Metadata = {
  robots: { index: false, follow: false, nocache: true },
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getSessionUser();
  if (!user) {
    const staleSession = Boolean(cookies().get(COOKIE)?.value);
    return (
      <AppShell user={{ id: 0, name: "Guest Learner", email: "Local session", role: "guest" }} staleSession={staleSession}>
        {children}
      </AppShell>
    );
  }
  return <AppShell user={user}>{children}</AppShell>;
}
