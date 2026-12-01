/**
 * I numeri del primo riquadro in testa alla Mappa: quanti apparati **di rete** sono collegati a qualcosa.
 * Riccardo, 02/12/2026 («Sì, solo apparati di rete»): `counts.isolatedDevices` conta ogni apparato in archivio senza
 * collegamenti, quindi anche PC, server, NAS e telecamere; sull'IPAM di Domarc dava «28 isolati» ed erano quasi tutti
 * workstation. Un PC senza collegamento in mappa è normale: il segno giallo vale per router, firewall, switch e access
 * point. L'elenco intero resta in «Dati della mappa». Modulo puro.
 */
import { nodeClass } from "./identity";
import type { ClasseMappa, MapNode } from "./model-types";

export interface ReteNellaMappa { totale: number; isolati: number }

export function reteNellaMappa(m: { nodes: MapNode[]; isolated: string[]; classiMappa?: Record<string, ClasseMappa> }): ReteNellaMappa {
  const diRete = (n: MapNode): boolean => {
    const c = m.classiMappa?.[n.id] ?? nodeClass(n);
    return c === "infra" || c === "ap";
  };
  const rete = m.nodes.filter((n) => n.kind !== "segmento" && !n.hidden && diRete(n));
  const isolati = new Set(m.isolated);
  return { totale: rete.length, isolati: rete.filter((n) => isolati.has(n.id)).length };
}
