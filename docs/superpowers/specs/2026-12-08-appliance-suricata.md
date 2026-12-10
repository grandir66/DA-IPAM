# Appliance Suricata collegata a DA-IPAM — analisi e progetto

> Spec dell'08/12/2026, chiesta da Riccardo. **Stato: le otto scelte di fondo approvate da Riccardo l'08/12 («Sì a tutte»); prova in corso (§7).**
> Nessun codice dell'interfaccia.
> Deriva da: spec del collector `2026-11-20-collector-traffico-design.md`, spec della sonda
> `2026-11-23-sonda-avanzata-zeek-design.md` (sezione «Dopo»: «Suricata o un altro motore a firme: terzo profilo o
> aggiunta all'avanzato»), `collector-traffico/README.md`, `TASKS.md` del 23/11 e dell'08/12.
> Le fonti esterne sono state lette l'08/12/2026 e sono elencate in fondo; i numeri senza fonte sono segnati
> «stima nostra, da misurare».

Richiesta di Riccardo (08/12): «un appliance da collegare a da-IPAM, perché da-IPAM gestisca a livello di interfaccia
utente, di gestione delle regole e di analisi dei dati. In questa VM, in questo Docker che andremo a montare, sarà
installato Suricata per l'analisi di pacchetti e l'analisi passiva delle anomalie e della sicurezza», in sei punti:
ricerca, cosa si ottiene, dimensionamento, come portare il traffico, prova virtuale, eventuale PC.

## 0. Domande a Riccardo — **risposta dell'08/12/2026: «Sì a tutte»**

Tutte e otto confermate: profilo del collector, solo ascolto, Debian 13 col pacchetto (Docker per le macchine non
nostre), IPAM scrive le regole con un secondo gettone, sole fonti gratuite, l'appliance scarica le regole da sola,
VM di prova su DA-PX-03, catture pubbliche. Restano scritte qui sotto com'erano.

1. **Suricata come profilo in più del collector di traffico** (stessa VM, stessa copia del traffico, stesso canale
   verso IPAM), accanto a Zeek, e non un'appliance separata con un canale suo. Confermi? (§1)
2. **Solo ascolto passivo** (IDS): Suricata segnala e non blocca mai, non va in linea sul traffico. Confermi? (§2.2)
3. **Debian 13 col pacchetto di Debian** (Suricata 8.0.8 è in `trixie-backports`) al posto di Docker: stessa versione,
   un pezzo in meno da tenere aggiornato. Docker resta la strada per installarlo su una macchina non nostra. Va bene? (§2.4)
4. **IPAM può scrivere sul collector** per mandargli le regole? Oggi legge soltanto. Servirebbe un secondo gettone,
   valido solo per le regole. Va bene? (§6.3)
5. **Regole: partiamo con le sole fonti gratuite** (ET Open e abuse.ch), senza abbonamenti? (§2.5)
6. **L'appliance può uscire su internet** per scaricare le regole da sola una volta al giorno? Se no, gliele passa IPAM. (§2.5)
7. **Prova**: posso creare una VM nuova su DA-PX-03 (4 vCPU, 4 GB, 20 GB; mai la 423, mai DA-PX-01), prima con
   catture di prova e poi con una seconda copia dell'uplink per 24 ore, senza toccare il collector che c'è? (§7)
8. **Catture di prova**: posso scaricare catture pubbliche, anche di traffico di malware vero, da far leggere solo a
   Suricata dentro quella VM? (§7)

## 1. Cosa c'è già, e dove si colloca Suricata

| Pezzo | Cos'è oggi | Stato |
|---|---|---|
| Collector, profilo **leggero** | `pmacctd` conta chi parla con chi, `ascolto.py` fa 12 controlli sul contenuto. 1 vCPU, 512 MB | per le macchine piccole |
| Collector, profilo **avanzato** | Zeek 9.0.1 al posto di `pmacctd`; un adattatore traduce i registri nelle stesse tabelle e nella stessa API. 2 vCPU, 2 GB | di serie dal 23/11, su tutti i collector dell'ufficio |
| Flussi dagli apparati | NetFlow, IPFIX, sFlow verso lo stesso collector | dal 01/12 |
| Copia su Proxmox | hookscript `collector-traffico/proxmox/collector-mirror.sh`: `tc` copia l'uplink (o le porte di un bridge) sulla seconda scheda della VM | su sei nodi |
| Canale verso IPAM | HTTPS con certificato autofirmato; IPAM controlla l'impronta **prima** di mandare il gettone; lettura col cursore ogni 5 minuti, senza ripieghi | `src/lib/traffico/collector-client.ts`, `job.ts` |
| SIEM | nell'area «NDR ed EDR» c'è già la voce «Altri NDR (Suricata, Zeek)» che legge i gruppi `suricata` e `zeek` di Wazuh | `src/lib/siem/aree.ts` |

**Le decisioni di Riccardo già prese**: in un punto di ascolto va **o** il collector leggero **o** la sonda pesante,
non tutti e due (20/11); la sonda pesante è diventata un profilo del collector (23/11); «Suricata o altro dopo,
insieme» (23/11).

**Dove va Suricata — proposta, da confermare (domanda 1).** Suricata **non sostituisce** niente di quello che c'è e
**non è un secondo prodotto**: è un pezzo in più della sonda pesante. In concreto:

- gira **nella stessa VM del collector**, accanto a Zeek, e ascolta **la stessa scheda in copia** (due programmi
  possono leggere la stessa scheda con AF_PACKET: ognuno riceve tutti i pacchetti);
- **riusa** l'installatore, lo hookscript della copia, il certificato, il gettone, il cursore, `/v1/stato` e il
  freno sul disco;
- fa **solo ciò che Zeek non fa**: le **firme** (decine di migliaia di regole che riconoscono attacchi e malware
  noti) e pochi protocolli che Zeek non scrive. Chi parla con chi, i nomi, i certificati e i controlli sul contenuto
  restano a Zeek. È la regola che c'è già in `collector/profili.py`: un controllo esce da una fonte sola;
- il punto di ascolto resta **uno**: la decisione del 20/11 non cambia. Cambia il peso della VM (§4).

L'«appliance» chiesta da Riccardo è quindi la **VM collector col profilo nuovo** (nome provvisorio: profilo
«firme»). Su un PC fisico si installa lo stesso identico pacchetto (§4.3).

Strade scartate, col motivo:

- *Appliance separata con un canale suo*: due VM per punto di ascolto, due copie, due certificati, e la stessa
  connessione raccontata due volte in IPAM. Contraddice la decisione del 20/11.
- *Suricata al posto di Zeek* (Suricata sa scrivere anche flussi, DNS, TLS, HTTP): farebbe risparmiare CPU, ed è ciò
  che Security Onion consiglia a chi ha pochi core [SO-HW]. Ma butterebbe l'adattatore di Zeek appena chiuso
  (25/11) e i suoi controlli. Si può riguardare dopo la prova, coi numeri in mano.
