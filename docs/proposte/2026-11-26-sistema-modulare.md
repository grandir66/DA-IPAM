# Sistema modulare di DA-IPAM: Base, moduli, DATIA

**Stato:** progetto, nessun codice. Decisioni di Riccardo del 26/11/2026 (in `TASKS.md`, sezione dello stesso giorno).
**Fonte delle tabelle:** riferimenti nel codice (`src/app/(dashboard)`, `src/components/scheda`, `src/lib/modules`), contati il 26/11. Dove è scritto «da vedere a schermo» il dato viene da pochi riferimenti e non è stato guardato reso.

## 1. Le regole

1. **Una macchina = Base.** Tutto ciò che gira sulla macchina di IPAM è compreso.
2. **Configurazione distribuita = modulo aggiuntivo** (collector esterni, sonde su altre VM o sedi).
3. **Funzioni extra a pagamento = moduli dedicati**, a prescindere da dove gira il componente: lo decide l'installatore.
4. **Un modulo assente resta visibile ma disabilitato.**
5. **Due versioni dell'installazione**, leggera e completa. Nella leggera niente LibreNMS.

## 2. Cosa sta dove

| Livello | Contenuto |
|---|---|
| **DA-IPAM Base** | appliance, sonda trunk, ascolto del traffico locale, motore SNMP, verifiche di vulnerabilità integrate (controlli sui servizi, CVE dal software, feed exploit), Active Directory, **sicurezza già compresa** (accessi falliti e salute del dominio, porte e servizi aperti, credenziali cifrate sull'appliance), DHCP e DNS letti dal cliente, inventario, Graylog, Network Services, Inventory Agent |
| **Moduli a pagamento** | Edge · Wazuh · NIS2 · ESET · MeshCentral · Patch Management (Chocolatey) · MDM · Collector esterni |
| **DATIA** | Zabbix: monitoraggio e grafici nel tempo |

Rispetto al codice di oggi (`src/lib/modules/offerta.ts`): Edge e NIS2 passano da `base` a `opzione`; ESET e Collector esterni non sono nel catalogo e vanno aggiunti; LibreNMS esce (vedi §5).

## 3. Pagina per pagina

| Pagina | Dati della Base | Dati da moduli | Certezza |
|---|---|---|---|
| Subnet | reti, host, scansioni | lancio VA sulla subnet (Edge) | da vedere a schermo |
| Apparati › Elenco | discovery, classificazione, utente abituale | colonne e azioni di Wazuh, MeshCentral, Patch, NIS2 | da vedere a schermo |
| Apparati › Attribuzione, Cambiamenti, IP esclusi | tutto | — | certa |
| Topologia (Mappa, Tavola di cablaggio, Dati della mappa), Porte degli switch, Indirizzi e MAC | SNMP, UniFi, Proxmox, sonda trunk | — | certa |
| Software | letto via WinRM/SSH, Inventory Agent | Wazuh, ESET | certa sulle fonti, non sulle colonne |
| Active Directory | LDAP | — | certa |
| Sicurezza del dominio | LDAP, eventi dei controller di dominio | Wazuh (2 riferimenti) | da vedere a schermo |
| Credenziali, Controller di rete | tutto | — | certa |
| Password manager (`/archivio`) | — | **modulo a sé** (Riccardo, 01/12/2026: «un prodotto che vive di vita propria, e potrebbe stare completamente fuori come VA e altri moduli»); oggi non è nel catalogo `MODULE_DESCRIPTORS` | da decidere: base o opzione |
| Findings | CVE potenziali dal software, feed exploit | scansioni Edge, vulnerabilità ESET da abbinare | certa |
| Scansioni › Interne | tutto | — | certa |
| Scansioni › VA dall'Edge | — | Edge | certa |
| Rete › Porte e servizi, Chi raggiunge cosa | tutto | — | certa |
| Rete › Traffico | ascolto locale | Collector esterni | certa la regola; **non verificato** che l'ascolto locale dia gli stessi dati |
| Rete › Allarmi, VLAN, Apparati annunciati | sonda trunk | — | certa |
| Alert sicurezza | eventi dei controller di dominio, traffico, sonda trunk | **Wazuh (la gran parte del codice)**, Edge | certa |
| DHCP, DNS, Network Services | tutto | — | certa |
| Inventario (Asset, Assegnatari, Abbinamenti, Ubicazioni, Licenze) | tutto | scheda NIS2 dell'asset | certa |
| Servizi NIS2 | — | NIS2 | certa |
| Patch Management (nel menu, dal 01/12: «Aggiornamenti») | — | Patch; usa dati di Edge e Wazuh | certa la pagina; **dipendenza fra moduli da verificare** |
| Controllo remoto | — | MeshCentral | certa |
| Monitoraggio, Zabbix | — | DATIA | certa |
| Launchpad, Impostazioni › Moduli | stato di tutti i moduli | — | certa |

## 4. La scheda di host e apparato

È la pagina dove le fonti si mescolano di più. In fondo alla Panoramica esiste già la riga **«Dati da:»** (`components/scheda/riga-fonti.tsx`), che dice quale fonte ha risposto: è il punto dove far comparire il modulo.

| Scheda | Dati della Base | Dati da moduli |
|---|---|---|
| Panoramica | Discovery, Scansione apparato, Active Directory, Proxmox, SSH | LibreNMS (esce), MeshCentral, MDM |
| Dettagli › Generale | anagrafica | LibreNMS (esce, molto usato qui), MDM |
| Dettagli › Sistema | SNMP, WinRM, SSH, UniFi | — |
| Dettagli › Rete | interfacce, Proxmox | — |
| Dettagli › Software | WinRM, Inventory Agent | — |
| Sensori | — | **solo LibreNMS**: da portare nel motore SNMP |
| Rilievi | controlli sui servizi | Edge (da vedere a schermo) |
| Sicurezza | «Con chi parla» (traffico) | Wazuh |
| Gestione | SNMP | Zabbix (DATIA), NIS2, MeshCentral, LibreNMS (esce) |
| Storico | tutto | — |

## 5. LibreNMS esce, la conoscenza resta

Confronto del 26/11 sull'installazione interna, 27 apparati in comune: il motore SNMP di IPAM legge più vicini (14 contro 7) e più MAC per porta (19 contro 6); LibreNMS ha in più le porte di 6 apparati e i sensori di 10.

- I grafici si prendono da Zabbix (DATIA).
- **Pacchetto di conoscenza** scaricato a parte sull'appliance con le definizioni di LibreNMS (816 di riconoscimento, 706 di scoperta, 9,7 MB), letto da un interprete nostro; i profili di IPAM vincono dove esistono. Pagina «Librerie OID» nelle impostazioni.
- La parte di LibreNMS scritta in PHP (348 script di sensori, 237 classi) non si riusa.
- **Prima della vendita: parere legale** sulla licenza GPL-3.0 di quelle definizioni.

## 6. Peso misurato

Installazione interna, 4 vCPU e 20 GB, 26/11 ore 11:20, con una scansione Edge in corso.

| Servizio | RAM | Note |
|---|---|---|
| DA-IPAM | 1,1 GB | |
| Edge con Greenbone | ~4,7 GB | quasi 3 vCPU in scansione; a riposo non misurato |
| LibreNMS | ~620 MB | 4 container |
| MeshCentral | 140 MB | |
| Sonda trunk | 120 MB | |

Non misurati perché non girano su quella macchina: Wazuh manager, Graylog, Zabbix, MDM, Network Services.

## 7. Aperto

- [ ] Parere legale sul pacchetto di conoscenza.
- [ ] Le righe «da vedere a schermo» del §3.
- [ ] L'ascolto locale del traffico dà gli stessi dati del collector?
- [ ] Patch Management funziona senza Edge e senza Wazuh?
- [ ] Alert sicurezza senza Wazuh: cosa resta da mostrare.
- [ ] Peso dei servizi non misurati; Edge a riposo.
- [ ] Confronto dei 18 oggetti che LibreNMS conosce e che in IPAM sono solo host.
