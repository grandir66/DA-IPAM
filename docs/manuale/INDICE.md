# DA-IPAM — il prodotto

*Questa è la prima pagina del manuale. Ogni pagina del programma ha la sua guida, che si apre col **?** in alto a
destra della pagina stessa; qui c'è il quadro d'insieme e l'elenco di tutte le voci del menu, con il rimando alla
guida di ciascuna.*

## Che cos'è DA-IPAM

DA-IPAM è il programma che Domarc installa presso un cliente per **sapere cosa c'è nella sua rete, com'è fatto e
quanto è esposto**. Gira su una piccola macchina dedicata (l'«appliance»), dentro la rete del cliente, e da lì:

- **trova** ogni apparato collegato: PC, telefoni, stampanti, server, switch, access point, telecamere, impianti;
- **lo riconosce**: che cos'è, chi lo produce, che sistema ha, su quale porta dello switch è attaccato, chi lo usa;
- **ne tiene l'inventario**: asset, assegnatari, ubicazioni, licenze, software installato, servizi critici per NIS2;
- **ne controlla la sicurezza**: vulnerabilità, porte aperte e servizi esposti, segmentazione fra le reti, traffico
  anomalo, salute di Active Directory, aggiornamenti mancanti;
- **lo tiene d'occhio nel tempo**: cosa cambia, cosa si spegne, cosa compare di nuovo.

Un'installazione corrisponde a un cliente. Chi entra vede i dati di quel cliente; i tecnici Domarc possono avere
un'installazione con più profili cliente.

## Come è organizzato

In cima al menu a sinistra c'è la [Dashboard](pagine/dashboard.md), poi i gruppi. Ognuno risponde a una domanda.

| Area › gruppo | La domanda | Dove si comincia |
|---|---|---|
| Rete › **Indirizzi** | Quali subnet e indirizzi ci sono? DNS e DHCP funzionano? | [Subnet](pagine/networks.md) |
| Rete › **Apparati** | Cosa c'è nella rete, di che asset si tratta e cosa è cambiato? | [Apparati](pagine/discovery.md) |
| Rete › **Assegnazione** | Chi usa un apparato e dove sta? | [Abbinamenti](pagine/inventory-abbinamenti.md) |
| Rete › **Collegamenti** | Com'è collegata, e su quale porta sta ciascun apparato? | [Topologia](pagine/topology.md) |
| Rete › **Traffico** | Cosa passa in rete? | [Traffico](pagine/traffico.md) |
| Rete › **Dominio** | Com'è fatto Active Directory e quanto è sicuro? | [Active Directory](pagine/active-directory.md) |
| Sicurezza › **Sicurezza** | Cosa c'è da sistemare e quanto è esposta la rete? | [Findings](pagine/vulnerabilities.md) |
| Sicurezza › **VA** | Cosa trovano le scansioni di vulnerabilità, e sono state fatte? | [Rapporto](pagine/vulnerabilities-scansioni-rapporto.md) |
| Sicurezza › **Endpoint Security**, **Mail Security**, **SIEM** | Cosa vedono ESET sulle postazioni, il filtro della posta e Wazuh sui log? | [SIEM](pagine/siem.md) |
| Gestione › **DatIA Mon** | Gli apparati monitorati stanno bene? | [Cruscotto](pagine/cliente-monitoring.md) |
| Gestione › **NIS2** | Cosa chiede la norma: registro degli asset, servizi critici, licenze | [Inventario NIS2](pagine/inventory.md) |
| Gestione › **Console esterne** | le console dei prodotti collegati, in una scheda nuova | [Impostazioni › Moduli](pagine/settings.md#moduli) |
| **Sistema** | Cosa sta girando, com'è configurata e difesa l'installazione, con quali credenziali entra negli apparati? | [Impostazioni](pagine/settings.md) |

**Aggiornamenti**, **Controllo remoto** e **Password manager** sono voci a sé sotto Gestione. Un modulo non ancora
attivo può comparire come voce che porta alla sua [pagina di presentazione](pagine/moduli-chiave.md).

Quello che vale in tutte le pagine (il menu, le schede, la ricerca e i filtri, le colonne, il tasto destro sulle
righe, la selezione di più righe, i segni e i colori) è spiegato una volta sola nelle
[parti comuni dell'interfaccia](INTERFACCIA.md).

Alcune pagine hanno in cima una **fila di schede**: sono viste della stessa sezione, e ognuna ha la sua parte di
guida.

## I moduli

Alcune funzioni dipendono da moduli che si accendono per cliente, da [Impostazioni › Moduli](pagine/settings.md#moduli).
Senza il modulo la voce del menu resta grigia.

- **Scanner-Edge**: la sonda di vulnerability assessment (Greenbone) che fa le scansioni profonde.
- **Patch Management**: aggiornamenti mancanti e CVE per apparato e per software.
- **Network Services**: controllo dei servizi DNS e DHCP.
- **LibreNMS** e **Zabbix**: monitoraggio degli apparati nel tempo.
- **Graylog** e **Wazuh** (nel menu **SIEM**): raccolta dei log e allarmi di sicurezza.
- **Endpoint Security** (ESET) e **Mail Security** (filtro della posta ESVA): i dati del cliente letti da DA-Link.
- **Password manager**: l'archivio delle password delle persone.
- **MeshCentral**: controllo remoto dei computer.
- **Inventory Agent (GLPI)**: inventario letto dall'interno dei computer.
- **Inventario NIS2**: asset, servizi critici e classificazione richiesti dalla norma.
- **Controller UniFi** e **MDM (Headwind)**: dati dai controller Wi-Fi e dai telefoni aziendali.

## Rete

- **Indirizzi**: [Subnet](pagine/networks.md), le reti del cliente, da cui si aggiunge una rete e si decide come
  scansionarla (ognuna ha la sua [pagina di dettaglio](pagine/networks-id.md)); [Indirizzi e MAC](pagine/arp-table.md),
  quale MAC ha quale indirizzo e quale aveva prima. Col modulo acceso, [Servizi DNS e DHCP](pagine/network-services.md),
  [DNS](pagine/dns.md) e [DHCP](pagine/dhcp.md) con le sue [sorgenti](pagine/dhcp-sources.md).
- **Apparati**: [Apparati](pagine/discovery.md), l'elenco di tutto quello che c'è in rete, ognuno con la sua
  [scheda](pagine/objects-id.md); [Asset](pagine/inventory.md), garanzia, fornitore, ubicazione e persona di ogni
  apparato; [Hypervisor](pagine/macchine.md), con le loro macchine virtuali, e [Aggiungi hypervisor](pagine/macchine-aggiungi.md); [Classificazione](pagine/controllo-classificazione.md), per correggere che cos'è ogni apparato;
  [Software](pagine/software.md); [Cambiamenti](pagine/network-changes.md) e [IP esclusi](pagine/excluded-ips.md).
- **Assegnazione**: [Abbinamenti](pagine/inventory-abbinamenti.md) e [Assegnatari](pagine/inventory-assignees.md),
  chi usa quale apparato con le persone lette da Active Directory, e [Ubicazioni](pagine/inventory-locations.md).
- **Collegamenti**: [Topologia](pagine/topology.md), con la [Tavola di cablaggio](pagine/topology-tavola.md) e i
  [Dati della mappa](pagine/topology-dati.md); [Porte degli switch](pagine/port-map.md).
- **Traffico**: [Traffico](pagine/traffico.md); [Porte e servizi](pagine/servizi-rete.md), con
  [Chi raggiunge cosa](pagine/segmentazione.md); [Rete rilevata](pagine/arp-table-trunk.md), quello che sente la sonda
  sul trunk.
- **Dominio**: [Active Directory](pagine/active-directory.md) e [Sicurezza del dominio](pagine/sicurezza-dominio.md).
- Le pagine dei [dispositivi gestiti](pagine/devices.md) e di [router e switch](pagine/devices-id.md).

## Sicurezza

- [Findings](pagine/vulnerabilities.md): tutto quello che c'è da sistemare, dal più grave.
- [Scansioni](pagine/scans.md): le scansioni interne.
- [Esposizione](pagine/esposizione.md): cosa router e firewall aprono verso internet.
- [Falle del momento](pagine/falle.md): server esposti alle vulnerabilità sfruttate adesso.
- [Agenti](pagine/agenti.md): client e server con utente, agenti di base (Wazuh, ESET, GLPI, Chocolatey) e ultima volta visti.
- [Account fermi](pagine/account-fermi.md): utenti e computer di AD fermi da più di 60 giorni, per la pulizia.
- [Rapporto settimanale](pagine/rapporto.md): cosa guardare questa settimana, per posta il lunedì e in due PDF.
- [Honeypot](pagine/protezione-tentativi.md): chi ha provato a entrare, e le [esche](pagine/protezione-esche.md).
- [Honeypot distribuiti](pagine/protezione-honeypot.md): macchine finte nelle reti, ospitate dalle sonde.
- [Alert sicurezza](pagine/security-alerts.md): gli allarmi dei computer (Wazuh). Col SIEM acceso sono la voce
  **Allarmi** del SIEM.
- **VA** (con Edge): il [Rapporto](pagine/vulnerabilities-scansioni-rapporto.md) e il
  [lancio e la pianificazione delle scansioni](pagine/vulnerabilities-scansioni.md).
- [Endpoint Security](pagine/eset.md): quello che ESET vede sulle postazioni.
- [Mail Security](pagine/esva.md): la posta filtrata per i domini del cliente.
- [SIEM](pagine/siem.md): la panoramica e le [pagine per area](pagine/siem-area.md).

## DatIA Mon

Il monitoraggio degli apparati, dove il modulo è acceso: il [Cruscotto](pagine/cliente-monitoring.md) e **Apparati**,
l'[elenco da gestire](pagine/zabbix-apparati.md) per gli amministratori o gli
[apparati monitorati](pagine/zabbix.md) per gli altri. Da lì: l'[aggiunta di un apparato](pagine/zabbix-aggiungi.md),
gli [agenti](pagine/zabbix-agenti.md), i [modelli](pagine/zabbix-modelli.md) e il
[centro con i proxy](pagine/zabbix-centro.md). Gli [host conosciuti](pagine/monitoring-known-hosts.md) sono gli
apparati che DA-IPAM stesso tiene d'occhio.

## Aggiornamenti, Controllo remoto, Password manager e Console esterne

- [Aggiornamenti](pagine/patch-management.md): le CVE dei computer Windows
  [per computer](pagine/patch-management.md), [per programma](pagine/patch-management-software.md) e
  [per CVE](pagine/patch-management-cve.md), e le [operazioni fatte](pagine/patch-management-history.md).
- [Controllo remoto](pagine/rmm.md): i computer raggiungibili con MeshCentral.
- [Password manager](pagine/archivio.md): l'archivio delle password delle persone.
- Le console dei prodotti collegati (LibreNMS, Graylog, Wazuh e gli altri) si aprono in una scheda nuova del browser.

## NIS2

- [Inventario NIS2](pagine/inventory.md) (la pagina degli asset nella vista NIS2), [Servizi NIS2](pagine/services.md)
  e [Licenze](pagine/inventory-licenses.md).

## Sistema

- [In esecuzione](pagine/in-esecuzione.md): i lavori in corso (scansioni, letture, sincronizzazioni).
- [Impostazioni](pagine/settings.md): utenti, aggiornamenti, moduli e notifiche; **Config** raccoglie scansione,
  identificazione, alert, HTTPS e sistema. A parte ci sono le [Opzioni](pagine/settings-opzioni.md), le
  [Schedulazioni](pagine/settings-schedulazioni.md) e [Cosa esce](pagine/settings-cosa-esce.md).
- [Credenziali](pagine/credentials.md) e [Controller di rete](pagine/controllers.md): con cosa DA-IPAM entra negli
  apparati.
- [Protezione](pagine/protezione.md): come è difesa l'installazione stessa (solo amministratori).
- Il **Manuale**, cioè queste pagine, con le [parti comuni dell'interfaccia](INTERFACCIA.md).

## Lo schermo in ufficio

La dashboard si può mostrare **senza accesso** su uno schermo, con soli numeri e grafici: vedi
l'[anteprima](pagine/vetrina-anteprima.md) e la [pagina senza accesso](pagine/vetrina-chiave.md). Nasce spenta.

## La vista cliente

Chi ha il ruolo **Cliente** vede una versione semplice, con poche pagine: [la prima pagina](pagine/cliente.md),
[gli apparati](pagine/cliente-apparati.md), [cosa c'è da sistemare](pagine/cliente-da-sistemare.md),
[le reti](pagine/cliente-reti.md), [il dominio](pagine/cliente-dominio.md),
[il monitoraggio](pagine/cliente-monitoring.md) e [il registro di sicurezza](pagine/cliente-log-sicurezza.md).

## Come si tiene aggiornato questo manuale

Ogni guida è un file a sé, in `docs/manuale/pagine/`, e porta la versione del programma a cui è aggiornata. Quando
cambia una pagina si riscrive solo la sua guida. Le schermate si rifanno con
`node scripts/manuale/schermate.cjs <nome-guida>`. Una prova del cancello segnala le pagine che non hanno ancora la
guida. Il manuale unico di prima resta in **Archivio**.
