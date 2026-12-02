/**
 * Le sezioni del menu (Riccardo, 12/11/2026: «il menù mi sembra troppo ricco di opzioni… alcune sono davvero
 * accessorie… e alcune dovrebbero stare dentro altre opzioni»). Nel menu resta la prima pagina di ogni sezione; le
 * altre sono schede in cima alla pagina (`schede-sezione.tsx`). Gli indirizzi non cambiano: nessun collegamento si
 * rompe. Modulo puro.
 */
export interface SchedaSezione {
  href: string;
  etichetta: string;
  /** Parte della pagina (l'àncora dopo `#`): più schede possono aprire la stessa pagina su parti diverse. */
  ancora?: string;
  /** Parte della pagina scelta col parametro `?tab=` (Impostazioni): come l'àncora, ma l'àncora lì serve già ad altro. */
  tab?: string;
  /** Una riga verticale prima di questa scheda: comincia un gruppo. */
  stacco?: boolean;
  /** Nome del gruppo che comincia con questa scheda, scritto prima di lei. */
  gruppo?: string;
  /** Chi la vede: solo gli amministratori, o solo chi ha più di un'istanza. Senza, tutti. */
  per?: "admin" | "piu-istanze";
  /** Altri indirizzi che stanno sotto questa scheda senza averne una loro (es. `/settings/mdm` sotto «Moduli»). */
  anche?: readonly string[];
}
export interface Sezione { nome: string; schede: readonly SchedaSezione[] }

