/**
 * Perché di un oggetto non si sa la porta, in parole per la pagina «Porte degli switch» (Riccardo, 01/12/2026: «la pagina
 * fornisce dati assolutamente non comprensibili»). La regola scrive in `ramo` dove si ferma quello che sa («A valle di …»,
 * «Solo su porte di passaggio (3)», «Lease DHCP di …»): qui diventa un motivo breve e un gruppo per contarli. Modulo puro.
 */
export type GruppoMotivo = "dietro_switch" | "solo_passaggio" | "solo_router" | "solo_indirizzo" | "hypervisor" | "nessuno_lo_vede";

export interface MotivoSenzaPorta { gruppo: GruppoMotivo; testo: string }

/** Il nome del gruppo quando è il più frequente, per la testata: «28 stanno dietro uno switch che non leggo». */
export const FRASE_GRUPPO: Record<GruppoMotivo, { uno: string; tanti: string }> = {
  dietro_switch: { uno: "passa da una porta nota, ma oltre non lo trovo", tanti: "passano da una porta nota, ma oltre non li trovo" },
  solo_passaggio: { uno: "è visto solo sui collegamenti fra switch", tanti: "sono visti solo sui collegamenti fra switch" },
  solo_router: { uno: "è visto solo da un router", tanti: "sono visti solo da un router" },
  solo_indirizzo: { uno: "ha solo un indirizzo, nessuno switch lo vede", tanti: "hanno solo un indirizzo, nessuno switch li vede" },
  hypervisor: { uno: "è una macchina virtuale di cui non so il nodo", tanti: "sono macchine virtuali di cui non so la porta del nodo" },
  nessuno_lo_vede: { uno: "non è visto da nessun apparato", tanti: "non sono visti da nessun apparato" },
};

export function motivoSenzaPorta(ramo: string | null): MotivoSenzaPorta {
  const r = (ramo ?? "").trim();
  if (r.startsWith("A valle di ")) return { gruppo: "dietro_switch", testo: `è oltre ${r.slice("A valle di ".length).replace(" · ", ", porta ")}: da lì in poi nessuno switch lo riporta` };
  if (r.startsWith("Solo su porte di passaggio")) return { gruppo: "solo_passaggio", testo: "visto solo sui collegamenti fra switch: manca la lettura dello switch a cui è attaccato" };
  if (r.startsWith("Solo sul router ") || r.startsWith("Visto da ")) {
    const chi = r.startsWith("Visto da ") ? r.slice("Visto da ".length).split(" · ")[0] : r.slice("Solo sul router ".length);
    return { gruppo: "solo_router", testo: `lo vede solo ${chi}, nessuno switch` };
  }
  if (r.startsWith("Solo sull'hypervisor ") || r.startsWith("Sull'hypervisor ") || r.startsWith("Sul nodo ")) return { gruppo: "hypervisor", testo: `${r[0].toLowerCase()}${r.slice(1)}: non so su quale porta esce` };
  if (r.startsWith("Lease DHCP") || r.startsWith("Solo nello storico")) return { gruppo: "solo_indirizzo", testo: r.startsWith("Lease") ? "ha solo un indirizzo dal DHCP, nessuno switch lo vede" : "c'è solo nello storico degli indirizzi" };
  return { gruppo: "nessuno_lo_vede", testo: r ? `${r[0].toLowerCase()}${r.slice(1)}` : "nessun apparato lo riporta" };
}