- *Leggere gli avvisi via Wazuh* (agente sull'appliance che legge `eve.json`): è la strada per le sonde di altri
  (LECS, appliance del cliente), che finiscono già nell'area «NDR ed EDR» del SIEM. Per la nostra appliance
  porterebbe gli stessi avvisi due volte e toglierebbe la gestione delle regole. **Da coordinare** con la sessione
  del SIEM: i nostri avvisi entrano da una strada sola.

## 2. Ricerca: come si mette in opera Suricata

### 2.1 Versione

- **Suricata 8.0.8**, uscita il **29/10/2026**: è la stabile più recente (l'08/12/2026 la pagina dei download offre
  solo questa) [SUR-DL] [SUR-808]. È un rilascio di sicurezza: 32 vulnerabilità corrette, 6 gravi. La
  documentazione «latest» è già la 9.0.0 in sviluppo: **non** si usa.
- Chi ascolta traffico ostile è esso stesso un bersaglio: la versione si fissa nell'installatore e si aggiorna a
  ogni rilascio di sicurezza (negli ultimi mesi ne è uscito uno ogni 4-6 settimane).
- Novità della serie 8 che ci servono [SUR-UPG]: JA4 di serie; lettori nuovi per LDAP e ARP; SIP anche su TCP;
  AF_PACKET già con le impostazioni giuste per l'ascolto (`tpacket-v3`); libreria HTTP riscritta in Rust; regole
  Lua chiuse in una gabbia **ma accese di serie** (noi le spegniamo, §6.3); PF_RING e Napatech spostati in plugin.

### 2.2 Ascolto passivo (IDS) o in linea (IPS)

- **IDS**: Suricata riceve una copia, segnala e basta. È la nostra scelta: la scheda in copia non ha indirizzo e non
  trasmette, come vuole la regola del collector nata dall'incidente del 16/11.
- **IPS**: Suricata sta in mezzo al traffico (NFQUEUE o AF_PACKET in linea) e può scartare pacchetti. Diventa un
  punto di guasto sulla rete del cliente. **Fuori dal progetto.**
- **Trappola**: anche in IDS una regola con azione `reject` fa **mandare** a Suricata un pacchetto di chiusura, che
  uscirebbe dalla scheda di gestione. Le regole con `reject` e `drop` si riscrivono in `alert` prima di caricarle
  (`modify.conf` di `suricata-update`) e l'installatore controlla che non ne resti nessuna.

### 2.3 Modi di cattura

| Modo | Cos'è | Per noi |
|---|---|---|
| **AF_PACKET** | cattura del kernel Linux, di serie. In v3 per l'ascolto [SUR-TUNE] | **quello che si usa**: basta fino a qualche Gbit con più thread |
| AF_XDP | salta la pila di rete del kernel; la scheda non si può usare per altro [SUR-XDP] | solo su PC fisico oltre 1 Gbit, se AF_PACKET perde pacchetti |
| DPDK | salta il kernel del tutto, vuole pagine grandi e una scheda dedicata [SUR-DPDK] | solo 10 Gbit su server fisico: fuori dall'appliance |
| PF_RING, Napatech, DAG | schede o moduli specializzati, da plugin nella 8 [SUR-UPG] | no |
| pcap (libpcap) | lento, un solo thread | solo per rileggere una cattura da file (`-r`), utile nella prova |
| NFQUEUE, IPFW | modi in linea | no (IPS) |

Modo di lavoro e thread [SUR-RUN] [SUR-CAP]:

- **`workers`**: un thread per coda, ognuno fa tutto il lavoro sul pacchetto. È il modo consigliato per l'ascolto.
  `autofp` serve per le catture da file.
- I due versi di una connessione devono arrivare **allo stesso thread**: con AF_PACKET lo garantisce
  `cluster-type: cluster_flow`. Sulle schede fisiche a più code (RSS) si scende a **una coda**
  (`ethtool -L <scheda> combined 1`) oppure i versi si separano e Suricata vede traffico «non valido».
- **Alleggerimenti della scheda spenti** (LRO, GRO, TSO, GSO): fondono più pacchetti in uno e, parole della
  documentazione, «rompono la parola chiave `dsize` e il tracciamento dello stato TCP» [SUR-CAP]. **Questo ci
  riguarda**: vedi §5.4.

### 2.4 VM, contenitore, Docker

| Strada | Pro | Contro |
|---|---|---|
| **Pacchetto Debian nella VM collector** (proposta) | Suricata **8.0.8** è in `trixie-backports` di Debian 13 [DEB]; firmato da Debian, aggiornato con `apt`, un servizio `systemd` come gli altri del collector | i collector di oggi sono Debian 12, dove c'è solo la 7.0.10: il profilo nuovo vuole **Debian 13**. Da verificare che Zeek LTS si installi su Debian 13 |
| **Docker** (`jasonish/suricata:8.0.8`) | stessa versione su qualunque Linux; è l'immagine indicata dal progetto, tenuta da uno sviluppatore di OISF [DOCKER] | vuole `--net=host` e le capacità `net_admin`, `net_raw`, `sys_nice` [SUR-SEC]: non isola dalla rete. Un secondo sistema da aggiornare (Docker + immagine). Non funziona con Podman senza root [SUR-SEC] |
| Contenitore LXC di Proxmox | leggero | vede solo la sua scheda virtuale, tocca farla privilegiata; il collector è già una VM |
| Compilato dai sorgenti | qualunque versione | minuti di compilazione su ogni macchina, nessun aggiornamento automatico |

Proposta (domanda 3): **VM Debian 13 col pacchetto**, perché la VM è già il nostro contenitore e si riusa
`installa.sh`. **Docker** resta la strada per chi lo vuole su una macchina sua già accesa (un NAS, un server Linux
del cliente): stesso `suricata.yaml`, stesso adattatore. Nella prova si misurano tutti e due.

In ogni caso Suricata parte da root, prende la scheda e poi **scende a un utente senza privilegi** (`run-as`) [SUR-SEC].

### 2.5 Le regole: fonti, licenze, aggiornamento

`suricata-update` è lo strumento ufficiale, già dentro al pacchetto: scarica le fonti scelte, applica le nostre
scelte e scrive un file solo, `/var/lib/suricata/rules/suricata.rules` [SUR-UPD]. L'elenco ufficiale delle fonti
(letto l'08/12 da [SUR-IDX]):

| Fonte | Cosa contiene | Licenza | Per noi |
|---|---|---|---|
| `et/open` (Proofpoint) | l'insieme di base: malware, exploit, scansioni, violazioni di policy | MIT nell'elenco; nel file di licenza BSD per le regole ET e GPLv2 per le più vecchie [ET-LIC] | **sì, di serie** |
| `sslbl/ssl-fp-blacklist`, `sslbl/ja3-fingerprints` (abuse.ch) | certificati e impronte TLS di malware noti | CC0 | **sì** |
| `oisf/trafficid` | riconosce il tipo di traffico, senza avvisi | MIT | da valutare |
| `stamus/lateral` | spostamenti laterali in reti Windows | GPL-3.0 | da valutare nella prova |
| `tgreen/hunting` | regole «da caccia», molto rumorose | GPLv3 | spenta di serie |
| `ptrules/open` (Positive Technologies) | attacchi | MIT | da valutare |
| `pawpatrules` | raccolta della comunità | CC-BY-SA-4.0 | da valutare |
| `et/pro` (Proofpoint) | ET a pagamento, più regole e più fresche | commerciale, abbonamento per sensore | no, salvo decisione |
| `scwx/*` (Secureworks), `stamus/nrd-*` | a pagamento o con registrazione | commerciale | no |

- **Le regole non entrano mai nel repo** (è pubblico): le scarica l'appliance dalla fonte. Nel repo stanno solo i
  nostri file di scelta.
- **Chi scarica** (domanda 6): di serie l'appliance, una volta al giorno, da `rules.emergingthreats.net` e
  `sslbl.abuse.ch`. Dove il cliente non la lascia uscire, le scarica IPAM e gliele passa sullo stesso canale.
- **Ricarica senza fermarsi**: `suricatasc -c ruleset-reload-nonblocking` (o il segnale USR2) carica le regole
  nuove mentre Suricata continua ad ascoltare; ricarica anche `threshold.config` [SUR-RELOAD].
- **Stato delle regole** dal socket di Suricata: `ruleset-stats` (caricate e fallite), `ruleset-failed-rules`,
  `ruleset-reload-time` [SUR-SOCK].

### 2.6 Gestire le regole da lontano

Tutto passa da quattro file di testo, più uno nostro [SUR-UPD] [SUR-UPD2] [SUR-THR]:

| Cosa si vuole | File | Esempio |
|---|---|---|
| Spegnere una regola, un gruppo, una famiglia | `disable.conf` | `2019401`, `group:emerging-info.rules`, `re:heartbleed` |
| Accendere regole spente di serie | `enable.conf` | idem |
| Cambiare una regola (azione, gravità) | `modify.conf` | `reject` e `drop` → `alert` |
| Soglia: avvisa una volta ogni tanto | `threshold.config` | `threshold gen_id 1, sig_id 2002087, type limit, track by_src, count 1, seconds 3600` |
| Soppressione: mai per questo indirizzo | `threshold.config` | `suppress gen_id 1, sig_id 2003614, track by_src, ip 192.0.2.10` |
| Regole scritte da noi | `local.rules` (`--local`) | sid da 1.000.000 in su |

IPAM non scrive questi file riga per riga: manda **un documento solo** con le scelte, l'appliance genera i file,
**prova** l'insieme (`suricata -T`) e solo se passa ricarica. Dettaglio in §6.3.

### 2.7 Messa a punto, in breve

- `mpm-algo: hs` (Hyperscan) dove la CPU lo regge: è il confronto di stringhe più veloce [SUR-TUNE]; `ac-ks` altrimenti.
- `HOME_NET` con le reti vere del cliente: IPAM le conosce già, gliele manda lui. Con `HOME_NET` sbagliato metà
  delle regole non scatta o scatta al contrario.
- Memoria: `af-packet.threads × ring-size × (default-packet-size + ~750 byte)` più altrettanto per
  `max-pending-packets` [SUR-TUNE]; i tetti (`memcap`) di flussi e ricomposizione si alzano solo se i contatori
  dicono che sono stati raggiunti.
- `stream.bypass: yes` e `stream.reassembly.depth: 1mb`: oltre il primo megabyte di una connessione Suricata smette
  di guardare. Sui trasferimenti grossi (backup, video) è quasi tutto il risparmio [SUR-TUNE].
- TLS e SSH cifrati: dopo la stretta di mano non c'è più niente da leggere, si saltano (`encryption-handling: bypass`).
- **Filtro di cattura** (BPF) per togliere ciò che non serve prima che costi: è l'equivalente della VLAN di storage
  già esclusa dallo hookscript.
- La perdita si legge dai contatori (`capture.kernel_packets`, `capture.kernel_drops` in `stats`): stessa regola di
  Zeek, la copertura viene dai contatori.

## 3. Cosa si ottiene

Suricata scrive tutto in un formato solo, **EVE JSON**: una riga per evento, col campo `event_type` [SUR-EVE]
[SUR-EVEOUT]. Ogni riga porta ora, indirizzi, porte, protocollo, VLAN, `flow_id` (per legare fra loro gli eventi
della stessa connessione) e `app_proto`.

Legenda dell'ultima colonna: **nuovo** = il collector oggi non lo dà; **doppione** = lo dà già Zeek, in Suricata
resta spento; **sensibile** = contiene valori che per regola del repo non si salvano («del contenuto si salva il
fatto e mai il valore»).

### 3.1 Sicurezza

| Tipo | Campi utili | Cosa ne fa IPAM | Rispetto a oggi |
|---|---|---|---|
| `alert` | `signature_id`, `signature`, `category`, `severity`, `rev`, `gid`, `action`, `metadata` della regola (spesso tattica MITRE, CVE, data), chi e verso chi | **avvisi di sicurezza**: elenco per firma, per host, per gravità; riquadro nella scheda dell'host | **nuovo**: è il motivo del progetto. **Sensibile**: `payload`, `packet`, corpo HTTP e i campi del protocollo allegati all'avviso si tengono **spenti** |
| `anomaly` | `type` (decode, stream, applayer), `event` | pacchetti e protocolli malformati: indizio di apparati rotti o di evasione; e misura di quanto è buona la copia | nuovo. La documentazione avverte che dove sono tanti costano [SUR-EVE]: si contano, non si elencano |
| `fileinfo` | `sha256`, `size`, `magic`, `filename`, `state` | impronta dei file passati in chiaro (HTTP, SMB, FTP, SMTP, NFS), da confrontare con liste di malware | nuovo. **Sensibile**: `filename`. Il salvataggio dei file (`file-store`) resta spento |
| `drop` | — | niente | solo in IPS |
| `stats` | pacchetti visti e persi, memoria, regole caricate | `/v1/stato`: copertura e salute | serve solo a noi |

### 3.2 Chi parla con chi

| Tipo | Campi utili | Cosa ne fa IPAM | Rispetto a oggi |
|---|---|---|---|
| `flow` | inizio, fine, byte e pacchetti per verso, `state`, `reason`, `alerted`, `app_proto` | coppie, volumi, connessioni senza risposta | **doppione** di `conn` di Zeek: spento |
| `netflow` | come `flow` ma un record per verso | — | doppione, spento |
| `arp` (8.0) | richieste e risposte, MAC e IP | chi è un indirizzo | doppione di `identita.py`; spento di serie anche in Suricata perché è verboso |
| `dhcp` | `client_mac`, `assigned_ip`, `hostname`, `client_id`, `params` (l'impronta del sistema operativo), DNS e router assegnati | **inventario passivo**: nome, MAC, tipo di apparato; server DHCP non previsti | in parte nuovo: da confrontare con ciò che scrive Zeek prima di accenderlo |

### 3.3 Protocolli

| Tipo | Campi utili | Cosa ne fa IPAM | Rispetto a oggi |
|---|---|---|---|
| `dns` | domande, risposte, `rcode` | nomi, domini rari, risposte fallite | doppione. **Sensibile**: è la navigazione delle persone, oggi teniamo il nome e non chi-quando riga per riga |
| `tls` | `sni`, `version`, `subject`, `issuer`, `notbefore`, `notafter`, `fingerprint`, **`ja3`, `ja3s`, `ja4`**, ALPN | TLS vecchio e certificati (già fatti da Zeek); **`ja4`: che programma si sta collegando**, anche quando il nome non dice niente | il resto è doppione; **`ja4` è nuovo** (in Zeek era un pacchetto di terzi, rimasto «aperto» nella spec del 23/11) |
| `quic` | versione, `sni`, `ja4`, `cyu` | come TLS, per HTTP/3 | nuovo |
| `http`, `http2` | `hostname`, `url`, `http_user_agent`, metodo, stato, lunghezza | programmi dichiarati, accessi in chiaro | doppione. **Sensibile**: `url`, `cookie`, intestazioni `authorization` |
| `ssh` | versioni di client e server, `hassh` | programmi e versioni; impronta del client | versioni: doppione; `hassh`: nuovo |
| `smb`, `dcerpc` | versione del dialetto, comando, condivisione, nome del file, `ntlmssp` (dominio, utente, host) | SMB1, accessi a condivisioni amministrative, esecuzione remota (PsExec, WMI) | in parte doppione. **Sensibile e zona rossa**: utenti e nomi dei file |
| `krb5` | `msg_type`, `cname`, `realm`, `sname`, `encryption`, `weak_encryption`, `error_code` | **cifratura debole dei biglietti** (indizio di Kerberoasting), errori ripetuti | `weak_encryption` è nuovo. **Zona rossa**: `cname` è l'utente |
| `ldap` (8.0) | operazioni e risultati | accessi LDAP in chiaro | doppione del controllo `chiaro_ldap` |
| `rdp` | tipo di richiesta, `cookie`, versione e build del client, tastiera, cifratura | RDP esposto, client vecchi | **nuovo**. **Sensibile**: il `cookie` di solito è il nome utente |
| `rfb` | versione e tipo di sicurezza di VNC | VNC senza password | nuovo |
| `ftp`, `ftp-data`, `tftp` | comando, risposta, nome del file | FTP e TFTP in uso | doppione. **Sensibile**: `command_data` porta utente e password: da provare con la prova di non-fuga |
| `smtp`, `pop3` | mittente, destinatari, intestazioni | posta in chiaro | doppione del controllo `chiaro_posta`. **Sensibile**: indirizzi e oggetto |
| `snmp` | versione, tipo di richiesta, `community` | SNMP v1/v2 | doppione. **Sensibile**: `community` è una password (trappola già vista con Zeek il 23/11) |
| `nfs` | procedura, nome del file | — | spento (è il traffico di storage). Sensibile: nomi dei file |
| `ike` | versione, algoritmi proposti | VPN IPsec con cifrature deboli | nuovo, piccolo |
| `sip` | metodo, `from`, `to`, user agent | centralini e telefoni visti in rete | nuovo. Sensibile: i numeri |
| `mqtt` | tipo di messaggio, client id, argomento | apparati IoT che parlano con un broker | nuovo. `passwords` è spento di serie e resta spento |
| `pgsql` | richieste e risposte | — | spento di serie; `passwords` spento |
| `ntp`, `websocket`, `bittorrent-dht` | — | BitTorrent in rete aziendale è un fatto da segnalare | piccoli, da valutare |

### 3.4 Impianti (OT)

| Tipo | Campi utili | Cosa ne fa IPAM | Rispetto a oggi |
|---|---|---|---|
| `modbus` | `function_code`, `access_type` (lettura o scrittura), `unit_id`, eccezioni | scritture verso i PLC | doppione del controllo `impianto_scrittura` |
| `dnp3` | funzione, oggetti | scritture e comandi su reti elettriche | nuovo, spento di serie in Suricata |
| ENIP/CIP | solo nelle regole, niente registro suo | avvisi dalle firme | nuovo, solo come avviso |

S7, BACnet e Profinet non hanno un lettore in Suricata 8: restano a Zeek coi suoi pacchetti aggiuntivi (punto
aperto del 23/11).

### 3.5 In sintesi: cosa aggiunge

1. **Le firme**: attacchi e malware noti riconosciuti per nome, con gravità e categoria. Oggi il collector ha 12
   controlli scritti da noi e una decina di `notice` di Zeek.
2. **`ja4` e `hassh`**: l'impronta del programma che apre la connessione, anche su traffico cifrato.
3. **Protocolli che oggi non leggiamo**: RDP, VNC, QUIC, IKE, MQTT, SIP, DNP3.
4. **Impronte dei file** passati in chiaro.
5. **Anomalie di protocollo**.

Cosa **non** dà: non legge dentro il traffico cifrato (§5.5), non riconosce un comportamento strano che nessuna
firma descrive (quello resta alle abitudini di IPAM), e fuori dalla scatola fa **molto rumore**: le prime
settimane servono a spegnere le regole che per quella rete non dicono niente. È il lavoro della pagina «Regole».

### 3.6 Dati sensibili: la regola

Stessa regola di Zeek, più stretta perché il formato è uno solo:

- in `suricata.yaml` si accendono **solo** i tipi scelti (`alert`, `anomaly`, `stats`, e i protocolli «nuovi»
  decisi dopo la prova); tutto il resto è spento, così non arriva mai su disco;
- negli avvisi restano spenti `payload`, `payload-printable`, `packet`, `http-body` e i campi di protocollo
  allegati (`metadata.app-layer`); niente `pcap-log`, niente `file-store`;
- l'adattatore copia **per elenco di campi ammessi**, non per esclusione: un campo nuovo di una versione futura non
  passa finché non lo aggiungiamo;
- **utenti** (NTLM, Kerberos, cookie RDP): esclusi, come la tappa 5 della spec di Zeek (zona rossa, li accende solo
  Riccardo);
- **prova di non-fuga** prima del codice, come per Zeek: catture con password e comunità di prova, la prova cerca
  quei valori in tutti i file della VM e deve essere vista fallire coi filtri spenti.

## 4. Quanto deve essere grande la macchina

### 4.1 Da dove vengono i numeri

| Numero | Fonte |
|---|---|
| Circa **200 Mbit/s per thread** di Suricata (e altrettanto per uno di Zeek), «stima molto grossolana» | Security Onion [SO-HW] |
| Su 1 Gbit pieno: almeno 5 thread di Suricata e 5 di Zeek, quindi **10 core** | Security Onion [SO-HW] |
| «Hardware fisico dedicato consigliato, soprattutto con molto traffico; i sensori si possono virtualizzare» | Security Onion [SO-HW] |
| Suricata: **1 GB di RAM il minimo, 2 GB o più** secondo la configurazione, oltre al sistema | Netgate [NG] |
| Memoria degli anelli di cattura: `thread × ring-size × (1514 + ~750 byte)` | Suricata [SUR-TUNE] |
| 10 Gbit e oltre: decine di thread fissati sui core, attenzione a NUMA, scheda scelta apposta | Suricata [SUR-HP] |
| **Ufficio Domarc, DA-PX-03, un'ora**: media 23 Mbit/s, picco circa 100, 95 connessioni al secondo; Zeek al 4,4% di una vCPU, 379 MB, nessun pacchetto perso, 6 GB di registri al giorno | misura nostra del 23/11, `collector-traffico/README.md` |

La RAM di Suricata dipende soprattutto da **quante regole** sono caricate: nessuna fonte primaria dà un numero per
ET Open intero. **Misurato l'08/12 (§7 bis): circa 510 MB a regime con 64.754 regole, 760 MB durante la ricarica.**

### 4.2 Fasce (Suricata più Zeek nella stessa VM)

| Traffico nell'ora di punta | vCPU | RAM | Disco | Dove | Nota |
|---|---|---|---|---|---|
| fino a **100 Mbit/s** | 4 | 4 GB | 20 GB | VM sul nodo del cliente o nostro | un thread di Suricata basta con largo margine [SO-HW]; il resto è Zeek, sistema e ricarica delle regole. **Stima nostra, da misurare** |
| **100 Mbit/s - 1 Gbit/s** | 8-12 | 16 GB | 50 GB | VM solo con scheda fisica passata alla VM; meglio **PC dedicato** | 5 thread di Suricata a 1 Gbit pieno [SO-HW]; la copia fatta con `tc` a queste velocità **non è mai stata misurata** (il banco del 20/11 si ferma a 200 Mbit/s) |
| **10 Gbit/s** | 24 e più | 64 GB e più | secondo cosa si tiene | **server fisico** con scheda dedicata (Intel X710/E810 o Mellanox), AF_XDP o DPDK | fuori dall'appliance: è un progetto a sé [SUR-HP] |

- **Quante regole**: ET Open intero (decine di migliaia) o solo le categorie che servono. Meno regole vuol dire meno
  RAM e meno CPU: su una macchina piccola si parte da un insieme ridotto. Il profilo va proposto dall'installatore
  secondo vCPU e RAM, come fa già fra leggero e avanzato.
- **Il disco non è il vincolo**, se si tengono solo avvisi e anomalie: pochi megabyte al giorno contro i 6 GB di
  Zeek. Lo diventa se si accendono i registri dei protocolli.
- **La fascia si sceglie sul dato vero, non sulla velocità del contratto**: una linea da 1 Gbit che nell'ora di
  punta ne usa 80 sta nella prima fascia. Dove c'è già un collector, IPAM l'ora di punta la sa (`traffico_ore`).

### 4.3 Quando serve un PC (punto 6 di Riccardo)

Serve una macchina fisica quando:

1. **non c'è un nodo di virtualizzazione** nel punto dove passa il traffico, o non è nostro e non ci si può mettere
   lo hookscript;
2. la copia arriva da una **porta SPAN di uno switch fisico** o da un **TAP**: serve una porta di rete vera, dedicata;
3. il traffico nell'ora di punta supera **qualche centinaio di Mbit/s**: in VM la copia e la cattura si contendono
   la CPU con le altre VM;
4. il nodo è già carico: Suricata e Zeek sono i più affamati di CPU fra le cose che facciamo girare.

PC minimo per la prima fascia: 4 core, 8 GB, SSD da 128 GB, **due porte di rete** (una di gestione, una di sola
cattura, meglio Intel). Un mini PC d'ufficio con una seconda scheda va bene; una porta USB per la cattura no (perde
pacchetti e non si possono spegnere gli alleggerimenti). **Stima nostra**: si conferma dopo la prova virtuale.

## 5. Come portare il traffico a Suricata

### 5.1 Le strade

| Strada | Come | Pro | Cosa si perde |
|---|---|---|---|
| **Porta SPAN/mirror di uno switch** | lo switch copia una porta o una VLAN su un'altra | c'è su quasi tutti gli switch gestiti, nessun costo | sotto carico lo switch **scarta prima la copia**; non copia i pacchetti con errori; una porta da 1 Gbit non regge la copia di più porte piene |
| **Mirror di un router** | porta mirror del chip di commutazione | utile dove il router è l'unico apparato | sui router piccoli carica la CPU. Lo «sniffer in streaming» di MikroTik incapsula in TZSP, che Suricata **non legge** da solo (da verificare al banco): serve la copia di porta |
| **Il MikroTik di core dell'ufficio** (verificato l'08/12) | CCR2004-1G-12S+2XS, chip 98PX1012 | — | **non fa la copia di porta**: nella tabella di MikroTik il 98PX1012 ha «Port Mirroring: no» [MT-SW], anche se RouterOS mostra i campi `mirror-source` e `mirror-target`. Resta solo lo sniffer in TZSP, che passa dalla CPU del router di core: sconsigliato |
| **TAP** | scatola passiva sul cavo | copia tutto, anche gli errori; non pesa su nessun apparato | un TAP semplice dà due uscite (un verso ciascuna): servono due porte di cattura, oppure un TAP aggregatore. Va comprato e montato fermando il collegamento |
| **Scheda fisica passata alla VM** | PCI passthrough su Proxmox | prestazioni da macchina fisica, per SPAN e TAP | la scheda è di quella VM sola; niente migrazione a caldo |
| **Copia su Proxmox con `tc`** | quello che fa già `collector-mirror.sh` | **già pronta su sei nodi**; niente hardware | vedi §5.2 |
| **Open vSwitch** | `ovs-vsctl` con un mirror sul bridge | pulito dove il nodo usa OVS | i nostri nodi usano bridge Linux: non serve |
| **Copia remota** (ERSPAN, RSPAN) | lo switch incapsula la copia e la manda lontano | sensore in un'altra sede | carica la rete, si perde con la congestione, pacchetti più grandi della MTU. La regola del collector resta: **stessa sede**, mai dietro una VPN |

### 5.2 La copia su Proxmox che abbiamo già

Lo hookscript ha due modi (`collector-traffico/proxmox/collector-mirror.sh`):

- **UPLINK** (nodi dell'ufficio): copia entrata e uscita della scheda fisica (`bond10`). Vede ciò che entra ed esce
  dal nodo. **Non vede il traffico fra due VM dello stesso nodo**; due VM su VLAN diverse instradate dal firewall
  le vede **due volte**.
- **BRIDGE** (DA-PX-OVH): copia l'entrata di ogni porta del bridge. Vede anche il traffico fra le VM, ogni
  pacchetto una volta sola.

Per Suricata nella stessa VM del collector **non cambia niente**: la scheda in copia è la stessa. Per la prova con
una VM separata serve una seconda copia verso un'altra scheda (un filtro `tc` in più con una priorità sua: una
modifica piccola allo script, da fare solo col sì).

### 5.3 VLAN

Una porta in copia di un trunk porta le etichette. Suricata di serie tiene separate le connessioni per VLAN: è
giusto, ma se un verso arriva etichettato e l'altro no (succede con certe porte SPAN) la connessione si spezza in
due e le firme non scattano. C'è l'opzione per non usarle (`vlan.use-for-tracking: false`): si decide guardando la
copia vera nella prova. La VLAN di storage resta esclusa a monte.

### 5.4 Trappola nostra: GRO acceso sui nodi

Nel README del collector c'è scritto: «Sul nodo il GRO resta acceso (è in produzione): i byte sono giusti, i
pacchetti contati sono meno di quelli veri». A Zeek non ha dato fastidio (salvo `capture-loss`, mai spiegato). Per
Suricata è diverso: la documentazione dice che i pacchetti fusi rompono il tracciamento TCP e le regole che
guardano la dimensione [SUR-CAP]. La copia con `tc` parte **dopo** la fusione, quindi spegnere il GRO nella VM non
basta. Strade, da provare in quest'ordine: (1) misurare quanto pesa davvero (contatori `stream.*` e `anomaly`);
(2) alzare `default-packet-size` perché i pacchetti grandi non vengano troncati; (3) spegnere il GRO sulle schede
del nodo: **tocca un nodo in produzione**, lo decide Riccardo. Su una porta SPAN fisica il problema non c'è.

### 5.5 Traffico cifrato

Suricata non decifra. Di una connessione TLS vede: nome richiesto (SNI), versione, impronte `ja3`/`ja4`, il
certificato (fino a TLS 1.2; in TLS 1.3 è cifrato), volumi e durata. Di QUIC vede il primo pacchetto: SNI e `ja4`.
Con DNS cifrato (DoH) e SNI cifrato (ECH) sparisce anche il nome. Quindi:

- le firme che guardano **dentro** HTTP non scattano su HTTPS: sul traffico verso internet restano nomi, impronte,
  certificati e liste di indirizzi;
- il valore pieno delle firme sta sul **traffico interno**, dove molto è ancora in chiaro o leggibile nella stretta
  di mano: SMB, RDP, Kerberos, LDAP, DNS, protocolli degli impianti, scansioni, tentativi di exploit verso i server;
- per questo conta **dove** si ascolta: l'uplink mostra chi esce, non chi si muove di lato. Per gli spostamenti
  laterali serve la copia del bridge o dello switch di centro stella.

## 6. Architettura proposta

### 6.1 Nell'appliance

```
copia ──┬─▶ Zeek ──registri──▶ adattatore Zeek ──┐
        │                                         ├─▶ archivio SQLite ──▶ API /v1/* ──▶ IPAM legge col cursore
        └─▶ Suricata ──eve.json──▶ adattatore EVE ┘                          ▲
                 ▲                                                           │
                 └── regole ◀── suricata-update ◀── documento delle scelte ◀─┘ IPAM scrive (solo regole)
```

- `PROFILO=leggero|avanzato|firme` in `collector.env`; `firme` = avanzato più Suricata. `installa.sh --profilo firme`
  rifiuta (e lo dice) sotto 4 vCPU e 4 GB.
- `suricata-collector.service`: Suricata 8.0.8 dal pacchetto, versione fissata; `af-packet` sulla scheda in copia,
  `workers`, `run-as` a un utente suo, regole Lua spente, nessuna uscita oltre a `eve.json`.
- `collector/eve_adattatore.py` nel servizio `collector-traffico` che c'è già: legge `eve.json` a righe (mai tutto
  in memoria: trappola vista con `conn` il 23/11), copia i campi ammessi, **aggrega** (stessa firma, stessi due
  host, stessa porta, nella stessa finestra di 5 minuti = una riga con un contatore), scrive, ruota il file.
  Una riga illeggibile va in `scartati/` e in `/v1/stato`, mai buttata in silenzio.
