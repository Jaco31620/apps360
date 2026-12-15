"use client";
/*
 * Page d'erreur commune à toutes les apps (app/error.jsx et app/global-error.jsx).
 * Styles en ligne : elle doit s'afficher même si la feuille de style manque.
 * Logo apps360 seulement sur apps360.fr (d'autres domaines partagent le site).
 */
import { useEffect, useState } from "react";

const btn = { font: "inherit", fontWeight: 700, borderRadius: 12, padding: "12px 22px", cursor: "pointer", textDecoration: "none", border: "2px solid #14306B" };

export default function ErreurPage({ error }) {
  const [apps360, setApps360] = useState(false);
  useEffect(() => {
    console.error(error);
    setApps360(/(^|\.)apps360\.fr$|^localhost$/.test(window.location.hostname));
  }, [error]);
  // fichier d'une ancienne version : la page est déjà en train de se recharger
  const recharge = typeof window !== "undefined" && window.__recharge;
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, boxSizing: "border-box", background: "#f9fafb", color: "#1f2937", fontFamily: "system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif", textAlign: "center" }}>
      {recharge ? <p style={{ fontSize: 18 }}>Mise à jour de la page…</p> : (
        <div role="alert" style={{ maxWidth: 440 }}>
          {apps360 && <img src="/icon-apps360.svg" alt="apps360" width={64} height={64} style={{ display: "block", margin: "0 auto 20px" }} />}
          <h1 style={{ fontSize: 24, fontWeight: 800, margin: "0 0 10px", color: "#14306B" }}>Un problème est survenu</h1>
          <p style={{ fontSize: 16, lineHeight: 1.5, margin: "0 0 24px" }}>La page n’a pas pu s’afficher correctement. La recharger suffit le plus souvent.</p>
          <div style={{ display: "flex", gap: 12, justifyContent: "center", flexWrap: "wrap" }}>
            <button type="button" onClick={() => window.location.reload()} style={{ ...btn, background: "#14306B", color: "#fff" }}>Recharger</button>
            <a href="/" style={{ ...btn, background: "#fff", color: "#14306B" }}>Accueil</a>
          </div>
        </div>
      )}
    </div>
  );
}
