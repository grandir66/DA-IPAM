/**
 * Esposizione di un MikroTik dal testo di `/export` normalizzato (01/12/2026). L'export compatto scrive solo ciò che
 * differisce dai valori di fabbrica: un servizio di `/ip service` non nominato è acceso, sulla porta di fabbrica e senza
 * restrizione d'indirizzo. Modulo puro.
 */
import type { Esposizione, VoceEsposizione, Voto } from "./tipi";
import { votoInoltro } from "./voto";

interface Comando { verbo: string; nome: string | null; kv: Record<string, string> }

/** `add a=1 b="x y" c=\"z\"` → coppie; `set ftp disabled=yes` → nome «ftp». */
export function leggiComando(riga: string): Comando | null {
  const m = /^(add|set)\s+(.*)$/.exec(riga.trim());
  if (!m) return null;
  let resto = m[2];
  let nome: string | null = null;
  const find = /^\[\s*find[^\]]*\]\s*/.exec(resto);
  if (find) resto = resto.slice(find[0].length);
  else {
    const n = /^([A-Za-z0-9_.-]+)(\s+|$)(?!=)/.exec(resto);
    if (n && !resto.startsWith(`${n[1]}=`)) { nome = n[1]; resto = resto.slice(n[0].length); }
  }
  const kv: Record<string, string> = {};
  const re = /([A-Za-z0-9_.-]+)=("(?:[^"\\]|\\.)*"|\S*)/g;
  let t: RegExpExecArray | null;
  while ((t = re.exec(resto))) kv[t[1]] = t[2].startsWith('"') ? t[2].slice(1, -1).replace(/\\(.)/g, "$1") : t[2];
  return { verbo: m[1], nome, kv };
}

/** Sezione → comandi, nell'ordine in cui compaiono. */
export function sezioni(testo: string): Map<string, Comando[]> {
  const out = new Map<string, Comando[]>();
  let cur: string | null = null;
  for (const riga of testo.split("\n")) {
    if (riga.startsWith("/")) { cur = riga.trim(); if (!out.has(cur)) out.set(cur, []); continue; }
    if (!cur || riga.startsWith("#")) continue;
    const c = leggiComando(riga);
    if (c) out.get(cur)!.push(c);
  }
  return out;
}

const PRIVATO = /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|127\.|169\.254\.|100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\.)/;
const acceso = (kv: Record<string, string>) => kv.disabled !== "yes";

/** Servizi di `/ip service` coi valori di fabbrica di RouterOS 7: [porta, acceso di fabbrica, in chiaro]. */
const SERVIZI: Record<string, [number, boolean, boolean]> = {
  telnet: [23, true, true], ftp: [21, true, true], www: [80, true, true], ssh: [22, true, false],
  "www-ssl": [443, false, false], api: [8728, true, true], winbox: [8291, true, false], "api-ssl": [8729, true, false],
};

const NOMI_SERVIZI: Record<string, string> = {
  telnet: "Telnet", ftp: "FTP", www: "Web (www)", ssh: "SSH", "www-ssl": "Web cifrato (www-ssl)", api: "API", winbox: "Winbox", "api-ssl": "API cifrata",
};

