/**
 * /konto/losenord?token=…  — choose a password from a mailed link
 * (welcome mail, free-key mail or "forgot password"). The token is only
 * consumed when the form is submitted.
 */
import type { Metadata } from "next";
import Link from "next/link";
import { hasDatabase } from "@receptapi/db";
import { SetPasswordForm } from "@/components/account-forms";
import { peekPasswordToken } from "@/lib/auth";

export const metadata: Metadata = {
  title: "Välj lösenord",
  robots: { index: false, follow: false },
};

export const dynamic = "force-dynamic";

export default async function LosenordPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const email = token && hasDatabase() ? await peekPasswordToken(token).catch(() => null) : null;

  return (
    <div className="mx-auto max-w-3xl px-4 py-12 sm:py-16">
      <h1 className="text-4xl sm:text-5xl">Välj lösenord</h1>
      <div className="mt-6 rounded-md border border-line bg-surface p-6">
        {token && email ? (
          <SetPasswordForm token={token} email={email} />
        ) : (
          <p className="text-muted">
            Länken har gått ut eller redan använts. Begär en ny under &quot;Glömt eller inget lösenord?&quot; på{" "}
            <Link href="/konto" className="text-accent underline underline-offset-4">kontosidan</Link>.
          </p>
        )}
      </div>
    </div>
  );
}
