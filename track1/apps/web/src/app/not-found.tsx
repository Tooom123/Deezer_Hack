import Link from "next/link";

export default function NotFound() {
  return (
    <main className="theme-night grid min-h-dvh place-items-center px-6 text-center">
      <div>
        <p className="font-display text-sm font-bold uppercase tracking-[0.12em] text-orange">
          Silence radio
        </p>
        <h1 className="mt-3 text-5xl font-extrabold">Cette page ne passe pas ce soir</h1>
        <Link
          href="/"
          className="mt-8 inline-flex h-14 items-center rounded-full bg-purple px-8 font-display font-bold"
        >
          Retour à l&apos;accueil
        </Link>
      </div>
    </main>
  );
}
