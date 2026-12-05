"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";

const OGNI_S = 60;
const VECCHIA_MS = 10 * 60_000;

/**
 * Piede dello schermo in ufficio (oggetto 9): logo, «si aggiorna da solo ogni minuto», la barra che si riempie.
 * Nessun pulsante: nessuno lo tocca. Ogni minuto chiede di nuovo la pagina al server.
 */
export function PiedeVetrina({ ferma = false }: { ferma?: boolean }) {
  const router = useRouter();
  const [passati, setPassati] = useState(0);
  useEffect(() => {
    if (ferma) return;
    const id = setInterval(() => {
      setPassati((p) => {
        if (p + 1 >= OGNI_S) {
          router.refresh();
          return 0;
        }
        return p + 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [router, ferma]);
  return (
    <footer className="flex items-center gap-6 text-[22px]" style={{ color: "#A9BECC" }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- il logo statico, fuori dal controllo d'ingresso */}
      <img src="/logo-white.png" alt="Domarc" className="h-9 w-auto" />
      <span>si aggiorna da solo ogni minuto</span>
      <span className="relative h-2 flex-1 overflow-hidden rounded-full" style={{ background: "#1F4560" }} aria-hidden>
        <span className="absolute inset-y-0 left-0 rounded-full transition-[width] duration-1000 ease-linear" style={{ width: `${(passati / OGNI_S) * 100}%`, background: "#00A7E7" }} />
      </span>
      <span className="tabular-nums">prossimo tra {OGNI_S - passati} s</span>
    </footer>
  );
}

/** «aggiornato alle 14:32» nella fascia; se i numeri hanno più di 10 minuti lo dice (server fermo, rete giù). */
export function OraAggiornamento({ calcolatoIl }: { calcolatoIl: number }) {
  const [adesso, setAdesso] = useState<number | null>(null);
  useEffect(() => {
    setAdesso(Date.now());
    const id = setInterval(() => setAdesso(Date.now()), 15_000);
    return () => clearInterval(id);
  }, []);
  const ora = new Date(calcolatoIl).toLocaleTimeString("it-IT", { timeZone: "Europe/Rome", hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  const minuti = adesso == null ? 0 : Math.floor((adesso - calcolatoIl) / 60_000);
  const vecchia = adesso != null && adesso - calcolatoIl > VECCHIA_MS;
  return (
    <div className="ml-auto shrink-0 text-right text-[26px]">
      {vecchia ? (
        <>
          <span className="font-bold">▲ numeri vecchi di {minuti} minuti</span>
          <b className="block text-[44px] tabular-nums">fermi alle {ora}</b>
        </>
      ) : (
        <>
          aggiornato alle
          <b className="block text-[44px] tabular-nums">{ora}</b>
        </>
      )}
    </div>
  );
}