export const SEZIONI: readonly Sezione[] = [
// «Apparati» non ha più schede (Riccardo, 01/12/2026: «il menù è troppo ricco, ma nascondere le cose in un tab le
  // rende ancora più difficili… portare a menù le cose troppo nascoste nei tab»). L'elenco resta la voce «Apparati»;
  // «Cambiamenti» e «Classificazione» (prima «Attribuzione») sono voci di Network; «IP esclusi» è un'impostazione delle
  // scansioni e sta in Config. Gli indirizzi non cambiano.
  // «Cambiamenti» resta una sezione di una scheda sola per tenere sotto di sé la pagina di disponibilità e latenza
  // (`/analytics`, confluita qui il 14/11/2026): con una scheda sola la fila in cima non si disegna.
  { nome: "Cambiamenti", schede: [
    { href: "/network-changes", etichetta: "Cambiamenti", anche: ["/analytics"] },
  ] },
  // Topologia tiene solo i due modi di guardare i collegamenti e la pagina dei controlli (Riccardo, 01/12/2026, tavola
  // `docs/superpowers/plans/2026-12-01-topologia-tavola.html`). «Porte degli switch» (`/port-map`) e «Indirizzi e MAC»
  // (`/arp-table`) hanno un dato loro e sono voci di Network: non stanno più in questa fila.
  { nome: "Topologia", schede: [
    { href: "/topology", etichetta: "Mappa" },
    { href: "/topology/tavola", etichetta: "Tavola di cablaggio" },
    { href: "/topology/dati", etichetta: "Dati della mappa", stacco: true },
  ] },
  // DatIA Mon (Riccardo, 26/11/2026: «il punto di ingresso della gestione della integrazione»): le pagine di Zabbix in
  // una fila sola, le sei approvate da lui sulla tavola. «Aggiungi» è confluita in Apparati (filtro «Da aggiungere»).
  // «Per il cliente» esce da questa fila: la pagina del cliente ha il suo guscio, senza menu.
  { nome: "DatIA Mon", schede: [
    { href: "/zabbix/apparati", etichetta: "Apparati", per: "admin", anche: ["/zabbix/aggiungi"] },
    { href: "/zabbix/modelli", etichetta: "Modelli", per: "admin" },
    { href: "/zabbix/agenti", etichetta: "Agenti", per: "admin" },
    { href: "/zabbix", etichetta: "Abbinamenti" },
    { href: "/cliente/monitoring", etichetta: "Per il cliente" },
    { href: "/zabbix/centro", etichetta: "Centro e proxy", per: "admin" },
  ] },
  // «Credenziali» non ha più schede (Riccardo, 01/12/2026). «Controller di rete» (`/controllers`) ha un dato suo ed è una
  // voce del menu, sotto Credenziali. L'archivio delle password (`/archivio`, ADR 0043) è la voce «Password manager», di
  // primo livello accanto a VA: «è una cosa completamente separata… un prodotto che vive di vita propria, e potrebbe
  // stare completamente fuori come VA e altri moduli». Supera la scelta del 30/11 (Archivio scheda di Credenziali).
  { nome: "DHCP", schede: [
    { href: "/dhcp", etichetta: "DHCP" },
    { href: "/dhcp/sources", etichetta: "Sorgenti" },
  ] },
  // Aggiornamenti (prima «Patch Management»; Riccardo, 01/12/2026, tavola
  // `docs/superpowers/plans/2026-12-01-aggiornamenti-tavola.html`). Una fila sola: «Device» e «Software» erano un secondo
  // livello di schede dentro la Panoramica, ma sono tre modi di guardare lo stesso dato, come «Per CVE». «Operazioni
  // fatte» (prima «Storico») è un altro dato, il registro, e sta staccata. Gli indirizzi non cambiano; «Per programma»
  // ha un indirizzo nuovo, `/patch-management/software`, sopra il dettaglio di un programma che c'era già.
  { nome: "Aggiornamenti", schede: [
    { href: "/patch-management", etichetta: "Per computer" },
    { href: "/patch-management/software", etichetta: "Per programma" },
    { href: "/patch-management/cve", etichetta: "Per CVE" },
    { href: "/patch-management/history", etichetta: "Operazioni fatte", stacco: true },
  ] },
  // VA (Riccardo, 30/11/2026: «vorrei VA come voce di menù a parte, essendo un pacchetto separato… a livello di
  // sicurezza e network, come le credenziali»). Prima era la scheda «VA dall'Edge» di Scansioni, che ora è una pagina
  // sola (le scansioni interne) e non ha più schede. Qui arriveranno il rapporto dedicato e le pianificate.
  // Le schede sono quelle della tavola approvata il 30/11: il rapporto di ciò che ha trovato il VA, poi i modi di
  // lanciarlo, che prima erano una seconda fila dentro la pagina (`?tab=`; senza parametro si apre la prima).
  // Dal 02/12/2026 (Riccardo: «ha molti tab che dovrebbero essere separati in voci di menu. Quantomeno la visualizzazione
  // dei dati e la gestione delle scansioni… sono due cose completamente diverse») VA è un gruppo del menu con una voce
  // per pagina: il rapporto (i dati), la nuova scansione, le pianificate, il registro degli impianti, la configurazione
  // di Edge. In cima resta una fila sola, i due modi di lanciare una scansione. Gli indirizzi non cambiano.
  { nome: "VA", schede: [
    { href: "/vulnerabilities/scansioni/rapporto", etichetta: "Rapporto" },
  ] },
  { nome: "Nuova scansione VA", schede: [
    { href: "/vulnerabilities/scansioni", etichetta: "Per tipo di apparato", tab: "device" },
    { href: "/vulnerabilities/scansioni", etichetta: "Un profilo su più reti", tab: "profilo" },
  ] },
  { nome: "Scansioni VA pianificate", schede: [
    { href: "/vulnerabilities/scansioni", etichetta: "Pianificate e ultime", tab: "piano" },
  ] },
  { nome: "Registro impianti VA", schede: [
    { href: "/vulnerabilities/scansioni", etichetta: "Registro impianti", tab: "registro" },
  ] },
// «Rete» non c'è più (Riccardo, 01/12/2026: «si potrebbe separare in voci dedicate… Porte e servizi, Traffico e
  // un'altra voce»): le sue sei schede erano tre fonti diverse messe in fila, sotto Sicurezza, con una fila di gruppi in
  // cima a ogni pagina che lui stesso non capiva più. Ora sono tre voci di Network, una per fonte: «Porte e servizi»
  // (le scansioni di IPAM) e «Traffico» (collector e flussi degli apparati) sono pagine a sé, senza schede in cima;
  // «Rete rilevata» è tutto ciò che viene dalla sonda sul trunk. La prima delle sue schede è quella che si apre senza
  // àncora. Gli indirizzi non cambiano.
  { nome: "Rete rilevata", schede: [
    { href: "/arp-table/trunk", etichetta: "Allarmi di rete", ancora: "sicurezza" },
    { href: "/arp-table/trunk", etichetta: "VLAN e indirizzi", ancora: "reti" },
    { href: "/arp-table/trunk", etichetta: "Apparati annunciati", ancora: "annunci" },
    { href: "/segmentazione", etichetta: "Chi raggiunge cosa", stacco: true },
  ] },
  // Protezione dell'installazione (Riccardo, 25/11/2026; ADR 0041): cosa è chiuso, cosa resta debole. Solo admin.
  // Le schede che si leggono soltanto più «Chi può collegarsi» (tappa 2); Esche, Tentativi e Registro arrivano dopo.
  { nome: "Protezione", schede: [
    { href: "/protezione", etichetta: "Stato della protezione", per: "admin" },
    { href: "/protezione/porte", etichetta: "Porte presentate", per: "admin" },
    { href: "/protezione/accessi", etichetta: "Chi può collegarsi", per: "admin" },
    { href: "/protezione/utenti", etichetta: "Utenti", per: "admin" },
    { href: "/protezione/sistemi", etichetta: "Sistemi remoti", per: "admin" },
    { href: "/protezione/moduli", etichetta: "Moduli e container", per: "admin" },
  ] },
  // Esche e tentativi (Riccardo, 01/12/2026: «il menù protezione… riguarda più la protezione di IPAM, quindi nelle
  // impostazioni… al limite le esche e i risultati sono sotto sicurezza»). Dal menu Sicurezza si apre questa fila;
  // «Protezione» (le sei schede qui sopra) si apre dal menu accanto a Impostazioni e Config. Gli indirizzi non cambiano.
  // «Honeypot» dal 01/12/2026 (Riccardo: «anche se è inglese è più chiaro»): prima «Esche e tentativi».
  { nome: "Honeypot", schede: [
    { href: "/protezione/esche", etichetta: "Esche", per: "admin" },
    { href: "/protezione/tentativi", etichetta: "Tentativi e blocchi", per: "admin" },
  ] },
  // Impostazioni e Config (Riccardo, 14/11/2026). Prima: «uniformare i tab… utenti, aggiornamenti, moduli, istanza sono
  // fondamentali», «inserendo dentro impostazioni anche le voci di menù opzioni e schedulazioni». Poi: «avere un menù
  // impostazioni per le voci ad uso anche clienti o più generali, e un config dove ci sono davvero le cose che solo un
  // admin può conoscere, come porte, config particolari» → «Due voci» (ADR 0038). Le schede di `/settings` si scelgono
  // con `?tab=`; la prima di Impostazioni è quella che si apre senza parametro.
  { nome: "Impostazioni", schede: [
    { href: "/settings", etichetta: "Utenti", tab: "utenti", per: "admin" },
    { href: "/settings", etichetta: "Aggiornamenti", tab: "aggiornamenti" },
    { href: "/settings", etichetta: "Moduli", tab: "moduli", anche: ["/settings/moduli", "/settings/mdm"] },
    { href: "/settings", etichetta: "Istanza", tab: "istanza", per: "piu-istanze" },
    { href: "/settings/opzioni", etichetta: "Opzioni", stacco: true },
    { href: "/settings/schedulazioni", etichetta: "Schedulazioni" },
    { href: "/settings", etichetta: "Notifiche", tab: "notifiche", stacco: true },
  ] },
  { nome: "Config", schede: [
    { href: "/settings", etichetta: "Scansione", tab: "scansione", per: "admin" },
    // Qui dal 01/12/2026 (prima scheda di «Apparati»): è una regola delle scansioni, non una vista della rete.
    { href: "/excluded-ips", etichetta: "IP esclusi", per: "admin" },
    { href: "/settings", etichetta: "Identificazione", tab: "identificazione", per: "admin", anche: ["/settings/snmp-profiles", "/settings/classifications"] },
    { href: "/settings", etichetta: "Alert sicurezza", tab: "alert-sicurezza", per: "admin" },
    { href: "/settings", etichetta: "HTTPS", tab: "https", per: "admin", stacco: true },
    { href: "/settings", etichetta: "Sistema", tab: "sistema", per: "admin", anche: ["/settings/transfer", "/settings/vault"] },
    { href: "/settings/cosa-esce", etichetta: "Cosa esce", per: "admin" },
  ] },
];

