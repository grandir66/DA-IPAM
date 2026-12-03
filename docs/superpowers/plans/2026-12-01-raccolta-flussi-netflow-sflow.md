# Raccolta dei flussi dagli apparati (NetFlow, IPFIX, sFlow) — analisi e piano

> Si esegue con la skill `subagent-driven-development` oppure in linea, un task alla volta.
> Le caselle `- [ ]` tengono il conto. **Nessun codice finché Riccardo non approva.**

**Richiesta (Riccardo, 01/12/2026):** «vorrei aggiungere una funzione di collect del traffico legato al utilizzo di netflow/sflow o tecnogie similari, come abbiamo i collector distribuiti che abbiamo già implementato». Router e firewall mandano le statistiche di flusso verso IPAM «per poter andare a costruire la stessa struttura di flussi di traffico in modo indiretto […] per poter avere una visione multidimensionale delle stesse informazioni». Si parte dai MikroTik (router di core in Domarc, router verso internet e fra le VLAN dai clienti); poi gli Stormshield.

**Obiettivo:** gli apparati che già instradano il traffico lo raccontano al collector di traffico, che lo conta come conta la copia (mirror); IPAM lo legge con lo stesso giro e lo mostra nelle stesse pagine, con in più due dimensioni che la copia non dà: **quale apparato** ha visto il flusso e **da quale interfaccia a quale interfaccia**.

**Architettura in una riga:** `nfacctd`/`sfacctd` (pacchetto `pmacct`, già installato sui collector) ricevono in UDP, il servizio `collector-traffico` piega e scrive nel suo SQLite, IPAM legge col cursore. Niente componenti nuovi, niente libreria Node, niente ricevitore sull'hub.

**Livello di controllo proposto:** leggero (lavoro di più tappe su un progetto in esercizio). Nessuna zona rossa nel codice; la configurazione degli apparati veri è fuori dal codice e si fa solo col sì di Riccardo, apparato per apparato. La prova del Task 0 tocca il router di core in produzione: solo i comandi scritti lì, con copia della configurazione prima e ritorno indietro pronto.

**Stima:** 3-4 sessioni di lavoro, più un'ora per la prova sul router di core (Task 0) (tappe 1-4 circa mezza giornata l'una, tappa 5 due ore più l'apparato, tappa 6 una giornata con la proposta dell'interfaccia).

**Stato:** approvato da Riccardo il 01/12 («Sì, parti»). Task 0 fatto in parte, Task 1-4 chiusi; restano Stormshield (5, serve un firewall per la prova) e l'interfaccia (6, prima la proposta a Riccardo). Flussi accesi dal router di core al collector di prova · **Ultimo aggiornamento:** 2026-12-01

---

## 1. Cosa esiste già (letto dal codice il 01/12)

**I collector distribuiti.** `collector-traffico/` nella radice del repo: una VM leggera per punto di ascolto (Debian, `pmacct` + Python a sola libreria standard, profilo di serie con Zeek). Conta dalla copia del traffico «chi parla con chi» in finestre di 300 secondi, tiene 7 giorni nel suo SQLite, espone un'API HTTPS in sola lettura col gettone (porta 8477, `GET /v1/stato`, `/v1/coppie`, `/v1/fatti`, `/v1/nomi`, `/v1/identita`, `/v1/esterni`, `/v1/connessioni`, `/v1/accessi`). IPAM **legge** ogni 5 minuti col cursore (`src/lib/traffico/job.ts`, `lettura.ts`, `collector-client.ts`), con impronta del certificato fissata. IPAM non scrive mai sul collector. Ogni collector è registrato nel database del tenant (`traffico_collector`).

**La struttura dei flussi.** Database del tenant, `src/lib/traffico/schema.ts`: `traffico_coppie` (per giorno, 90 giorni), `traffico_ore`, `traffico_abitudini`, `traffico_anomalie`, `traffico_connessioni`, `traffico_esterni`, `traffico_identita` e le altre. Pagina `/traffico` (insieme, andamento, cosa non va, esterno, reti viste, accessi, collector e controlli) e rotte `/api/traffico/*`.

**NetFlow e sFlow ci sono già a metà.** È il Task 7 del piano `2026-11-20-collector-traffico.md`, fermo con `[!]` perché mancava un apparato vero:

- `nfacctd.conf` (UDP 2055, NetFlow v5/v9 e IPFIX) e `sfacctd.conf` (UDP 6343), con i due servizi systemd spenti di serie e `FLUSSI=no|netflow|sflow` in `collector.env`;
- stessa cartella d'ingresso della copia, il prefisso del file dice la fonte; la colonna `fonte` (`mirror`, `netflow`, `sflow`) è nella chiave di `coppia` sul collector e di `traffico_coppie`/`traffico_ore` in IPAM;
- la lettura per host prende **il massimo** fra collector e fra fonti, non la somma (stesso flusso visto due volte);
- i flussi campionati si riportano al totale (`*_renormalize: true`);
- le porte `udp/2055` e `udp/6343` sono già note alla funzione di sicurezza accessi (`src/lib/protezione/porte.ts`, gruppo «Ricezione dati» in `politica.ts` e in `scripts/accessi/da-ipam-accessi.sh`).

Provato solo con un file di esempio: **mai con un apparato vero**.

**Cosa IPAM sa fare oggi sui MikroTik.** Legge in SSH (porte, bridge, VLAN, STP, indirizzi, vicini: `src/lib/devices/`, `src/lib/topology/lettori/mikrotik.ts`, scheda `mikrotik-scheda`) e salva le copie della configurazione (`src/lib/config-versioni/`, comando `/export`). **Non scrive** configurazione su nessun apparato. Lo stato di Traffic Flow oggi non lo legge.

## 2. Cosa manca (è il lavoro di questo piano)

