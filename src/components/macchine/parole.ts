/** Le parole della pagina «Macchine» che servono a più di un componente. */
import type { Motivo } from "@/lib/macchine/componi";

export const MOTIVI: Readonly<Record<Motivo, { nome: string; perche: string; rimedio: string }>> = {
  "senza-agente": {
    nome: "senza agente", perche: "l'hypervisor non sa che indirizzo ha",
    rimedio: "Installa e accendi l'agente nella macchina (QEMU Guest Agent su Proxmox, VMware Tools su VMware), oppure abbinala a mano.",
  },
  "rete-isolata": {
    nome: "rete isolata", perche: "nessuna scansione ci arriva, i servizi non si conoscono",
    rimedio: "Il suo indirizzo non è in nessuna subnet di IPAM. Se la rete è raggiungibile, aggiungila in Subnet.",
  },
  "da-abbinare": {
    nome: "da abbinare", perche: "IPAM non sa quale apparato è",
    rimedio: "Scegli l'apparato con «Abbina». Se non c'è, scansiona la sua rete.",
  },
};

export const schedaDi = (hostId: number, tab?: string): string => `/objects/${hostId}${tab ? `?tab=${tab}` : ""}`;
