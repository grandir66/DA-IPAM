import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import { SchermoUfficio } from "@/components/vetrina/schermo-ufficio";
import { frenoVetrina, indirizzoRichiesta } from "@/lib/vetrina/freno";
import { clienteDellaChiave, segnaAperturaVetrina } from "@/lib/vetrina/pagina";
import { schermoVetrina } from "@/lib/vetrina/fonti-schermo";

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
 * Dal 05/12 è lo schermo in ufficio della tavola approvata da Riccardo (`SchermoUfficio`); nessun nome del cliente.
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
  const schermo = await schermoVetrina(codice);
  segnaAperturaVetrina(codice);
  return (
    <main>
      <SchermoUfficio s={schermo} />
    </main>
  );
}
