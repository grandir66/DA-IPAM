import { Suspense } from "react";
import { notFound } from "next/navigation";
import { AgentiSiem } from "@/components/siem/agenti";
import { AttivitaComputer } from "@/components/siem/attivita";
import { AreaEventiSiem } from "@/components/siem/area-eventi";
import { VulnerabilitaSiem } from "@/components/siem/vulnerabilita";
import { areaPerId } from "@/lib/siem/aree";

// SIEM → una pagina per area (05/12/2026): Agenti e Vulnerabilità dal database del cliente, le altre dall'indexer.
export const dynamic = "force-dynamic";

export async function generateMetadata({ params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  return { title: `SIEM · ${areaPerId(area)?.nome ?? "Area"} — DA-IPAM` };
}

export default async function Pagina({ params }: { params: Promise<{ area: string }> }) {
  const { area } = await params;
  const a = areaPerId(area);
  if (!a) notFound();
  if (a.fonte === "agenti") return <AgentiSiem />;
  if (a.fonte === "cve") return <Suspense><VulnerabilitaSiem /></Suspense>;
  if (a.fonte === "sysmon") return <Suspense><AttivitaComputer /></Suspense>;
  return <AreaEventiSiem key={a.id} id={a.id} />;
}
