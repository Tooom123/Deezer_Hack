import { LinkButton } from "@/components/ui/primitives";

export default function NotFound() {
  return (
    <main className="theme-night grid min-h-dvh place-items-center px-4 text-center">
      <div className="max-w-sm">
        <h1 className="text-5xl font-extrabold leading-none">Silence radio</h1>
        <p className="mt-4 text-muted">Cette page ne passe pas ce soir.</p>
        <LinkButton href="/" size="lg" className="mt-8">
          Retour à l&apos;accueil
        </LinkButton>
      </div>
    </main>
  );
}
