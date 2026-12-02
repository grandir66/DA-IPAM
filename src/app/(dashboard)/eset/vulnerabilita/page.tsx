import { VulnerabilitaEset } from "@/components/eset/vulnerabilita";

// ESET → Vulnerabilità (02/12/2026, piano 2026-12-02-eset-esva-in-ipam, Task E4). I dati da /api/eset/pannello.
export const dynamic = "force-dynamic";
export const metadata = { title: "Endpoint Security · Vulnerabilità — DA-IPAM" };

export default function Pagina() {
  return <VulnerabilitaEset />;
}