export function esposizioneMikrotik(testo: string): Esposizione {
  const s = sezioni(testo);
  const tutti = (sez: string) => (s.get(sez) ?? []).filter((c) => acceso(c.kv));
  const avvertenze: string[] = [];
  const voci: VoceEsposizione[] = [];
  let spente = 0;

  // Interfacce verso internet: liste col nome che lo dice, più quelle con indirizzo pubblico o client PPPoE.
  const listeWan = new Set(tutti("/interface list").map((c) => c.kv.name).filter((n) => n && /wan|internet|isp/i.test(n)));
  const ifWan = new Set(tutti("/interface list member").filter((c) => listeWan.has(c.kv.list)).map((c) => c.kv.interface));
  const pubblici = tutti("/ip address").filter((c) => c.kv.address && !PRIVATO.test(c.kv.address));
  const pppoe = tutti("/interface pppoe-client");
  const dhcpWan = tutti("/ip dhcp-client").filter((c) => ifWan.has(c.kv.interface));
  pubblici.forEach((c) => ifWan.add(c.kv.interface));
  pppoe.forEach((c) => c.kv.name && ifWan.add(c.kv.name));
  let suInternet: Esposizione["suInternet"];
  let perche: string;
  if (pubblici.length) { suInternet = "si"; perche = `indirizzo pubblico su ${pubblici.map((c) => c.kv.interface).join(", ")}`; }
  else if (pppoe.length) { suInternet = "si"; perche = "collegamento PPPoE verso il fornitore"; }
  else if (dhcpWan.length) { suInternet = "non_so"; perche = "indirizzo dal fornitore via DHCP: pubblico o no dipende dalla linea"; }
  else { suInternet = "no"; perche = "nessun indirizzo pubblico né PPPoE: il router sta dietro un altro apparato"; }

  // Filtro in ingresso: una regola che scarta tutto quello che arriva dalla WAN (o tutto) sulla catena input.
  const input = tutti("/ip firewall filter").filter((c) => c.kv.chain === "input");
  const filtroWan = input.some((c) => (c.kv.action === "drop" || c.kv.action === "reject") && !c.kv["src-address"] && !c.kv["src-address-list"] && !c.kv["dst-port"] && !c.kv.protocol
    && (!c.kv["in-interface"] && !c.kv["in-interface-list"] || ifWan.has(c.kv["in-interface"]) || listeWan.has(c.kv["in-interface-list"]) || c.kv["in-interface-list"] === "!LAN"));
  const esposto = suInternet !== "no" && !filtroWan;

  // Port forward.
  for (const c of s.get("/ip firewall nat") ?? []) {
    if (c.kv.chain !== "dstnat" || !["dst-nat", "netmap"].includes(c.kv.action ?? "")) continue;
    if (!acceso(c.kv)) { spente++; continue; }
    const porte = (c.kv["dst-port"] ?? "").split(",").filter(Boolean);
    const proto = c.kv.protocol ?? "tutti i protocolli";
    const v = porte.length ? votoInoltro(porte) : { voto: "pericolo" as Voto, motivo: "inoltra tutte le porte" };
    voci.push({
      tipo: "inoltro", cosa: "Port forward", porta: porte.length ? porte.map((p) => `${p}/${proto}`).join(", ") : `tutte/${proto}`,
      verso: [c.kv["to-addresses"], c.kv["to-ports"]].filter(Boolean).join(":") || null,
      ingresso: c.kv["in-interface-list"] ?? c.kv["in-interface"] ?? (c.kv["dst-address"] ? `verso ${c.kv["dst-address"]}` : null),
      ...v, nota: c.kv.comment ?? null,
    });
  }

  // UPnP: di fabbrica spento.
  const upnp = (s.get("/ip upnp") ?? []).find((c) => c.verbo === "set");
  if (upnp?.kv.enabled === "yes") {
    const est = tutti("/ip upnp interfaces").filter((c) => c.kv.type === "external").map((c) => c.kv.interface);
    voci.push({ tipo: "upnp", cosa: "UPnP", porta: null, verso: null, ingresso: est.join(", ") || null,
      voto: est.length ? "pericolo" : "attenzione",
      motivo: est.length ? "i dispositivi interni possono aprirsi da soli porte verso internet" : "UPnP acceso, senza interfaccia esterna dichiarata", nota: null });
  }

  // Servizi di gestione del router.
  const impostati = new Map((s.get("/ip service") ?? []).filter((c) => c.nome).map((c) => [c.nome!, c.kv]));
  for (const [nome, [portaFabbrica, accesoFabbrica, chiaro]] of Object.entries(SERVIZI)) {
    const kv = impostati.get(nome) ?? {};
    const on = kv.disabled === undefined ? accesoFabbrica : kv.disabled !== "yes";
    if (!on) continue;
    const da = kv["available-from"] ?? kv.address ?? "";
    const ristretto = da !== "" && !/(^|,)0\.0\.0\.0\/0(,|$)/.test(da);
    let voto: Voto, motivo: string;
    if (ristretto) { voto = "ok"; motivo = `ammesso solo da ${da}`; }
    else if (esposto) { voto = "pericolo"; motivo = `aperto a qualunque indirizzo e il router è su internet senza filtro in ingresso${chiaro ? "; in più viaggia in chiaro" : ""}`; }
    else if (suInternet !== "no") { voto = "attenzione"; motivo = "aperto a qualunque indirizzo: lo protegge solo il filtro in ingresso"; }
    else { voto = chiaro ? "attenzione" : "ok"; motivo = chiaro ? "raggiungibile solo dalla rete interna, ma in chiaro" : "raggiungibile solo dalla rete interna"; }
    voci.push({ tipo: "gestione", cosa: NOMI_SERVIZI[nome] ?? nome,
      porta: `${kv.port ?? portaFabbrica}/tcp`, verso: null, ingresso: ristretto ? da : "qualunque indirizzo", voto, motivo, nota: null });
  }

  // DNS che risponde a chi lo interroga.
  const dns = (s.get("/ip dns") ?? []).find((c) => c.verbo === "set");
  if (dns?.kv["allow-remote-requests"] === "yes") {
    voci.push({ tipo: "dns", cosa: "DNS per gli altri", porta: "53/udp", verso: null, ingresso: null,
      voto: esposto ? "pericolo" : "ok",
      motivo: esposto ? "DNS aperto su internet: si presta ad attacchi di amplificazione" : suInternet === "no" ? "risponde solo dalla rete interna" : "risponde alle richieste; da internet lo ferma il filtro in ingresso", nota: null });
  }

  for (const [sez, cosa] of [["/ip proxy", "Proxy web"], ["/ip socks", "Proxy SOCKS"]] as const) {
    const c = (s.get(sez) ?? []).find((x) => x.verbo === "set");
    if (c?.kv.enabled !== "yes") continue;
    voci.push({ tipo: "proxy", cosa, porta: c.kv.port ? `${c.kv.port}/tcp` : null, verso: null, ingresso: null,
      voto: esposto ? "pericolo" : "attenzione", motivo: esposto ? "proxy aperto su internet" : "proxy acceso: va limitato alla rete interna", nota: null });
  }

  // Server VPN.
  const vpn = (cosa: string, porta: string | null, voto: Voto, motivo: string, nota: string | null = null) =>
    voci.push({ tipo: "vpn", cosa, porta, verso: null, ingresso: null, voto, motivo, nota });
  const setAcceso = (sez: string) => (s.get(sez) ?? []).find((c) => c.verbo === "set" && c.kv.enabled === "yes");
  if (setAcceso("/interface pptp-server server")) vpn("Server PPTP", "1723/tcp", "pericolo", "PPTP ha una cifratura rotta da anni");
  const l2tp = setAcceso("/interface l2tp-server server");
  if (l2tp) vpn("Server L2TP", "1701/udp", l2tp.kv["use-ipsec"] === "required" ? "ok" : "attenzione", l2tp.kv["use-ipsec"] === "required" ? "L2TP con IPsec obbligatorio" : "L2TP senza IPsec obbligatorio");
  const sstp = setAcceso("/interface sstp-server server");
  if (sstp) vpn("Server SSTP", `${sstp.kv.port ?? 443}/tcp`, "ok", "VPN su TLS");
  const ovpnVecchio = setAcceso("/interface ovpn-server server");
  const ovpnNuovi = (s.get("/interface ovpn-server server") ?? []).filter((c) => c.verbo === "add" && acceso(c.kv));
  if (ovpnVecchio || ovpnNuovi.length) vpn("Server OpenVPN", `${(ovpnVecchio ?? ovpnNuovi[0]).kv.port ?? 1194}/${(ovpnVecchio ?? ovpnNuovi[0]).kv.protocol ?? "tcp"}`, "ok", ovpnNuovi.length && !ovpnVecchio ? "server configurato (stato acceso o spento da verificare sull'apparato)" : "server acceso", ovpnNuovi[0]?.kv.name ?? null);
  for (const w of tutti("/interface wireguard")) if (w.kv["listen-port"]) vpn("WireGuard", `${w.kv["listen-port"]}/udp`, "ok", "VPN moderna", w.kv.name ?? null);
  const peer = tutti("/ip ipsec peer");
  if (peer.length) vpn("IPsec", "500,4500/udp", "ok", `${peer.length} ${peer.length === 1 ? "tunnel" : "tunnel"} configurati`);

  if (suInternet === "non_so") avvertenze.push("Non si sa se l'indirizzo della linea è pubblico: i voti dei servizi lo trattano come esposto.");
  if (suInternet !== "no" && filtroWan) avvertenze.push("C'è un filtro in ingresso che scarta il traffico dalla WAN; l'ordine delle regole non è stato verificato.");
  return { suInternet, perche, voci, spente, avvertenze };
}