1. **Chi ha mandato il flusso non si sa.** L'aggregazione di `nfacctd` non porta l'indirizzo dell'apparato: due router sulla stessa strada (core e uscita internet) che esportano allo stesso collector **si sommano**, perché hanno la stessa `fonte`. E manca proprio la dimensione che Riccardo chiede.
2. **Nessun elenco degli apparati ammessi.** Oggi `nfacctd` accetta UDP da chiunque arrivi alla porta: chiunque in rete può inventare flussi.
3. **O NetFlow o sFlow**, non tutti e due insieme sullo stesso collector.
4. **Serve la copia per forza**: il collector nasce con una scheda in mirror. Dai clienti dove il MikroTik è il router internet spesso la copia non c'è: serve il collector «solo flussi».
5. **Niente in IPAM** dice quali apparati stanno esportando, da quando, con che campionamento, e niente lega il flusso all'apparato e alle sue interfacce in inventario.
6. **Niente aiuta a configurare l'apparato**: i comandi non sono scritti da nessuna parte.
7. **La prova vera** con un MikroTik e con uno Stormshield.

## 3. Gli apparati

### MikroTik (RouterOS) — verificato sulla documentazione ufficiale il 01/12

Fonte: manuale RouterOS, pagina «Traffic Flow» (help.mikrotik.com, pagina 21102653, ultima modifica 17/04/2024).

- Menu `/ip traffic-flow`. Formati: NetFlow **v1, v5, v9 e IPFIX**. v9 e IPFIX portano anche IPv6; v5 solo IPv4. **sFlow non c'è.**
- Generali: `enabled`, `interfaces` (di serie `all`), `cache-entries` (di serie 4k), `active-flow-timeout` (di serie **30m**), `inactive-flow-timeout` (di serie 15s).
- Campionamento solo da **RouterOS v7**: `packet-sampling`, `sampling-interval`, `sampling-space`.
- Destinazioni in `/ip traffic-flow target`: `dst-address`, `port` (di serie 2055, UDP), `src-address`, `version`, `v9-template-refresh` (di serie 20 pacchetti), `v9-template-timeout`.
- Campi IPFIX scelti in `/ip traffic-flow ipfix`: fra gli altri `in-interface`, `out-interface`, `src-mac-address`, `dst-mac-address`, `nat-src-address`, `nat-src-port`, `nat-dst-address`, `nat-dst-port`, `tcp-flags`, `first-forwarded`, `last-forwarded`.
- **Limite dichiarato:** Traffic Flow vede solo il traffico che passa dalla CPU del router. Il traffico commutato in hardware (bridge con hardware offload) **non si vede**. Conta alla fine delle catene input, forward e output: i pacchetti di una porta in mirror collegata al router non si contano.

Configurazione che il piano propone (indirizzi di esempio, da documentazione):

```
/ip traffic-flow set enabled=yes interfaces=all cache-entries=16k active-flow-timeout=1m inactive-flow-timeout=15s
/ip traffic-flow target add dst-address=192.0.2.10 port=2055 version=ipfix src-address=192.0.2.1 v9-template-timeout=1m
```

Perché così: `active-flow-timeout=1m` perché con i 30 minuti di serie un flusso lungo arriva tutto in una volta e la finestra da 300 secondi mostra un picco finto; `version=ipfix` perché porta IPv6, interfacce e indirizzi tradotti; `src-address` fisso perché il collector riconosce l'apparato dall'indirizzo di partenza e deve essere quello dichiarato in inventario; il modello rimandato ogni minuto perché `nfacctd` butta i dati finché non l'ha ricevuto (dopo un riavvio del collector).

Per togliere: `/ip traffic-flow set enabled=no` e `/ip traffic-flow target remove [find dst-address=192.0.2.10]`.

**Non verificato, da misurare al banco (tappa 2):** se le connessioni in FastTrack si contano; se con `interfaces=all` un flusso instradato esce una volta o due; cosa compare negli indirizzi quando il router fa NAT (indirizzo vero o tradotto, e nel verso di ritorno); il carico sulla CPU del router; il traffico instradato in hardware (L3 offload) sui modelli che lo fanno.

### Stormshield (SNS) — verificato sul manuale ufficiale il 01/12

Fonte: «SNS User configuration manual» v4.8.10 LTSB (documentation.stormshield.eu), modulo **Notifications → Logs - Syslog - IPFIX**, pagine 284-286.

- **Esporta in IPFIX**, sì: «The IPFIX […] protocol, derived from Netflow, is a network monitoring protocol that allows gathering information on IP traffic».
- Un solo collector (un oggetto host, non un gruppo), su **UDP o TCP**, porta di serie **4739**; in TCP si può dare un collector di riserva.
- Nello stesso modulo c'è il syslog (formati LEGACY, LEGACY-LONG, RFC5424) con la scelta delle famiglie di log (Alarm, Connection, Web, Filter…).

**Non verificato:** da quale versione c'è (visto nei manuali 4.7.1 e 4.8.10, non cercata la prima); quali campi porta il modello IPFIX (il manuale non li elenca: interfacce, NAT e byte nei due versi si scoprono al banco); se `nfacctd` della versione Debian lo decodifica tutto. NetFlow v5/v9 «classico» il manuale non lo cita: solo IPFIX.

