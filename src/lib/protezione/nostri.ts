/**
 * Gli indirizzi «nostri»: quelli di questa macchina e quelli dei suoi container. Chi prova a entrare da lì non è un
 * intruso: è lo Scanner-Edge che scansiona anche la macchina su cui gira, o un modulo che parla con un altro.
 *
 * Riccardo, 02/12/2026: «risolviamo il problema degli indirizzi interni». Sull'IPAM di Domarc in cima a «Chi ha provato a
 * entrare» c'era 172.19.0.7 con 1.563 contatti all'esca e 343 tentativi su SSH coi nomi tipici di una scansione: è un
 * container della macchina. Prima erano «nostri» solo gli indirizzi delle schede della macchina (172.19.0.1, non .7),
 * quindi il container risultava «sconosciuto», si poteva bloccare e faceva partire gli avvisi.
 *
 * Un container compromesso che attacca la macchina resta visibile nell'elenco (segnato «nostro»), ma non avvisa e non si
 * blocca da qui: bloccare la rete dei container fermerebbe i moduli.
 *
 * Modulo puro: le schede di rete arrivano da fuori (`os.networkInterfaces()`), così la prova non dipende dalla macchina.
 */
import { inElenco } from "./anteprima";

/** Le schede che Docker crea per le reti dei container: `docker0`, `br-<id>`, `docker_gwbridge`. */
const PONTE_DOCKER = /^(docker\d*|br-[0-9a-f]+|docker_gwbridge)$/;

export interface SchedaDiRete { address: string; cidr: string | null; family: string | number }

export class IndirizziNostri extends Set<string> {
  constructor(indirizzi: Iterable<string>, readonly retiDeiContainer: readonly string[]) {
    super(indirizzi);
  }
  /** Un indirizzo della macchina, o uno dentro una rete dei suoi container. */
  override has(indirizzo: string): boolean {
    return super.has(indirizzo) || inElenco(indirizzo, this.retiDeiContainer);
  }
  /** Un container di questa macchina (non la macchina stessa): per dirlo a parole nell'elenco. */
  eContainer(indirizzo: string): boolean {
    return !super.has(indirizzo) && inElenco(indirizzo, this.retiDeiContainer);
  }
}

export function nostriDalleSchede(schede: Readonly<Record<string, readonly SchedaDiRete[] | undefined>>): IndirizziNostri {
  const indirizzi: string[] = [];
  const reti: string[] = [];
  for (const [nome, lista] of Object.entries(schede)) {
    for (const s of lista ?? []) {
      indirizzi.push(s.address);
      // Solo IPv4: le reti dei container dell'appliance sono IPv4, e `inElenco` confronta le reti solo in IPv4.
      if (PONTE_DOCKER.test(nome) && s.cidr && !s.address.includes(":")) reti.push(s.cidr);
    }
  }
  return new IndirizziNostri(indirizzi, reti);
}
