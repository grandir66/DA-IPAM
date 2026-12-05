/**
 * I moduli che il cliente non ha attivato si vedono lo stesso, in grigio, per farli conoscere (Riccardo, 05/12/2026:
 * «mi piacerebbe che i moduli non attivi venissero comunque visualizzati 'greyed' per invogliare gli utenti alla
 * sottoscrizione», «vale per tutto», «datia, esva, eset… anche wazuh», «EDGE»). Tavola
 * `docs/superpowers/tavole/2026-12-05-moduli-da-attivare.html`: voce «da attivare» nel menu, pagina del modulo
 * (`/moduli/<chiave>`), riquadro in fondo alla Dashboard. Supera «i moduli si vedono se acquistati» (01/12).
 *
 * Pura e senza import lato server: la usano il menu (client), la pagina e la Dashboard.
 */

export type ChiaveDaAttivare =
  | "eset"
  | "esva"
  | "wazuh"
  | "zabbix"
  | "edge"
  | "patch_management"
  | "password_manager"
  | "network_services";

export interface NumeroEsempio { etichetta: string; numero: string; sotto: string }

export interface ProdottoDaAttivare {
  chiave: ChiaveDaAttivare;
  nome: string;
  /** Una riga: cosa fa. */
  cosa: string;
  vedresti: string;
  serve: string;
  /** Numeri d'esempio dell'anteprima grigia: mai del cliente, e la pagina lo scrive. */
  esempio: readonly NumeroEsempio[];
}

export const PRODOTTI_DA_ATTIVARE: Readonly<Record<ChiaveDaAttivare, ProdottoDaAttivare>> = {
  eset: {
    chiave: "eset", nome: "Endpoint Security",
    cosa: "L'antivirus ESET dei computer del cliente: macchine protette, incidenti, vulnerabilità e patch, con lo storico.",
    vedresti: "quali computer sono protetti e quali no, gli incidenti aperti, le vulnerabilità alte e le patch da installare",
    serve: "il servizio Endpoint Security di Domarc; i dati arrivano da soli dalla console ESET, niente da installare qui",
    esempio: [
      { etichetta: "Macchine protette", numero: "93", sotto: "su 98 con l'agente" },
      { etichetta: "Incidenti aperti", numero: "4", sotto: "ultimi 30 giorni" },
      { etichetta: "Vulnerabilità alte", numero: "37", sotto: "da sistemare" },
      { etichetta: "Patch", numero: "112", sotto: "disponibili" },
    ],
  },
  esva: {
    chiave: "esva", nome: "Mail Security",
    cosa: "La posta del cliente filtrata dall'ESVA: messaggi fermati, quarantena, protezione dei domini, con lo storico.",
    vedresti: "quanta posta passa, cosa viene fermato e perché, chi manda spam ai tuoi domini",
    serve: "il servizio Mail Security di Domarc; i dati arrivano da soli, niente da installare",
    esempio: [
      { etichetta: "Posta passata", numero: "8.494", sotto: "in 14 giorni" },
      { etichetta: "Fermati", numero: "1.064", sotto: "spam, virus, phishing" },
      { etichetta: "Virus", numero: "12", sotto: "allegati infetti" },
      { etichetta: "In quarantena", numero: "188", sotto: "ultimi 31 giorni" },
    ],
  },
  wazuh: {
    chiave: "wazuh", nome: "SIEM",
    cosa: "Gli eventi di sicurezza dei server e dei computer raccolti da Wazuh: accessi falliti, modifiche sospette, allarmi.",
    vedresti: "gli allarmi di sicurezza in un posto solo, chi prova a entrare e dove, cosa cambia sui server",
    serve: "il servizio SIEM di Domarc, con l'agente Wazuh sui computer da seguire",
    esempio: [
      { etichetta: "Allarmi", numero: "581", sotto: "ultime 24 ore" },
      { etichetta: "Gravi", numero: "7", sotto: "da guardare" },
      { etichetta: "Accessi falliti", numero: "143", sotto: "ultime 24 ore" },
      { etichetta: "Agenti", numero: "42", sotto: "collegati" },
    ],
  },
  zabbix: {
    chiave: "zabbix", nome: "DatIA Mon",
    cosa: "Il monitoraggio degli apparati: chi è giù, cosa si sta riempiendo, le anomalie, con il cruscotto.",
    vedresti: "le anomalie aperte e quanto sono gravi, la disponibilità degli apparati importanti",
    serve: "il servizio DatIA Mon di Domarc; il collegamento lo prepara Domarc",
    esempio: [
      { etichetta: "Anomalie aperte", numero: "9", sotto: "3 gravi" },
      { etichetta: "Apparati seguiti", numero: "64", sotto: "in monitoraggio" },
      { etichetta: "Disponibilità", numero: "99,7%", sotto: "ultimi 30 giorni" },
      { etichetta: "Avvisi", numero: "21", sotto: "ultima settimana" },
    ],
  },
  edge: {
    chiave: "edge", nome: "Edge",
    cosa: "La sonda Edge nella rete del cliente: scansioni di vulnerabilità (VA), inventario dei programmi, servizi esposti.",
    vedresti: "le vulnerabilità critiche e alte di ogni apparato, l'ultima scansione, cosa è esposto",
    serve: "il servizio VA di Domarc, con la sonda Edge installata nella rete",
    esempio: [
      { etichetta: "Ultima scansione", numero: "ieri", sotto: "312 indirizzi" },
      { etichetta: "Critiche", numero: "14", sotto: "su 9 apparati" },
      { etichetta: "Alte", numero: "86", sotto: "da sistemare" },
      { etichetta: "Servizi esposti", numero: "23", sotto: "porte aperte" },
    ],
  },
  patch_management: {
    chiave: "patch_management", nome: "Aggiornamenti",
    cosa: "Gli aggiornamenti dei programmi sui computer Windows, con Chocolatey: cosa manca e cosa è stato fatto.",
    vedresti: "quali computer hanno programmi vecchi, quali CVE chiude un aggiornamento, le operazioni fatte e fallite",
    serve: "il servizio Aggiornamenti di Domarc; si prepara un computer alla volta",
    esempio: [
      { etichetta: "Computer seguiti", numero: "18", sotto: "Windows" },
      { etichetta: "Da aggiornare", numero: "11", sotto: "programmi vecchi" },
      { etichetta: "CVE chiuse", numero: "57", sotto: "dall'aggiornamento" },
      { etichetta: "Fallite", numero: "1", sotto: "ultimi 7 giorni" },
    ],
  },
  password_manager: {
    chiave: "password_manager", nome: "Password manager",
    cosa: "L'archivio delle password delle persone, con le serrature per utente.",
    vedresti: "le password condivise del lavoro in un posto solo, chi può vedere cosa",
    serve: "il servizio Password manager di Domarc",
    esempio: [
      { etichetta: "Password", numero: "214", sotto: "nell'archivio" },
      { etichetta: "Persone", numero: "12", sotto: "con accesso" },
      { etichetta: "Condivise", numero: "38", sotto: "fra più persone" },
      { etichetta: "Vecchie", numero: "9", sotto: "oltre un anno" },
    ],
  },
  network_services: {
    chiave: "network_services", nome: "Network Services",
    cosa: "DNS e DHCP della rete del cliente letti e tenuti in ordine: ambiti, indirizzi assegnati, prenotazioni.",
    vedresti: "gli indirizzi assegnati e liberi, le prenotazioni, i conflitti",
    serve: "il servizio Network Services di Domarc",
    esempio: [
      { etichetta: "Ambiti DHCP", numero: "6", sotto: "attivi" },
      { etichetta: "Assegnati", numero: "412", sotto: "indirizzi" },
      { etichetta: "Prenotazioni", numero: "58", sotto: "fisse" },
      { etichetta: "Conflitti", numero: "2", sotto: "da guardare" },
    ],
  },
};

