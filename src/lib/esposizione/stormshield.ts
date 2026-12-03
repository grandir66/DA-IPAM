/**
 * Esposizione di uno Stormshield dalla copia dei file di `ConfigFiles` (01/12/2026): un blocco `### ./file` per file,
 * dentro sezioni ini. Le pubblicazioni sono le regole NAT dello slot attivo che portano traffico da internet a una
 * macchina interna; le porte sono nomi di oggetti, risolti con `./object` e `./Global/object`. Modulo puro.
 */
import type { Esposizione, VoceEsposizione, Voto } from "./tipi";
import { votoInoltro } from "./voto";
import { descrivi, leggiRegola, raggiungibilita, type Contesto, type Raggiungibilita, type RegolaFiltro } from "./filtro-stormshield";

const PRIVATO = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/;

/** Il voto della porta, corretto da chi arriva davvero secondo il filtro. */
function votoFiltrato(v: { voto: Voto; motivo: string }, r: Raggiungibilita | null): { voto: Voto; motivo: string } {
  if (!r) return v;
  const frase = descrivi(r);
  if (r.mondo) return { voto: v.voto, motivo: `${v.motivo}; ${frase}` };
  if (!r.ammessi.length) return { voto: "ok", motivo: `pubblicata nel NAT ma ${frase}` };
  // Aperture solo a oggetti precisi: ok. Solo a paesi: un gradino in meno. A continenti interi: il pericolo scende ad attenzione.
  if (r.ammessi.every((a) => a.soloOggetti)) return { voto: "ok", motivo: `${v.motivo}; ${frase}` };
  const giu: Voto = r.ammessi.every((a) => a.soloOggetti || a.soloPaesi)
    ? (v.voto === "pericolo" ? "attenzione" : "ok")
    : (v.voto === "pericolo" ? "attenzione" : v.voto);
  return { voto: giu, motivo: `${v.motivo}; ${frase}` };
}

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
  // Gruppi di oggetti e di servizi, e gli oggetti con indirizzo privato (le sorgenti interne non contano verso internet).
  const gruppi = new Map<string, string[]>();
  for (const nome of ["./objectgroup", "./servicegroup"]) {
    for (const [g, righe] of ini(f.get(nome))) gruppi.set(g.split(/\s/)[0], righe.map((r) => r.split("#")[0].trim()).filter(Boolean));
  }
  const indirizzi = new Map<string, string>();
  for (const nome of ["./Global/object", "./object"]) {
    const sez = ini(f.get(nome));
    for (const s of ["Host", "Network"]) for (const r of sez.get(s) ?? []) {
      const m = /^([^=\s]+)=([0-9.]+)/.exec(r);
      if (m) indirizzi.set(m[1], m[2]);
    }
  }
  const interno = (nome: string): boolean => {
    const g = gruppi.get(nome);
    if (g) return g.length > 0 && g.every(interno);
    const ip = indirizzi.get(nome);
    return !!ip && PRIVATO.test(ip);
  };
  const ctx: Contesto = { gruppi, porta };
  const voci: VoceEsposizione[] = [];
  const avvertenze: string[] = [];
  let spente = 0;

  // Slot dei filtri attivo.
  const attivo = valore(ini(f.get("./Filter/slotinfo")).get("Global"), "Active");
  const slot = attivo ? f.get(`./Filter/${attivo.padStart(2, "0")}`) : undefined;
  if (!slot) avvertenze.push("Slot dei filtri attivo non trovato: le pubblicazioni NAT non sono state lette.");
  const regole: RegolaFiltro[] = (ini(slot).get("Filter") ?? [])
    .filter((r) => !/^off\s/.test(r))
    .map(leggiRegola)
    .filter((r): r is RegolaFiltro => !!r)
    .map((r) => ({ ...r, sorgenti: r.sorgenti.filter((x) => !interno(x)) }))
    .filter((r) => r.sorgenti.length > 0);
  if (slot && !regole.length) avvertenze.push("Nessuna regola di filtro letta nello slot attivo: le pubblicazioni sono giudicate solo dal NAT.");
  const filtro = (dest: string, porte: string[]) => (regole.length ? raggiungibilita(regole, dest, porte, ctx) : null);
  for (const r of ini(slot).get("NAT") ?? []) {
    const m = /^(off\s+)?nat\b(.*?)\s->\s(.*)$/.exec(r);
    if (!m) continue;
    const prima = m[2], dopo = m[3];
    const pubblico = /\bto\s+(\S+)/.exec(prima)?.[1] ?? "";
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
    const v = votoFiltrato(porte.length ? votoInoltro(porte, nomi) : { voto: "pericolo" as Voto, motivo: "pubblica tutte le porte" }, filtro(pubblico, nomi));
    const commento = r.split("\t#")[1]?.trim() ?? /rulename\s+"([^"]+)"/.exec(dopo)?.[1] ?? null;
    voci.push({ tipo: "inoltro", cosa: "Pubblicazione NAT", porta: porte.join(", ") || "tutte", verso, ingresso: su ?? da, ...v, nota: commento });
  }

  // Amministrazione web e SSH: la lista degli indirizzi ammessi è quella di webadmin.
  const wa = ini(f.get("./webadmin"));
  const acl = (wa.get("ACL") ?? []).map((r) => r.split("\t#")[0].trim()).filter(Boolean);
  const tutti = acl.some((a) => /^any$/i.test(a));
  const ammessi = acl.length ? acl.join(", ") : "nessuna lista";
  // Le regole implicite (accese di fabbrica) ammettono la lista PRIMA del filtro: con Any dentro, la regola di filtro
  // che limita per paese non conta. Spente, decide il filtro verso Firewall_all.
  const impl = ini(f.get("./Filter/filter")).get("Config");
  const implicita = (k: string) => valore(impl, k) !== "0";
  const gestione = (cosa: string, nomePorta: string, chiave: string, base: Voto, extra: string) => {
    const p = porta(nomePorta);
    if (implicita(chiave) && tutti) {
      const r = filtro("Firewall_all", [nomePorta]);
      const anche = r && !r.mondo ? `; il filtro la limiterebbe (${descrivi(r)}), ma la regola implicita ${chiave} passa prima` : "";
      voci.push({ tipo: "gestione", cosa, porta: p, verso: null, ingresso: ammessi, voto: "pericolo",
        motivo: `la lista degli indirizzi ammessi contiene Any e la regola implicita ${chiave} è accesa: risponde a chiunque, internet compreso${anche}${extra}`, nota: null });
      return;
    }
    if (implicita(chiave)) {
      voci.push({ tipo: "gestione", cosa, porta: p, verso: null, ingresso: ammessi, voto: base, motivo: `ammessa solo da ${ammessi}${extra}`, nota: null });
      return;
    }
    const r = filtro("Firewall_all", [nomePorta]);
    const v = votoFiltrato({ voto: "pericolo", motivo: `regola implicita ${chiave} spenta, decide il filtro` }, r);
    voci.push({ tipo: "gestione", cosa, porta: p, verso: null, ingresso: null, voto: r ? (v.voto === "ok" ? base : v.voto) : base, motivo: `${v.motivo}${extra}`, nota: null });
  };
  if (valore(wa.get("Config"), "State") === "1") gestione("Amministrazione web", valore(wa.get("Config"), "TcpPort") ?? "https", "WebAdmin", "ok", "");
  const ssh = ini(f.get("./system")).get("SSH");
  if (valore(ssh, "State") === "1") {
    const conPassword = /\S/.test(valore(ssh, "Password") ?? "");
    gestione("SSH", valore(ssh, "Port") ?? "ssh", "Sshd", "attenzione", conPassword ? ", con password" : "");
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
