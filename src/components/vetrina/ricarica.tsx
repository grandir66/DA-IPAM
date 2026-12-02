"use client";

import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

/** Ricarica i numeri ogni 5 minuti (schermo a parete). Niente da cliccare: solo il timer, con la sua pulizia. */
export function Ricarica({ ogniMs = 5 * 60_000 }: { ogniMs?: number }) {
  const router = useRouter();
  const idRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => {
    idRef.current = setInterval(() => router.refresh(), ogniMs);
    return () => {
      if (idRef.current) clearInterval(idRef.current);
    };
  }, [router, ogniMs]);
  return null;
}
