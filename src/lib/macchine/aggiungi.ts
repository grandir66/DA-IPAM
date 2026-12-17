/**
 * «Aggiungi hypervisor» in una pagina sola (17/12/2026, Riccardo: «una pagina specifica dentro la parte di hypervisor per
 * fare l'attività fino in fondo senza passare in 10 finestre»). Tre passi in fila (rete, certificato, login) e poi la
 * creazione di apparato, credenziale e impronta. Niente «ignora TLS» per VMware (ADR 0025): l'autofirmato vale solo con
 * l'impronta confermata dall'utente. Proxmox resta come la prova di sempre (`verifySsl: false`, device-connection-test).
 */
import { leggiImpronta, type ImprontaLetta } from "@/lib/acquisition/impronta-tls";
import { provaVsphere } from "@/lib/acquisition/vsphere-prova";
import { ProxmoxClient } from "@/lib/proxmox/proxmox-client";

export type TipoHypervisor = "proxmox" | "esxi" | "vcenter";
export const PORTA_DI_SERIE: Record<TipoHypervisor, number> = { proxmox: 8006, esxi: 443, vcenter: 443 };
export const NOME_TIPO: Record<TipoHypervisor, string> = { proxmox: "Proxmox VE", esxi: "VMware ESXi", vcenter: "VMware vCenter" };

export interface RichiestaCollegati {
  tipo: TipoHypervisor; host: string; porta: number; username: string; password: string;
  /** L'impronta che l'utente ha detto di riconoscere («È lui, fidati»). */
  impronta_confermata?: string | null;
}
export interface Passo { ok: boolean; testo: string }
export interface EsitoCollegati {
  rete: Passo;
  certificato: (Passo & { letta?: ImprontaLetta; serve_conferma?: boolean }) | null;
  login: Passo | null;
  pronto: boolean;
}

export interface DipendenzeCollegati {
  impronta: (host: string, porta: number) => Promise<ImprontaLetta>;
  vsphere: typeof provaVsphere;
  proxmox: (host: string, porta: number, username: string, password: string) => Promise<void>;
}
export const DIPENDENZE_VERE: DipendenzeCollegati = {
  impronta: (h, p) => leggiImpronta(h, p),
  vsphere: provaVsphere,
  proxmox: async (host, port, username, password) => {
    const c = new ProxmoxClient({ host: `https://${host}:${port}`, port, username: username.includes("@") ? username : `${username}@pam`, password, verifySsl: false });
    await c.login();
  },
};

export function pulisciHost(h: string): string {
  return h.trim().replace(/^https?:\/\//i, "").split(/[/]/)[0].replace(/:\d+$/, "");
}

export async function collegati(r: RichiestaCollegati, deps: DipendenzeCollegati = DIPENDENZE_VERE): Promise<EsitoCollegati> {
  const host = pulisciHost(r.host);
  let letta: ImprontaLetta;
  try {
    letta = await deps.impronta(host, r.porta);
  } catch (e) {
    const c = e instanceof Error ? e.message : "";
    const perche = c === "TLS_TIMEOUT" ? "nessuna risposta" : "collegamento rifiutato o interrotto";
    return { rete: { ok: false, testo: `IPAM non arriva a ${host} sulla porta ${r.porta} (${perche}). Va aperta la strada da IPAM verso ${host}, porta ${r.porta}, sul firewall; o la porta è sbagliata.` }, certificato: null, login: null, pronto: false };
  }
  const rete: Passo = { ok: true, testo: `${host} risponde sulla porta ${r.porta}` };
  const scade = letta.scade ? `, scade il ${new Date(letta.scade).toLocaleDateString("it-IT")}` : "";
  let certificato: EsitoCollegati["certificato"];
  if (r.tipo === "proxmox") {
    certificato = { ok: true, letta, testo: `Certificato ${letta.autofirmato ? "autofirmato" : "riconosciuto"}${scade}` };
  } else if (!letta.autofirmato) {
    certificato = { ok: true, letta, testo: `Certificato firmato da un'autorità riconosciuta${scade}` };
  } else if (r.impronta_confermata && r.impronta_confermata.toUpperCase() === letta.impronta) {
    certificato = { ok: true, letta, testo: `Certificato autofirmato, impronta confermata${scade}` };
  } else {
    return { rete, certificato: { ok: false, letta, serve_conferma: true, testo: `Certificato autofirmato${scade}: confronta l'impronta e conferma che è lui.` }, login: null, pronto: false };
  }
  let login: Passo;
  try {
    if (r.tipo === "proxmox") {
      await deps.proxmox(host, r.porta, r.username, r.password);
      login = { ok: true, testo: "Login riuscito" };
    } else {
      const v = await deps.vsphere({ host, porta: r.porta, username: r.username, password: r.password, tls_sha256: letta.autofirmato ? letta.impronta : null, vcenter: r.tipo === "vcenter" });
      login = { ok: v.ok, testo: v.messaggio };
    }
  } catch (e) {
    login = { ok: false, testo: `Login non riuscito: ${e instanceof Error ? e.message : String(e)}` };
  }
  return { rete, certificato, login, pronto: login.ok };
}

/** Il corpo per `creaApparato`: marca, tipologia, protocollo e porta li decide il tipo, non l'utente. */
export function corpoApparato(tipo: TipoHypervisor, nome: string, host: string, porta: number, username: string, password: string) {
  const vmware = tipo !== "proxmox";
  return {
    name: nome.trim() || pulisciHost(host), host: pulisciHost(host), device_type: "hypervisor", classification: "hypervisor",
    vendor: vmware ? "vmware" : "proxmox", product_profile: tipo === "vcenter" ? "vmware_vcenter" : vmware ? "vmware_vsphere" : "proxmox_ve",
    scan_target: vmware ? "vmware" : "proxmox", protocol: "api", port: porta,
    username: tipo === "proxmox" && !username.includes("@") ? `${username}@pam` : username, password,
  };
}
