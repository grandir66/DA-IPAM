import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { FUSO_UTENTI } from "@/lib/db-date";
import { RiquadriVetrina } from "@/components/vetrina/riquadri-vetrina";
import { Ricarica } from "@/components/vetrina/ricarica";
import { frenoVetrina, indirizzoRichiesta } from "@/lib/vetrina/freno";
import { clienteDellaChiave, riquadriVetrina, segnaAperturaVetrina } from "@/lib/vetrina/pagina";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Stato della rete",
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
  referrer: "no-referrer",
};

/**
 * Dashboard senza accesso (02/12/2026, ADR 0045): fuori dal gruppo `(dashboard)`, niente menu, niente collegamenti,
 * niente pulsanti. Il cliente viene dalla chiave. Spenta, chiave sbagliata o chiave di prima del cambio: lo stesso
 * 404. Un indirizzo che sbaglia troppo è fermato dal controllo d'ingresso (429); qui non si prova nemmeno la chiave.
 */
export default async function Vetrina({ params }: { params: Promise<{ chiave: string }> }) {
  const { chiave } = await params;
  const ip = indirizzoRichiesta(await headers());
  const freno = frenoVetrina();
  if (freno.bloccato(ip)) notFound();
  const codice = clienteDellaChiave(chiave);
  if (!codice) {
    freno.errore(ip);
    notFound();
  }
  const riquadri = await riquadriVetrina(codice);
  segnaAperturaVetrina(codice);
  const ora = new Date().toLocaleTimeString("it-IT", { timeZone: FUSO_UTENTI, hour: "2-digit", minute: "2-digit", hourCycle: "h23" });
  return (
    <main className="min-h-screen bg-background p-4 text-foreground">
      <div className="mx-auto max-w-[1600px] space-y-4">
        <div className="flex flex-wrap items-baseline gap-3">
          <h1 className="text-2xl font-bold tracking-tight">{codice} · stato della rete</h1>
          <p className="text-[13px] text-muted-foreground">aggiornata alle {ora} · si ricarica da sola ogni 5 minuti</p>
        </div>
        <RiquadriVetrina riquadri={riquadri} />
      </div>
      <Ricarica />
    </main>
  );
}
