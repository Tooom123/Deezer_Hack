"use client";

import { useEffect, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";

/**
 * Rend ses enfants directement dans `<body>`. Nécessaire pour les éléments `fixed` placés
 * sous un ancêtre animé (`rise-in`) : sans cela, ils se calent sur cet ancêtre et non sur
 * l'écran.
 */
export function Portal({ children }: { children: ReactNode }) {
  const [ready, setReady] = useState(false);
  useEffect(() => setReady(true), []);
  return ready ? createPortal(children, document.body) : null;
}
