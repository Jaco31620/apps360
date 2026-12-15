"use client";
// Erreur dans la mise en page elle-même : cette page remplace tout le document.
import ErreurPage from "@/components/ErreurPage";

export default function GlobalError({ error }) {
  return (
    <html lang="fr">
      <body style={{ margin: 0 }}>
        <title>Un problème est survenu</title>
        <ErreurPage error={error} />
      </body>
    </html>
  );
}
