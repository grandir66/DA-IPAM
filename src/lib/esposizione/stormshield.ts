/**
 * Esposizione di uno Stormshield dalla copia dei file di `ConfigFiles` (01/12/2026): un blocco `### ./file` per file,
 * dentro sezioni ini. Le pubblicazioni sono le regole NAT dello slot attivo che portano traffico da internet a una
 * macchina interna; le porte sono nomi di oggetti, risolti con `./object` e `./Global/object`. Modulo puro.
 */
import type { Esposizione, VoceEsposizione, Voto } from "./tipi";
import { votoInoltro } from "./voto";

/** File → righe. */
export function file(testo: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let cur: string[] | null = null;
  for (const riga of testo.split("\n")) {
    if (riga.startsWith("### ")) { cur = []; out.set(riga.slice(4).trim(), cur); continue; }
    cur?.push(riga);
  }
  return out;
}

/** Sezione ini → righe (senza commenti finali dopo un TAB+#). */
function ini(righe: string[] | undefined): Map<string, string[]> {
  const out = new Map<string, string[]>();
  let cur: string[] | null = null;
  for (const r of righe ?? []) {
    const h = /^\[([^\]]+)\]\s*$/.exec(r);
    if (h) { cur = []; out.set(h[1], cur); continue; }
    cur?.push(r);
  }
  return out;
}

function valore(righe: string[] | undefined, chiave: string): string | null {
  for (const r of righe ?? []) {
    if (r.startsWith(`${chiave}=`)) return r.slice(chiave.length + 1).split("\t#")[0].trim().replace(/^"|"$/g, "");
  }
  return null;
}

/** Porte di fabbrica per i nomi più comuni, se l'oggetto non è nei file copiati. */
const NOTI: Record<string, string> = { ssh: "22/tcp", http: "80/tcp", https: "443/tcp", smtp: "25/tcp", smtps: "465/tcp", submission: "587/tcp", ftp: "21/tcp", rdp: "3389/tcp" };

export function esposizioneStormshield(testo: string): Esposizione {
  const f = file(testo);
  const servizi = new Map<string, string>();
  for (const nome of ["./Global/object", "./object"]) {
    for (const r of ini(f.get(nome)).get("Service") ?? []) {
      const m = /^([^=\s]+)=([^\s#]+)/.exec(r);
      if (m) servizi.set(m[1], m[2]);
    }
  }
  const porta = (nome: string) => servizi.get(nome) ?? NOTI[nome] ?? nome;
  const voci: VoceEsposizione[] = [];
  const avvertenze: string[] = [];
  let spente = 0;

  // Slot dei filtri attivo.
  const attivo = valore(ini(f.get("./Filter/slotinfo")).get("Global"), "Active");
  const slot = attivo ? f.get(`./Filter/${attivo.padStart(2, "0")}`) : undefined;
  if (!slot) avvertenze.push("Slot dei filtri attivo non trovato: le pubblicazioni NAT non sono state lette.");
  for (const r of ini(slot).get("NAT") ?? []) {
    const m = /^(off\s+)?nat\b(.*?)\s->\s(.*)$/.exec(r);
    if (!m) continue;
    const prima = m[2], dopo = m[3];
    const da = /\bfrom\s+(\S+)/.exec(prima)?.[1] ?? "";
    const su = /\bon\s+(\S+)/.exec(prima)?.[1] ?? null;
    const portePub = /\bport\s+(\S+)/.exec(prima)?.[1] ?? null;
    const verso = /\bto\s+(\S+)/.exec(dopo)?.[1] ?? "original";
    // Una pubblicazione porta traffico che viene da fuori verso una macchina interna (destinazione riscritta).
    const daFuori = da === "internet" || (da === "any" && !!su && /^out/i.test(su));
    if (!daFuori || verso === "original") continue;
    if (m[1]) { spente++; continue; }
    const nomi = (portePub ?? "").split("|").filter(Boolean);
    const porte = nomi.map(porta);
    const v = porte.length ? votoInoltro(porte, nomi) : { voto: "pericolo" as Voto, motivo: "pubblica tutte le porte" };
    const commento = r.split("\t#")[1]?.trim() ?? /rulename\s+"([^"]+)"/.exec(dopo)?.[1] ?? null;
    voci.push({ tipo: "inoltro", cosa: "Pubblicazione NAT", porta: porte.join(", ") || "tutte", verso, ingresso: su ?? da, ...v, nota: commento });
  }

  // Amministrazione web e SSH: la lista degli indirizzi ammessi è quella di webadmin.
  const wa = ini(f.get("./webadmin"));
  const acl = (wa.get("ACL") ?? []).map((r) => r.split("\t#")[0].trim()).filter(Boolean);
  const tutti = acl.some((a) => /^any$/i.test(a));
  const ammessi = acl.length ? acl.join(", ") : "nessuna lista";
  if (valore(wa.get("Config"), "State") === "1") {
    voci.push({ tipo: "gestione", cosa: "Amministrazione web", porta: porta(valore(wa.get("Config"), "TcpPort") ?? "https"), verso: null, ingresso: ammessi,
      voto: tutti ? "pericolo" : "ok", motivo: tutti ? "la lista degli indirizzi ammessi contiene Any: la console risponde a chiunque, internet compreso" : `ammessa solo da ${ammessi}`, nota: null });
  }
  const ssh = ini(f.get("./system")).get("SSH");
  if (valore(ssh, "State") === "1") {
    const conPassword = /\S/.test(valore(ssh, "Password") ?? "");
    voci.push({ tipo: "gestione", cosa: "SSH", porta: porta(valore(ssh, "Port") ?? "ssh"), verso: null, ingresso: ammessi,
      voto: tutti ? "pericolo" : "attenzione",
      motivo: tutti ? "SSH acceso e la lista degli indirizzi ammessi contiene Any" : `SSH acceso, ammesso da ${ammessi}${conPassword ? ", con password" : ""}`, nota: null });
  }

  // VPN SSL.
  const ovpn = ini(f.get("./Openvpn/openvpn")).get("Config");
  if (valore(ovpn, "state") === "1") {
    const p = [valore(ovpn, "Port"), valore(ovpn, "udpPort")].filter((x): x is string => !!x).map(porta);
    voci.push({ tipo: "vpn", cosa: "VPN SSL (OpenVPN)", porta: p.join(", ") || null, verso: null, ingresso: null, voto: "ok", motivo: "VPN degli utenti remoti", nota: null });
  }

  // IPsec: tunnel accesi nello slot attivo.
  const vAtt = valore(ini(f.get("./VPN/slotinfo")).get("Global"), "Active");
  const vSlot = vAtt ? f.get(`./VPN/${vAtt.padStart(2, "0")}`) : undefined;
  const tunnel = (vSlot ?? []).filter((r) => /^state="on"/.test(r)).length;
  if (tunnel) voci.push({ tipo: "vpn", cosa: "IPsec", porta: "500, 4500/udp", verso: null, ingresso: null, voto: "ok", motivo: `${tunnel} tunnel accesi`, nota: null });

  return { suInternet: "si", perche: "firewall di confine: le interfacce esterne sono su internet", voci, spente, avvertenze };
}