Scelta del piano: lo Stormshield manda IPFIX in **UDP verso la 2055** del collector (la porta si cambia nell'oggetto sul firewall), così c'è una porta sola da aprire. **Ripiego, se il modello è povero:** i log «Connection» in syslog, che IPAM riceve già sulla 514; diventerebbe una tappa a parte, qui non pianificata.

### Switch (sFlow)

Resta com'è nel collector (`sfacctd`, UDP 6343), acceso solo dove c'è uno switch che lo fa. sFlow è campionato per natura: buono per «chi consuma», meno per «chi parla con chi» sui flussi piccoli. Nessun apparato scelto: si prova quando Riccardo ne indica uno.

## 4. Architettura proposta

**Dove gira il ricevitore.** Nel collector di traffico, **dentro la rete del cliente**, mai sull'hub. Due forme dello stesso pacchetto:

- collector con la copia (quello di oggi) che riceve anche i flussi;
- collector **«solo flussi»**: stesso `installa.sh`, senza scheda in mirror, senza Zeek e senza ascolto. È il caso del cliente col MikroTik come router internet. Può stare su una VM piccola o sull'appliance accanto a IPAM (systemd, niente Docker).

**Porte.** UDP 2055 per NetFlow v5/v9 e IPFIX (un solo demone le riconosce tutte), UDP 6343 per sFlow. Nessun'altra.

**Chi può mandare.** Elenco chiuso nell'env del collector, `ESPORTATORI=` (indirizzi separati da virgola). `installa.sh` lo applica due volte: file degli ammessi di `pmacct` (chiave `nfacctd_allow_file` / `sfacctd_allow_file`, da confermare sul manuale della versione installata) e una tabella `nftables` propria del collector che accetta le due porte UDP solo da quegli indirizzi. **Chiuso di serie:** con `FLUSSI` acceso e `ESPORTATORI` vuoto i due servizi non partono e `installa.sh` lo dice. IPAM non scrive sul collector (resta in sola lettura): nella pagina prepara la riga da incollare.

**Incrocio con la sicurezza accessi.** Quando il collector «solo flussi» sta sull'appliance, la 2055 e la 6343 sono già nel gruppo «Ricezione dati» del filtro «Chi può collegarsi», quindi compaiono già fra le porte presentate. Il gruppo però vale per indirizzi, non per porta: gli apparati dichiarati devono entrare in «Ricezione dati». Questo piano **non tocca** `src/lib/protezione/` né `scripts/accessi/`: la tappa 6 chiede alla sessione «Sicurezza di IPAM: accessi e honeypot» come proporre quegli indirizzi (probabile: una funzione che elenca gli esportatori dichiarati, come già fa per collector e sonde). Sulla VM collector a sé il filtro è quello suo, descritto sopra.

**Come si conta.** `nfacctd`/`sfacctd` aggregano ogni 300 secondi per `peer_src_ip, in_iface, out_iface, src_host, dst_host, proto, src_port, dst_port` e scrivono un file JSON. Il servizio Python:

1. separa le righe per apparato e le piega con `piega.py` (non cambia);
2. per ogni coppia tiene **il massimo fra gli apparati** della finestra e scrive una riga sola in `coppia` con `fonte = netflow` o `sflow`: due router sulla stessa strada non si sommano, e la chiave di `traffico_coppie` in IPAM non cambia;
3. scrive la dimensione nuova in una tabella sua, `apparato_flussi`: per finestra, apparato, interfaccia d'ingresso e d'uscita → byte, pacchetti, flussi. Poche righe (apparati × coppie di interfacce);
4. tiene per apparato: ultimo pacchetto visto, protocollo, tasso di campionamento dichiarato.

**Conservazione dichiarata.** I flussi grezzi non si salvano mai. Sul collector: finestre da 5 minuti per 7 giorni (come oggi). In IPAM: coppie per giorno 90 giorni (come oggi), `traffico_apparati_porte` per giorno 90 giorni. Mai salvati: contenuto, URL, credenziali. Gli indirizzi tradotti dal NAT si salvano solo se Riccardo risponde sì alla domanda 5.

**Come si lega all'inventario, tenant per tenant.** Il collector è già del tenant (`traffico_collector` sta nel suo database). L'indirizzo dell'apparato che esporta si cerca fra gli indirizzi degli apparati del tenant (`network_devices` e le loro interfacce); il numero d'interfaccia del flusso è l'`ifIndex` SNMP e si lega alle interfacce già lette. Un esportatore che non corrisponde a nessun apparato resta visibile come «non in inventario» (mai scartato in silenzio). Client e server delle coppie si legano agli host come oggi.

**La configurazione dell'apparato.** IPAM legge lo stato (`/ip traffic-flow print` e `target print` nella lettura SSH che già fa) e **propone** i comandi pronti, col pulsante per copiarli; non li applica. Il cambio finisce da solo nelle copie della configurazione al giro dopo. L'applicazione da IPAM sarebbe la prima scrittura su un apparato: zona rossa, fuori da questo piano salvo risposta diversa alla domanda 3.

## 5. Domande aperte per Riccardo

1. Prova sul router di core di Domarc (Task 0): **chi applica i comandi** sul router, tu o io con l'accesso che mi indichi? E **in che orario**?
2. Ricevitore: va bene nel collector di traffico, con la forma «solo flussi» per i clienti senza copia (anche sull'appliance accanto a IPAM)?
3. MikroTik: IPAM **legge e propone** i comandi, non li applica. Va bene, o vuoi anche il pulsante «applica»?
4. Stormshield: quale firewall posso usare per la prova, e che versione ha?
5. Dove il router fa NAT: basta «interno ↔ esterno», o vuoi salvati anche gli indirizzi tradotti?
6. «Visione multidimensionale»: apparato e interfaccia d'ingresso/uscita bastano, o vuoi altro (VLAN, classe di servizio)?
7. sFlow: c'è uno switch da provare subito, o resta pronto e spento?
8. Dopo la prova sul router di core serve ancora il banco col MikroTik virtuale (CHR) su PX-NAS per le prove «cattive» (FastTrack, NAT, campionamento), che sul router vero non farei?

## 6. Vincoli

- Repo DA-IPAM, ramo `dev`, **mai `main`**. Rilascio a fine tappa con `npm run version:release -- --staged-only` e `git push origin dev`. Albero condiviso: si lavora da un worktree di `origin/dev`, mai `git add -A`, mai `git reset --hard`.
- Il repo è pubblico: negli esempi solo indirizzi da documentazione (`192.0.2.0/24`), nessun nome di cliente.
- Collector: Python a sola libreria standard, date `AAAA-MM-GG HH:MM:SS` in UTC, mai IP o gettoni nei log.
- IPAM: ogni rotta apre con la guardia d'accesso e passa da `withTenantFromSession`; tabelle nuove con `CREATE TABLE IF NOT EXISTS` in `assicuraTabelleTraffico`, colonne nuove con `ALTER TABLE` idempotente, nessun CHECK, nessuna chiave esterna.
- Interfaccia: si propone a Riccardo oggetto per oggetto prima di scriverla; stati distinti per forma e luminosità; `docs/STILE-UI.md`.
- Verifiche entro 2 minuti: `python3 -m unittest discover -s collector-traffico/tests -t collector-traffico`, `node --import tsx --test "src/lib/traffico/**/*.test.ts"`, `npx tsc --noEmit`. Il cancello completo una volta sola, prima del live.
- Nessun apparato vivo si tocca senza il sì di Riccardo per quell'apparato. Indirizzi e nomi degli apparati veri non entrano nei file versionati. Le prove esistenti non si modificano per farle passare.

## 7. Casi da non dimenticare

1. **Due apparati sulla stessa strada**: massimo, non somma (tappa 1).
0. **Mai disattivare e riattivare una destinazione su RouterOS**: l'invio raddoppia e i totali si gonfiano (visto il 01/12, 30% di record doppi). Il collector lo riconosce: due numerazioni di sequenza dallo stesso apparato sono un fatto da mostrare.
2. **Copia e flussi dello stesso tratto**: già risolto, IPAM prende il massimo fra le fonti.
3. **Il flusso lungo**: senza `active-flow-timeout` corto finisce tutto in una finestra (tappa 2 lo misura).
4. **Il modello v9/IPFIX non ancora arrivato**: i primi dati dopo un riavvio si perdono; si conta e si mostra, non si nasconde.
5. **NAT**: dal router internet un lato è l'indirizzo pubblico; `piega.py` lo vede «esterno». Si misura al banco e si decide con la domanda 5.
6. **Campionamento**: il totale riportato è una stima; in IPAM la riga dell'apparato dice «campionato 1 su N» e gli avvisi sui flussi piccoli non partono da una fonte campionata.
7. **L'apparato tace**: nessun pacchetto da più di 15 minuti da un esportatore dichiarato è un fatto da mostrare, non un «zero traffico».
8. **Traffico commutato in hardware**: il MikroTik non lo esporta. La pagina lo dice accanto all'apparato, perché «non vedo traffico fra due host della stessa VLAN» è atteso.

---

## Tappe

### [~] Task 0 — Prova sul dato vero: il router di core di Domarc esporta verso IPAM

Riccardo, 01/12: «per fari testo potremmo anceh configurare il router di core di doamrc per inviare i flussi così puoi decifrarli». Viene **prima** del codice: serve a vedere i pacchetti veri (versione, modello IPFIX, interfacce, NAT) e a correggere le tappe dopo su quello che arriva davvero. **Niente parte finché Riccardo non approva e non risponde alla domanda 1.**

Indirizzi e nome del router non stanno in questo file (repo pubblico): `<IP-IPAM>` è l'IPAM ufficiale di Domarc (sonda libera per i collaudi), `<IP-ROUTER>` l'indirizzo del router sulla rete di gestione. I valori veri si prendono dall'inventario al momento.

**Lato IPAM (prima del router).**
- Snapshot della VM prima di toccare (`pre-flussi-AAAAMMGG`, uno solo, poi controllo `fsfreeze-status`); nome e nodo nel resoconto.
- `apt-get install -y pmacct` con `NEEDRESTART_MODE=l`; i servizi che il pacchetto accende da solo si spengono (`pmacctd`, `nfacctd`, `sfacctd`, `uacctd`).
- `nfacctd` lanciato **a mano** per la durata della prova, con una configurazione di prova in una cartella temporanea: porta 2055, file degli ammessi con il solo `<IP-ROUTER>`, uscita JSON ogni 60 secondi con `peer_src_ip, in_iface, out_iface, src_host, dst_host, proto, src_port, dst_port`. Non entra nel prodotto e non scrive nel database di IPAM.
- Porta UDP 2055 aperta **solo** a `<IP-ROUTER>`. Se il filtro «Chi può collegarsi» è acceso su quella macchina, l'indirizzo va nel gruppo «Ricezione dati» dalla sua pagina (d'accordo con la sessione della sicurezza accessi; nota: il gruppo apre a quell'indirizzo anche le altre porte di ricezione, syslog e trap). Se è in «osserva» o spento, una regola `nftables` di prova, tolta a fine prova.
- In parallelo, 60 secondi di `tcpdump -n udp port 2055 -w` in una cartella temporanea, per avere i pacchetti grezzi da decifrare (versione e modello). Il file resta sulla macchina, non va nel repo.

**Lato router (RouterOS), nell'ordine.**

```
# 1. Prima di toccare: copia della configurazione e fotografia del carico
/export file=prima-traffic-flow
/system resource print
/ip traffic-flow print
/ip traffic-flow target print

# 2. Destinazione (prima, così all'accensione c'è già)
/ip traffic-flow target add dst-address=<IP-IPAM> port=2055 version=ipfix src-address=<IP-ROUTER> v9-template-timeout=1m

# 3. Accensione
/ip traffic-flow set interfaces=all cache-entries=16k active-flow-timeout=1m inactive-flow-timeout=15s enabled=yes

# 4. Controllo dopo 5 minuti
/system resource print
/ip traffic-flow print
```

Per tornare indietro (due righe, effetto immediato, non serve riavvio):

```
/ip traffic-flow set enabled=no
/ip traffic-flow target remove [find dst-address=<IP-IPAM>]
```

- Se Traffic Flow risulta **già acceso** verso un'altra destinazione (passo 1), non si cambiano i suoi valori generali: si aggiunge solo la destinazione e lo si dice a Riccardo.
- `interfaces=all` nella prova, per vedere tutto; se il carico sale si restringe alle interfacce instradate (elenco scelto con Riccardo).
- **Effetto atteso sul carico:** Traffic Flow lavora sulla CPU del router, solo sul traffico che già passa dalla CPU; il costo cresce col numero di flussi, non coi byte. In uscita sono pochi pacchetti UDP al secondo verso IPAM. La memoria in più è la tabella dei flussi (`cache-entries`). **Quanto vale su questo router non è noto: si misura**, con `/system resource print` prima e dopo. **Regola di arresto:** se la CPU media sale di più di 10 punti o il router mostra perdita di pacchetti, si spegne subito con le due righe qui sopra.
- Niente campionamento nella prova (vogliamo il dato intero); nessun'altra parte della configurazione si tocca.
- La prova dura da un'ora a un giorno, deciso con Riccardo; a fine prova o si spegne o resta acceso in attesa del Task 1.

**Cosa si ricava (scritto in `collector-traffico/README.md`, senza indirizzi):** versione e campi che il router manda davvero; se le interfacce arrivano come `ifIndex`; cosa si vede dove c'è NAT; flussi al minuto e quindi righe per finestra; byte contati contro i contatori delle interfacce del router sullo stesso intervallo; carico prima e dopo.

**Verifica:** file JSON di `nfacctd` con righe il cui apparato è `<IP-ROUTER>`; un pacchetto mandato alla 2055 da un altro indirizzo non produce righe; carico del router prima e dopo scritto nel resoconto.

**Esito della prima prova (01/12/2026, notte; Riccardo: «Applicali tu»).** Fatto in sola cattura, senza installare niente su IPAM e senza snapshot (sulla VM non è cambiato nulla).

- Sul router Traffic Flow **era già acceso** (IPFIX verso un altro collector, `interfaces=all`, `cache-entries=64k`, `active-flow-timeout=1m`, tutti i campi IPFIX tranne `nat-events`). Valori generali non toccati: aggiunta solo una seconda destinazione verso IPAM. Copia della configurazione prima (`prima-traffic-flow-20261201` sul router).
- Carico del router: 8 letture ogni 5 secondi **con** la destinazione (media 4%) e 8 **senza** (media 4%): nessuna differenza misurabile. RouterOS 7.24, 4 core.
- Su IPAM 5 minuti di `tcpdump` sulla 2055 (filtro accessi in «osserva»: non ha fermato nulla), decifrati con uno script fuori dal repo. Cattura in `/root/flussi-prova/` sulla VM, non versionata.
- **Arriva:** IPFIX con un modello IPv4 da 37 campi e uno IPv6 da 34. Dentro: indirizzi e porte, protocollo, byte e pacchetti, interfaccia d'ingresso e d'uscita (`ifIndex`), MAC sorgente e destinazione, bit TCP (il SYN c'è), inizio e fine del flusso, prossimo salto, indirizzi e porte dopo il NAT. Modello rimandato a ogni minuto: nessun dato perso per modello mancante.
- **Numeri in 5 minuti:** 101.000 record (mediana 21.500 al minuto), 12 interfacce d'ingresso e 13 d'uscita, 62 coppie di interfacce; 63.000 righe distinte per `nfacctd` (5 valori), circa 6.300 coppie dopo la piega. Solo IPv4 nei dati. I due versi di una connessione sono due record separati (come si aspetta `piega.py`).
- **NAT:** i campi ci sono ma su questo router sono sempre uguali agli originali (non fa NAT): il caso resta da provare su un router d'uscita.
- **Record doppi: causa trovata (01/12), era la prova stessa.** Nei primi 130 secondi di cattura i doppi sono **zero** su 35.500 record. Compaiono nel momento in cui, per misurare il carico, la destinazione è stata disattivata e riattivata (`target disable` / `target enable`): i messaggi IPFIX da lì arrivano in due correnti con due numerazioni di sequenza, identiche nel contenuto. Quindi il router **non** manda record doppi di suo, e il Task 1 non è bloccato.
- **Trappola di RouterOS (7.24) scoperta così:** su una destinazione di Traffic Flow `disable` **non ferma** l'invio, `enable` ne fa partire **un secondo**, e nemmeno `remove` li ferma: tolta la destinazione, il router ha continuato a mandare verso IPAM (visto con `tcpdump` a 5, 20 e 90 secondi dalla rimozione). Regole che ne vengono: una destinazione **si aggiunge una volta e non si disattiva/riattiva mai**; per fermarla serve spegnere e riaccendere Traffic Flow intero (`/ip traffic-flow set enabled=no`, poi `yes`), provato il 01/12. Va nei comandi proposti da IPAM (Task 4) e nel README.
- **Chiuso il 01/12 (Riccardo: «Sì, fallo»):** `/ip traffic-flow set enabled=no`, 3 secondi, `enabled=yes`. Verifica: su IPAM 276 pacchetti in 8 secondi prima, **0 in 20 secondi dopo**; valori generali uguali a prima (`interfaces=all`, `cache-entries=64k`, timeout 1m/15s), resta la sola destinazione che c'era; carico 4%. Quindi **il rimedio funziona**: per fermare davvero una destinazione tolta serve spegnere e riaccendere Traffic Flow, che fa un buco di qualche secondo verso tutti i collector. Non verificato: che l'altro collector abbia ripreso a ricevere (non è nostro).
- **Non fatto:** `nfacctd` vero sui pacchetti (non installato su IPAM); confronto dei byte coi contatori delle interfacce; prova che un altro indirizzo venga rifiutato.

### [x] Task 1 — Collector: l'apparato come dimensione, elenco chiuso, solo flussi

Verifica (01/12): `python3 -m unittest discover -s collector-traffico/tests -t collector-traffico` → 131 prove, OK (113 di prima non toccate, 18 nuove in `tests/test_apparati.py`); `bash -n installa.sh` pulito; regole generate accettate da `nft -c -f` su una Debian vera (solo controllo, non caricate). Chiavi di pmacct confermate sui sorgenti 1.7.8 (`nfacctd_allow_file`, primitive `peer_src_ip`, `in_iface`, `out_iface`, `export_proto_version`, `sampling_rate`; nel JSON `peer_ip_src`, `iface_in`, `iface_out`). **Non verificato**: `installa.sh` eseguito su una VM e `nfacctd` vero con la nuova aggregazione (è il Task 2). **Scostamenti**: file nuovo `collector/apparati.py` e unità `collector-flussi-filtro.service`; trovato e corretto che col profilo avanzato (Zeek) i file dei flussi non venivano letti; il riconoscimento delle «due numerazioni di sequenza» non si può fare dal file di `nfacctd` e resta fuori; `print_cache_entries` portato a 65537 dopo la misura sul router di core.

**File** (in `collector-traffico/`): `nfacctd.conf`, `sfacctd.conf`, `installa.sh`, `collector/__main__.py`, `collector/archivio.py`, `collector/api.py`, `README.md`; prove nuove `tests/test_apparati.py`, esempi `tests/dati/`.

- `aggregate` con `peer_src_ip, in_iface, out_iface`; file degli ammessi.
- `FLUSSI` accetta anche `netflow,sflow`. `ESPORTATORI=` nell'env; tabella `nftables` del collector; chiuso di serie.
- `MIRROR_IF` vuoto = «solo flussi»: non partono `pmacctd`, Zeek, ascolto.
- `__main__.py`: separa per apparato, piega, massimo fra apparati, scrive `coppia`; scrive `apparato_flussi` e lo stato per apparato.
- `archivio.py`: `apparato_flussi (seq, inizio, durata_s, apparato, if_in, if_out, fonte, byte, pacchetti, flussi)` e `apparato (indirizzo, fonte, ultimo_visto, campionamento, versione)`; sfoltimento a 7 giorni.
- `api.py`: `GET /v1/apparati?dopo=` (stesso cursore delle altre rotte) con lo stato degli apparati in testa.

**Verifica:** prove `unittest` verdi, comprese: due apparati con lo stesso flusso → una riga col massimo; apparato non ammesso → nessuna riga; `ESPORTATORI` vuoto → `installa.sh` rifiuta di accendere. Le 21 e più prove esistenti restano verdi senza toccarle.

### [x] Task 2 — Collector vero con un apparato vero (in sede, non al banco)

Riccardo, 01/12: «non ha molto senso puntare un collector su una sede collegata in vpn» e «vediamo di lavorare localmente». Il banco su PX-NAS (altra sede, dietro VPN) è stato scartato: la prova si è fatta su un collector di Domarc nella stessa sede del router di core. Snapshot della VM prima (`pre-flussi-20261201`).

Verifica (01/12, notte):
- `installa.sh` rilanciato sul collector col codice pubblicato: servizi su, filtro caricato, `nfacctd` in ascolto sulla 2055.
- Router di core → collector, una destinazione IPFIX aggiunta una volta sola. Tre finestre intere lette da `nfacctd` 1.7.7 vero: 60.000-77.000 flussi a finestra, circa 100 Mbit/s medi, 62 coppie di interfacce, 540-560 coppie dopo la piega; protocollo 10 (IPFIX), campionamento 0.
- `GET /v1/stato` (versione 0.2.0, un apparato, 0 rifiutati) e `GET /v1/apparati` rispondono; un pacchetto UDP alla 2055 da un indirizzo non dichiarato è stato scartato dal filtro (contatore `drop` da 0 a 1).
- Memoria: `nfacctd` 98 MB, servizio Python 62 MB di picco, VM da 2 GB con Zeek acceso. Carico del router invariato (2-9%).
- IPAM ha letto da solo le coppie con `fonte = netflow` (644 nella prima mezz'ora) col giro che già aveva.

Difetti trovati e corretti (commit su `dev`): `nfacctd` ucciso per memoria (la tabella a 65537 voci chiede 265 MB: ora 16411 e limite a 256 MB); il nome del file coi secondi spezzava una finestra in due (secondi fissi a 00).

**Effetto non previsto, da decidere prima di riaccendere.** In 18 minuti i flussi del router di core hanno fatto nascere in IPAM **10 avvisi** (5 `vlan_chiuse`, 5 `volume`), contro zero nell'ora prima: il router vede il traffico fra le VLAN che la copia sui nodi non vede, e le abitudini non hanno ancora imparato questa fonte. Per non riempire la pagina di notte il ricevitore sul collector è stato **spento** (`FLUSSI=no`, `nfacctd-collector` disabilitato); gli avvisi nati non sono stati toccati. Sul router la destinazione è rimasta (non si disattiva: vedi la trappola). Si riaccende con `FLUSSI=netflow` e `installa.sh`. → Entra nel Task 3: una fonte nuova ha il suo periodo di apprendimento e non fa avvisi prima.

**Non fatto**: confronto dei byte coi contatori delle interfacce del router; NAT (questo router non ne fa), FastTrack, campionamento; le finestre dei flussi non cadono sui minuti 0 e 5 come quelle della copia (partono dall'avvio di `nfacctd`): a IPAM, che somma per ora e per giorno, non cambia. Nota: anche `pmacctd.conf` (profilo leggero) ha i secondi nel nome del file, non toccato.

### [x] Task 3 — IPAM legge apparati e interfacce

Verifica (01/12): `node --import tsx --test "src/lib/traffico/**/*.test.ts"` → 70 prove, 0 fallite (5 nuove in `__tests__/flussi-apparati.test.ts`); `npx tsc --noEmit` senza errori in `src/`. **Scostamenti**: l'apprendimento per fonte vale per `netflow` e `sflow` e non per `mirror` (la copia ha già quello della rete: applicarlo anche a lei avrebbe zittito avvisi che oggi escono); da una fonte in apprendimento resta `non_censito`, che è un fatto; il legame con l'inventario si fa alla lettura, per indirizzo (`network_devices.host`), senza salvare `device_id` (non invecchia); il nome delle interfacce dall'`ifIndex` è rimandato al Task 6, dove serve a schermo. Tabella in più: `traffico_fonti`. **Da sapere**: chiusi i 14 giorni, `vlan_chiuse` torna a uscire anche per quei flussi (non guarda le abitudini): è voluto, sono fatti. **Non verificato**: la rotta con una sessione vera sul dev.

Sul vivo (01/12, IPAM di Domarc a v0.9.1408, flussi riaccesi sul collector di prova): in 18 minuti 545 coppie `netflow`, l'apparato e 129 righe di interfacce in `traffico_apparati_porte`, `traffico_fonti` con l'inizio vero della fonte, **nessun avviso nato**.

**Prima cosa (dal Task 2):** una fonte nuova su un collector (`netflow`, `sflow`) apre il suo periodo di apprendimento e non genera avvisi `volume` né `vlan_chiuse` finché non è chiuso; gli avvisi su flussi piccoli non partono mai da una fonte campionata.

**File:** `src/lib/traffico/schema.ts`, `lettura.ts`, `collector-client.ts`, `job.ts`, nuovo `src/lib/traffico/apparati.ts` e `__tests__/apparati.test.ts`; rotta nuova `src/app/api/traffico/apparati/route.ts`.

- `traffico_apparati (collector_id, indirizzo, fonte, device_id, ultimo_visto, campionamento, versione, prima_vista)` e `traffico_apparati_porte (giorno, collector_id, indirizzo, if_in, if_out, byte, pacchetti, flussi)`; `cursore_apparati` in `traffico_collector` con `ALTER TABLE` idempotente.
- Legame con l'inventario: indirizzo → apparato del tenant; `ifIndex` → interfaccia; chi non si lega resta «non in inventario».
- Un collector vecchio senza `/v1/apparati` risponde 404: IPAM lo scrive come «collector da aggiornare», non come errore.
- `GET /api/traffico/apparati`: guardia d'accesso, `withTenantFromSession`, elenco paginato.

**Verifica:** prove mirate verdi; `npx tsc --noEmit`; giro vero dal Mac contro `collector-banco` con cartella dati isolata: gli apparati del banco arrivano con le interfacce.

### [x] Task 4 — MikroTik: stato letto e comandi proposti

Verifica (01/12): `node --import tsx --test "src/lib/traffico/**/*.test.ts"` → 79 prove, 0 fallite (9 nuove in `__tests__/traffic-flow-mikrotik.test.ts`, sul testo vero dell'export del router di core con gli indirizzi sostituiti); `npx tsc --noEmit` pulito. **Scostamenti**: lo stato si legge dall'**ultima copia della configurazione** che IPAM salva già (`/export`), non con un comando SSH nuovo: nessun accesso in più all'apparato, e si riusa il lettore di `src/lib/esposizione/mikrotik.ts`. Il prezzo: lo stato è vecchio quanto la copia, e la risposta porta la sua data. File: `src/lib/traffico/traffic-flow-mikrotik.ts` (puro), `proposta-apparato.ts`, rotta `GET /api/traffico/apparati/proposta?device=&collector=`. Se Traffic Flow è già acceso verso altri, si propone solo la destinazione e i valori generali non si toccano. **Non verificato**: la rotta con una sessione vera; a schermo arriva col Task 6.

**File:** lettura SSH dei MikroTik in `src/lib/devices/` (lettore nuovo `traffic-flow-mikrotik.ts` con prove sul testo vero dell'uscita), `src/lib/traffico/proposta-apparato.ts`.

- Legge `/ip traffic-flow print` e `/ip traffic-flow target print`; dice: spento · acceso verso un altro · acceso verso questo collector · acceso ma timeout lungo.
- Prepara i comandi per accendere e per togliere, con l'indirizzo del collector scelto e l'indirizzo dell'apparato in inventario; e la riga `ESPORTATORI=` per il collector. Solo testo: nessun comando di scrittura parte da IPAM.

**Verifica:** prove sul testo catturato al banco (Task 2); un MikroTik spento e uno acceso letti giusti.

### [x] Task 5 — Stormshield

**Fatto il 01/12** (Riccardo: «lo faccio [io], ma devi darmi l'ip a cui mandare i dati», «la tecnologia è ipfix», poi «L'ho acceso»). L'IPFIX sullo Stormshield di Domarc l'ha impostato lui dalla pagina del firewall, in UDP verso la 2055 del collector del DA-PX-04; sul collector (portato alla 0.3.0) il firewall è stato aggiunto a `ESPORTATORI`.

Verifica (01/12, sul vivo):
- Sul collector, 20 secondi di ascolto: 722 pacchetti dal firewall alla 2055, contatore degli scarti del filtro a 0; `/v1/stato` lo elenca con versione 10 (IPFIX), campionamento 0, 0 righe rifiutate.
- Cinque minuti e mezzo di cattura letti con un lettore dei modelli scritto apposta: 40.211 messaggi IPFIX, un dominio di osservazione, cinque modelli. Quelli dei flussi (IPv4, IPv4 con NAT, IPv6) portano: byte e pacchetti, protocollo, classe di servizio, **verso del flusso**, evento del firewall, bit TCP, porte, indirizzi, **interfaccia d'ingresso e d'uscita**, inizio e fine, **nome dell'applicazione**, identificativo del flusso, **nome dell'utente**, e nel modello col NAT **indirizzi e porte dopo la traduzione**. Due modelli in più con campi privati del produttore (numero 11256), legati al flusso dall'identificativo.
- `nfacctd` 1.7.7 lo decodifica: prima finestra contata con 7.739 flussi, 84 MB, 11 coppie di interfacce, 45 righe per servizio. `nfacctd` a 97 MB con due apparati.
- IPAM (v0.9.1426) ha letto da solo l'apparato, le 11 coppie di interfacce e i **tipi di traffico per interfaccia** (web 75 MB, gestione 4 MB, posta 3 MB, altro 1 MB…): è anche la prima prova sul vivo del collector 0.3.0. La fonte era già in apprendimento: nessun avviso atteso.

Il modello non è povero: **il ripiego dei log «Connection» via syslog non serve.**

**Non verificato**: una sola finestra letta, non tre; i byte non confrontati coi contatori del firewall; se i due versi di una connessione arrivano come due record o come uno solo col campo del verso (il collector li somma comunque per coppia); il numero d'interfaccia dei flussi contro quello delle 12 porte già lette dell'apparato; niente guardato a schermo. **Non usato, per scelta**: nome dell'utente, nome dell'applicazione e indirizzi dopo il NAT arrivano ma il collector non li tiene (l'aggregazione di `nfacctd` non li chiede): tenerli è una decisione di Riccardo (i nomi utente sono zona rossa, come gli accessi).

Stato lasciato: IPFIX acceso sul firewall verso il collector del DA-PX-04; sul collector `collector.env.bak-20261201-sns` e in `/root` gli archivi `collector-0.3.0.tgz` e `nuovo-030` (la cattura è stata cancellata).

**Dipende da:** risposta 4.

- IPFIX in UDP verso la 2055 del collector di banco; si legge cosa porta il modello e cosa decodifica `nfacctd`; passi dell'interfaccia del firewall nel README.
- Se mancano interfacce o byte nei due versi: lo si scrive e si propone la tappa «log Connection via syslog», senza farla.

**Verifica:** coppie dello Stormshield su `GET /v1/coppie`, oppure il rapporto scritto di cosa manca.

### [x] Task 6 — Interfaccia e incrocio con la sicurezza accessi

**03/12 — chiuso.** Schermata a 1920 sull'IPAM di Domarc (192.168.4.8, v0.9.1465, utenza `prova-claude-admin`): «Chi parla con chi» con i tipi di traffico e le colonne nuove, «Verso l'esterno» con i due riquadri del NAT, «Collector e controlli» con gli apparati, le interfacce di una riga e il pannello dei comandi. Tutto si disegna, senza errori a schermo. Le rotte `/api/traffico/apparati` e `/apparati/proposta` hanno risposto con una sessione vera (la pagina le chiama). Manuale `docs/manuale/pagine/traffico.md` riscritto per le parti nuove, schermate `apparati.png` e `comandi-flussi.png`; riquadro degli esportatori spiegato in `protezione-accessi.md`. **Non guardato**: «Chi può collegarsi» col riquadro degli esportatori (sull'IPAM di Domarc il collector non sta sull'appliance, quindi il riquadro non compare, ed è giusto). Cose viste a schermo, in `TASKS.md`.

**01/12 sera — chiusi i due resti di codice** (resta il manuale della pagina e la schermata a 1920):

- [x] **Tipi di traffico per interfaccia.** Collector 0.3.0: `apparato_flussi` e `/v1/apparati` portano `proto` e `porta` del servizio (come nelle coppie), i 12 servizi più grossi per coppia di interfacce e il resto in una riga a 0; colonne aggiunte da sole a un archivio di prima. IPAM: tabella `traffico_apparati_tipi` (per giorno, il tipo ricavato alla lettura: la porta non si salva), colonna «Tipi di traffico» nella tabella delle interfacce (barra e nome del tipo più grosso). Un collector di prima non manda le due colonne: la cella resta vuota, non «Altro». Verifica: `python3 -m unittest discover -s collector-traffico/tests -t collector-traffico` → 134, OK (3 nuove, le 131 di prima non toccate); `node --import tsx --test "src/lib/traffico/**/*.test.ts"` → 88, 0 fallite; `npx tsc --noEmit` ed `eslint` puliti. **Non verificato**: a schermo, e col collector vero (quello del DA-PX-04 è ancora alla 0.2.0: finché non si rilancia `installa.sh` col codice nuovo la colonna resta vuota).
- [x] **Esportatori in «Ricezione dati».** `src/lib/traffico/esportatori-locali.ts`: gli apparati visti da un collector che sta su questa appliance (indirizzo del collector uguale a uno della macchina, senza DNS), in tutti i tenant. `GET /api/protezione/accessi` li aggiunge alla risposta (`esportatori`) e la pagina «Chi può collegarsi», nel gruppo «Ricezione dati», mostra un riquadro «Da fare» con chi manca e il pulsante «Ammetti in Ricezione dati», che lo mette nella bozza. **Niente entra nel filtro da solo**: valgono gli stessi gesti di prima (osservazione, prova, conferma). In `src/lib/protezione/` non è cambiato niente; toccati la rotta e la pagina degli accessi, una riga e un riquadro. La sessione della sicurezza accessi non aveva lavoro aperto su quei file (worktree pulito e già in `dev`). Verifica: `src/lib/traffico/__tests__/esportatori-locali.test.ts` (2 prove), 36 prove di `src/lib/protezione` verdi senza toccarle, `tsc` ed `eslint` puliti. **Non verificato**: a schermo; e su un'appliance col collector accanto (oggi non ce n'è una: sull'IPAM di Domarc i collector stanno su altre macchine, quindi il riquadro non compare, ed è giusto). **Limite**: si propone chi il collector ha già visto; un apparato che il filtro acceso scarta prima compare, come ogni altro, in «Chi ci ha provato» con la porta 2055 e lo stesso pulsante.

Fatto il 01/12 (Riccardo: «Sì, scrivila», sulla tavola `2026-12-01-flussi-apparati-tavola.html` con la sua aggiunta dei tipi di traffico): oggetti 1-9 scritti in `src/app/(dashboard)/traffico/` (`tipi.tsx`, `apparati-flussi.tsx`, `insieme.tsx`, `collector-controlli.tsx`, `traffico-client.tsx`) e `src/lib/traffico/tipi-traffico.ts`. Verifica: 85 prove del traffico verdi (6 nuove sui tipi), `tsc` ed `eslint` puliti sui file toccati. **Non verificato: la pagina resa a schermo** (serve una sessione su un'installazione coi dati: da guardare a 1920 prima del live). **Scostamenti dalla tavola**: i tipi per interfaccia (oggetto 4) non ci sono ancora, perché il collector per interfaccia non tiene la porta: è la prossima aggiunta al collector; la fascia dell'apprendimento nomina il collector della fonte, non l'apparato; «Rileggi ora» nel pannello dei comandi non c'è (si usa la copia della configurazione che c'è); i tre riquadri della tavola C sono le tre viste del riquadro che esisteva già (fra reti, per host, per coppia), non riquadri nuovi. **Resta**: tipi per interfaccia nel collector, incrocio con la sicurezza accessi (esportatori nel gruppo «Ricezione dati»), manuale della pagina.

- **Prima la proposta a Riccardo, oggetto per oggetto** (tavola grafica): in `/traffico`, scheda dei collector, l'elenco «Apparati che mandano i flussi» (apparato, collector, protocollo, ultimo pacchetto, campionamento, stato, «Da fare» coi comandi); nella scheda dell'apparato il traffico per interfaccia; nelle coppie la fonte già presente (`fonti`).
- Alla sessione «Sicurezza di IPAM: accessi e honeypot»: come far entrare gli esportatori dichiarati in «Ricezione dati» quando il collector sta sull'appliance. Nessuna modifica ai loro file da questo piano.
- Documenti: `CHANGELOG.md`, `CONTEXT.md` (il Task 7 del piano del 20/11 si chiude rimandando qui), manuale della pagina.

**Verifica:** una schermata a 1920 della pagina coi dati del banco; rotta `/api/traffico/apparati` provata con una sessione vera sul dev.

### Fuori da questo piano

- Installazione del collector «solo flussi» dentro Deploy-Appliance e prima sede di un cliente.
- Applicare la configurazione agli apparati da IPAM.
- Log «Connection» dello Stormshield via syslog come fonte di flussi.
- Avvisi nuovi costruiti sulle interfacce (saturazione, cambio di strada).

## Non verificato in questa analisi

- Niente è stato provato su macchine vive: tutto ciò che riguarda il comportamento vero di RouterOS e di SNS è da banco (elenco al §3).
- La chiave `nfacctd_allow_file` e le primitive `peer_src_ip`, `in_iface`, `out_iface` vengono dalla documentazione di `pmacct` (le primitive confermate dal registro delle modifiche, la chiave no): da confermare con `man nfacctd` sulla versione Debian dei collector.
- La prima versione di SNS con IPFIX e i campi del suo modello.
- Come la sessione della sicurezza accessi vuole ricevere gli indirizzi degli esportatori: il suo ramo `feat/sicurezza-accessi-honeypot` non è stato letto, solo ciò che è già su `dev`.
