import { MacchineEsetPagina } from "@/components/eset/macchine";

// ESET → Macchine (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E4). I dati da /api/eset/pannello.
export const dynamic = "force-dynamic";
export const metadata = { title: "Endpoint Security · Macchine — DA-IPAM" };

export default function Pagina() {
  return <MacchineEsetPagina />;
}