- `suricata-regole.timer`: una volta al giorno `suricata-update`, prova, ricarica.
- Freno sul disco: quello di Zeek, esteso a `eve.json`.
- Il collector continua a **non conoscere IPAM**: non lo chiama mai, risponde soltanto.

### 6.2 Come IPAM legge

Stesso schema di oggi (`collector-client.ts`: impronta, poi gettone; cursore e righe nella stessa transazione; un
errore non sposta il cursore; nessun ripiego):

| Rotta nuova del collector | Dà |
|---|---|
| `GET /v1/avvisi?dopo=<seq>&limite=<n>` | `{righe, ultimo_seq, altri, buco}`; ogni riga: `seq, inizio, durata_s, sid, gid, rev, client, server, proto, porta, verso, conteggio, app_proto, ja4` |
| `GET /v1/firme?dopo=<seq>` | catalogo delle regole caricate: `sid, rev, testo, categoria, gravita, fonte, accesa, metadati` (solo le variazioni dopo il primo giro) |
| `GET /v1/regole/stato` | versione di Suricata, versione delle scelte applicata, regole caricate e fallite con il motivo, ora dell'ultimo scaricamento e dell'ultima ricarica, errore dell'ultimo tentativo |
| `GET /v1/stato` (c'è già) | in più: pacchetti visti e persi da Suricata, memoria, profilo |

In IPAM gli avvisi sono **fatti** come gli altri: passano da `anomalie.ts`, hanno la loro frase in `frasi.ts`, il
loro interruttore per rete, valgono le sonde note di `sonde.ts` (le macchine che scandiscono per mestiere fanno
scattare decine di firme) e i 14 giorni di apprendimento di una fonte nuova.

### 6.3 Come IPAM spinge le regole (domanda 4)

Oggi il collector ha solo rotte di lettura. Questa è la **prima scrittura**, e scrivere regole vuol dire decidere
cosa esegue un programma che gira da root all'avvio: va trattata come zona delicata.

- `PUT /v1/regole/scelte` con **un secondo gettone**, diverso da quello di lettura e valido solo qui: chi ruba il
  gettone di lettura non può spegnere le regole.
- Il corpo è un documento solo, con una versione: fonti accese, regole spente e accese (per sid, gruppo,
  espressione), soglie, soppressioni, regole nostre, `HOME_NET`.
- L'appliance: controlla la forma → genera `enable.conf`, `disable.conf`, `modify.conf`, `threshold.config`,
  `local.rules` → `suricata-update` → **`suricata -T`** → se passa, ricarica senza fermarsi; se non passa, **tiene
  l'insieme di prima** e scrive l'errore in `/v1/regole/stato`. IPAM mostra «applicata» solo quando rilegge la sua
  versione da `/v1/regole/stato` (scritto non vuol dire applicato).
- Freni: regole Lua rifiutate; `reject` e `drop` riscritti in `alert`; `HOME_NET` vuoto rifiutato; un documento che
  spegne **tutte** le regole si rifiuta (è un guasto, non una scelta); ogni cambio finisce nel registro di audit di
  IPAM con autore e ora.

### 6.4 Tabelle nuove nel database del cliente

| Tabella | Cosa tiene |
|---|---|
| `traffico_avvisi` | un avviso aggregato: collector, sid, client, server, porta, protocollo, verso, prima e ultima vista, conteggio, stato (nuovo, visto, falso positivo, chiuso), host collegati |
| `traffico_firme` | il catalogo: sid, rev, testo, categoria, gravità, fonte, accesa, tattica e CVE dai metadati |
| `traffico_regole_scelte` | le scelte dell'utente: tipo (spegni, accendi, soglia, soppressione, regola nostra), selettore, valore, nota, autore, data; per cliente, con eccezioni per collector |
| `traffico_regole_stato` | per collector: versione mandata, versione applicata, quando, regole caricate e fallite, errore |

In `traffico_collector` una colonna per il gettone delle regole (cifrato come quello di lettura). Migrazioni solo
additive. Il nome `traffico_*` segue la casa: da rivedere solo se la pagina finisce sotto «Sicurezza».

### 6.5 Pagine (solo l'elenco: la tavola grafica si propone dopo, oggetto per oggetto)

1. **Avvisi di rete** (voce di menu sua: ha un dato suo): avvisi aggregati per firma e per host, gravità,
   categoria, prima e ultima vista, stato; da ogni riga «spegni questa regola», «solo una volta all'ora», «mai per
   questo host».
2. **Scheda dell'host, tab «Sicurezza»**: riquadro «Avvisi di rete» con quelli che lo riguardano, da vittima e da origine.
3. **Regole**: catalogo cercabile, acceso/spento per regola e per categoria, soglie, soppressioni, regole nostre;
   quante volte ha scattato ogni regola (per trovare le rumorose); stato dell'applicazione per collector.
4. **Fonti delle regole**: quali insiemi sono accesi, licenza, ultimo scaricamento.
5. **Riga del collector** (pagina Traffico): profilo, versione di Suricata, regole caricate e fallite, pacchetti
   persi, ultimo aggiornamento.
6. **Rimandi**: conteggi nella testata del Traffico e nell'area «NDR ed EDR» del SIEM, che portano alla pagina 1.

## 7. Piano di prova in ambiente virtuale

**Niente di questo parte senza il sì di Riccardo** (domande 7 e 8).

| | Cosa | Dove | Si misura |
|---|---|---|---|
| **A** | Suricata 8.0.8 su una VM nuova Debian 13, ET Open intero, **catture da file** (`suricata -r`): nessuna copia, nessun nodo toccato oltre alla VM | VM nuova `suricata-prova` su **DA-PX-03** (il nodo col traffico più vario e con le misure di Zeek per il confronto); 4 vCPU, 4 GB, 20 GB, una scheda sola. Mai DA-PX-01, mai la 423, mai `192.168.4.42` | RAM con le regole caricate (**il numero che manca in §4**), tempo di avvio e di ricarica, regole fallite, che le firme scattino sulle catture note; prova di non-fuga sui file |
| **B** | Stessa VM, seconda scheda, **seconda copia dell'uplink** per 24 ore. Il collector `DA-COLLECTOR-PX03` non si tocca | DA-PX-03: un filtro `tc` in più, tolto a fine prova | pacchetti persi, CPU e RAM nell'ora di punta, megabyte di `eve.json` all'ora, **quanti avvisi e di quali firme** (il rumore di una rete vera), anomalie di flusso (effetto del GRO, §5.4), confronto coi `notice` di Zeek nelle stesse ore |
| **C** | Suricata **dentro** un collector, accanto a Zeek, col profilo nuovo | banco del PX-NAS, poi un collector dell'ufficio | che la somma stia nei 4 vCPU e 4 GB; che un controllo non esca due volte |
| **D** | La stessa cosa in Docker sulla stessa VM | come A | differenze di carico e di perdita rispetto al pacchetto |

Traffico per la fase A: le catture del progetto Suricata (`suricata-verify`), catture pubbliche di malware
(domanda 8), e la riga di prova della guida rapida (una richiesta a `testmynids.org` che fa scattare la regola
2100498). Le catture restano nella VM e non entrano nel repo.

Prima di creare la VM: snapshot non serve (è nuova); a fine prova la VM e il filtro si tolgono e lo si scrive nel
resoconto. **Fatto quando**: la tabella di §4.2 ha numeri misurati al posto delle stime e c'è l'elenco delle regole
da spegnere di serie.

## 7 bis. Registro della prova (08/12/2026)

**VM**: 117 `suricata-prova` su DA-PX-03, Debian 13 (immagine cloud, impronta verificata), 4 vCPU, 4 GB, 20 GB su
`zfs`, `net0` di gestione sulla VLAN 4 in DHCP (l'08/12: 192.168.4.197), `onboot` spento. Suricata **8.0.8** dal
pacchetto `trixie-backports`, con Hyperscan, JA4, AF_XDP, DPDK e Landlock compilati.

### Fase A — fatta

| Misura | Valore |
|---|---|
| Regole dopo `suricata-update` (ET Open + le due liste di abuse.ch) | 80.735 in tutto, **64.754 accese**, 0 fallite; file di 50 MB |
| Regole con azione `drop` o `reject` | 1: conferma che la riscrittura in `alert` serve (§2.2) |
| `suricata -T` (prova dell'insieme) | 22 secondi, 562 MB al picco |
| **RAM a regime**, regole intere, 4 thread | **circa 510 MB** |
| Ricarica a caldo delle regole | 16,5 secondi senza fermare l'ascolto; RAM a 763 MB durante e dopo (due motori insieme) |
| 968 catture di `suricata-verify` (1,7 milioni di pacchetti, 524 MB) | lette in 22 secondi, avvio compreso; 768 MB al picco |
| Avviso dal vivo | la regola 2008983 scatta su una richiesta con lo User-Agent di prova |

Cosa dice:

- **La RAM non è il vincolo**: mezzo gigabyte con tutte le regole. I 4 GB della prima fascia di §4.2 bastano anche
  con Zeek (380 MB misurati il 23/11) e la ricarica.
- **La ricarica dura 16 secondi**: l'interfaccia deve dire «in applicazione» e poi rileggere lo stato, non darla
  per fatta al clic.
- **Il rumore è nelle regole dei decodificatori**: su 362.129 avvisi delle catture, 361.797 sono «Generic Protocol
  Command Decode» (eventi di pacchetto e di flusso, non attacchi). Vanno spente di serie o contate come anomalie.
- **I valori sensibili ci sono davvero, di serie**: nelle stesse catture `eve.json` ha scritto la comunità SNMP
  (39 righe), la password FTP nel comando `PASS` (27), l'utente NTLM (28), l'utente Kerberos (10), il cookie RDP (2)
  e 10.459 URL; e agli avvisi allega di serie URL e User-Agent. `payload` e `packet` invece sono spenti di serie.
  La regola di §3.6 (tipi spenti, niente campi di protocollo negli avvisi, elenco dei campi ammessi) è necessaria.
- La riga di prova della guida rapida (`testmynids.org`) **non funziona più**: il sito risponde con un'altra pagina.
- Suricata, quando legge una cartella di catture, salta i collegamenti simbolici: servono file veri.

### Fase B — in corso dalle 11:17 UTC (12:17 ora italiana) dell'08/12, per 24 ore

- Seconda scheda della 117 (`net1` su `vmbr10GB`, staccata dal bridge, senza indirizzo, ARP e IPv6 spenti).
- **Seconda copia**: sul nodo, `/root/suricata-prova-copia.sh metti|togli|stato`. Non tocca i filtri di `bond10`:
  ricopia ciò che esce verso il collector (`tap114i1`) sulla scheda della 117, quindi con le stesse esclusioni
  (VLAN 16). Motivo: un filtro `matchall` di `tc` non si può sostituire (errore «File exists»), e togliere e
  rimettere quello del collector avrebbe aperto un buco nella sua copia. **Se la VM 114 riparte, la copia verso la
  117 si ferma** e va rimessa con `metti`.
- Suricata gira come unità `suricata-prova-b`, con `/etc/suricata/prova-b.yaml`: scrive **solo** avvisi (senza
  campi di protocollo), anomalie, `tls` (con `ja4`), `quic`, `ssh`, `dhcp` e contatori. Registri in
  `/var/log/suricata-b/`; ogni 5 minuti `/root/faseB/campione.sh` scrive CPU, RAM e megabyte in
  `/root/faseB/carico.log` e **ferma Suricata se il disco passa il 70%**.
- Primi 100 secondi: 327.540 pacchetti, **0 persi**, 6.520 sessioni TCP, nessun buco di ricomposizione, nessun
  pacchetto non valido. **Pacchetto più grande 33.554 byte: il GRO c'è** (§5.4) ma finora non rompe niente; Suricata
  spegne da solo gli alleggerimenti sulla sua scheda. Il verdetto vero è sulle 24 ore.
- Avvisi dei primi 100 secondi: tutti informativi o di decodifica (tipo di trama sconosciuto, STUN, controlli di
  salute); è il rumore da spegnere.

**Da leggere il 09/12 dopo le 12:17**: pacchetti persi, CPU e RAM nell'ora di punta, megabyte di registri al
giorno, avvisi per firma, anomalie di flusso. **Poi si toglie**: `/root/suricata-prova-copia.sh togli` sul nodo,
`qm stop 117 && qm destroy 117`, il file dell'immagine Debian 13 in `/var/lib/vz/template/iso/` può restare.

### Fase B, lettura finale (09/12/2026, 27 ore e mezza)

| Voce | Valore |
|---|---|
| Traffico visto | 403 milioni di pacchetti, 341 GB, 8,1 milioni di flussi |
| Pacchetti persi | 1,75 milioni, lo 0,43% |
| CPU | media 2,4% di una vCPU; picco 21% di una vCPU su 5 minuti (alle 23:10) |
| RAM | massimo 843 MB |
| Registri | 1,25 GB in 27 ore con TLS, SSH, QUIC e DHCP accesi (la configurazione del piano non li scrive) |
| Avvisi | 400.064, da 510 firme diverse |

Di quei 400 mila avvisi: 107 mila partono dalle due sonde note (hub IPAM `192.168.4.8` e da-radard `192.168.4.45`);
200 mila sono regole di decodifica e di flusso di Suricata («SURICATA …»); 64 mila sono STUN. Tolti questi restano
circa 28 mila avvisi, quasi tutti informativi (domini `.to`, DNS dinamico, archivi in rete, aggiornamenti).

**Scrematura provata dal vivo** (09/12, sulla VM 117): spente le regole «SURICATA …», i tre STUN e il relay
Tailscale (404 regole), escluse le due sonde note. Avvisi: da circa 700 al minuto a circa 4 al minuto.

**Trappola vista una volta: la ricarica a caldo.** Dopo `suricatasc -c reload-rules` su un Suricata acceso da
27 ore le anomalie di flusso sono salite da ~850 a ~100.000 al minuto (`stream.pkt_invalid_timestamp` per prima),
8 MB di registro al minuto, e non sono scese da sole in 4 minuti. Un riavvio del servizio le ha riportate a ~600
al minuto. La causa non è stata cercata. Finché non è capita, dopo un cambio di regole il collector **riavvia**
Suricata invece di ricaricarlo (costa circa 25 secondi di ascolto perso), oppure ricarica e controlla il ritmo
delle anomalie nel minuto dopo.

### Zeek e Suricata insieme (09/12/2026, 50 minuti sulla copia vera)

Sulla VM 117 (Debian 13, 4 vCPU, 4 GB) col collector vero installato da `installa.sh` (Zeek 9.0.2 dal repository
`Debian_13`) accanto a Suricata 8.0.8: Zeek 4,0% di una vCPU e 207 MB; Suricata 2,2% e 756 MB; ascolto 0,7%;
collector 52 MB. In tutto circa il 7% di una vCPU e 1 GB. Zeek 0 pacchetti persi, Suricata lo 0,19%.
Due vCPU e 4 GB bastano con largo margine sul traffico dell'ufficio.

### Regole e avvisi di serie, dalla prova (confermati da Riccardo il 09/12)

Tre gruppi, decisi sul collector (1) e in IPAM (2 e 3):

1. **Spente di serie** (non producono niente): tutte le regole «SURICATA …» (restano contate come anomalie di
   flusso), STUN `2016149` `2016150` `2033078`, relay Tailscale `2071656`.
2. **Informative** (contate sulla scheda dell'host, nessun avviso): gravità 3, e di gravità 1-2 le famiglie
   `ET INFO`, `ET DNS`, `ET DYN_DNS`, `ET FILE_SHARING`, `ET HUNTING`, ricerca dell'indirizzo pubblico. Le liste di
   reputazione (`ET DROP`, `ET CINS`, `ET TOR`) sono informative quando chi apre è fuori e bussa a un nostro
   servizio pubblicato, avviso quando chi apre è un host interno.
3. **Avviso** (pagina «Avvisi di rete»): gravità 1-2 delle famiglie `ET EXPLOIT`, `ET MALWARE`, `ET SCAN` con
   sorgente interna, `ATTACK_RESPONSE`, impronte `SSLBL`/`ET JA3`, più i fatti che servono all'igiene:
   password in chiaro (`2006380`) e NTLMv1 (`2067086`).

Con questo schema le 27 ore dell'ufficio avrebbero dato una decina di righe: log4j e «id check returned root» su
una porta 6162 fra due coppie di host (probabile contenuto di un backup, da riconoscere); impronta «CoinMiner»
da due apparati verso un servizio IoT sulla porta 8883; un relay Tor che bussa a un nostro server; controlli SSH
verso l'esterno da un secondo host; un'impronta «Jocker» da un telefono verso Google; due coppie con password
Basic in chiaro; un host che usa ancora NTLMv1.

Altri tre indirizzi si comportano come l'hub (richieste di `.env` e di Spring Boot a tappeto): da riconoscere
come sonde note prima di chiamarli rumore.

## 7 ter. Indicazioni di Riccardo dopo i primi numeri (08/12/2026)

### Suricata di serie nella sonda

Riccardo: «Nell'analisi che avevamo fatto sembrava veramente molto più pesante, tanto da non prevedere il suo
utilizzo […]. Se effettivamente il carico di lavoro non è così elevato, andrebbe forse pensato in default dentro la
nostra sonda.»

- **Cosa dicono i numeri finora** (fase B, primi 10 minuti, 11:17-11:28 UTC): 1,63 milioni di pacchetti, circa
  8 Mbit/s di media, **Suricata al 2,4% di una vCPU**, 690 MB di RAM, 196 pacchetti persi (0,012%), 15 MB di
  registri. È poco traffico: il carico vero si legge sull'ora di punta delle 24 ore.
- **Proposta, se le 24 ore confermano**: niente terzo profilo. Suricata entra nel profilo **avanzato** (quello di
  serie) accanto a Zeek, e il collector passa da 2 vCPU e 2 GB a **2 vCPU e 4 GB** (da confermare con la fase C: i
  due insieme sulla stessa VM). Il leggero resta com'è per le macchine piccole.
- Il «molto più pesante» della prima analisi veniva dalle stime di Security Onion, che contano anche Elasticsearch e
  la cattura integrale dei pacchetti (16 GB e più). Qui c'è solo il motore.
- Da decidere coi numeri: l'insieme di regole di serie (tutto ET Open o senza le categorie rumorose).

### Registrare anche i valori riservati

Riccardo: «anche l'acquisizione delle informazioni riservate, come password [e] community SNMP, andrebbe
probabilmente abilitata, perché, se passano delle informazioni riservate, devono essere registrate, eventualmente
visualizzate solo con una richiesta esplicita e una registrazione della richiesta per una questione di compliance.»

**Questo cambia una regola scritta**: finora «del contenuto si salva il fatto e mai il valore» (spec del collector,
20/11) e «mai su disco un segreto» (spec di Zeek, 23/11, regola 1). La regola la decide Riccardo; §3.6 qui sopra
descrive la regola vecchia e va riletto così. **Zona rossa**: si progetta e si prova col livello completo. Nella
prova in corso i valori restano spenti.

**Deciso da Riccardo l'08/12 («Sì a tutte»)**: (1) vale per tutta la sonda, anche Zeek e il profilo leggero;
(2) spento di serie, acceso cliente per cliente, con l'accensione nel registro; (3) anche le password delle persone,
non solo i segreti degli apparati; (4) i valori si cancellano dopo 30 giorni, il fatto resta. **Finché il pezzo non
è scritto e provato vale la regola vecchia**: nessun valore su disco.

Come si fa:

- **Cosa**: comunità SNMP, password in chiaro (FTP, Telnet, POP3, IMAP, SMTP, HTTP Basic, LDAP semplice), e gli
  utenti (NTLM, Kerberos, cookie RDP) che oggi sono la «tappa 5» spenta.
- **Dove**: cifrati sull'appliance e nel database del cliente in IPAM, con la stessa cifratura delle credenziali
  di IPAM. Mai nei registri, negli elenchi, nelle esportazioni, nelle risposte dell'API di lettura normale.
- **Come si vedono**: l'elenco mostra il fatto («password FTP in chiaro da A a B, valore registrato»). Il pulsante
  «Mostra» chiede il motivo, è riservato a un ruolo, e scrive nel registro di audit chi, quando, quale valore e
  perché. Il registro delle richieste non si cancella dall'interfaccia.
- **Senza mostrarlo**: accanto al valore si tiene un'impronta, così IPAM può dire «la stessa password è passata su
  12 host» o «è la comunità di serie `public`» senza che nessuno la legga.
- **Durata**: i valori si cancellano dopo un numero di giorni; il fatto resta.
- **Acceso per cliente**: spento di serie, lo accende chi amministra, e l'accensione stessa va nel registro.
- **Attenzione, da far valutare a chi segue la privacy del cliente** (non è un parere legale): in mezzo ci sono le
  password personali dei dipendenti. Il cliente deve averlo scritto nella sua informativa e nelle sue regole
  sull'uso degli strumenti; noi gli diamo il testo e l'interruttore.
- **Il repo è pubblico**: nel repo non entra nessun valore; i rilievi di sicurezza su questo pezzo si scrivono fuori.

### Il router di core e la copia di porta

- Il CCR2004-1G-12S+2XS non la fa (§5.1). **La fanno**: RB5009 (chip 88E6393X), RB4011 (RTL8367), le porte in rame
  del CCR2004-16G-2S+ (88E6191X) [MT-SW]; tutta la serie CRS3xx e CRS5xx, il **CCR2116-12G-4S+** e il
  **CCR2216-1G-12XS-2XQ** [MT-CRS].
- **CCR2216** (proposto da Riccardo): sì. Da RouterOS 7.15 copia **più porte sorgente** insieme, scegliendo entrata,
  uscita o tutti e due; con le regole del chip copia anche **per VLAN, per MAC o per indirizzo** (solo in entrata)
  [MT-CRS]. La porta di destinazione deve stare sullo stesso chip. Si può quindi copiare solo le VLAN che servono
  (server, client) e lasciare fuori lo storage.
- **Limiti**: la porta di destinazione riceve la somma delle sorgenti; l'host di Suricata deve avere una porta SFP+
  o SFP28 libera; a quel punto il traffico è quello di tutta la sede, quindi **fascia alta di §4.2** (PC o server
  dedicato), non la VM piccola.
- **Senza cambiare router**: dietro `bond1` del core c'è lo switch di aggregazione Ubiquiti (USW Pro Aggregation).
  La copia di porta si può fare lì (da verificare sulla sua interfaccia). E sui nodi c'è già la copia con `tc`.

### Cosa ha già mostrato la copia vera

Nei primi 10 minuti, 374 firme diverse. **Tutti i 3.749 avvisi di gravità 1 vengono da un solo indirizzo interno:
l'hub di IPAM**, coi suoi controlli sulle vulnerabilità (percorsi di Grafana, Log4j). Conferma che le sonde note
(`sonde.ts`) devono valere anche per le firme, o la pagina degli avvisi si riempie di noi stessi.

## 8. Aperto

- **Debian 13 e Zeek**: il repository di Zeek LTS va verificato su Debian 13; se non c'è, il profilo «firme» parte
  con Suricata in Docker su Debian 12, oppure aspetta.
- **Quali protocolli di Suricata accendere** oltre agli avvisi (RDP, QUIC, `ja4`, DHCP): si decide dopo la fase B,
  guardando cosa Zeek lascia scoperto davvero.
- **Suricata al posto di Zeek** su macchine con pochi core: da riguardare coi numeri della fase C.
- **GRO sui nodi** (§5.4): se la misura dice che pesa, decide Riccardo se spegnerlo.
- **Avvisi via Wazuh o via collector**: una strada sola, da concordare con la sessione del SIEM.
- **Rilievi di sicurezza dell'appliance** (cosa succede se il canale delle regole viene forzato): il repo è
  pubblico, si scrivono fuori dal repo.
- **ET Pro**: se un cliente lo chiede, è un abbonamento per sensore; il progetto non cambia.

## Fonti (lette l'08/12/2026)

- [SUR-DL] Suricata, download: <https://suricata.io/download/>
- [SUR-808] Suricata 8.0.8 released (29/10/2026): <https://suricata.io/2026/10/29/suricata-8-0-8-released/>
- [SUR-UPG] Upgrading, novità della 8.0: <https://docs.suricata.io/en/suricata-8.0.8/upgrade.html>
- [SUR-EVE] EVE JSON Format: <https://docs.suricata.io/en/suricata-8.0.8/output/eve/eve-json-format.html>
- [SUR-EVEOUT] EVE JSON Output (elenco dei tipi): <https://docs.suricata.io/en/suricata-8.0.8/output/eve/eve-json-output.html>
- [SUR-RUN] Runmodes: <https://docs.suricata.io/en/suricata-8.0.8/performance/runmodes.html>
- [SUR-CAP] Packet Capture (RSS, offloading): <https://docs.suricata.io/en/suricata-8.0.8/performance/packet-capture.html>
- [SUR-TUNE] Tuning Considerations: <https://docs.suricata.io/en/suricata-8.0.8/performance/tuning-considerations.html>
- [SUR-HP] High Performance Configuration: <https://docs.suricata.io/en/suricata-8.0.8/performance/high-performance-config.html>
- [SUR-XDP] AF_XDP: <https://docs.suricata.io/en/suricata-8.0.8/capture-hardware/af-xdp.html>
- [SUR-DPDK] DPDK: <https://docs.suricata.io/en/suricata-8.0.8/capture-hardware/dpdk.html>
- [SUR-SEC] Security Considerations (utente non root, contenitori, capacità): <https://docs.suricata.io/en/suricata-8.0.8/security.html>
- [SUR-UPD] Rule Management with Suricata-Update: <https://docs.suricata.io/en/suricata-8.0.8/rule-management/suricata-update.html>
- [SUR-UPD2] suricata-update, opzioni (`--modify-conf`, `--threshold-in`, `--local`, `--reload-command`): <https://suricata-update.readthedocs.io/en/latest/update.html>
- [SUR-RELOAD] Rule Reloads: <https://docs.suricata.io/en/suricata-8.0.8/rule-management/rule-reload.html>
- [SUR-THR] Global-Thresholds (soglie e soppressioni): <https://docs.suricata.io/en/suricata-8.0.8/configuration/global-thresholds.html>
- [SUR-SOCK] Interacting via Unix Socket: <https://docs.suricata.io/en/suricata-8.0.8/unix-socket.html>
- [SUR-IDX] Elenco ufficiale delle fonti di regole, con le licenze: <https://www.openinfosecfoundation.org/rules/index.yaml>
- [ET-LIC] Licenza di ET Open: <https://rules.emergingthreats.net/open/suricata-7.0.3/LICENSE>
- [DOCKER] Immagine Docker di Suricata: <https://github.com/jasonish/docker-suricata>
- [DEB] Versioni di Suricata in Debian: <https://sources.debian.org/src/suricata/>
- [SO-HW] Security Onion 2.4, Hardware Requirements: <https://docs.securityonion.net/en/2.4/hardware.html>
- [MT-SW] MikroTik, Switch Chip Features: <https://help.mikrotik.com/docs/spaces/ROS/pages/15302988/Switch+Chip+Features>
- [MT-CRS] MikroTik, CRS3xx, CRS5xx, CCR2116, CCR2216 switch chip features (Mirroring): <https://help.mikrotik.com/docs/spaces/ROS/pages/30474317/CRS3xx+CRS5xx+CCR2116+CCR2216+switch+chip+features>
- [NG] Netgate, Hardware Sizing Guidance: <https://docs.netgate.com/pfsense/en/latest/hardware/size.html>
