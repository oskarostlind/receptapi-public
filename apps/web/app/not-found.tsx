import Link from "next/link";

export default function NotFound() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-24 text-center">
      <h1 className="text-4xl">Sidan finns inte</h1>
      <p className="mt-3 text-muted">Receptet eller sidan du letade efter har flyttat eller aldrig funnits.</p>
      <Link href="/recept" className="mt-6 inline-flex rounded-md bg-accent text-accent-ink px-5 py-2.5 font-medium">
        Bläddra bland recept
      </Link>
    </div>
  );
}
