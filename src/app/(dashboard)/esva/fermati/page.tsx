import { FermatiEsva } from "@/components/esva/pagine";

// ESVA → Messaggi fermati (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task V3). I dati da /api/esva.
export const dynamic = "force-dynamic";
export const metadata = { title: "Mail Security · Messaggi fermati — DA-IPAM" };

export default function Pagina() {
  return <FermatiEsva />;
}