const sta = (percorso: string, href: string): boolean => percorso === href || percorso.startsWith(`${href}/`);

/**
 * La sezione e la scheda di un indirizzo: vince l'indirizzo più lungo (`/arp-table/trunk` non è «Tabella ARP»). Fra le
 * schede della stessa pagina sceglie quella con l'àncora data; senza àncora, o con una sconosciuta, la prima.
 */
export function sezioneDelPercorso(percorso: string, ancora?: string | null, tab?: string | null): { sezione: Sezione; scheda: SchedaSezione } | null {
  const tutte = SEZIONI.flatMap((sezione) => sezione.schede.map((scheda) => ({ sezione, scheda })));
  // Quanto è lungo l'indirizzo della scheda che contiene questo percorso (0 = non lo contiene): il suo o uno di `anche`.
  const lungo = (x: SchedaSezione): number => Math.max(0, ...[x.href, ...(x.anche ?? [])].filter((h) => sta(percorso, h)).map((h) => h.length));
  let migliore: { sezione: Sezione; scheda: SchedaSezione } | null = null;
  let record = 0;
  for (const c of tutte) {
    const n = lungo(c.scheda);
    if (n > record) { migliore = c; record = n; }
  }
  if (!migliore) return null;
  // Più schede sulla stessa pagina, anche di sezioni diverse (Impostazioni e Config stanno tutte e due su `/settings`):
  // sceglie l'àncora o il `tab`. Vale solo se il percorso è proprio quella pagina, non un indirizzo di `anche`.
  if (record !== migliore.scheda.href.length) return migliore;
  const stessaPagina = tutte.filter((c) => c.scheda.href === migliore.scheda.href);
  return stessaPagina.find((c) => (c.scheda.ancora && c.scheda.ancora === ancora) || (c.scheda.tab && c.scheda.tab === tab)) ?? stessaPagina[0];
}

/** Indirizzo completo di una scheda, àncora compresa. */
export function indirizzoScheda(s: SchedaSezione): string {
  if (s.tab) return `${s.href}?tab=${s.tab}`;
  return s.ancora ? `${s.href}#${s.ancora}` : s.href;
}

/**
 * La voce di menu `href` è accesa su questo indirizzo? Dentro una sezione si accende solo la sua prima pagina (su
 * «Tabella ARP» si accende «Topologia»); `null` = l'indirizzo non è in una sezione, decide chi chiama.
 */
export function voceAccesaDallaSezione(percorso: string, href: string): boolean | null {
  const s = sezioneDelPercorso(percorso);
  return s ? s.sezione.schede[0].href === href : null;
}

/** Il nome della sezione di un indirizzo, col `tab`: al menu serve per accendere «Impostazioni» o «Config», che stanno sulla stessa pagina. */
export function nomeSezione(percorso: string, tab?: string | null): string | null {
  return sezioneDelPercorso(percorso, null, tab)?.sezione.nome ?? null;
}