export function prodottoDaAttivare(chiave: string): ProdottoDaAttivare | null {
  return Object.prototype.hasOwnProperty.call(PRODOTTI_DA_ATTIVARE, chiave)
    ? PRODOTTI_DA_ATTIVARE[chiave as ChiaveDaAttivare]
    : null;
}

export const hrefDaAttivare = (chiave: ChiaveDaAttivare): string => `/moduli/${chiave}`;

/** Indirizzo a cui scrive «Chiedi informazioni a Domarc» (lo stesso del supporto già usato nel programma). */
export const CONTATTO_DOMARC = "support@domarc.it";

export function mailInformazioni(p: ProdottoDaAttivare, cliente: string | null): string {
  const oggetto = `Informazioni sul modulo ${p.nome}${cliente ? ` — cliente ${cliente}` : ""}`;
  return `mailto:${CONTATTO_DOMARC}?subject=${encodeURIComponent(oggetto)}`;
}

/** Pura. I riquadri della Dashboard dei moduli spenti che hanno una pagina «da attivare». */
export function daAttivareDaiRiquadri(moduliSpenti: readonly (string | undefined)[]): ProdottoDaAttivare[] {
  const visti = new Set<string>();
  const out: ProdottoDaAttivare[] = [];
  for (const m of moduliSpenti) {
    const p = m ? prodottoDaAttivare(m) : null;
    if (p && !visti.has(p.chiave)) { visti.add(p.chiave); out.push(p); }
  }
  return out;
}
