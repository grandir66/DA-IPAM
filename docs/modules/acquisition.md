# Collector modulari di acquisizione

Prima versione locale, approvata il 21/10/2026. Codice in `src/lib/acquisition/`.
Nessuna integrazione automatica con scheduler, database o interfaccia; nessun rilascio.

## Eseguire la CLI

Richiede Node 22 e le dipendenze già installate di DA-IPAM, non il server Next.js.
Il file di input JSON vive **fuori dal repository**, appartiene all'utente corrente e
ha permessi `0600`. Contiene `host`, `collector` (uno dell'elenco in `--list`; `"qnap-switch"` di default), e le credenziali che quel collector accetta (`catalogo.ts`):

- `ssh`: `username`, `password` oppure `privateKey` PEM, eventuale `passphrase`, `port` (default 22).
- `snmp`: `community`, `version` (`"2c"` di default oppure `"1"`), `port` (default 161); oppure SNMPv3: `version: "3"`, `username`, `level`, `authProtocol`/`authKey`, `privProtocol`/`privKey`.
- `api` (ESXi, ONTAP) e `winrm` (famiglie Windows, quando ci saranno): `username`, `password`, `port`.

I segreti non sono accettati come argomenti della riga di comando. I limiti opzionali
stanno in `limits`: `timeout_ms` (4000, inattività console / singola lettura SNMP),
`total_timeout_ms` (90000), `max_rows` (4096 per tabella), `max_output_bytes` (1 MiB per
lettura SNMP o sessione console). Il termine totale limita anche una console che
continua a produrre dati. Non esiste sweep di indirizzi o ricerca di password.

Dalla radice del clone:

```bash
node --import tsx scripts/acquire-device.ts --list
node --import tsx scripts/acquire-device.ts --schema
node --import tsx scripts/acquire-device.ts --credentials-file /percorso/privato/device.json --output /percorso/privato/snapshot.json
```

`--output` crea un file nuovo 0600 esterno al repository: non sovrascrive file già
presenti. Senza `--output`, stdout contiene soltanto il JSON: proteggere il file
con `umask 077` se si usa una redirezione. Non committare snapshot reali: contengono
identificativi, MAC e topologia. Errori di input su stderr, senza valori sensibili.

Codici di uscita: **0** sezioni richieste completate; **2** raccolta parziale,
JSON utilizzabile sezione per sezione; **1** identificazione fallita o errore interno;
**64** input/percorso/permessi non validi. Non trattare exit 2 come elenco vuoto.
Uno snapshot con `poe.status=skipped` non dichiara che il dispositivo non supporta PoE.

## Contratto JSON 1.0

Schema Zod in `schema.ts`; `--schema` esporta il JSON Schema dello snapshot.
Metadati: collector e versione, target, istante iniziale ISO, durata e stato globale.
Ogni sezione ha `status`, `collected_at`, `sources`, `warnings` e `data`.
L'istante della sezione indica la sua composizione; le letture non sono atomiche:
contatori, MAC e vicini possono cambiare durante il giro.

Sezioni: `identity`, `interfaces`, `vlans`, `forwarding`, `neighbors`, `spanning_tree`,
`aggregation`, `sensors`, `network`, `poe`. Estensioni additive opzionali: `resources`
(CPU e memoria), `environment` (stato ventole e budget PoE), `identity.part_number`
e `identity.boot_rom`. Gli snapshot QNAP 1.0 precedenti restano validi.

- `null` = sconosciuto. Non convertire in 0, false o assenza autorevole.
- `ok` = formato riconosciuto e lettura conclusa per quella sezione, non garanzia
  che ogni campo opzionale del modello universale sia disponibile.
- `partial` = limite, dati non osservati o lettura incompleta; nessuna cancellazione.
- `unsupported` = rifiuto esplicito del comando/OID; un walk vuoto non lo dimostra.
- `error` = guasto della raccolta; `skipped` = capacità non implementata o trasporto
  non fornito. `warnings` contiene codici stabili e spiega le limitazioni.
- Byte/packet counters sono stringhe decimali, inclusi Counter64 oltre 2^53.
- Velocità in bit/s: `speed_bps` è null a link down; `reported_speed_bps` conserva
  quanto dichiarato dal dispositivo. ifSpeed saturo senza ifHighSpeed resta ignoto.
- `if_index`, bridge port e nome console sono identificatori diversi. L'associazione
  console/SNMP richiede MAC univoco; i bitmap VLAN usano bridgePort→ifIndex.
  I LAG con MAC ambiguo mantengono ifIndex null. FDB ID non equivale a VLAN ID.
- `pvid` richiede lettura esplicita: non deriva dalla sola membership untagged.
- STP conserva `enabled`, protocollo e tabella porte: con enabled=false non
  classificare un collegamento bloccato dalla sola parola Discarding.
- Temperature in Celsius, ventole rpm, ottiche mW (non dBm), bias in ampere.
  DDM tutto zero non dimostra la presenza di un transceiver e non genera sensori.

## Integrazione esplicita in DA-IPAM

```typescript
import { acquireForIpam } from "@/lib/acquisition/adapter";

// request ha già il target e le credenziali risolte dal chiamante.
const { snapshot, deviceInfo } = await acquireForIpam(request);
```

Il core non importa DB, NextAuth, cron o route. L'adapter mappa i soli campi identità
compatibili con `DeviceInfo` e consegna anche lo snapshot completo. **Non salva nulla**:
il futuro chiamante applicherà autorizzazioni, risoluzione credenziali, anti-lockout,
contesto tenant e persistenza correnti. Non usare automaticamente i dati per
riclassificare dispositivi o eliminare porte, MAC e vicini. Non viene modificato il
percorso NAS QNAP preesistente, né il traffico di scansione attuale.

## Aggancio all'app: acquisizione modulare (C1-C2, 22/10, anteprima)

È **l'acquisizione normale dell'apparato con un altro formato** (tavola C1, piano
`2026-10-21-recupero-dadude3-mknet.md` §7). Spenta di default: Impostazioni → Sistema →
«Acquisizione modulare (anteprima)», chiave del tenant `acquisizione_modulare.attiva` («1» = acceso).

- **Dove parte:** `POST /api/devices/[id]/query` (il pulsante «Aggiorna» della scheda, la Discovery).
  `acquisizione-modulare/fonte.ts` decide: interruttore spento, nessun collector per il prodotto o
  «classica» scelta → il percorso di sempre, invariato (il blocco nella rotta è solo un'aggiunta).
- **Fonte ricavata:** collector da profilo/sottotipo/sysDescr (`acquisition/riconosci.ts`, puro),
  credenziali fra i binding non falliti dell'apparato (mai host, rete, hub, «public»), una per
  protocollo. Caso dubbio (due collector, o nessuna credenziale compatibile) → 409 e finestra
  «Scegli la fonte»; la scelta sta in `acquisition_source_choices`.
- **Un tentativo:** segreti letti nel backend solo per quelle voci (`richiesta.ts`); una voce
  illeggibile, un errore o un parziale non fanno provare altre credenziali. Lucchetto per apparato.
- **Archivio:** `acquisition_snapshots` (gzip, validato, senza segreti; errori salvati col solo codice),
  retention D5 (ultimi 20 + primo e ultimo ok).
- **Popola l'apparato** (`acquisition/proiezioni`, puro; `acquisizione-modulare/applica.ts`, una
  transazione): identità → `network_devices` (e modello/firmware/seriale sull'host solo se l'host
  aveva il valore copiato dall'apparato: un valore a mano resta, registrato come «manuale»);
  interfacce/PVID/PoE/STP CIST/vicini → `switch_ports` per campo (abbinate per nome, poi per indice;
  tolte solo da `interfaces` ok); vicini → `device_neighbors` fonte `collector`; STP CIST e
  aggregazioni → `topology_port_facts` fonte `collector`. Le fonti `collector` le legge il modello
  per cavo, non la mappa di oggi (T1) né l'attribuzione. Ogni modifica in `acquisition_changes`.
- **Scheda:** tab Gestione, riquadro sotto «Credenziali»; `GET /api/devices/[id]/acquisizione`
  (sessione), JSON completo solo admin (`.../snapshot/[sid]/scarica`).

## Collector qnap-switch

Collaudato in lettura su **QSW-M3216R-8S8T, QSS 4.5.0.847494 (20260908)**. Si identifica
tramite modello QSW letto in console oppure sysObjectID esatto osservato sul banco;
non si attribuisce ogni prodotto dell'enterprise SNMP a questa famiglia.

Trasporti riusati: `protocols/snmp-sessione.ts` e `devices/ssh-transport.ts`.
La console QSS rifiuta exec: il collector apre una shell, attende il prompt e
attraversa `--More--` con limiti. Nessun timeout o canale interrotto produce successo.
Comandi ammessi, fissi in `QSS_COMMANDS`: system-information, interfaces status,
interfaces, vlan, lldp neighbors, spanning-tree ports-summary, etherchannel summary,
system temperature, interfaces ddm, mac-address-table, tutti preceduti da `show`.
Nessun comando di configurazione, reset, export, lettura password o SNMP SET.

Sul banco: 16 porte fisiche e 16 gruppi LAG configurati, più un'interfaccia SNMP di
altro tipo; firmware/seriale, MTU/MAC/counter, tre VLAN, due vicini, FDB, STP e sensori
letti. Tabelle IP/ARP non acquisite (errori SNMP espliciti); PVID non osservati.
Lo stato complessivo con entrambi i trasporti è perciò parziale, non errore totale.
I totali dinamici della FDB non sono un criterio di regressione.

Limiti dichiarati: altri firmware/modelli non collaudati; LLDP solo riassunto (senza
nome/descrizione/IP remoto); PoE non implementato; SNMPv3 non esposto da questo input;
nessun endpoint API investigato o usato; nessuna scoperta automatica delle capability
non misurate. SSH eredita la policy di connessione del trasporto esistente, senza
aggiungere un archivio di pin host-key. Non vengono riutilizzati comandi NAS QTS.

## Collector hp-procurve

Collaudato con utente operator su **Aruba JL357A 2540-48G-PoE+-4SFP+**, firmware
**YC.16.11.0020**, ROM YC.16.01.0003. È ProCurve / ArubaOS-Switch: non ArubaOS-CX
né Comware. La famiglia si verifica sul sysDescr e sulla firma delle revisioni;
senza SNMP, una firma classica della revisione SSH consente una identità parziale,
con modello ignoto. Non si inventa il modello dal nome scelto per lo switch.

La CLI usa `collector: "hp-procurve"` nel file privato e gli stessi argomenti del QNAP.
Raccolta manuale read-only, senza nuove route, DB o job automatici. I trasporti e i
parser QNAP mantengono il loro comportamento; l'allowlist dei comandi è per profilo.

L'allowlist HP comprende: `show system`, `show version`, `show interfaces brief`,
`show vlans`, `show vlans ports all detail`, `show mac-address`, `show trunks`,
`show lldp info remote-device detail`, `show power-over-ethernet brief`,
`show spanning-tree`, `show system fans`. Nessuna promozione a manager, comando
`enable`, configurazione o esportazione di running-config.

Sul banco sono stati letti:

- 52 porte fisiche (48 rame PoE + 4 SFP+), più interfacce logiche SNMP. `49-Trk3`
  identifica la porta fisica 49, non un nuovo nome di porta. `ifName` univoco lega
  i record SSH e SNMP, senza dedurre ifIndex dal numero stampato. Contatori HC,
  MAC, MTU, alias e PVID arrivano dalle tabelle SNMP quando disponibili.
- VLAN con membership esplicita Tagged/Untagged, tramite dettaglio per porta o
  Q-BRIDGE-MIB; due trunk con membri e protocollo, senza indovinare lo stato
  operativo dai soli membri configurati.
- LLDP dettagliato: chassis ID anche non MAC, port ID testuale, nome, descrizione,
  capability e indirizzi di gestione. TTL non esposto resta null.
- Tabella MAC con VLAN esplicita e porta; STP globale e stati/ruolo root del CIST.
  **Le singole istanze MST non sono acquisite**: non estendere questi stati a ogni
  VLAN. L'avviso `CIST_ONLY_MST_INSTANCES_NOT_COLLECTED` resta nel JSON.
- 48 porte PoE: `power_watts` è **PD Pwr Draw**, non PSE Reserved. Budget globale
  disponibile/usato/rimanente separato in environment.
- CPU percentuale, memoria totale/libera in byte; tre ventole con stato e conteggio
  guasti, non RPM inventati. Sensori numerici di temperatura/RPM non implementati
  (`sensors.status=skipped`); il comando temperatura provato sul banco è rifiutato.
- Indirizzi IPv4 e tabella ARP, tramite SNMP standard.

Il banco è raggiunto con timeout di lettura 10 s e termine totale 180 s, impostati
nel file privato: le letture SNMP a 4 s erano parziali. Limiti di righe e byte restano
attivi; il collector conserva eventuali parziali anche con credenziali corrette.

Il pager HP scrive Enter oppure Return e può incollare il footer alla prima riga
successiva. Entrambi i casi sono normalizzati e coperti da regressioni; una perdita
avveniva anche nella prima riga PoE della pagina. I conteggi di porte, PoE, FDB, VLAN
e LLDP sono confrontati con le righe candidate: formato nuovo → risultato parziale,
non successo con righe perse. Il prompt operator `>` ridisegnato con ANSI e il
banner «Press any key» sono gestiti con gli stessi limiti temporali della console.
Altri modelli/revisioni e trunk dinamici non sono dichiarati collaudati.

## ProCurve modulare: 5406R zl2

Collaudato anche **HP J9850A 5406R zl2**, KB.16.09.0003. La raccolta aggiunge
`show modules` e ENTITY-MIB: 6 moduli osservati (management più cinque schede),
132 entità fisiche. `hardware` mantiene parent, classe MIB, posizione relativa al
parent, revisioni e identificativi. La posizione non è un numero di slot assoluto.

`modules` conserva slot, modello, descrizione, seriale e stato. Le porte A/B/…
sono associate soltanto agli slot osservati. Il banco espone anche interfacce E
ed elementi PoE per cui `show modules` non mostra una scheda: restano nel JSON con
`module_observed=false`. Questo significa **non osservato nella lettura**, non
prova di assenza fisica e non autorizzazione alla cancellazione. Se l'elenco dei
moduli è incompleto, il flag non viene assegnato. Una descrizione troncata che
arriva fino al seriale con uno spazio solo è coperta da regressione.

## Collector hp-comware

Collaudato su **HPE FlexFabric 5700**, Comware **7.1.045 Release 2432P06**, in
**IRF a quattro membri**, con due varianti di schede/apparati. Usa
`collector: "hp-comware"` nel file privato e lo stesso contratto JSON/CLI/adapter.
Non richiede installazione di un agente sullo switch.

Letture permesse: `display version`, `display interface brief`, `display vlan all`,
`display lldp neighbor-information verbose`, `display mac-address`,
`display link-aggregation verbose`, `display stp brief`, `display stp`,
`display cpu-usage`, `display memory`, `display environment`, `display fan`,
`display power`, `display device`, `display poe interface`. Nessun cambio di
configurazione, privilege escalation o lettura della configurazione completa.

Comware usa SSH exec, una connessione per comando: canale chiuso su timeout,
limiti di byte/pagine/tempo totale e stop del batch su guasti del trasporto.
Un canale senza exit status esplicito è parziale. Comandi rifiutati sono distinti
da guasti di connessione. Sul banco: limite di lettura 15 s e totale 300 s;
SNMP v2c usa blocchi da 50 varbind richiesti, conservando i limiti di righe/byte.
Un timeout di tabella lascia i dati ricevuti e rende visibile il risultato parziale.
Il collaudo finale resta **parziale** su ifTable/ifXTable/ENTITY (307 entità
parziali entro 15 s): i blocchi da 50 non hanno risolto il limite misurato.
Non presentare questi dati come inventario hardware o contatori completi.

Dati normalizzati:

- Nomi locali GE/XGE/FGE/HGE/BAGG/RAGG, porte fisiche/logiche distinte, 40G,
  down diverso da shutdown, PVID esplicito, join con ifName SNMP univoco.
- VLAN tagged/untagged con nome e descrizione; MAC con VLAN realmente stampata;
  LLDP multiplo sulla stessa porta, chassis anche non MAC, PortID remoto conservato,
  TTL e indirizzi di gestione. Range VLAN con sintassi `to` sono dichiarati parziali.
- LAG con membri Local, selezione S/U/I e flag; nessuna confusione con il tavolo
  Remote. STP con ID istanza effettivo: non si inventa una mappatura MST-VLAN.
- Moduli/membri IRF e inventario ENTITY con relazioni fisiche; la seriale di un
  membro non viene attribuita come seriale dell'intero IRF logico.
- CPU (finestra di 5 secondi) e memoria in byte **per membro**. I campi scalari
  restano null in presenza di più membri: nessuna media/somma implicita.
- Temperature per slot con soglie, inclusi zero e NA; salute/direzione delle
  ventole; stato degli alimentatori e consumo in ingresso per membro. Non sono
  RPM o budget PoE. Il banco risponde «PoE is disabled»: `poe.enabled=false`,
  sezione vuota valida, senza dedurre che ogni apparato Comware sia privo di PoE.

Limiti: altre release, Comware 5 e altre famiglie non collaudate; formato PoE
abilitato non implementato (restituisce parziale), niente ottiche DOM, IPv6/ND,
route, ACL o configurazione. Le tabelle sono fotografie successive, non una
transazione atomica sullo stack. Dati ed errori sono restituiti senza scrivere nel DB.

## Collector vmware-esxi: API diretta dell’host

Decisione: ADR 0025. Il profilo `vmware-esxi` usa vSphere Web Services SOAP su HTTPS `/sdk`, senza SSH
né accesso al vCenter. Il banco è **HPE ProLiant DL380 Gen11**, **ESXi 8.0.3 build
24677879**, API 8.0.3.0, gestito da vCenter. Riconosce `HostAgent` prima del login:
un endpoint `VirtualCenter` viene rifiutato, non attraversato per scoprire altri host.

Nel file privato indicare `collector`, `host` (IP di gestione diretto) e `api` con
`username`, `password`, `port` (default 443). Senza `api.tls_sha256` viene verificata
la catena CA. Per un certificato autofirmato serve l’impronta SHA256 esplicita
(32 coppie esadecimali separate da `:`): viene confrontata **prima di inviare il
payload o le credenziali**. Sul banco l’impronta è stata rilevata con preflight
senza autenticazione e salvata nel vault; non equivale a una certificazione CA.
Non esiste un flag generale per ignorare TLS. Password/cookie non sono restituiti.

CLI identica agli switch, per esempio dalla radice del progetto:

```bash
node --import tsx scripts/acquire-device.ts --credentials-file /percorso/privato/esxi.json --output /percorso/privato/esxi-snapshot.json
```

Allowlist API: RetrieveServiceContent, Login, FindByIp, RetrievePropertiesEx,
ContinueRetrievePropertiesEx, CancelRetrievePropertiesEx, Logout. Una sessione,
un tentativo di login, paginazione e richieste a gruppi di 100 oggetti. Timeout
assoluto per richiesta, limite totale/oggetti/byte/pagine; logout anche su errore
(con breve budget di chiusura). Nessun metodo di configurazione o power operation.
Le proprietà sono selezionate esplicitamente: niente `all=true`, configurazione
completa, extraConfig VM o parametri di autenticazione iSCSI.

La sezione opzionale **`virtualization`** conserva:

- Scope host, versione API, riferimento VMware dell’host e indirizzo del vCenter
  che lo gestisce; hardware fisico con UUID/seriale/BIOS, CPU, RAM e dispositivi PCI.
- Stato di connessione, manutenzione, accensione, boot/uptime e quick stats.
- vSwitch standard, pNIC risolte tramite la chiave VMware (anche i riferimenti
  originali restano), port group, ordine NIC active/standby quando esposto.
  VLAN 0 = senza tag; 1–4094 = access; 4095 = trunk, mai VLAN access 4095.
- VMkernel con MAC, MTU, IPv4/netmask, IPv6, DHCP e backing distributed se presente;
  DNS, gateway configurato e tabelle di routing IPv4/IPv6. Le righe di configurazione
  e quelle di tabella non rappresentano una nuova rete scoperta per ciascuna riga.
- Proxy switch distributed limitati alla configurazione visibile sull’host,
  senza dichiarare le policy complete dei distributed port group del vCenter.
- LUN/dischi e multipath con capacità/stato/adapter; datastore con riferimenti,
  spazio disponibile/capacità/uncommitted, accessibilità, condivisione, extents VMFS
  o sorgente NFS. Non sommare lo stesso datastore condiviso una volta per host.
- VM con riferimenti, UUID e instance UUID distinti, stato/runtime, CPU/RAM/template,
  guest OS e VMware Tools; vNIC con MAC/backing standard o distributed, connessione
  e indirizzi guest; dischi con capacità, controller/unità, datastore, backing e thin
  provisioning; snapshot con relazione padre/figlio. Il nome rete guest è un nome,
  non un ManagedObjectReference. Capacità intere in byte come stringhe decimali.
- Tutti i sensori numerici di salute con lettura, unità e modificatore originali;
  temperature e RPM riconosciuti sono anche normalizzati nella sezione comune.

**Collaudo del 21/10:** 4 pNIC, 2 vSwitch, 12 port group, 2 VMkernel, 18 VM,
8 datastore, 30 vNIC, 32 dischi virtuali, 4 snapshot e 59 sensori di salute
(25 temperature/RPM normalizzati). Conteggi delle VM/datastore confrontati con i
riferimenti dell’host; nessuna proprietà negata o mancante segnalata dal server.
Il JSON di virtualizzazione è `ok`; lo snapshot complessivo è **parziale**:
ARP non raccolto, membership VLAN fisica non deducibile dai port group.
I MoRef sono locali all’endpoint (usare target+tipo+MoRef per una futura importazione),
non chiavi globali da confrontare fra host.
FDB, LLDP/CDP, STP e LACP non raccolti; PoE non applicabile. I dati non osservati
non costituiscono elenchi autorevoli da usare per cancellazioni.

Gli IP guest provengono dai **VMware Tools**, non da scansioni di rete: quando i
Tools non girano possono essere assenti o vecchi. Il JSON lo segnala per VM.
Non si interroga il filesystem delle VM. Nessuna scrittura su DB/configurazione,
nessuna enumerazione degli altri host del cluster, nessuna somma implicita di RAM
assegnata/usata o spazio virtuale/fisico.

Regressioni specifiche: attributi `type` e `xsi:type` distinti (altrimenti si perdono
VM/datastore); LogoutResponse vuoto valido; liste singleton/array; route come array
diretto; pNIC unite per chiave; capacità oltre Number.MAX_SAFE_INTEGER; zero/false
preservati; fault XML/proprietà negata non diventano liste vuote; limiti, TLS pin,
paginazione/logout e segreti riecheggiati. XML con DTD/ENTITY viene rifiutato.

Limiti: solo ESXi 8.0.3 collaudato; altre versioni e configurazioni vDS/NSX da
verificare; discovery LLDP/CDP, ruoli VMkernel, HBA dettagliati, allarmi/eventi,
performance storiche e policy cluster/vCenter non implementati. Il collector è
invocato esplicitamente da CLI o adapter: il modulo storico `vmware_vsphere`
nell’interfaccia non viene attivato o sostituito da questo lavoro.

Riferimenti: [PropertyCollector](https://developer.broadcom.com/xapis/vsphere-web-services-api/latest/vmodl.query.PropertyCollector.html),
[HostSystem](https://developer.broadcom.com/xapis/vsphere-web-services-api/latest/vim.HostSystem.html),
[VirtualMachine](https://developer.broadcom.com/xapis/vsphere-web-services-api/latest/vim.VirtualMachine.html).

## Collector netapp-ontap: cluster e MetroCluster

Profilo REST GET su HTTPS, CA oppure pin SHA256 esplicito prima di Basic auth;
input `api` e CLI come ESXi. Credenziali fuori repo, nessun fallback SSH.
Decisione ADR 0026. Collaudato su **ONTAP 9.16.1P11**, **AFF A70**, MetroCluster IP.

Endpoint permessi: cluster/nodes, cluster/metrocluster e nodes/interconnects;
storage/aggregates, volumes, luns, disks, shelves; svm/svms;
network/ethernet/ports, network/ip/interfaces, network/fc/ports;
snapmirror/relationships e protocols/san/lun-maps. Solo GET, nessuna API di sicurezza,
configurazione completa, passthrough CLI, check/repair/switchover o failover.

Ogni endpoint ha stato/fonti/avvisi/tempo nel ramo **storage**. Controllo conteggio
records per pagina, next link solo stesso endpoint/origine, niente redirect,
cicli/righe/byte/tempo limitati. 401 ferma il batch; 403 e 404 restano distinti
(error/unsupported) dalle liste vuote ok. Capacità >2^53 conservate come stringhe
prima della conversione numerica grazie al source token del reviver Node 22.

Dati: identità/versione del cluster; nodi con modello/seriale/HA; configurazione
MetroCluster locale/remota, partner HA/DR/ausiliario, stato mirroring/operazione e
interconnessioni; aggregati e spazio fisico/logico; SVM, volumi e junction/export
policy; LUN e mapping/igroup; dischi/shelf/FRU; Ethernet fisiche/VLAN/LAG, LIF con
SVM/IPspace e home/current node/port; porte FC e relazioni SnapMirror.

Il banco restituisce 2 nodi locali, 4 nodi MetroCluster noti, 12 interconnessioni,
2 aggregati, 52 volumi, 10 LUN/10 mapping, 9 SVM, 72 dischi (**36 locali, 36 remoti**),
2 shelf, 34 porte Ethernet (18 fisiche, 12 VLAN, 4 LAG) e 28 LIF. FC e SnapMirror:
zero record validi; questo non dimostra assenza di capacità hardware FC e non
nega il mirroring MetroCluster, che è un’altra relazione. Stato riportato da
MetroCluster: ip_fabric, local/remote normal/configured; non è un test di failover.

Il cluster non ha una seriale/modello chassis inventati: sono attributi dei nodi.
Il partner remoto non è stato interrogato direttamente. Root aggregati e risorse
non visibili al REST non sono dichiarati assenti. Nessun totale globale ottenuto
sommando capacità specchiate, logical/physical o datastore montati su più host.

Storage acquisito ok; globale partial perché ARP e membership fisica VLAN non
sono raccolti. Sensori numerici non implementati; FRU mantengono stato, part number,
firmware e installazione, senza trasformarli in temperature/RPM inventati.
Altre release e privilegi diversi restano da collaudare.

### Collector vmware-vcenter (17/12/2026, collaudato: API 8.0.3.0, 5 cluster, 13 host, 438 VM, ~2 s)

Profilo separato (piano `docs/superpowers/plans/2026-12-17-lettore-vcenter.md`): accetta solo un endpoint `VirtualCenter`,
il collector ESXi resta solo `HostAgent`. Trasporto comune `withVsphereSession` in `vsphere-transport.ts`: ogni profilo
dichiara i suoi metodi (vCenter: più `CreateContainerView`, `DestroyView`). ContainerView ricorsiva sulla radice per
Folder, Datacenter, Cluster, HostSystem, VirtualMachine, Datastore, DVS, DV port group; proprietà a blocchi (VM 25, host
2, gli altri 100) per stare sotto 1 MB a risposta; `DestroyView` e `Logout` anche su errore; chiamate in fila (limite di
connessioni del vCenter, lezione di `DA-Proxmox/strumenti/strumenti/raccogli-vcenter.py`). Un tipo che fallisce diventa
`SECTION_FAILED:<tipo>:<codice>` e la sezione `vcenter` resta `partial`; gli altri tipi si leggono. Ogni host passa da
`parseVmwareInventory`: sezione `vcenter.hosts[].data` con la stessa forma di `virtualization`. Datacenter risalendo i
`parent` (cartelle comprese); DRS e HA da `configurationEx` intero (i sotto-percorsi sono InvalidProperty); VLAN del DV
port group dal `xsi:type` di `defaultPortConfig.vlan`. Limiti 15 s per chiamata, 240 s in tutto.

### Analisi vCenter e consegna allo sviluppo

Il vCenter è stato acquisito con **prova locale separata**, non con un nuovo profilo
di prodotto: 1 datacenter, 5 cluster, 13 host, 431 VM, 38 datastore, 2 DVS/21 DV port
group. Correlazione NFS: 8 join univoci su 25 datastore NFS/NFS4.1 tramite IP della
LIF + SVM + junction path; 17 non correlati nello scope. 13 datastore VMFS non
associati a LUN senza prova NAA/WWID. I dati del caso rimangono nel dossier privato.

Logica, file e istruzioni per l’agente: `docs/handoff/2026-10-21-acquisizione-infrastruttura-da-ipam.md`.
Questo documento distingue i collector pronti, la prova vCenter e ciò che deve
ancora essere installato/integrato in sviluppo. Nessun modello DB/UI/scheduler
attivato. SOAP aggiornato per risposte grandi: DTD/ENTITY rifiutati, entità standard
/numeriche decodificate una volta senza espansione automatica. NFS4.1 conserva
anche la lista dei remote_hosts.

Riferimenti: [MetroCluster nodes](https://docs.netapp.com/us-en/ontap-restapi/get-cluster-metrocluster-nodes.html),
[ONTAP API reference](https://github.com/NetAppDocs/ontap-automation/blob/main/reference/api_reference.adoc).

## Collector qnap-nas (collaudato in locale; aggiunte non ancora provate)

QNAP NAS con QTS o QuTS hero, letto dal **motore d'inventario** (`inventory-collector.ts`) via SSH exec (un login, un
canale per comando, nessun `sudo`) o SNMP; allowlist `QNAP_NAS_COMMANDS` nel catalogo. Distinto da `qnap-switch`.
Un solo collector per famiglia: la base è la versione collaudata su QNAP veri (22/10: via SNMP 4 dischi, 2 volumi,
19 interfacce; via SSH 9 interfacce). Dal collector del giro 3 si sono tenute solo tre cose (`inventory-estensioni.ts`),
**non ancora provate su un apparato vero**:

**QNAP via solo SNMP (giro 6).** Modello e seriale vengono dagli OID del walk del 22/10 (`…24681.1.4.1.1.1.1.1.2.1.3.1` modello, `….4.1` seriale, `….6.1` nome, `….7.1` temperatura; `1.3.6.1.4.1.55062.1.12.3.0` come secondo modello; ventole dalla tabella `1.3.6.1.4.1.55062.1.12.9.1`, colonne `.2` nome e `.3` giri). Gli OID `…24681.1.2.1/.2/.3` che si usavano prima sono CPU %, memoria totale e libera: non si leggono più. Il firmware via SNMP non esiste su questo modello: resta `null`, mai preso da un altro OID. Un valore con unità (`MB`, `%`, `C`, `rpm`) non è mai modello, firmware o seriale (`scanner/qnap-oid.ts`). Stessa correzione nel profilo storico `id: "qnap"` (seed dell'hub e riscrittura delle righe `builtin` che hanno ancora i vecchi OID; le modifiche dell'utente non si toccano).

- **firmware** come nel percorso storico (S2, `devices/nas/qnap-versione.ts`): `getsysinfo firmver` o `/etc/version`
  più la build di `WEBAPP.build`; se non rispondono resta il valore di `getcfg` del collaudo. Mai l'`uname`.
- **shares** (`smb.conf` più `/etc/exports`, unite per percorso) e **software** (`qpkg.conf`), solo se c'è una shell SSH.

Le sezioni da switch restano `skipped`. Da verificare al collaudo: percorso di `smb.conf` e `qpkg.conf` sul firmware
vero, `getsysinfo firmver`.

## Collector mikrotik-routeros (collaudato in locale; aggiunte non ancora provate)

MikroTik RouterOS 7 (router e switch CRS), motore d'inventario via **SSH exec su una connessione sola** o SNMP,
allowlist `MIKROTIK_ROUTEROS_COMMANDS`: solo `print` e `monitor … once`, mai `/export`. Base collaudata su un router
(12 interfacce) e uno switch (7): interfacce, indirizzi, ARP, vicini, bridge, porte, VLAN (`vlan-ids` con intervalli),
bond, rotte, metadati Wi-Fi.

Dal giro 3 (`inventory-estensioni.ts`, **non ancora provato su un apparato vero**): velocità e duplex da
`/interface ethernet monitor` letto **per colonne**, stato amministrativo e operativo dalle bandiere di
`/interface print terse`, PVID dalle porte del bridge, PoE da `/interface ethernet poe monitor` con la potenza
**solo** da `poe-out-power` (la tensione non è mai potenza), FDB da `bridge host`, STP per porta (solo CIST, avviso
`MSTI_NOT_COLLECTED`), risorse e uptime da `/system resource print`, indirizzi e ARP anche via sola SSH.

Un errore di RouterOS scritto su stdout con exit 0 (`bad command name`, `not enough permissions`) non è un'uscita buona:
comando sconosciuto = `unsupported`, permessi = `error`. Famiglia `router`: riceve le porte nell'app. SwOS e access
point radio non collaudati. Differenza nota col collector del giro 3: le VLAN usano la membership corrente
(`current-*`); quella configurata resta nelle tabelle d'inventario.

## Collector windows (collaudato il 22/10)

Windows e Windows Server via **WinRM** con i soli script a id fisso del descrittore (`script_winrm` =
`SCRIPT_WINDOWS` in `windows-script.ts`): `identita`, `rete`, `dischi`, `software`, `servizi`, `ruoli`,
`sicurezza`, `hyperv`. Uno alla volta, un tentativo; dopo un errore di rete o d'autenticazione gli altri non partono.

- Ogni script risponde con una busta JSON su una riga (`{"ok":true,"data":…}` o `{"ok":false,"code":…}`): un cmdlet
  assente (Hyper-V su un client, `Get-WindowsFeature` fuori da Server) è `unsupported`, mai una lista vuota `ok`.
  I parser accettano le tre forme degli array di PowerShell 5.1 (array, oggetto solo, `{ value, Count }`).
- **Software dal registro** (Uninstall a 64 e 32 bit), **mai `Win32_Product`**; i ruoli installati entrano nella
  stessa lista con fonte `windows-feature`.
- Defender (`Get-MpComputerStatus`) e profili firewall (`Get-NetFirewallProfile`) per nome, **senza riassunti**:
  `signatures_up_to_date` resta `null` (l'età delle firme non diventa un giudizio).
- Hyper-V da `root/virtualization/v2` (`Msvm_ComputerSystem`, `Caption='Virtual Machine'`): nuova sezione opzionale
  **`guests`** con il GUID della VM come id (mai il nome), stato da `EnabledState`.
- Le sezioni da switch sono `unsupported`; NTP e CPU non letti (avvisi).
- **Collaudato** il 22/10 su Windows Server 2022 Standard (build 20348), WinRM 5985, in 15 s: 42 programmi, 239 servizi,
  1 disco, antivirus, 3 profili firewall, memoria, 2 IPv4, 1 scheda. Non letti (dichiarati): CPU, NTP, ARP, duplex. Il
  server non ha il ruolo Hyper-V: la sezione `guests` da collaudare su un host che lo ha. Agganciato al pulsante
  (vendor `windows`). Donatori: DADude3 `hyperv.py:58,94,112`, `windows_server.py:372,453`.

## Collector linux (collaudato il 22/10, lotto da ricollaudare)

Server Linux via **SSH exec** con un utente **senza `sudo`**, un login, allowlist `LINUX_COMMANDS`.

- **system**: `/etc/os-release`, `uname -srm`, fuso e NTP da `timedatectl show`, SELinux (`getenforce`) e AppArmor
  (`/sys/module/apparmor/parameters/enabled`); **identity** con produttore e modello DMI (il seriale DMI di solito
  vuole root: avviso `SERIAL_NEEDS_ROOT_OR_ABSENT`).
- **host_storage**: dischi da `lsblk -J -b`, LVM da `pvs`/`vgs`/`lvs --reportformat json --units b --nosuffix`,
  filesystem da `df -P -k -T` e `df -P -i` (colonne per nome, byte e inode come stringhe decimali). LVM assente
  (127) non rende parziale la sezione; LVM senza permessi sì.
- **software** da `dpkg-query` o `rpm` (formato `nome<TAB>versione` scelto da noi), **services** da `systemctl show`
  per chiave (`Id`, `Description`, `ActiveState`, `UnitFileState`), non dalle colonne di `list-units`.
- Un comando assente su quella distribuzione (exit 127) è `unsupported`, mai una lista vuota `ok`.
- **Collaudato** il 22/10 su Ubuntu 24.04.2 (VM QEMU): identità, sistema e memoria letti; poi il lotto si fermava per un
  comando fallito (`SSH_BATCH_ABORTED`). Corretto: un comando che esce con stato ≠ 0, non esiste, non ha il permesso o
  riempie il limite di byte ha la sua lettura e il lotto continua; si ferma solo per canale caduto, connessione
  fallita, tempo totale finito o due comandi scaduti di fila (`leggiLotto` in `transports.ts`, vale per tutti i
  collector del motore d'inventario). Da ricollaudare su `da-ftp`: dischi, pacchetti, servizi, interfacce. Agganciato
  al pulsante (vendor `linux`, tranne gli hypervisor; i nodi scelti come Proxmox vanno a `proxmox-ve`). Repertorio da DADude3 `linux.py:432,794`.

## Collector synology-dsm (collaudato in locale; aggiunte non ancora provate)

Synology DSM, motore d'inventario via SSH exec o SNMP (nome definitivo della famiglia: `synology-dsm`, il vecchio
`synology-nas` del giro 3 non esiste più). Base collaudata su un Synology (4 dischi, 4 volumi RAID, 8 interfacce;
un secondo era irraggiungibile). Dal giro 3, **non ancora provato su un apparato vero**: **shares** da
`/etc/samba/smb.share.conf` più `/etc/exports` (e i nomi di `synoshare`, in allowlist nelle due forme `--enum ALL` e
`-enum ALL`: quale vale è da verificare), **software** da tutti gli `INFO` di `/var/packages` senza limiti, modello e
seriale da `/proc/sys/kernel/syno_*` dove l'SNMP non li dà.

## Import dell'estrazione del tecnico (09/11/2026)

`POST /api/devices/[id]/acquisizione/importa` (solo admin) riceve la busta `da-ipam-estrazione` 1.0 prodotta dal Claude Code
del PC del tecnico. Il formato è nel prompt `src/lib/estrazione/prompt-tecnico.md`; lo schema in `src/lib/estrazione/busta.ts`.

- Lo snapshot riceve `origine: { tipo: "tecnico", famiglia }`. La famiglia viene dalla busta o dal tipo dell'apparato.
- Il collector può non essere ancora nel catalogo: lo valida `validaSnapshotSalvato` in `schema.ts`, e le proiezioni usano `ricevePorteDaSnapshot`.
- Quando il collector entra nel prodotto (parte B di `src/lib/estrazione/prompt-sviluppo.md`), con lo stesso id, gli snapshot già importati passano lo schema stretto.
- Dopo la validazione: controllo dell'identità, rifiuto se c'è un segreto dell'apparato, poi `salvaSnapshot` con `trigger = import_tecnico` e `applicaSnapshot`.
- Le rotte (`routes`) vanno in `routing_table`, che il giro SNMP del router riscrive: vale l'ultima lettura.

## Switch senza collector: Zyxel GS1900 (04/11/2026)

Nessun collector: il GS1900 parla le MIB standard, quindi lo legge l'acquisizione SNMP di sempre. Piattaforma «Altro», profilo
prodotto `generic_switch` (Switch), profilo SNMP `zyxel_gs1900`, prefisso sysObjectID `1.3.6.1.4.1.890.1.15`. Collaudato solo su
GS1900-48HP, firmware V2.70(AAHO.5); walk di 11.517 righe, dati di prova anonimizzati in `devices/__tests__/fixtures/zyxel-gs1900-48hp.json`.

| Dato | Fonte |
| --- | --- |
| Modello, seriale, firmware | `…890.1.15.3.1.11.0`, `.12.0`, `.6.0` (ENTITY-MIB: telaio all'indice 67108992) |
| Porte, stato, velocità | IF-MIB, IF-MIB estesa: 50 fisiche + 8 LAG (ifIndex 1000-1007), elencati anche se vuoti |
| Duplex | EtherLike-MIB `dot3StatsDuplexStatus`: la MAU-MIB non c'è |
| VLAN, PVID | Q-BRIDGE-MIB, come gli altri switch |
| MAC, vicini | BRIDGE-MIB, LLDP-MIB (`lldpRemSysName` vuoto se il vicino non lo annuncia: resta il MAC dello chassis) |

**Non si leggono.** PoE: nessuna POWER-ETHERNET-MIB, pur essendo il modello 48HP. Root STP: testo «0/00:00:00:00:00:00» invece di un
BridgeId, quindi root e porta radice restano vuoti. CPU e temperatura: il ramo `…890.1.15.3.2` ha solo numeri senza significato
documentato. Ripiego SSH: dalla scansione risultano aperte solo 80 e 443.

## Stato di collaudo dei collector

| Collector | Famiglia | Porte nell'app | Stato | Agganciato al pulsante |
|---|---|---|---|---|
| `qnap-switch`, `hp-procurve`, `hp-comware` | switch | sì | collaudato | sì |
| `mikrotik-routeros` | router | sì | collaudato (base); PoE/FDB/STP/velocità da provare | sì (router e switch CRS, non SwOS) |
| `vmware-esxi` | hypervisor | no | collaudato | sì |
| `netapp-ontap` | storage | no | collaudato | sì (dal sysDescr) |
| `qnap-nas`, `synology-dsm` | nas | no | collaudato (base); firmware QNAP, condivisioni, pacchetti da provare | sì |
| `ubiquiti-device` | ap | no | collaudato solo via SNMP (SSH rifiutata) | sì (access point e switch gestiti) |
| `proxmox-ve` | hypervisor | no | collaudato (nodi e risorse, 22/10); DMI del nodo locale e IP dall'agent da ricollaudare | **sì** (giro 7, decisione di Riccardo «agganciamo tutto»): con l'interruttore acceso e una credenziale `ssh` nell'archivio; senza credenziale resta la scansione di oggi |
| `unifi-controller` | controller | no | collaudato (due console) | **no**: si legge dalla CLI, nessuna regola chiara per il pulsante di un apparato |
| `windows`, `linux` | server | no | collaudato (Windows Server 2022; Ubuntu 24.04, lotto da ricollaudare) | sì |

### Proxmox: scansione di oggi e collector, campo per campo

La scansione Proxmox (`proxmox/run-proxmox-device-scan.ts`: API :8006 + SSH + schede vive) è quella che il pulsante usa
con l'interruttore spento, e anche acceso quando l'apparato non ha una credenziale `ssh` nell'archivio. Dal giro 7, con
l'interruttore acceso e una credenziale `ssh`, «Aggiorna» su un Proxmox usa il collector `proxmox-ve` (via SSH: `pvesh` e
file di `/etc/pve`); la tabella dice cosa legge ciascuno. Restano alla scansione di oggi la mappa e l'elenco apparati
(`POST /api/devices/<id>/proxmox-scan` diretto), non il pulsante «Aggiorna».

| Dato | Scansione di oggi | Collector `proxmox-ve` (giro 6) |
|---|---|---|
| Nodo: nome, stato, uptime, memoria | sì | sì (`cluster_nodes`) |
| Nodo: modello CPU, MHz, socket, core, versione kernel, disco root | sì | sì (`pvesh get /nodes/<nodo>/status`), da provare |
| Nodo: seriale, produttore, modello hardware | sì (API `report`) | sì: rapporto del nodo (`pvesh get /nodes/<nodo>/report`, stesse ricerche di testo) e, **solo per il nodo a cui si è connessi**, il DMI (`dmidecode -s system-manufacturer\|product-name\|serial-number`, root); segnaposto dei costruttori («To Be Filled By O.E.M.») scartati. Gli altri nodi del cluster senza rapporto restano senza hardware, dichiarato `NODE_REPORT_NOT_READ`; da ricollaudare |
| Nodo: abbonamento | sì (stato, livello, chiave) | stato e livello (`…/subscription`); **la chiave non esce mai**, da provare |
| Versione Proxmox | sì | sì (`pveversion`, in identità; nella proiezione solo per il nodo interrogato) |
| Schede di rete del nodo e schede vive | sì (config + `ip` vive) | sì in snapshot (`ip -d -j`); **non proiettate** nell'inventario: restano quelle della scansione di prima |
| VM e CT: nome, id, nodo, stato | sì | sì (`guests`) |
| VM e CT: CPU, memoria, disco massimo | sì | sì (`cores` = CPU totali, `sockets` = 1: la divisione non è nello snapshot) |
| VM: dischi (id, storage, dimensione) | sì | sì (da `qemu-server/*.conf`) |
| CT: dischi | no (elenco vuoto) | sì (`rootfs`, `mp`) |
| VM e CT: reti (modello, MAC, bridge, VLAN) | sì | sì (CT: anche `ip=`) |
| VM: BIOS, machine, agent | sì | sì |
| VM: indirizzi IP dall'agent QEMU | sì | sì (`…/qemu/<vmid>/agent/network-get-interfaces`, solo VM QEMU accese, max 128), da provare; VM senza agent attivo nella configurazione = nessun IP e nessun avviso; agent attivo che non risponde = `GUEST_IP_ADDRESSES_PARTIAL` |
| Storage: nome, tipo, stato, capacità, contenuto | sì | sì (`storage_pools`, uno per nodo) |
| Inventario dell'apparato e VM come host (`syncInventoryFromDevice`) | sì | sì, **solo per snapshot del collector** applicati con l'interruttore acceso: stessa colonna `last_proxmox_scan_result` (`proiezioni/proxmox.ts`); campo assente = resta quello di prima, guest non letti = restano le VM di prima |
| Credenziale | utente `…@pam` con password per l'API, SSH password o chiave | solo SSH (password o chiave); `/etc/pve`, `report` e lo stato dei nodi richiedono root o un utente che li legga |

I comandi per nodo e per VM non sono nell'elenco fisso: l'allowlist accetta quattro **forme** (le tre `pvesh` e le tre letture `dmidecode -s`) (`MODELLI_COMANDI_PROXMOX`), con nome
del nodo (`[A-Za-z0-9-]`) e id della VM (cifre) validati; qualunque altro `pvesh`, anche `create` o `get …/config`, è respinto.

Aggancio al pulsante (giro 7): `riconosci.ts` usa la stessa regola del pulsante (`isProxmoxVeDevice`), quindi un nodo
scelto come Proxmox, anche con produttore Linux, va al collector. Restano diversi: le schede di rete dei nodi (non
proiettate) e la divisione socket/core delle VM. Con l'interruttore spento la scansione Proxmox di oggi non cambia
(prova in `aggancio.test.ts`). Serve una credenziale `ssh` con root (o un utente che legga `/etc/pve` e `dmidecode`).

Le porte «da switch» (`switch_ports`, fatti di porta) si proiettano solo per le famiglie `switch` e `router`
(`FAMIGLIE_CON_PORTE` nel catalogo). Il motore d'inventario si dichiara nel descrittore con `motore: "inventario"`:
allowlist e trasporto derivano dal catalogo.

## Aggiungere una famiglia

Una famiglia è un collector con lo stesso contratto JSON 1.0. Il catalogo è l'**unico elenco**: l'enum
dell'input, l'enum dello snapshot, il registry statico e le allowlist dei trasporti ne derivano. Non si
carica codice a runtime e nessun comando arriva dall'input.

File da creare o toccare, in quest'ordine:

1. **`catalogo.ts`**: una voce nuova con `id`, `versione` (semver, parte da `0.1.0` finché non è collaudato),
   `famiglia`, `prodotti`, `credenziali` (`ammesse` e `una_di`), `sezioni` che popola davvero, `comandi`
   (allowlist; `null` se non usa console) o `script_winrm` (script PowerShell fissi, per id), `collaudo`
   (`non_collaudato` finché nessun apparato vero l'ha letto) e `collaudati` (modelli e firmware realmente
   visti: vuoto finché non collaudato). `verificaCatalogo` rifiuta le voci incoerenti.
   Se la famiglia si legge col motore d'inventario (`inventory-collector.ts`) basta `motore: "inventario"` e un
   profilo in `inventory-collector.ts`; `famiglia` decide se riceve le porte da switch (`FAMIGLIE_CON_PORTE`) e
   `riconosci.ts` se si aggancia al pulsante. Un solo collector per famiglia: se ne esiste già uno collaudato, lo si
   estende (vedi `inventory-estensioni.ts`) invece di scriverne un secondo.
2. **`comandi.ts`** se serve una nuova allowlist di console (solo comandi di lettura, nessuna
   configurazione, nessun `sudo` libero).
3. **Parser puri** (`<famiglia>-parsers.ts`): testo o JSON in, dati tipizzati fuori, nessuna rete. Colonne
   lette per nome, mai per posizione; capacità e conteggi oltre 2^53 come stringhe decimali; `null` = ignoto,
   zero e `false` sono dati.
4. **Il collector** (`<famiglia>.ts`): una funzione `collect…(request, trasporti?)` che costruisce lo
   snapshot con una `section` per ogni parte (`status`, fonti, avvisi, ora), passa da `redactSnapshot` e
   `snapshotSchema.parse`, usa `versioneCollector('<id>')` per `collector_version`. Una lettura mancata è
   `error`/`unsupported`/`skipped` con un codice, mai una lista vuota dichiarata `ok`. Una sezione che la
   famiglia non può avere è `unsupported` o `skipped`, non assente.
5. **`index.ts`**: la funzione in `IMPLEMENTAZIONI` (il tipo `Record<CollectorId, …>` fa fallire `tsc` se
   manca).
6. **Sezioni nuove** solo se servono: opzionali nello snapshot (`system`, `host_storage`, `software`,
   `services`, `security` esistono già in `sistema-schema.ts`), così gli snapshot già prodotti restano validi;
   `schema_version` resta `1.0` finché le aggiunte sono opzionali.
7. **Fixture** in `__tests__/contratto-fixture.ts`: una voce `FIXTURE[<id>]` con uscite della forma vera e dati
   inventati (IP di documentazione `192.0.2.0/24`, `198.51.100.0/24`; MAC `02:00:00:…`; nessun nome di
   cliente, seriale o hostname veri). Il repository è pubblico. Metti il segreto di prova dentro un campo di
   testo libero (nome host) perché la prova veda la redazione.
8. **Prove minime**: la suite `contratto.test.ts` le dà gratis (fixture → snapshot valido, versione dal
   catalogo, formato ignoto → mai `ok`, trasporto assente → `skipped`, trasporto guasto → `error` senza
   segreti e senza secondo tentativo); servono in più i test dei parser con uscite vere anonimizzate.
9. **Manuale**: una sezione in questo file con modelli e firmware collaudati, limiti dichiarati e prove
   eseguite. Non inferire capacità dai soli nomi del produttore. Una famiglia resta «non collaudata» finché
   non l'ha letta un apparato vero.

Trasporti disponibili: SSH (console o `exec`), SNMP v1/v2c a community **e v3** (`snmp.version: "3"`, aperta
solo da `protocols/snmp-sessione.ts`; opzioni incoerenti = errore prima della rete), HTTPS per vSphere e
ONTAP, **WinRM** (`winrm` nell'input, `createWinrmReader` sopra `devices/winrm-run.ts`: solo script a id
fisso del descrittore, solo codici d'errore). Nell'app le credenziali non si scrivono nell'input: la
richiesta si costruisce nel backend da `credentials/resolve.ts`, col budget anti-lockout; un'uscita parziale
(exit 2) non autorizza a provare altre credenziali.

## Prove

```bash
node --import tsx --test src/lib/acquisition/__tests__/*.test.ts src/lib/protocols/__tests__/snmp-sessione.test.ts
npx eslint src/lib/acquisition scripts/acquire-device.ts
npx tsc --noEmit
```

I test includono parser QSS, console con paginazione e timeout, troncamenti, STP
spento, contatori a 64 bit, bridge/PVID, mW/mA, redazione segreti, adapter senza DB,
CLI reale su agente UDP locale, permessi file e invariante sessioni SNMP centralizzate.

### UniFi controller — prima tappa (2026-10-22)

Profilo `unifi-controller` per console UniFi OS, accesso locale tramite API key.
Input aggiuntivo: `unifi: {api_token, site?: "default", port?: 443, tls_pin?}`; credenziali esclusive, file 0600 esterno al repo. Stessa CLI `scripts/acquire-device.ts`.

La GET consentita legge `/proxy/network/api/s/<site>/stat/device`; nessun login con password o modifica. Riuso di `integrations/unifi-api.ts` e dei parser puri esistenti. `controller_inventory` contiene apparati, porte, LLDP e uplink per apparato; le sezioni del singolo chassis restano skipped. Offline resta inventariato. Identità da correlare per MAC/seriale e contesto controller/sito, non solo IP o nome. Nessuna persistenza DB.

Limiti di risposta, righe e timeout applicati; errori non diventano inventari vuoti autorevoli. Primo uso TLS TOFU: il pin restituito va conservato nell’input `unifi.tls_pin` per le letture successive. Pin verificato prima dell’invio della chiave. Due controller verificati via CLI: 17 e 11 apparati. I campioni e gli accessi restano nel vault.

Stato globale partial per copertura incompleta: radio, client, VLAN e configurazione gateway non ancora raccolti. Le porte nella sezione controller conservano velocità in Mbit/s come nel parser di origine. Il profilo non rappresenta ancora l’acquisizione diretta SSH/SNMP dei device e non copre l’API pubblica Site Manager/cloud.

### Profili NAS, MikroTik, Ubiquiti diretti e Proxmox (2026-10-22)

Cinque profili registrati nella stessa CLI e contratto: `synology-dsm`, `qnap-nas`, `mikrotik-routeros`, `ubiquiti-device`, `proxmox-ve`. Il motore `inventory-collector.ts` condivide sessioni e normalizzazione; `device-profiles.ts` contiene esclusivamente i comandi statici consentiti per ciascuna famiglia. Un profilo è scelto esplicitamente dal chiamante: non è un rilevatore automatico del produttore. Identità senza prove complete è partial, non certificata dal solo nome del profilo.

- NAS: SSH Linux/BusyBox, SNMP standard rete e tabelle Synology/QNAP dischi, RAID o volumi. Riuso delle colonne conosciute da `devices/nas-acquisition.ts`, senza importarne DB o risoluzione credenziali. `df -P -k` convertito in byte con BigInt/stringhe, anche per zero e oltre Number.MAX_SAFE_INTEGER. Le capacità SNMP restano `*_vendor_units` finché unità e firmware non sono verificati. Memoria, gruppi md, dispositivi a blocchi e mount in `inventory.tables`. Non legge utenti, credenziali, export completi o contenuto dei file condivisi.
- MikroTik RouterOS: SSH resource/routerboard/identity, terse interfacce/IP/ARP/vicini/bridge/porte/VLAN/bond/rotte e sola metadata Wi-Fi. Riuso dei parser puri `mikrotik-vicini.ts` (spazi nei nomi e capacità normalizzate); SNMP arricchisce indici, contatori e stato porte. Le VLAN sono osservazioni di bridge, non oggetti globali necessariamente univoci; membership configurata e corrente conservate nelle tabelle. Bond senza monitor resta senza stato operativo. RouterOS collaudato su router e switch; SwOS e AP radio attivi non collaudati.
- Ubiquiti diretto: SNMP standard identità/rete/interfacce; SSH Linux con hostname/versione, metadata mca-status filtrata e rete JSON dove disponibile. Nessun dump di configurazione WLAN o password. L'AP raggiungibile ha fornito 13 interfacce via SNMP, ma l'utente/password SSH è stato rifiutato: nessuna lettura SSH dichiarata riuscita. Un secondo apparato non ha dato un inventario. La sezione non sostituisce il collector controller e non rappresenta radio/PoE/VLAN complete.
- Proxmox: comandi read-only ispirati alle letture già presenti in `proxmox-client.ts` e Proxreporter (`src/proxreporter/extractor.py`): pveversion, pvesh nodes/cluster status/cluster resources, rete Linux e lsblk. Nessun installatore, cron, aggiornamento o creazione token. `local_ssh: true` è un opt-in esclusivo per Proxmox: usa OpenSSH locale in BatchMode, root, host key già conosciuta obbligatoria; non copia chiavi nel JSON. In alternativa credenziali `ssh` come gli altri profili. Local SSH non è disponibile su runtime privi di OpenSSH o accesso configurato. L'inventario cluster è quello visibile a quell'account; rete e dischi fisici sono solo del nodo interrogato. Interfacce virtuali conservate, mai trasformate automaticamente in cavi fisici.

`inventory` è un'estensione opzionale dello snapshot 1.0: scope, tabelle nominate, stato/fonti/avvisi per tabella e record scalari selezionati. Non contiene stdout grezzo. I dati comuni verificati popolano identity/interfaces/network/neighbors/vlans/aggregation/resources/sensors. Se una lettura fallisce, i dati delle altre restano; errore non significa inventario vuoto autorevole. Tutti questi profili hanno stato globale partial perché FDB, PoE, STP operativo, servizi NAS, dettagli VM e radio non sono coperti integralmente.

Limiti per lettura e per tabella, deadline totale per trasporto, comandi in allowlist. SSH con credenziali usa una connessione per batch; errore di trasporto interrompe il resto del batch. OpenSSH locale esegue i comandi statici in invocazioni separate e interrompe al primo errore. `lsblk`/`ip -j` non disponibili sui vecchi NAS sono errori/unsupported espliciti, senza installare strumenti o usare sudo. Le viste df possono essere incomplete (QNAP ha restituito righe e exit non zero): le righe restano con stato error.

Collaudi: Synology 4 dischi/4 RAID/8 interfacce; QNAP via SNMP 4 dischi/2 volumi/19 interfacce, altro QNAP via SSH 9 interfacce; MikroTik router 12 e switch 7 interfacce, vicini e rotte; Proxmox 4 nodi visibili/88 risorse/34 link del nodo. Un secondo Synology era irraggiungibile al preflight e non è collaudato. Accessi, indirizzi e campioni identificativi solo nel vault, nessun DB o scheduler collegato.


## Collector aruba-cx

Profilo separato da `hp-procurve`, collaudato il 27/10/2026 su **Aruba JL675A 6100 48G CL4 4SFP+**, **PL.10.12.0006**. Usa solo SSH e comandi `show` statici del catalogo; un’unica sessione console, terminale largo, paging gestito. Nessuna configurazione o running-config letta. CLI e JSON 1.0 invariati: `collector: "aruba-cx"`, credenziale `ssh` privata. Il riconoscimento AOS-CX esplicito su un apparato HP sceglie questo profilo con acquisizione modulare attiva; nessun interruttore viene acceso implicitamente.

Collaudo reale: 52 porte, 16 VLAN, 196 MAC (tabella dinamica, quantità riferita al solo collaudo), un vicino LLDP, MSTP su 52 porte, 48 porte PoE, 10 temperature, IP e ARP. Lo snapshot globale è `partial`: CPU osservata, memoria totale/libera in byte non disponibile da `show system`. Modello, firmware, seriale, hostname, MAC base e uptime provengono dalla CLI.

- Porte: velocità negoziata in Mb/s convertita in bit/s; link down senza velocità resta `null`. `if_index`, duplex, MTU, MAC e contatori delle singole porte non osservati restano null/vuoti, con avviso. Nessuna equivalenza inventata tra `1/1/n` e ifIndex.
- VLAN: membership da `show vlan` anche con intervalli e righe continuate; VLAN nativa da `show interface brief`. Untagged corrisponde alla VLAN nativa riportata; opzioni native-tagged non verificate. Membri senza porta/nativa nota omessi dalle liste tagged/untagged, con avviso.
- PoE: `PD Pwr Draw`, non potenza riservata o budget; zero è un valore valido. Sensori temperatura numerici; ottiche, ventole e alimentatori non acquisiti.
- LLDP: porta remota dall’ID, indirizzi di gestione solo se sono IP, capacità e TTL. Descrizione sistema limitata alla prima riga. FDB e ARP restano sorgenti distinte.
- Aggregazioni: `No LAG configured` è una lista vuota osservata. Tabella LACP popolata **non implementata**, `partial` con codice esplicito, nessuna membership inventata. Altri modelli, VSF e altre versioni non collaudati.
- Identità non AOS-CX rifiutata; trasporto guasto non ritentato; formati sconosciuti mai dichiarati liste vuote corrette. Fixture anonime e contratto comune verificano questi casi.

Campioni e snapshot reali sono custoditi fuori dal repository, nel dossier privato di acquisizione. Nessun import nel DB o aggiornamento firmware eseguito da questa attività.


## Collector infoblox-nios (IPAM, DHCP e DNS)

Profilo CLI in sola lettura per **Infoblox NIOS/vNIOS WAPI**. Credenziale `api` e stesso comando `scripts/acquire-device.ts` degli altri collector; nessuna proiezione DB, ricerca automatica di credenziali, cron, UI o aggancio al pulsante degli apparati. La sezione opzionale `ddi` estende il JSON 1.0 mantenendo compatibili gli snapshot precedenti. Non è un import/sync dell'IPAM.

Il trasporto esegue solo GET di endpoint statici. Scopre versioni da `/wapi/v1.0/?_schema`, sceglie la più alta ordinando numericamente (2.12 > 2.9), verifica oggetti e campi leggibili nello schema scelto. Nessuna deduzione dalla versione WAPI alla versione NIOS. HTTPS con CA attendibile oppure `api.tls_sha256` esplicito, verificato **prima** di inviare Basic auth; nessun redirect o disattivazione generale della verifica TLS. Password solo da archivio/file privato esterno al repository (0600).

Oggetti acquisiti, ognuno con stato/provenienza/avvisi e campi richiesti (`fields_requested`): grid, member, networkview, network/ipv6network, networkcontainer/ipv6networkcontainer, range/ipv6range, fixedaddress/ipv6fixedaddress, view, zone_auth/zone_forward, record:host/A/AAAA/CNAME/PTR/MX/TXT/SRV, lease. I lease sono per ultimi perché possono essere costosi. I valori `network_view`, `view`, `_ref` e il tipo di oggetto restano distinti: nessun appiattimento o unione per IP/nome. Host record mantengono indirizzi IPv4/IPv6, alias e configurazione DHCP per indirizzo. I lease mantengono stato e tempi originali; un MAC osservato in un lease non diventa automaticamente una prenotazione.

Paginazione WAPI (`_paging`, `_return_as_object`, `_page_id` opaco codificato), 250 record per pagina, massimo 1.000 pagine e `limits.max_rows` per tabella. `limits.max_output_bytes` limita sia una risposta sia il budget complessivo dello scambio; max 4 MiB; `total_timeout_ms` max 300 s. Il collaudo usa i massimi di schema: 20.000 righe per tabella, 4 MiB totali, 15 s per richiesta e 300 s totali. Le scadenze non sono completezza: conservano dati precedenti con stato `partial`. Nessun token di paging o errore grezzo entra nello snapshot. 401 ferma il lotto, 403 segnala la tabella negata; oggetti mancanti `unsupported`, campi mancanti o record invalidi `partial`, array vuoti correttamente letti `ok`.

Allowlist di campi esplicita nel parser: niente configurazione completa, segreto grid, admin, TSIG o DNSSEC. I sotto-oggetti sono filtrati a loro volta. Opzioni DHCP e TTL rappresentano i dati dichiarati restituiti dall'API: **non** viene risolta l'eredità effettiva. Non acquisiti statistiche di utilizzo complete, failover DHCP, deleghe DNS dettagliate, RPZ, DNSSEC, DHCPv6 prefix delegation o ogni tipo di record DNS. WAPI mostra soltanto gli oggetti visibili all'account, anche quando una lettura risulta `ok`.

Collaudo del 03/11/2026 su vNIOS, WAPI **2.12.3**: dopo il primo tentativo parziale per timeout, Riccardo ha confermato la raggiungibilità e richiesto una nuova acquisizione. Il collector aggiornato (lease in coda) ha completato in 37 s tutte le 23 tabelle: **6.853 record** complessivi, tra cui 18 reti, 28 range, 633 prenotazioni, 3.953 lease, 66 zone autoritative, 11 forward, 380 record host, 505 A, 4 CNAME, 755 PTR, un MX e 495 TXT. Tabelle IPv6 e SRV vuote correttamente lette. Nessun timeout o errore di accesso nell'ultimo giro. `ipv6range` resta `partial` perché lo schema non espone `options`; identità `partial` perché il firmware NIOS non è rilevato. Si tratta di limiti di campo, non di dati persi durante la lettura. Nessuna versione NIOS dedotta da WAPI, nessuna scrittura sull'apparato o DB.

Riferimenti ufficiali: [schema e versioni WAPI](https://www.infoblox.com/blog/community/get-more-value-out-of-infoblox-nios-apis/) e [NIOS WAPI Reference Guide](https://docs.infoblox.com/download/attachments/15433773/Infoblox%20NIOS%20WAPI%209.x%20Reference%20Guide.pdf); verificati contro lo schema esposto dal target. Campioni e snapshot identificativi nel dossier privato di acquisizione fuori git.
