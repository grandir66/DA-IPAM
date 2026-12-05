import { PanoramicaSiem } from "@/components/siem/panoramica";

// SIEM → Panoramica (05/12/2026, tavola docs/proposte/2026-12-05-tavola-siem-wazuh.html). I dati da /api/siem.
export const dynamic = "force-dynamic";
export const metadata = { title: "SIEM · Panoramica — DA-IPAM" };

export default function Pagina() {
  return <PanoramicaSiem />;
}
