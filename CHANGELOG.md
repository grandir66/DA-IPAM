# Changelog

Tutte le modifiche notevoli al progetto DA-INVENT (alias DA-IPAM) sono documentate qui.
Formato: [Keep a Changelog](https://keepachangelog.com/it/1.1.0/) — versioni hub semver
incrementale, versioni agent indipendenti (`agent-vX.Y.Z`).


## 2026-12-29 — La pagina di accesso è quella di tutte le applicazioni

### Cambiato
- **Accesso con la grafica di Entra**: logo, nome dell'applicazione, «Accedi con Microsoft» dove è configurato, poi nome utente e password.
  Perché: Riccardo, 29/12: «puoi uniformare la UI di accesso», per tutte le applicazioni. Codice a sei cifre, QR, codici di recupero e
  blocco dei tentativi funzionano come prima. Sulle appliance dei clienti il pulsante Microsoft non compare.

## 2026-12-28 — Honeypot distribuiti

### Aggiunto
- **Pagina «Honeypot distribuiti»** (Sicurezza): macchine finte nelle reti, ospitate dalle sonde di traffico. Si vedono e si gestiscono da un posto solo: honeypot, reti che non ne hanno, sonde. Prima gli indirizzi si scrivevano a mano sonda per sonda, e tutti quelli di una sonda presentavano gli stessi servizi.
- **Ogni honeypot ha nome e finti servizi suoi.** DA-IPAM propone un indirizzo che non conosce come usato, e la sonda lo chiede alla rete prima di accenderlo: se è già di qualcuno non cambia niente. Un cambio che la sonda non applica non resta in elenco.
- **«Prepara» e «Ospita anche honeypot»**: un comando solo porta una sonda esistente alla versione di DA-IPAM e la prepara; una sonda nuova può nascere già pronta. Prima serviva uno script a mano.
- **Password provate anche sugli honeypot delle sonde**, con le regole di prima (spente di serie, cifrate, solo amministratori, a scadenza). La sonda le cifra appena arrivano e non le può rileggere.

### Cambiato
- Sonda 0.9.1. Gli indirizzi di DA-IPAM da non contare fra i contatti li manda DA-IPAM: prima si scrivevano a mano in `ESCHE_ESCLUSI`. Le sonde già installate continuano a funzionare com'erano e la pagina le segna «va aggiornata».
- In «Chi ha provato a entrare» si legge il nome dell'honeypot toccato e la porta vista da chi si è collegato, non quella interna della sonda.
- Il riquadro «Dove stanno le esche» lascia la pagina Esche: è la pagina nuova.
- Su un indirizzo honeypot entra solo ciò che va a un suo finto servizio, più il ping: nella 0.9.0, rimasta qualche minuto sul banco, un honeypot senza finto SSH lasciava raggiungere quello della sonda.
- I contatti partiti da DA-IPAM non si contano nemmeno se sono già nel registro.

## 2026-12-28 — Sonda di traffico: le esche senza le scansioni di DA-IPAM

### Cambiato
- **Sonda 0.8.4: i contatti con le esche fatti da DA-IPAM non si archiviano più, si contano.** Le sue scansioni erano quasi tutte le righe e coprivano i pochi contatti veri. Gli indirizzi si scrivono in `ESCHE_ESCLUSI` di `collector.env`; vuoto, si archivia tutto come prima. Le sonde già installate la prendono rilanciando `installa.sh` da una copia nuova.

## 2026-12-27 — Letture vuote e elenchi lunghi

### Corretto
- **Una lettura ARP senza nemmeno una voce non cancella più la tabella salvata.** Quando un router rispondeva con un messaggio d'errore, DA-IPAM lo leggeva come elenco vuoto e toglieva le voci di prima fino al giro buono. Ora la tabella resta com'era; il resoconto del giro ARP nomina il router, e lo dicono anche «Interroga» e la scansione dalla pagina Reti.
- **Scoperta: la presenza di MeshCentral si legge per tutti gli host della vista.** Si chiedevano i primi 1000: dal 1001° in poi l'agente risultava assente anche dove c'era.
- **Rilievi di vulnerabilità: l'elenco della sonda si legge fino in fondo.** Oltre 100.000 rilievi la sincronia smetteva e risultava riuscita, coi più vecchi persi. Se la sonda ripete sempre la stessa pagina ora è un errore, e il giro dopo rilegge.

## 2026-12-26 — Database vecchi che non si aprivano, e WinRM con Kerberos e NTLM

### Corretto
- Un database creato prima che esistesse la famiglia «Android» si apre di nuovo. L'aggiornamento della tabella `hosts` ricopiava una definizione scritta a mano, rimasta indietro rispetto allo schema: si fermava a metà e gli host restavano nella copia di lavoro. Ora la tabella si ricostruisce dallo schema, tutta o niente, e se gli host sono rimasti nella copia tornano al loro posto alla prima apertura. Id, storia, colonne aggiunte e indici restano.
- Host di una rete cancellata: la ricostruzione li tiene e lo scrive nel registro, non li toglie.

### Cambiato
- WinRM: DA-IPAM prova da solo Kerberos e poi NTLM. CredSSP e Basic si usano solo se scelti con `WINRM_TRANSPORT`; Basic solo sulla 5986, e su HTTPS tutti e due con un certificato riconosciuto (`REQUESTS_CA_BUNDLE` per una CA interna). **Cosa cambia per chi aggiorna**: una macchina che rispondeva solo a CredSSP o a Basic ora dà «accesso rifiutato»; si abilita NTLM o Kerberos su quella macchina. In cambio un accesso sbagliato conta al massimo tre tentativi invece di quattro.
- Le guide WinRM non suggeriscono più di accendere Basic e `AllowUnencrypted`.


## 2026-12-26 — Riconoscimento: il sistema operativo torna a contare

### Corretto
- Le scansioni a profilo e il riconoscimento automatico degli sconosciuti segnano di nuovo che il sistema operativo l'hanno letto loro. Dal 18/12 l'attribuzione lo usa solo con quel segno, e loro scrivevano il testo senza: uno switch letto come «Cisco SG300» restava senza categoria.
- L'agente di inventario e Wazuh, quando scrivono il sistema operativo, si segnano come fonte. Prima restava «scansione» e il loro testo passava per letto dalla rete.

### Aggiunto
- Manuale: la guida della pagina «Aggiungi hypervisor», che mancava dal 17/12.

## 2026-12-26 — Revisione di fine anno: cinque correzioni

### Corretto
- `bootstrap-linux.sh` rilanciato su una macchina già installata non tocca più la cartella: si ferma e indica `scripts/update.sh`. Prima la cancellava e la riscaricava, database e chiave compresi. Per ripartire da zero c'è `DA_INVENT_REINSTALLA=1`, che sposta la cartella di prima invece di toglierla.
- Le scansioni «windows» e «ssh» mettono online solo le macchine in cui sono entrate e non mettono più offline le altre. Provano solo gli host del loro tipo, quindi di chi è spento non sanno niente; prima un giro «ssh» senza server SSH segnava offline tutta la rete, e un giro «windows» segnava accesi anche i PC spenti con le porte salvate. Nella storia scrivono «N entrati».
- LibreNMS, sincronia di una rete: si tolgono solo gli apparati usciti dall'inventario. Prima toglieva, con lo storico dei grafici, anche quelli entrati con la credenziale SNMP validata sull'host, che poi rientravano al giro dopo da zero. L'elenco usa ora lo stesso criterio dell'aggiunta singola e rispetta «Non aggiungere a LibreNMS».
- Allarmi di Wazuh: quando non c'è niente di nuovo il segnalibro resta dov'è. Prima si perdeva, e il giro dopo rileggeva l'ultimo allarme come nuovo.
- SSH: un comando ha un tempo massimo (30 secondi nelle scansioni, 5 minuti altrove). Una macchina che accetta l'accesso e poi tace teneva ferma la scansione fino al riavvio.

## 2026-12-25 — Sonda di traffico: Suricata non riempie più il disco

### Corretto
- `suricata/sonda.yaml`: spente nel registro le anomalie di tipo `stream`. Con una copia che arriva coi pacchetti già fusi Suricata ne scriveva una per pacchetto: un trasferimento SSH notturno faceva 9 GB in quattro minuti e il freno sul disco fermava Zeek e Suricata. Restano `decode` e `applayer`; gli avvisi non cambiano. In `/v1/stato`, `anomalie_flusso` conta ora solo quelle due famiglie.
- Quando il freno sul disco ferma Suricata, il collector legge e toglie anche il suo ultimo file. Prima lo lasciava sempre, il disco restava pieno e la sonda ferma fino all'aggiornamento notturno delle regole.

## 2026-12-25 — Rilascio firmato di una correzione sola

### Aggiunto
- `scripts/rilascia-main.sh --ramo <nome>-main`: rilascia su `main` un ramo nato da `origin/main` invece di tutto `dev`. Prima una correzione urgente costringeva a portare ai clienti anche i lavori in corso. Firma, build e controlli sono gli stessi.

## 2026-12-18 — Agenti Wazuh nel gruppo giusto

### Aggiunto
- Ogni agente Wazuh installato da IPAM nasce nel suo gruppo, non più in `default` (Riccardo, 18/12: «installare gli agenti in modo molto facile, ognuno nel gruppo giusto»). Base per tipologia (`pc-windows`, `notebook-windows`, `server-windows`, `dc-windows`, `server-linux`, `macos`) più i ruoli dei server Windows (`ruolo-sql`, `ruolo-iis`, `ruolo-fileserver`, `ruolo-hyperv`), dedotti da sistema, classe, funzioni trovate e OU «Domain Controllers» (`agenti/gruppo-wazuh.ts`). Se IPAM non capisce che macchina è, la finestra chiede il gruppo e non parte senza.
- In «Installa Wazuh» il gruppo proposto di ogni macchina, da cambiare prima di installare; i comandi da incollare sono divisi per sistema e gruppo.
- «Comandi per gruppo…» in Agenti: per ogni profilo il comando da copiare, lo script di avvio idempotente per una GPO e le righe per un'app Win32 di Intune (installa, disinstalla, rilevamento). L'MSI è della versione del server quando IPAM la legge.
- Un gruppo che il server non ha fa rifiutare la registrazione: IPAM legge i gruppi del server (`GET /groups`), toglie quelli che mancano, lo dice nella finestra e lo scrive nel registro dell'installazione.

## 2026-12-17 — Sysmon sui Windows

### Aggiunto
- «Installa Sysmon…» in Agenti: mette Sysmon sui Windows che hanno Wazuh acceso, per sapere quali programmi partono, dove si collegano, che nomi cercano e cosa si mette in avvio automatico (Riccardo, 17/12: «per arricchire i dati di sistema di windows da mandare a wazuh e da interrogare»). Stesse regole di Wazuh: solo credenziali già verificate, un computer alla volta, verde solo quando arriva un evento. Su Windows 11 e Server 2025 è una funzione del sistema, altrove si scarica da Microsoft e si controlla la firma.
- Colonna «Sysmon» con l'ora dell'ultimo evento. Chi non ce l'ha non conta fra le mancanze: arricchisce, non è una parte di base.
- SIEM › «Attività dei computer»: ricerca negli eventi di Sysmon, con i comandi da guardare segnati e, per ogni programma, cosa ha fatto dopo. Serve un indice suo sul server di Wazuh, perché di serie lì si cercano solo gli allarmi.

## 2026-12-17 — SSH con chiave dappertutto

### Corretto
- «Riprova» di Wazuh su Windows toglie anche gli apici rimasti attorno al nome del gruppo (`'default'`), non solo un gruppo vuoto: il server li rifiutava allo stesso modo.

### Aggiunto
- Una credenziale SSH a chiave vale anche per le installazioni («Installa Wazuh», Gestione patch, agente Zabbix), l'inventario software, i controlli con credenziali e il terminale. Prima la si poteva salvare, ma questi la rifiutavano: le macchine Linux che non accettano la password restavano fuori (Riccardo, 17/12). Con la chiave non c'è una password per `sudo`: l'utente dev'essere root o avere `sudo` senza password, altrimenti il motivo lo dice.

## 2026-12-17 — Gestione patch: la colonna «Accesso»

### Corretto
- «Accesso» diceva «non entra» su tutti i computer dell'hub: la query cercava utente e password nelle colonne di IPAM, ma da quando le credenziali stanno nel vault di DA-Link quelle colonne sono vuote. Con «non entra» restavano spenti anche i pulsanti di aggiornamento.
- «Entra» vale solo per una credenziale verificata su quel computer, come dice la guida. Prima bastava l'account del dominio, mai provato lì. Vale anche per il giro automatico di Chocolatey.

## 2026-12-17 — Agenti: installare Wazuh dove manca

### Aggiunto
- «Installa Wazuh…» in «Agenti» (tavola approvata da Riccardo, «Sì, scrivila»). Le macchine senza Wazuh divise in tre: quelle che può fare IPAM, quelle a cui serve un comando (uno per sistema), gli esclusi. Una alla volta, in coda, e verde solo quando l'agente si è presentato al server: «installato» da solo non dice che funziona. Usa solo credenziali già verificate su quel computer, mai l'account del dominio, e non parte mai da sola.
- Via SSH l'installazione da «Agenti» passa da `sudo` se l'utente non è root (la password va sullo stdin, non nella riga di comando) e ha 10 minuti invece di 2: scaricare il pacchetto ne può chiedere di più.

### Corretto
- Agenti: un'installazione di Wazuh, MeshCentral o GLPI via SSH non fa più risultare Chocolatey presente. Stanno nello stesso registro.
- Wazuh installato da IPAM si registra col nome che il computer ha in IPAM: due macchine con lo stesso hostname sul server sono un doppione e la seconda viene rifiutata. Se l'agente non si presenta, la finestra dice perché: nome doppio, server diverso, server non raggiunto.
- Comando Windows di Wazuh nella scheda del computer: gli apici attorno all'indirizzo, lanciati dal Prompt, finivano nella configurazione e l'agente non trovava il server. Ora usa le virgolette; «Riprova» in «Agenti» corregge chi li ha già, e non tocca un Wazuh che punta a un altro server.
- Wazuh su Linux: dopo aver scritto il nome, l'agente si riavvia con `systemctl`. `wazuh-control restart` sotto systemd lo lasciava spento.
- WinRM e SSH: un bridge morto mentre gli si scrive poteva abbattere il processo (EPIPE senza ascoltatore).
- «Riprova» di Wazuh su Windows toglie anche un gruppo vuoto dalla configurazione: il server rifiutava la registrazione («Empty Group»). Non tocca un agente che punta a un altro server, e scrive nel registro il gruppo che trova.
- Script Linux di Wazuh: installa `curl` e `gnupg` se mancano, prima di usarli.

## 2026-12-17 — Lettore vCenter

### Aggiunto
- «Leggi adesso» sull'hypervisor non letto nella pagina Hypervisor: lancia la lettura senza aprire la scheda.
- Pagina «Aggiungi hypervisor» (`/macchine/aggiungi`, dal pulsante della pagina Hypervisor): tipo (vCenter, ESXi, Proxmox), indirizzo, utente e password, «Collegati» prova rete, certificato (con «È lui, fidati» per l'autofirmato) e login riga per riga, poi «Crea e leggi». Prima servivano lista, modulo, scheda, credenziali e impronta in cinque posti diversi.

### Corretto
- «Leggi adesso» segue la lettura fino all'esito (fatta, motivo dell'errore, o interrotta da un riavvio di IPAM): prima restava su «in corso» per sempre.
- «Aggiorna» / «Leggi adesso» su un vCenter o un ESXi rispondeva «non implementata»: il controllo stava prima della scelta del collector, e l'interruttore dell'acquisizione modulare (spento di serie) toglieva l'unica strada. Ora VMware usa sempre il suo collector; gli altri apparati restano come prima.
- La «Prova» del modulo dell'apparato ora usa l'impronta confermata sullo stesso indirizzo: un vCenter autofirmato falliva anche dopo la conferma.
- «Prova» di un apparato VMware: login vSphere vero (sulla 443 se la porta è quella SSH), con il motivo in parole. Prima finiva nel ramo degli switch via SSH e scadeva dopo 15 s con «non ha risposto entro…».
- Nuovo apparato con protocollo API REST: porta di serie 443, non 22. Il vCenter di un cliente è nato con la credenziale API sulla 22 e non si leggeva.

### Aggiunto
- Pulsante «+ Aggiungi hypervisor» nella pagina Hypervisor (solo amministratori): apre il modulo di creazione. Prima si arrivava solo scrivendo `/devices/hypervisor`, e il pulsante si chiamava «Aggiungi Proxmox» anche per ESXi e vCenter.
- Impronta del certificato sull'apparato VMware (scheda, Gestione › Credenziali): si legge senza login, si conferma a mano e la lettura dall'interfaccia la usa. Prima la richiesta portava solo utente e password, e un ESXi o vCenter autofirmato si leggeva solo da riga di comando. Niente «ignora TLS» (ADR 0025).
- Tipologia prodotto «vCenter Server» (marca VMware): un vCenter inserito a mano prende il lettore vCenter. Prima riceveva «vSphere / ESXi» e il lettore dell'host diretto, che lo rifiuta.
- Collector `vmware-vcenter` (Riccardo, 17/12: «partire dall'oggetto che definisco come vCenter e immettere le credenziali»). Una credenziale API sul vCenter legge cluster, host, macchine, datastore e switch distribuiti, in sola lettura. Prima un vCenter non aveva lettore e gli host andavano inseriti uno a uno. Collaudato il 17/12 su un vCenter 8.0.3 vero: 5 cluster, 13 host, 438 VM in circa 2 secondi.
- Pagina Hypervisor: un riquadro per cluster del vCenter; l'host letto sia diretto sia dal vCenter compare una volta, con la lettura più recente.

### Modificato
- Il trasporto SOAP di VMware è comune all'host diretto e al vCenter; il controllo del tipo di endpoint resta per profilo (ADR 0025).

## 2026-12-16 — La pagina «Macchine» si chiama «Hypervisor» e sta sotto Apparati

### Modificato
- La voce passa da Rete › Collegamenti a Rete › Apparati, dopo «Asset», col nome «Hypervisor» (Riccardo, 16/12). L'indirizzo resta `/macchine`.

## 2026-12-16 — Macchine: le virtuali per hypervisor

### Aggiunto
- Pagina «Macchine» (menu Rete › Collegamenti), tavola approvata da Riccardo il 16/12 («Sì, scrivila»). Un riquadro per hypervisor Proxmox, VMware e Hyper-V, dentro le macchine con indirizzo e funzioni; motivo per quelle da guardare (senza agente, rete isolata, da abbinare); cosa si ferma col nodo. Nessun lettore nuovo: usa la scansione Proxmox e gli snapshot di `vmware-esxi` e `windows`, che prima nessuno mostrava. L'unica tabella nuova è `macchina_host`, gli abbinamenti scelti a mano.
- Scheda di un ESXi e di un Windows con Hyper-V: le stesse macchine virtuali, come già per Proxmox. Ciò che Hyper-V non dà (CPU, RAM, indirizzo) resta «non letto», non zero.
- Topologia: `/topology?host=<id>` apre la mappa su quell'apparato.

### Corretto
- Scheda di un hypervisor: errore 500 nell'abbinamento quando il nodo andava cercato per nome (`getHostNotoPerNomeNodo` ripeteva `?1` e better-sqlite3 la rifiutava).

## 2026-12-16 — Collector di traffico: conteggi persi con poco traffico

### Corretto
- Collector 0.8.3: `plugin_buffer_size` da 262144 a 1024 in `pmacctd`, `nfacctd` e `sfacctd`. pmacct consegna i conteggi solo a buffer pieno: con poco traffico il collector non scriveva niente (0 righe su 500 sul banco) o le scriveva nella finestra dopo. A 60.000 pacchetti al secondo nessuna perdita. Riguarda il profilo leggero e i flussi NetFlow/sFlow; dove conta Zeek la copia non passa da qui. I collector già installati vanno aggiornati rilanciando `installa.sh`.

## 2026-12-16 — Agenti: chi non ha le parti di base

### Aggiunto
- Agenti: colonna «Active Directory» (richiesta di Riccardo), col riquadro «Fuori dal dominio», filtro e CSV. Si aggancia per nome e non per `host_id`, che resta sull'indirizzo di allora e dava a un PC l'account di un altro.
- Pagina «Agenti» (menu Apparati). Riccardo: «una pagina che indicasse client e server a prescindere dal sistema operativo», con utente, presenza di Wazuh, GLPI, Chocolatey, ESET e altri futuri, e l'ultima volta che il computer è stato visto. «Fermo» è distinto da «manca», e ciò che non si è potuto verificare resta «non si sa». Gli agenti che nessun computer di IPAM reclama stanno in un elenco a parte, per non dare falsi «manca». Un agente nuovo è una voce di `AGENTI` e una lettura in `lib/agenti/lettura.ts`.

### Aggiunto
- Un asset, una riga (`lib/hosts/asset-unico.ts`). Riccardo: «deve esserci un job di clean e di update delle macchine che si presentano con nuovo IP o nuovo MAC su altre reti». Ogni mezz'ora e nel giro notturno, ciò che è della macchina (asset, apparato, credenziali, nome scritto a mano, chi la usa, sessioni remote) passa alla riga dell'indirizzo di adesso e il vecchio indirizzo va in archivio. Prima una riga con qualcosa di legato restava per sempre. Solo se «Pulizia notturna degli host assenti» è accesa; server, NAS e router con più indirizzi insieme non si toccano; due schede asset automatiche della stessa macchina si uniscono, la copia intera resta nel registro.

### Corretto
- Sensore trunk: un indirizzo archiviato non si ricrea più dalla memoria di 30 giorni, ma solo se il trunk lo rivede dopo. La pulizia notturna archiviava ogni notte le stesse righe.
- Un computer che cambia indirizzo resta un oggetto solo. Riccardo: «ci sono pc… doppioni presentati perché hanno cambiato IP, un asset deve rimanere tale». Il motore dei gruppi parte dall'identità che gli agenti leggono dentro la macchina (nome, seriale, schede di rete: `lib/hosts/identita-computer.ts`) e non unisce mai due identità diverse. Lo stesso MAC unisce anche nella stessa rete e anche se «privato» (Mac e telefoni), se i nomi non si contraddicono. Prima un seriale rimasto scritto su un indirizzo riusato bastava a lasciare divise tutte le righe di quel computer.
- Agenti e Discovery: al posto di «mac» o «iPhone» il nome vero, se lo sa un agente o un'altra riga dello stesso computer. In Agenti «+N IP» e, per chi resta senza nome, seriale o MAC. L'inventario GLPI va sul computer col suo seriale.
- Active Directory: l'account è collegato al computer, non a un suo indirizzo. Riccardo: «il collegamento deve essere con l'oggetto, né con l'IP neppure col MAC address, che potrebbe cambiare al cambiare del tipo di rete: Wi-Fi, cablata, docking, VPN». Decide solo il nome; l'account sta su tutte le righe del computer (tabella `ad_computer_host`) e Discovery, rete, scheda, riconoscimento, account fermi e inventario per Vulcan lo leggono da lì. Prima un account cancellato restava sull'indirizzo di allora e dava a un altro PC il suo sistema operativo. Un nome scritto da AD non si conferma da sé, e AD non riscrive più il nome dell'host. I collegamenti si rifanno a ogni lettura di AD e a ogni scansione. Regole in `lib/ad/collegamenti.ts`. Nessuna riga di AD si cancella.
- Wazuh ed ESET: l'agente è agganciato al computer, non all'indirizzo (Riccardo: «Sì, anche quelli»). Wazuh guardava prima l'IP, ESET prima il MAC, e un PC ereditava l'agente di chi aveva avuto quell'indirizzo o quel dock. Ora nome, poi seriale; la scheda di rete solo fra macchine virtuali, per i server che in IPAM portano il nome del servizio. Di più registrazioni dello stesso computer resta quella viva. Dove l'agente si sgancia si toglie anche il sistema, il seriale e il modello che aveva scritto lui. L'aggancio ESET fatto a mano continua a vincere. Regola in `lib/agenti/aggancio.ts`.
- Vault: la ricifratura si fermava sulla tabella `ad_computer_host` della 0.9.1590, creata senza rowid. La tabella si rifà da sola all'avvio.
- Wazuh ed ESET: con il domain controller irraggiungibile dopo un aggiornamento, gli agenti dei PC col nome scritto da AD si sganciavano. Le righe degli account si riempiono da quelli già salvati, senza aspettare AD. Una macchina ESET ferma si ricontrolla se era agganciata, e si sgancia dal PC sbagliato.
- Lettura di AD: i collegamenti non si azzerano più mentre è in corso (e, se si interrompeva a metà, fino alla scansione dopo).
- Utente abituale dalla descrizione di AD: non si ripiega più sull'indirizzo scritto nella descrizione.
- Un account di AD senza nome DNS poteva finire sul primo host con un DNS qualsiasi.
- Discovery, scheda dell'apparato e pagina della rete: lo stesso sistema operativo di «Agenti», con «≈» dove è dedotto; il dato grezzo della scansione resta nel suggerimento del mouse in Discovery. `os_info` non si riscrive, perché la classificazione lo usa.
- Agenti: sistemi operativi coerenti. Riccardo: «i sistemi operativi spesso sono incoerenti». Si prendeva il campo della scansione, che resta vecchio quando l'indirizzo cambia macchina; ora vincono agenti e fonti accertate, il nome si scrive in un modo solo e ciò che è dedotto porta «≈». La risposta «Windows 7 / Server 2008 R2» non conta più come Windows: la dà Samba.
- Agenti: intestazioni ferme e ordinamento con un clic, anche nel CSV.
- Agenti: gli agenti Wazuh si agganciano e si mostrano col loro nome, non con la descrizione del sistema.
- Discovery mostrava l'icona di Chocolatey anche dove la verifica era fallita o aveva detto che non c'è: ora serve almeno una verifica riuscita.

## 2026-12-15 — Rapporto settimanale: terza versione, cause al posto degli elenchi

### Corretto
- Accessi falliti e modifiche agli account: il numero era il contatore accumulato da mesi (`occurrence_count`), spacciato per quello della settimana, circa venti volte il vero. Ora si contano per data nell'indice di Wazuh, solo per le macchine del cliente; se l'indice non risponde si scrive «non controllato», senza ripieghi.
- Antivirus fermo: i PC muti da oltre 60 giorni (dismessi) e le voci doppie di un PC reinstallato non si contano più come PC scoperti.
- Firma di malware sulla porta di un programma di assistenza remota (TeamViewer, AnyDesk): resta in tabella come probabile falso allarme e non dà l'allarme. Il nostro apparato di ascolto e i collegamenti SSH ripetuti verso poche macchine vanno negli esclusi, col numero.

### Cambiato
- Riccardo: i dati erano «impresentabili, liste inutili, senza schemi, senza indicazioni, senza considerazione». Tavola approvata il 15/12: giudizio, quattro indicatori col confronto, stato per area, cosa è cambiato, tre azioni con dove ed effetto atteso; nel PDF ogni area ha considerazione, grafico e tabella delle cause (quale programma aggiornare e dove, quale operazione pianificata ha la password sbagliata, quali amministratori sono fermi). Regole fisse, niente IA.
- PDF per il cliente di una pagina: per ogni area cosa abbiamo trovato e cosa facciamo, senza nomi né indirizzi.

## 2026-12-15 — Prove di dev di nuovo verdi prima del rilascio

### Corretto
- Le quattro rotte dell'invito della sonda (ADR 0047) sono dichiarate fra quelle senza sessione, col motivo: il censimento dei permessi era rosso dal 10/12.
- Esporta e importa: le vulnerabilità seguite a mano in Falle viaggiano col cliente; l'ultima verifica dei server no, si rifà con «Verifica adesso».
- Guida della pagina «Rapporto settimanale» nel manuale.
- Prova «tenant non migrato»: rossa solo quando girava con le altre, perché la cache dei database chiudeva il suo e alla riapertura lo migrava. Ora lo tiene aperto; il codice della scansione non cambia.

## 2026-12-15 — Rapporto settimanale: posta breve, due PDF, falsi positivi esclusi

### Cambiato
- Riccardo: la prima versione era «ingestibile, completamente non chiara» e conteneva falsi positivi già noti (la sonda NDR mostrata come origine di attacchi log4j). Ora la posta ha una frase di confronto con l'ultimo invio e al più 5 righe (peso, cosa, dove, da fare); il resto va nel PDF tecnico allegato. In allegato anche il PDF per il cliente: stato per area e «cosa stiamo facendo» senza indirizzi, account o firme. Tavola approvata il 15/12.
- Esclusi dal conteggio, e scritti nel PDF tecnico con quanti e perché: avvisi di rete delle sonde note, segnati falso positivo (anche la stessa firma dallo stesso indirizzo), chiusi o informativi (stessa regola della pagina Avvisi di rete); eventi Wazuh già presi in carico; i cambi della politica di audit (4719), che si ripetono a ogni applicazione dei criteri di gruppo.

## 2026-12-15 — Rapporto settimanale per posta

### Aggiunto
- Pagina «Rapporto settimanale» (menu Sicurezza) e posta del lunedì alle 7:00, spenta di serie (Opzioni › Rapporto settimanale). Riccardo: un rapporto da tutti i moduli che dia peso ai problemi e «deve aiutare e non generare ulteriori domande». Per questo ogni voce porta i nomi (macchine, account, indirizzi), cosa fare e il collegamento alla pagina, in ordine di peso (■ ▲ ●), col confronto con la settimana prima; ciò che non si è potuto controllare è scritto come tale («Non controllato»), mai taciuto. Peso deterministico, niente IA per ora: i dati dei clienti non escono e ogni frase nasce da un dato.
- Fonti: sistemi fuori supporto, Falle del momento, vulnerabilità sfruttate (ESET), critiche di Wazuh, accessi falliti e modifiche agli account (Wazuh), account fermi, password vecchie e amministratori (AD), agenti Wazuh ed ESET che non rispondono, aggiornamenti ESET falliti e incidenti, porte di gestione, Telnet/FTP, servizi nuovi, avvisi della sonda di traffico, esche.
- Destinatari propri del rapporto; se vuoti, quelli delle notifiche. Usa il server SMTP delle notifiche.

## 2026-12-14 — Falle: elenco delle nuove in ordine

### Corretto
- Prodotto scritto una volta sola, tipo di falla senza ripetere produttore e prodotto, frase fissa di CISA resa in una riga italiana, colonna «Come risolvere» che va a capo invece di spingere «Segui» fuori dallo schermo.

## 2026-12-14 — Falle: le nuove dicono il prodotto

### Cambiato
- Nell'elenco delle vulnerabilità nuove ogni riga dice produttore e prodotto colpiti e il nome dato da CISA, col numero CVE sotto in piccolo: col solo numero non si capiva se interessava.

## 2026-12-14 — Falle: tabella dei server leggibile

### Cambiato
- Nella tabella dei server esposti il perché, le tracce e come risolvere stanno in una riga sotto il server, a tutta larghezza, una voce per falla col nome in grassetto: prima erano colonne strette che allungavano la riga e tagliavano le tracce fuori dallo schermo.

## 2026-12-14 — Falle: le nostre scansioni VA non sono tracce di attacco

### Corretto
- I rilevamenti di Defender caduti dentro una nostra scansione VA autenticata (orari di `vuln_scan_runs`, 5 minuti di margine) non fanno più «traccia grave»: si contano a parte come «durante le nostre scansioni VA». Su un server del cliente i «VirTool:Win32/Impacket.D» erano i controlli Windows della scansione Edge, minuto per minuto.
- Le copie della configurazione di IIS (`inetpub\history`) e i file temporanei (`inetpub\temp`) non contano più come pagine nuove nei siti.

## 2026-12-14 — Falle: un accesso registrato ma mai provato si prova col pulsante

### Corretto
- «Verifica adesso» diceva «Nessun accesso» sui server con la credenziale Windows registrata ma mai provata (SRV-DC, SRV-PDM). Ora, solo quando lo preme un amministratore, prova quell'accesso una volta (un logon), ne scrive l'esito sul legame e, se entra, legge il server. I giri automatici continuano a non provare credenziali nuove. Se l'accesso viene rifiutato la riga lo dice.

## 2026-12-14 — Servizi: tutti, non solo dieci nomi

### Corretto
- La lettura Windows teneva solo i servizi in esecuzione il cui nome conteneva una di dieci parole (SQL Server, IIS, DNS…), fra i primi 100: su un server se ne vedevano tre o quattro. Ora si salvano tutti i servizi in esecuzione o ad avvio automatico (fino a 400), con lo stato; su Linux fino a 400 invece di 20. Nella pagina vecchia dell'apparato se ne mostrano 40, l'elenco intero sta nella scheda, «Servizi».

## 2026-12-14 — Windows: «Aggiorna» rilegge servizi, aggiornamenti e utenti

### Corretto
- Sui server Windows letti con l'acquisizione nuova, «Aggiorna» scriveva solo la data: servizi, aggiornamenti installati e utenti restavano vuoti (o fermi a mesi prima). Ora, come per i MikroTik, dopo l'acquisizione si rilegge anche la lettura completa via WinRM.

## 2026-12-14 — Falle: verifica mirata con ESET, Wazuh e apparati di rete

### Aggiunto
- La verifica usa prima gli agenti che il cliente ha già: una CVE della falla elencata da ESET o da Wazuh (stato non SOLVED) = colpito, «risolta» in Wazuh = corretto. Vale anche per i server senza accesso Windows o SSH. La lettura diretta, dove c'è, resta quella che decide.
- Sezione «Apparati di rete»: MikroTik giudicati per la falla SSH di settembre 2026 (corretti 7.24.2, 7.23.4, 6.49.21) e FortiManager, dalla versione già letta dall'IPAM. Nessuna connessione in più.
- «Vulnerabilità trovate» e «Nella tua rete» contano anche Wazuh, ogni CVE una volta sola fra le fonti.

## 2026-12-14 — Falle: le falle già seguite si riconoscono, le macchine per nome

### Corretto
- «Nuove dell'ultimo periodo» proponeva «Segui» anche per NemesIIS e le altre falle già seguite, e come rimedio dava solo il testo generico di CISA: ora dice «Già seguita», dà il rimedio concreto della falla e rimanda all'esito per ogni server.
- «Nella tua rete» diceva solo quante macchine: ora le nomina, collegate alla scheda.

## 2026-12-14 — Falle: regole di tutte le falle seguite, lettura anche dei Linux

### Aggiunto
- La verifica giudica anche IIS percorso equivalente (KB fuori ciclo del 10/12 per versione di Windows), IIS2Bleed (KB dell'8/12; 2016 non colpito), Exchange OWA (nessuna correzione: mitigazione), PHP2Shell (8.2.35/8.3.36/8.4.27/8.5.12; 7.4-8.1 dipende dalla distribuzione), Java4Shell (17.0.21.1/21.0.13.1/25.0.5.1/27.0.1.1; 8 e 11 non colpiti) e FortiManager (colpiti 8.0.1-8.0.2 e 7.6.8, dalla versione già letta). Le tabelle vengono dagli avvisi ufficiali; fuori tabella l'esito è «non si sa».
- I server Linux con un accesso SSH già provato si leggono per PHP e Java. In riga l'esito peggiore, sotto una riga per falla con il suo rimedio.

## 2026-12-14 — Falle: verifica reale dei server e tracce di compromissione

### Aggiunto
- Pagina Falle, «Verifica adesso» per ogni server: una lettura in sola lettura via WinRM con l'accesso già provato (nessuna credenziale nuova, nessuna prova di porta). Dice se il server è davvero colpito da NemesIIS confrontando ogni copia di `System.Web.dll` con il build corretto che Microsoft elenca per quella versione di Windows (KB giusto nel rimedio; 2012 senza correzione; build sconosciuto = «non si sa», mai un KB inventato), e cerca tracce: pagine nuove nei siti negli ultimi 14 giorni, comandi avviati da IIS, rilevamenti di Defender, richieste con caratteri codificati nei log di IIS. Esito, tracce e rimedio restano in `falle_verifiche` con la data.
- Riquadro «Rischio oggi» in cima: server colpiti, con tracce, verificati.

## 2026-12-14 — Falle: nuove vulnerabilità dell'ultimo periodo e «Segui»

### Aggiunto
- Pagina Falle, sezione «Nuove dell'ultimo periodo»: le voci entrate negli ultimi 30 giorni nel KEV di CISA (vulnerabilità sfruttate), con EPSS, exploit pubblici di Exploit-DB, quante macchine di questa rete le hanno (ESET, CVE dedotte, scanner) e l'azione richiesta da CISA. «Segui» le aggiunge alle vulnerabilità seguite (tabella `falle_seguite`).
- Archivio exploit: del KEV si tengono anche produttore, prodotto, nome, descrizione, azione richiesta e scadenza.

## 2026-12-14 — MikroTik: «Aggiorna» rilegge anche risorse e firmware RouterBOARD

### Corretto
- Su un MikroTik «Aggiorna» col collector scriveva il firmware nuovo ma non la lettura da cui la Panoramica prende CPU, memoria e firmware RouterBOARD: dopo un aggiornamento di RouterOS la scheda mostrava ancora la versione di prima. Ora, finito il collector, rilegge anche quella.

## 2026-12-14 — Account fermi di Active Directory

### Aggiunto
- Pagina **Dominio › Account fermi** (`/account-fermi`): utenti e computer di AD che non entrano da più di 60 giorni (soglia 30/90/180), divisi in Utenti e Computer, mai entrati compresi, per proporre la pulizia all'IT del cliente. Segnala i computer fermi in AD che rispondono ancora in rete, con l'indirizzo a cui rispondono. Esporta CSV. Solo lettura: la pulizia si fa in AD.

## 2026-12-14 — Falle del momento: sistema vero, vulnerabilità trovate, acceso o spento

### Corretto
- Il sistema di un server viene dalla lettura dall'interno quando è sicura (≥ 80), non dall'impronta da fuori: un Debian compariva come Windows 2012 «senza patch».
- La colonna «Visto» diceva quando si era visto il servizio, non se la macchina è accesa: ora «Acceso» dall'ultima risposta dell'host, «spento?» oltre un giorno.

### Aggiunto
- Colonna «Vulnerabilità trovate» (ESET abbinato all'host e scanner): sfruttate (KEV o exploit), critiche (CVSS ≥ 9), totale e massimo; i server con vulnerabilità sfruttate salgono in cima.

## 2026-12-13 — Le esche ripartono da sole dopo un riavvio

### Corretto
- `da-ipam-accessi.sh avvio` ricarica anche la tabella delle esche (`inet daipam_esche`), che nftables perde a ogni riavvio: su un'appliance riavviata il servizio delle esche girava ma nessuna porta finta ci arrivava.

## 2026-12-13 — Esche della sonda: correzioni dalla prima installazione (DA-COLLECTOR-PX01)

### Corretto
- `esche-rete.sh` accende la scheda in trunk prima delle VLAN: con la scheda nuova ancora spenta la prima applicazione falliva («Network is down»; la sonda è tornata da sola a prima).
- Gli indirizzi esca mettono la rotta della loro rete con metrica 1000: quando la VLAN esca è anche quella di gestione, la gestione resta sulla scheda principale.

## 2026-12-13 — Esche delle sonde scelte da IPAM

### Aggiunto
- Protezione › Esche, riquadro «Dove stanno le esche» (tavola approvata il 13/12): l'appliance e ogni sonda con indirizzi esca, esche accese, stato e contatti delle 24 ore. Un clic su una sonda apre indirizzi (uno per riga, «VLAN indirizzo/maschera») ed esche; «Applica» li manda alla sonda (`PUT /v1/esche/scelte`, gettone di scrittura), che li applica da root (`collector-esche-applica.path`) e torna a prima se un riavvio fallisce. Ogni invio resta nel registro della protezione.
- Honeypot › Chi ha provato a entrare: colonna «Dove» (questa appliance, o sonda e indirizzo esca).

## 2026-12-13 — Sonda esche, separata da DA-IPAM

### Aggiunto
- Ruolo «esche» della sonda di traffico (`collector-traffico/esche/`): `installa-esche.sh <scheda in trunk>` mette il servizio delle esche (lo stesso dell'appliance, copia controllata da una prova) e, da `/etc/collector-esche.conf`, un indirizzo esca per VLAN (802.1q), senza gateway né rotte, con le porte vere (22, 80, 445, 3389…) portate alle esche solo su quegli indirizzi. Perché: Riccardo vuole le esche su macchine a sé, distribuibili su più VLAN, non legate all'appliance (13/12).
- Il collector porta gli eventi delle esche in archivio e li dà con `GET /v1/esche` (cursore); IPAM li legge nel giro del traffico e li scrive nel registro dei tentativi con `dove` = sonda e indirizzo esca toccato. Il servizio delle esche registra anche l'indirizzo toccato (`locale`).

## 2026-12-13 — Pagina «Falle del momento»

### Aggiunto
- Sicurezza › Falle del momento (`/falle`): i server esposti alle vulnerabilità sfruttate in queste settimane, dai servizi già visti dalle sonde e dal sistema operativo degli host. Server IIS (NemesIIS, IIS2Bleed, OWA), PHP (PHP2Shell), Tomcat (Java4Shell), FortiManager, e tutti i Windows 2012 e 2012 R2 (■ senza patch). Gli altri restano ▲ da verificare: da fuori le patch non si vedono. Perché: Riccardo vuole controlli mirati sulle falle del momento, non solo le esche (tavola del 13/12).

## 2026-12-13 — Esche mirate sulle vulnerabilità recenti (NemesIIS, PHP2Shell, Java4Shell)

### Aggiunto
- Quattro esche nuove in Protezione › Esche, fatte sempre dal servizio di DA-IPAM: «Sito IIS con ASP.NET» (8088), «Sito PHP» (8888), «Sito Java (Tomcat)» (8180), «FortiManager» (541). I siti finti rispondono come IIS 10, Apache con PHP e Tomcat, e riconoscono la forma delle richieste d'attacco uscite fra ottobre e dicembre: NemesIIS (CVE-2026-142748, percorso di 200 caratteri o più), IIS2Bleed (CVE-2026-145705, HTTP/2), percorso equivalente IIS (CVE-2026-105519), OWA di Exchange (CVE-2026-145693), PHP2Shell (CVE-2026-109618/109619, corpo enorme), Java4Shell (CVE-2026-114938, Base64 lunghissimo). Il tentativo compare in «Chi ha provato a entrare» con la vulnerabilità cercata. Perché: Riccardo vuole sapere chi in rete cerca proprio queste falle, sfruttate in massa da dicembre. Il servizio non esegue né imita niente: guarda solo la forma.

## 2026-12-12 — Collector: regole e script sugli attacchi con agenti IA (ThreatDefence)

### Aggiunto

- Settima fonte di regole di Suricata, `threatdefence/agentic` (Agentic Attack Detections, MIT): riconosce gli strumenti di attacco guidati da agenti IA, che le fonti di prima non coprono. Non sta nell'indice di OISF, quindi l'applicatore la aggiunge con `suricata-update add-source` (indirizzo fisso nel codice) e la toglie con `remove-source`; è spenta di serie e si accende dalla pagina «Regole» come le altre.
- Profilo avanzato: gli script Zeek di comportamento dello stesso progetto, copiati in `collector-traffico/zeek/agentic/` con licenza e provenienza, caricati da `sonda.zeek`. I loro avvisi diventano il controllo «Attacco con agenti IA» (gravità media finché non sono tarati); di `msg` e `sub` non resta niente su disco, perché possono portare l'indirizzo chiesto con la query. Le reti dei server vengono da `SERVER_NETS` in `collector.env` (vuoto = i controlli sui server restano spenti), scritte all'avvio di Zeek in un file di root da `collector/zeek_reti.py`: la costante degli script non si cambia con `getenv` come `SONDE_NOTE`.

## 2026-12-10 — Un solo aggiornamento per volta, anche lanciato a mano

### Corretto

- `scripts/update.sh` prende lo stesso lucchetto di `auto-update.sh` (che glielo passa già preso). Il 10/12 sull'hub un `update.sh` lanciato fuori dal servizio è partito tre secondi dopo «Aggiorna ora», ha messo da parte come «modifiche locali» il checkout a metà del primo e il suo pull è fallito: il dialogo diceva «Aggiornamento non riuscito» mentre l'altro giro installava.

## 2026-12-10 — La verifica della migrazione accetta le voci svuotate

### Corretto

- `scripts/da-vault-migra-verso-dalink.ts --verifica` dava «valori diversi» ed usciva con errore per ogni voce con le colonne cifrate svuotate il 09/12, perché confrontava il kdbx con colonne vuote apposta: non serviva più come controllo. Ora una voce svuotata si controlla in DA-Link sui campi che il suo tipo richiede, e la verifica dice quale manca.

## 2026-12-10 — Esche: OpenCanary si installa da solo

- Scegliendo «Fai rispondere OpenCanary» e premendo «Applica» su una macchina dove OpenCanary non c'è, DA-IPAM lo installa da sé (versione fissata, in `/opt/opencanary`) invece di rifiutarsi e chiedere un tecnico. Riccardo, 10/12: «fa in modo che venga installato automaticamente dentro di IPAM». Riccardo, stesso giorno: «installalo su tutte le installazioni». Lo mettono anche l'installatore e il primo aggiornamento che non lo trova, senza accendere nessuna esca; dove PyPI non si raggiunge l'aggiornamento prosegue con un avviso e si riprova al giro dopo. Se l'installazione non riesce le esche restano com'erano e il messaggio dice perché.

## 2026-12-10 — Una sonda di traffico si aggiunge con un comando solo

- **Aggiunto**: in **Traffico › Fonti e controlli**, **Aggiungi una sonda** genera un comando da incollare su un nodo Proxmox (crea la VM e mette la copia del traffico) o su una Debian già pronta. La sonda si installa e si registra da sola; la pagina mostra l'avanzamento in cinque passi. Perché: prima si ricopiavano a mano indirizzo, due gettoni e l'impronta del certificato (Riccardo, 10/12: «sta roba perversa»). Il codice nel comando vale un'ora e si usa una volta. «Registra a mano» resta, in fondo. Decisione e rischi: ADR 0047.

## 2026-12-10 — La scheda di uno switch con molti MAC non ferma più il server

- **Corretto**: aprendo la scheda di uno switch di centro (migliaia di MAC visti sulle porte) la lettura «MAC per porta» cercava l'ultimo giro di ogni fonte da capo per ogni riga e confrontava i MAC senza indici: su un'installazione con 170.000 righe costava 25-30 secondi, durante i quali tutto il programma restava fermo per chiunque. Ora l'ultimo giro si calcola una volta e nome e indirizzo si legano in memoria: 17 millisecondi sullo stesso database. Un MAC presente su due host non raddoppia più la riga.

## 2026-12-10 — Il conto dei cambiamenti non ferma più ogni pagina

- **Corretto**: il numero accanto ad «Apparati» nel menù si ricalcolava a ogni apertura di pagina rileggendo tutte le fonti dei cambiamenti. Su un'installazione con un database da 500 MB costava più di 2 secondi, durante i quali il server non rispondeva alle altre richieste della pagina (elenco degli apparati, mappa, moduli: tutte ferme per lo stesso tempo). Ora il conto vale un minuto per cliente e si azzera quando si preme «Visto».

## 2026-12-10 — SIEM: Palo Alto diviso in famiglie, testo vero degli eventi, dettaglio al clic

- Sul primo cliente con Palo Alto tutti gli eventi dicevano «Palo Alto SYSTEM: critical event.» e finivano in «Altri firewall»: la descrizione della regola di serie non dice cosa è successo. Ora Palo Alto ha le sue famiglie (minacce, accessi amministratori, configurazione, VPN, sistema, traffico), come Stormshield, e sotto la descrizione c'è il testo del firewall.
- Sul cliente tutti quei «critical event.» erano tunnel SD-WAN delle sedi che cadono e tornano su in pochi secondi. Ora si leggono «Tunnel SD-WAN giù · sede» e hanno una famiglia loro. Un pannello mette in coppia ogni caduta col suo ritorno, ne dà la durata e mette in cima il tunnel rimasto giù, l'unico che va guardato.
- Un clic su una riga di qualunque area apre il testo ricevuto da Wazuh e tutti i campi del decoder: prima non c'era modo di vederli dalla pagina.

## 2026-12-10 — SIEM: agenti e CVE si ricalcolano dopo la sincronizzazione; gli errori hanno un nome

- Dopo la prima sincronizzazione di un cliente appena collegato, la pagina SIEM mostrava «0 agenti, 0 CVE»: aveva in memoria per due minuti il conto fatto prima, e alla prima apertura dava ancora quello. Ora la sincronizzazione toglie dalla memoria quei due conti.
- «Sincronizza ora» diceva «4 errori» senza dire quali, e gli errori non finivano nemmeno nel giornale. Ora la scheda Wazuh li elenca e il giornale li registra.

## 2026-12-10 — Collector 0.8.2: il tetto dei file di flussi si regola per sonda

- Un router di core che manda 180.000 record ogni cinque minuti fa file da 70 MB, sopra il tetto di 56: venivano scartati tutti. Il tetto ora si alza per quella sonda con `FILE_MASSIMO_MB`, insieme al tetto di memoria del servizio.

## 2026-12-10 — Traffico: il gettone delle regole si mette dalla pagina

- Chi registrava una sonda dalla pagina non poteva darle il gettone di scrittura, e quindi non poteva mandarle le regole di Suricata da IPAM (lo si faceva solo con uno script). Ora c'è il campo nel modulo e, per le sonde già registrate, la colonna «Regole da IPAM».

## 2026-12-10 — Collector 0.8.1: i flussi degli apparati non si scartano più

- Sulla sonda che riceve i flussi di tre apparati ogni file da 5 minuti pesava 25-42 MB e superava il tetto di 24 MB: in sei ore ne erano stati scartati 72 su 72, e in IPAM gli apparati risultavano muti. Il tetto c'era perché leggere il file intero costava troppa memoria: ora si legge una riga alla volta (metà memoria) e il tetto è 56 MB.

## 2026-12-10 — Traffico: da dove arrivano i dati

- **Pannello «Da dove arrivano i dati»** nella scheda «Fonti e controlli» (prima «Collector e controlli») e riquadro di testata con lo stesso nome (Riccardo, 10/12: «capire da dove arrivano i dati, sonde, ipfix/netflow»). Con sei sonde e gli apparati che mandano flussi non si capiva chi portava cosa: ora ogni fonte ha il suo volume, la quota sul totale e l'ultimo dato, e un pulsante apre il traffico raccolto da lei.

## 2026-12-10 — Avvisi di rete: riquadri e periodi a ore

- **Avvisi di rete: periodi a ore e riquadri che filtrano** (Riccardo, 10/12: «gestire i kpi per vedere le tipologie, le origini principali, i filtri»). Con sei sonde l'elenco da solo non dice dove guardare: ora si vede quale tipo di avviso pesa, chi lo genera e quale sonda l'ha visto, e ogni riga è un filtro. Tabella nuova `traffico_avvisi_sonde`.

## 2026-12-10 — PDF delle CVE di Aggiornamenti: solo critiche e alte se sono troppe


- Senza filtri le CVE erano 13.840 e il PDF (tetto 5.000 righe) non usciva. Ora, sopra il tetto, il PDF tiene critiche e alte e lo dichiara fra i filtri; il CSV resta completo. `EsportaElenco` ha `righePdf` e `notaPdf` per questo.

## 2026-12-09 — Credenziali di scansione: una copia sola, nel kdbx

### Cambiato
- Le voci dell'archivio con riferimento a DA-Link si leggono **solo** dal kdbx anche dove prima si guardavano le colonne cifrate: le credenziali Windows della discovery e della prova (`trova.ts`), l'utente del controller UniFi per gli script di misura, l'utente nel modulo di modifica, gli account propri esclusi dagli avvisi, il «ha utente / ha password» della pagina Credenziali. Perché: le colonne delle voci con riferimento si svuotano (fonte unica `domarc.kdbx`, Riccardo 09/12), e un segreto cambiato nel kdbx non arrivava a quei punti.
- Modifica di una voce con riferimento: se si cambia un segreto il riferimento cade come prima, ma gli altri segreti (es. l'utente quando si cambia solo la password) si copiano dal kdbx nelle colonne. Senza, la voce sarebbe rimasta con la password e senza utente. DA-Link che non risponde = modifica rifiutata col motivo.

## 2026-12-09 — Honeypot: soglie dalla pagina, blocco automatico, password provate, nove esche in più

### Aggiunto
- **Soglie regolabili dalla pagina** «Chi ha provato a entrare»: per ogni strada da quanti tentativi parte l'avviso, la finestra in minuti, l'accensione degli avvisi. Riccardo, 09/12: «la pagina deve prevedere di abilitare le soglie che in questo momento non sono visibili». Prima erano costanti nel codice e una riga di testo in fondo.
- **Blocco automatico** (spento di serie): chi supera la soglia di blocco finisce da solo fra i bloccati e ci resta finché una persona non lo sblocca, anche dopo un riavvio (oppure 24 ore o 7 giorni). Riccardo, 09/12: «quell'indirizzo IP viene automaticamente bannato … solo manualmente potrò mettere quel device in una whitelist». Sostituisce la regola del 25/11 «il blocco lo decide una persona». Non si bloccano mai da soli la macchina e i suoi container, NetBird, il gateway, i «sempre ammessi», i fidati e gli indirizzi da cui qualcuno è entrato in DA-IPAM negli ultimi 30 giorni.
- **Fidati scritti a mano**: un campo per aggiungere un indirizzo o una rete ai «mai bloccati»; i due elenchi (Bloccati, Fidati) ora si vedono sempre.
- **Credenziali provate sulle esche** (spento di serie): nome, password e programma usato da chi prova a entrare in un'esca di OpenCanary. Riccardo, 09/12: «per vedere chi prova a entrare e con che sistema, utente e password». La password sta cifrata con la chiave dell'installazione, la vede solo un amministratore con «Mostra le password» (l'apertura va nel registro della protezione) e si cancella dopo 30 giorni, regolabili. ADR 0046, che supera il punto 7 dell'ADR 0041 per le sole esche.
- **Nove esche in più**, solo con OpenCanary: Git, Proxy web, SQL Server, Redis, VNC, MongoDB e, su UDP, NTP, SIP, TFTP. Ognuna si accende dalla scheda Esche, che ora dice chi risponde e cosa registra.

### Corretto
- Un indirizzo con 28.959 contatti alle esche in un giorno risultava «sotto soglia» due giorni dopo: lo stato guardava solo gli ultimi dieci minuti. Ora c'è la colonna «Il più in N min» e lo stato «▲ ha superato la soglia».
- Il conto dei tentativi in pagina si fermava a 20.000 righe (19.833 mostrati invece di 28.959).
- Prova dal vivo sull'hub: l'esca SQL Server non partiva (versione non accettata da OpenCanary, ora 2014) e l'esca SNMP è stata tolta: il modulo vuole Scapy, che dentro il servizio blindato (solo socket di rete e locali) non si carica e fa cadere tutte le esche. Per averla bisognerebbe allentare la blindatura di tutto OpenCanary: non lo vale.

## 2026-12-09 — «Esporta» anche su Aggiornamenti, Endpoint e Mail Security, SIEM, Scansioni, Inventario

### Aggiunto
- Il pulsante «Esporta» (PDF e CSV, solo amministratori) sugli elenchi che non l'avevano: Aggiornamenti (computer, CVE, programmi, operazioni fatte), CVE potenziali, Endpoint Security, Mail Security, SIEM (agenti, vulnerabilità, eventi di ogni area), storico delle Scansioni. Riccardo, 09/12: «sì, falle tutte».

### Cambiato
- Un solo «Esporta» per pagina (Riccardo, 09/12): nel dettaglio di una rete ha la voce «Tutti gli host, tutte le colonne»; in Inventario raccoglie i tracciati ITAM, NIS2 e l'audit, che prima avevano due pulsanti loro; nei messaggi fermati dell'ESVA prende il posto di «Scarica in CSV».

## 2026-12-09 — Vault chiuso non vuol dire valore corrotto

- Col vault locale solo bloccato il registro scriveva «Decifrazione fallita per ciphertext corrotto», mandando a cercare un guasto inesistente: ora scrive «vault bloccato» e dice dove sbloccarlo. La cifratura non cambia.
- La skill `deploy-prod` descriveva ancora `da-invent` e un deploy a mano con `git reset --hard`: riscritta sul timer `da-ipam-update` (un push su `dev` è il deploy) e su `rilascia-main.sh` per `main`.
- `ACCESSI.md` nel `.gitignore`: il repo è pubblico e il file tiene i puntatori `kdbx:`.

## 2026-12-09 — L'hub non si riavvia più a ogni pubblicazione

- Un'installazione può darsi un intervallo minimo fra due aggiornamenti automatici (`DA_INVENT_INTERVALLO_MIN_S` in `.env.local`, spento di serie). Sull'hub che segue `dev` con molte pubblicazioni il servizio si riavviava più volte in un'ora, e ogni riavvio rimette le pagine a freddo. «Aggiorna ora» non aspetta. Le appliance che seguono `main` non cambiano.

## 2026-12-08 — Esche: OpenCanary come motore, scelto dalla pagina

### Aggiunto
- Nella scheda Esche il pulsante «Fai rispondere OpenCanary»: FTP, Telnet, SSH, MySQL, RDP e la pagina di login finta le fa OpenCanary, che ha servizi finti più credibili dei nostri; SMB resta al servizio di DA-IPAM, perché quello di OpenCanary ha bisogno di Samba. Riccardo, 08/12: «per evitare di sviluppare una soluzione separata». Spento di serie: il motore resta quello nostro finché non lo si sceglie.
- OpenCanary gira come servizio a sé senza privilegi (`deploy/da-ipam-opencanary.service`, utenza effimera, porte alte come le nostre esche); `scripts/esche/opencanary/installa-opencanary.sh` lo installa in un venv con versione fissata.
- Il suo unico registro è un gestore nostro (`scripts/esche/opencanary/daipam_opencanary.py`), che scrive nella forma delle nostre esche: «Chi ha provato a entrare», gli avvisi e i blocchi non cambiano. OpenCanary scrive in chiaro le password provate; il gestore ne tiene solo lunghezza e impronta e butta il resto prima di scrivere, quindi il file con le password non nasce (ADR 0041, punto 7).
## 2026-12-08 — «Aggiorna ora» riprova a scaricare

- **Corretto** — L'aggiornamento prova tre volte a scaricare da GitHub prima di dire «git fetch fallito». Perché: Riccardo, 08/12, «Aggiornamento non riuscito: impossibile scaricare da GitHub»; sull'hub 533 il download non c'entrava, un altro `git fetch` sulla stessa cartella teneva il blocco del ramo in quell'istante (15:03 e 15:13 UTC).

## 2026-12-08 — Rapporto VA: si apre in meno di un secondo

### Corretto
- Lo stato di tutte le reti si chiede alla sonda in una chiamata sola (`/networks/stato`, sonda dalla 0.8.314): ogni chiamata paga il controllo del gettone, 0,19 s, e 15 reti una per una erano 1,8 s. Con una sonda più vecchia si legge rete per rete come prima.
- Lo stato di Edge letto dal vivo durava 5-6 secondi: per ogni rete la sonda chiedeva a Greenbone i nomi delle credenziali (0,65 s l'una, 15 reti), che la pagina non mostra. DA-IPAM ora chiede lo stato con `credenziali=0`; il guadagno arriva quando la sonda ha la versione che conosce il parametro (DA-Vul-can, ramo `lookup-veloce`), una sonda vecchia risponde come prima. Profili e reti si leggono insieme.
- Il rapporto VA ci metteva 6-7 secondi ad aprirsi sull'hub 533: l'elenco delle scansioni per il filtro «Scansione» rileggeva tutti i rilievi per ogni giro e intanto teneva ferme le altre letture della pagina. Aggiunto l'indice dei rilievi per scansione (`idx_vuln_findings_run`): su una copia dei dati dell'hub la lettura passa da 870 ms a 15 ms.

## 2026-12-08 — «Esporta» sugli elenchi: report in PDF e in CSV

Riccardo: «per tutte le pagine che hanno delle liste, la possibilità di creare un report specifico esportabile in PDF o anche in CSV». Un pulsante «Esporta» nell'intestazione dell'elenco scarica quello che si vede, con i filtri e l'ordinamento attivi: tutte le righe, non solo la pagina. Il PDF porta il nome del cliente, il titolo, data e ora, i filtri e il numero di righe; il CSV si apre in Excel. Le colonne sono scelte una per una, così password e community non escono; lo scarica solo un amministratore, come le altre esportazioni. Per il PDF è entrata la libreria pdfkit: nel progetto non ce n'era una.

## 2026-12-08 — Dopo un riavvio i conti partono subito

- La Dashboard riceveva i dati dopo 3 secondi a ogni apertura: il riquadro dei cambi di stato rileggeva un giorno intero di controlli e teneva fermo il processo per 2,4 secondi. Ora la lettura si tiene un minuto e si prepara in anticipo.
- Il preriscaldamento parte 2 secondi dopo l'avvio e non più dopo 20: l'hub si riavvia a ogni rilascio su dev e in quei 20 secondi chi apriva una pagina pagava lui i conti (2-6 s). Ora riempie anche i due conti della pagina SIEM (agenti e riepilogo delle vulnerabilità) e il conto dell'archivio delle CVE.
- Gli elenchi di Subnet, Apparati e Traffico si tengono in memoria un minuto (Riccardo: «Sì, un minuto»): leggevano il database a ogni apertura. Non si servono mai più vecchi di così, e una richiesta che scrive li butta subito, così chi modifica qualcosa rivede l'elenco vero.

## 2026-12-07 — Monitoraggio: «Apri in Grafana»

Riccardo, 07/12 (in DA-Zabbix): IPAM tiene il suo Cruscotto e porta alla dashboard Grafana del cliente con un link,
senza pannelli incorporati. La pagina del monitoraggio del cliente e il pannello Zabbix mostrano «Apri in Grafana ↗»
quando il centro dà l'indirizzo (`grafana` in `/api/lettura/v1/cliente`); l'uid della dashboard lo decide DA-Zabbix,
qui non si ricopia. Solo indirizzi https: un valore storto non diventa un link.

## 2026-12-07 — Zabbix: l'agente si aggiorna via SSH sui Linux

Riccardo: «fai l'aggiornamento via SSH per i Linux». La finestra «Aggiorna l'agente» (e «Prepara l'agente») lancia lo script del centro anche sui Linux con una credenziale SSH legata, non solo sulle Windows via WinRM: pulsante «Aggiorna via WinRM e SSH». La password non va mai sulla riga di comando: arriva nello stdin a `sudo -S -k` (o si scarta se l'utenza è root) e il resto dello stdin è lo script. Esito dai segni `AGENTE-ATTIVO`/`AGENTE-NON-PARTITO` e dal codice d'uscita; `execConTempo` accetta uno stdin.

## 2026-12-08 — Apparati e asset insieme, Assegnazione, capitolo NIS2

Riccardo: «tra apparati e asset c'è una grandissima sovrapposizione… si potrebbe aggiungere automaticamente una voce all'altra se presente. Così andremo a ridurre anche le voci da manutenere»; «quello che adesso è l'inventario deve diventare un capitolo NIS2». Tavola `docs/proposte/2026-12-08-tavola-apparati-asset-nis2.html`, approvata.

### Aggiunto
- **Regola apparato → asset** (`lib/inventory/regola-asset.ts`): ogni apparato hardware fisico visto negli ultimi 30 giorni ha il suo asset; VM, telefoni e IoT no; gli asset senza apparato si collegano per MAC, poi IP, poi seriale, solo a riscontro unico, e dall'asset non nasce mai un host. Un asset cancellato a mano non si ricrea (`asset_escluso`, colonna nuova additiva su `hosts` e `network_devices`). Prova a vuoto e «Crea e collega» nel riquadro «Apparati senza asset» della pagina Asset; giro orario con la levetta «Asset dagli apparati» in Opzioni, **spenta di serie** perché va guardata la prova a vuoto di ogni cliente prima.
- **Scheda apparato**: pastiglia «persona» in testata (un clic la cambia, su host e asset insieme) e riquadro «Asset» con ubicazione, acquisto, fornitore, garanzia, supporto e centro di costo.
- **Apparati**: «Conferma le proposte» sulla selezione; solo le proposte chiare, le altre restano in Abbinamenti.

### Cambiato
- **Menu**: «Asset» nel gruppo Apparati; gruppo nuovo «Assegnazione» (Abbinamenti, Assegnatari, Ubicazioni); il gruppo «Inventario» diventa «NIS2» (Inventario NIS2, Servizi NIS2, Licenze). Asset e Inventario NIS2 sono la stessa pagina: la vista sta nell'indirizzo (`?vista=`).
- **Un valore solo** per seriale, ubicazione e persona fra apparato e asset (`lib/inventory/un-valore.ts`): prima i due posti potevano dire cose diverse, e la scelta a mano sull'host vinceva in silenzio sull'assegnatario dell'asset.
- **Assegnatari** mostra anche gli utenti attivi di Active Directory non ancora importati: si importano al primo abbinamento.

## 2026-12-07 — Pagine lente: la chiave di cifratura si deriva una volta, Dashboard tutta in memoria

### Cambiato
- **Decifratura**: la chiave derivata da `ENCRYPTION_KEY` (scrypt, 22 ms) si calcola una volta per processo e non più a ogni decifratura. Il profilo del processore sull'hub 533 la dava al 22% del tempo occupato: ogni lettura della configurazione di un modulo (menu, Dashboard, API) decifrava una o più password e fermava tutto il server. Stesso risultato bit per bit; se la variabile cambia si ricalcola (prova `crypto-chiave-derivata.test.ts`).
- **Dashboard**: grafici, numeri dei riquadri dei moduli e log di sicurezza stanno in memoria breve come gli altri conti e li riempie il preriscaldamento; prima si rifacevano a ogni apertura (da 1 a 6 s, fino a 10 s dopo un riavvio). Il log di sicurezza si contava due volte per apertura.
- **Preriscaldamento**: rifà un conto solo se è scaduto, con mezzo secondo di pausa fra uno e l'altro. Prima li rifaceva tutti ogni 3 minuti e il server restava fermo 7-10 s per chiunque (misurato: blocchi alle 18:13, 18:16, 18:19). «Da sistemare» si tiene 15 minuti.
- **Elenco delle reti**: nuovo indice `idx_scan_history_network_ts` per l'ultima scansione di ogni rete (0,4-0,8 s a ogni lettura con 2,7 milioni di righe; lo usano Reti, Indirizzi e MAC, Scansioni, Dashboard). Al primo avvio la creazione dell'indice costa qualche secondo.
- **SIEM → Panoramica**: le due letture dell'indexer di Wazuh (1,9 s a ogni apertura) si tengono un minuto per cliente e periodo; un errore non si tiene.
- **Archivio CVE**: il conto di CVE e regole (1,6 s a processo fermo, chiesto ogni ora dal ricalcolo e dallo stato dei moduli) si rifà solo dopo una scrittura sull'archivio.
## 2026-12-08 — Abbinamenti e Assegnatari nel gruppo Apparati

### Cambiato
- Abbinamenti e Assegnatari passano da Inventario al gruppo Apparati, sotto Rete. Perché: Riccardo, 08/12, l'abbinamento di un apparato a una persona letta da Active Directory «fa parte dell'assegnazione degli oggetti, a prescindere che sia anche una parte in NIS2 e Inventario». Gli indirizzi non cambiano. In Apparati le due voci non sono grigie senza Edge o NIS2, come lo erano dentro Inventario.

## 2026-12-07 — Zabbix: «Aggiorna l'agente»

### Aggiunto
- In IPAM · Zabbix, fra le azioni sugli apparati e nella scheda di una macchina, c'è «Aggiorna l'agente». Vale per Windows e Linux già in Zabbix con un agente installato più vecchio del centro (segno ▲). Apre la finestra dell'agente pronta per l'aggiornamento: sulle Windows con credenziale WinRM aggiorna da qui («Aggiorna via WinRM»), per le altre dà il comando. Lo script è quello d'installazione, che aggiorna e tiene la configurazione. I componenti per i database si rimettono da soli se la macchina ha un modello di database dell'agente 2, altrimenti resterebbero della serie vecchia. Perché: Riccardo, 07/12, dopo il passaggio del centro a Zabbix 8.0: «deve esserci un pulsante per poter fare l'upgrade dell'agent», senza passare da Claude.

## 2026-12-07 — VA: righe apribili e vista per prodotto

### Cambiato
- Rapporto VA (Riccardo: «deve essere possibile vedere quali sono le macchine… senza cliccare e entrare in altri menu»): un clic sulla riga la apre. Sotto una vulnerabilità ci sono gli apparati che ce l'hanno; sotto un apparato ci sono prodotto, CVE e porte. Prima si vedeva solo un numero e bisognava andare in Findings.
- Negli avvisi di pacchetto di Greenbone («Ubuntu: Security Advisory (USN-…)») il prodotto è il pacchetto vero, letto dal testo del rilievo («Vulnerable package:»): prima finivano tutti sotto «Ubuntu» o «Debian». Nella vista per prodotto i pacchetti dello stesso programma stanno sotto un nome solo (`imagemagick` e le sue librerie): due avvisi con un pacchetto in comune sono lo stesso programma.
- Rapporto VA: la riga di stato diceva «Edge stato non letto» per i 5 secondi in cui lo stato si stava ancora leggendo (Edge risponde rete per rete). Ora dice «lettura in corso…», e la pagina mostra subito l'ultimo stato letto, tenuto dal server, poi quello fresco. «stato non letto» resta solo se la lettura fallisce.
- Vista nuova **Per prodotto** e colonna **Prodotto**: il programma si ricava dal nome del controllo di Edge (`lib/vuln/prodotto-da-nome.ts`), perché Edge non lo dice a parte.

## 2026-12-07 — Menu: «Network» diviso in aree

### Cambiato
- Il menu a sinistra ha tre aree, Rete, Sicurezza e Gestione. «Network» e «Network Services» diventano cinque gruppi: Indirizzi, Apparati, Collegamenti, Traffico, Dominio. Credenziali e Controller di rete stanno in un gruppo sotto Sistema, perché servono a tutti i moduli. Col SIEM acceso «Alert sicurezza» esce dal gruppo Sicurezza: è la stessa pagina di SIEM → Allarmi. Perché: Riccardo, 07/12, la rete era «una parte estremamente troppo ricca per essere collassata su un'unica voce». Gli indirizzi delle pagine non cambiano.

## 2026-12-07 — IP fidati letti da Wazuh (modulo ip-fidati di DA-Wazuh)

### Aggiunto
- A ogni sincronizzazione Wazuh, DA-IPAM legge dall'API di Wazuh gli IP fidati del modulo `ip-fidati` di DA-Wazuh (sonde VA, sistemi di controllo) e li unisce ai «nostri IP» che la pagina Alert e la dashboard tolgono dalle analisi. Perché: Riccardo, 07/12, una lista sola invece di due da allineare a mano. In Impostazioni › Alert sicurezza si vedono in sola lettura, con l'ora dell'ultima lettura. Serve la policy `daipam_rules_read`, che crea «Ripara» del collegamento DA-IPAM in DA-Wazuh (su DA-WAZUH fatto il 07/12); senza, la sincronizzazione lo dice fra gli errori e tiene l'ultima lista.

## 2026-12-07 — SIEM: «Active attack» fra gli allarmi di routine

### Cambiato
- «Active attack» (regola 100449 di DA-Wazuh, 5 allarmi IPS dello stesso IP in un minuto) non conta più fra i notevoli né fra gli allarmi critici delle anomalie; resta nell'area Firewall. A Domarc erano ~16.000 a testa in 7 giorni da due citofoni Fanvil (192.168.2.240 e .241) che chiedono l'ora in NTPv1, bloccata dallo Stormshield. Un attacco vero porta i suoi allarmi pri=1, che restano notevoli. Riccardo: «Sì, nell'IPAM».

## 2026-12-09 — SIEM: Stormshield col suo conto, aree vuote grigie nel menu

- **Aree del SIEM dal livello 10 di serie** (Riccardo: «non serve vedere il rumore»): «Tutti i livelli» resta un clic.
- **Allarmi, tabella leggibile** (Riccardo: «perché la pagina degli allarmi è fatta così male»): la colonna della regola aveva un tetto e nessun minimo e veniva stretta a ~150 px su cinque righe, mentre i dettagli restavano mezzi vuoti; ora ha almeno 340 px, agente e data non vanno a capo, i dettagli stanno su una riga l'uno e la coda prende più spazio rispetto alla colonna dei grafici.
- **Firewall: Stormshield per significato** (tavola `docs/proposte/2026-12-09-tavola-stormshield-tipi.html`, Riccardo: «Sì, scrivila»): sette famiglie decise dal messaggio del firewall, non dal livello di Wazuh (Da guardare, Accessi al firewall, Indirizzi falsi, Protocolli vecchi, Posta, Rumore degli apparati, Salute). Una tessera per famiglia e la tabella dei tipi con cosa vogliono dire, sorgenti ed esito. Un tipo nuovo va in «Da guardare». Notevoli del firewall = Da guardare + Accessi, a qualunque livello (a Domarc ~7.400 in 7 giorni invece di ~190.000). L'accesso SSH riuscito arriva come log di sistema, non di autenticazione: si riconosce dal messaggio.
- **Notevoli senza Stormshield** (Riccardo: «Sì, con il conto a parte»): la tessera della panoramica conta i notevoli degli altri sistemi e dice a parte quanti sono del firewall Stormshield, che da solo ne faceva quasi tutti. L'area Firewall tiene i suoi.
- **Aree senza dati grigie nel menu** (Riccardo: «Grigie col dato in memoria»): un'area senza eventi negli ultimi 30 giorni è grigia e porta la scritta «vuota», ma si apre. Il conto lo fa il preriscaldamento ogni 15 minuti; il menu legge solo la memoria, nessuna lettura dell'indexer quando si apre una pagina.

## 2026-12-07 — SIEM: la posta dell'ESVA, per dominio

- **SIEM, «null» non è un nome** (08/12): ESET scrive «null» come testo nel nome del dispositivo e la colonna Host lo mostrava; ora vale come campo vuoto (host «ESET»).
- **SIEM, anomalie LECS con IP e host** (08/12): le anomalie mettono l'indirizzo in `entity.id` e il nome in `entity_hostname`, non in `src_ip`: le colonne IP, Host e Oggetto restavano vuote. Ora si riempiono (un MAC va in Oggetto).

### Aggiunto
- Pagina di ogni area del SIEM: riquadri «Rilievi importanti» (gli ultimi 8 dal livello dell'area in su, «Vedi tutti» filtra) e «Andamento per tipo» (una riga per voce con andamento e totale, il clic filtra). Per NDR ed EDR la soglia è 7, così entrano reputazione, casi medi LECS ed ESET medi. Riccardo: «per ndr contano i rilievi importanti e anche l'andamento nel tempo dei vari tipi».
- Area **NDR ed EDR** nel SIEM (menu, panoramica, pagina): rilevamenti, casi, anomalie, reti OT e stato delle sonde LECS, eventi ESET, Suricata/Zeek. Riccardo: «sono dati importanti». Il gruppo `ids` resta fuori perché lo porta ogni allarme Stormshield.
- L'ESVA ora manda il syslog a DA-WAZUH e il modulo `esva` di DA-Wazuh porta in Wazuh spam, phishing, spam forte e messaggi rifiutati (gruppo `esva`, area Posta → Gateway antispam). L'ESVA filtra la posta di tutti i clienti: il SIEM mostra a ogni cliente solo gli eventi dei suoi domini ESVA (`esva_dominio`), dal campo `data.esva.dominio` o dalla riga dello spam (« to <dominio> is »). Senza domini non si vede nessun evento dell'ESVA. Riccardo: «Sì, per dominio».

### Corretto
- NDR ed EDR: la colonna Host mostra la sonda LECS (`LECS P1-0005`) o `ESET` invece di `da-wazuh`; IP e Oggetto si leggono dai campi di LECS (sorgente, destinazione:porta, host del caso) e di ESET (IP remoto, oggetto); il riquadro «Agenti con più eventi» li conta allo stesso modo.
- Riquadro «Agenti con più eventi»: gli eventi syslog arrivati al manager (agente 000) si contano per apparato (es. `esva.domarc.it`), non tutti sotto `da-wazuh`; il clic sul nome cerca anche per apparato.
- Nella colonna «Host» degli eventi SIEM i syslog ricevuti dal manager (agente 000) mostravano «da-wazuh»: ora mostrano l'apparato che li ha mandati (`predecoder.hostname`, per esempio `esva.domarc.it`). Vale anche per firewall e router via syslog. Riccardo, 07/12.

## 2026-12-07 — SIEM: fuori gli eventi dei nostri sistemi

Riccardo, 07/12: «andrebbero comunque evitati come visualizzazione i dati degli ip del sistema stesso, dell'edge in generale». Panoramica, anomalie e pagine delle aree non contano e non mostrano gli eventi che partono dagli indirizzi dell'appliance IPAM, dello Scanner-Edge e dai loro account di servizio (`collectSelfIdentity`, la stessa identità che Sicurezza usa per le sonde). Per i decoder che mettono l'IP solo nel testo (MikroTik) si cerca anche «from <ip> » nella descrizione. Clausole in `lib/siem/nostri.ts`.

## 2026-12-07 — SIEM: i notevoli della Rete senza i login di servizio

Riccardo, 06/12: «Sì, anche la Rete». Il decoder MikroTik dà livello 12 a ogni login e logout: a Domarc in 7 giorni 21.271 notevoli, quasi tutti l'utente `domarc` dei nostri strumenti. Non contano più fra i notevoli i logout e i login di `domarc`; il login di un altro utente resta notevole.

## 2026-12-06 — SIEM: i notevoli del firewall senza gli allarmi di routine

Riccardo, 06/12: «sistema anche la soglia dei notevoli del firewall». A Domarc in 7 giorni erano notevoli 193.627 eventi su 562.801 del firewall: la regola 100441 di DA-Wazuh dà livello 12 a ogni allarme Stormshield «pri=1». In testa c'erano falsificazione d'indirizzo IP (42.192), DNS non corrispondente (26.131), versione SSL (25.557) e protocolli ALPN (13.521). Questi esiti (`ALLARMI_DI_ROUTINE` in `lib/siem/aree.ts`) non contano più fra i notevoli né fra gli allarmi critici delle anomalie, ma restano fra gli eventi. «Active attack» resta notevole.

## 2026-12-07 — DatIA Mon: l'agente Zabbix si installa via WinRM

- **Aggiunto** — In «Prepara l'agente», «Installa via WinRM» lancia sulle Windows lo stesso script del comando da incollare, con la credenziale WinRM legata alla macchina (la stessa del modulo patch), una macchina dopo l'altra, con l'esito per ognuna. Il bridge WinRM non dà il codice di uscita: lo script stampa il suo esito, e senza esito la riga dice «non so». Nel journal chi, dove ed esito; mai credenziali. Perché: Riccardo, 07/12, «avendo già accesso tramite WinRM alla macchina non si potrebbe gestire senza dover accedere alla macchina Windows»; cambia la decisione del 13/11 «installazione sempre manuale».

## 2026-12-06 — DatIA Mon: credenziali dei modelli e componenti per i database

- **Aggiunto** — In «Aggiungi un modello» e in «Proponi i modelli», un modello che chiede credenziali (SQL Server, MySQL, PostgreSQL, MongoDB, Redis, Proxmox, VMware, Hikvision) mostra i suoi campi; le password restano nascoste. Passano al centro DA-Zabbix con la scrittura: DA-IPAM non le salva né le registra, Zabbix le tiene come macro segrete dell'host. In «Prepara l'agente» la casella «Con i componenti per i database» aggiunge al comando i plugin dell'agente 2. Perché: Riccardo, 06/12, «prevedere in UI l'inserimento delle credenziali dei moduli che lo richiedono», anche per MySQL e PostgreSQL.

## 2026-12-06 — DATIA MONITORING: prendere in carico, commentare e chiudere i problemi

- **Aggiunto** — Nei «Problemi aperti» della pagina del monitoraggio l'amministratore ha «Prendi in carico», «Commenta» e «Chiudi». L'azione va in Zabbix attraverso il centro DA-Zabbix, firmata «da DA-IPAM» col nome di chi l'ha fatta; «Chiudi» vale solo dove Zabbix lo permette. Chi entra come cliente continua a leggere e basta. Perché: Riccardo, 06/12, «allarmi vecchi che non posso gestire o prendere in carico».

## 2026-12-06 — Dashboard senza accesso: tolta la vecchia disposizione a riquadri

- **Tolto** — `lib/vetrina/riquadri.ts`, `components/vetrina/riquadri-vetrina.tsx`, la rotta `PUT /api/vista-cliente/vetrina/disposizione`, `riquadriVetrina`/`anteprimaVetrina` e il segno `senzaAccesso` della libreria della Dashboard. Perché: dal 05/12 la pagina senza accesso è lo schermo fisso della tavola e nessuno li usava più; una rotta che scrive in meno su una zona rossa. La riga `casa.vetrina.disposizione` già salvata resta nel database e non si legge. Riccardo, 06/12: confermati la regola della fascia e Mail Security com'è.

## 2026-12-06 — DatIA Mon: dopo una scrittura sul centro si rilegge anche lo storico

- **Corretto** — Dopo un «Togli da Zabbix» (o un'altra scrittura sul centro) DA-IPAM svuota anche la memoria dello storico, non solo apparati e problemi. Perché: tolti tre router, la pagina del monitoraggio poteva ancora contarli fino a dieci minuti.

## 2026-12-06 — ESVA: le tipologie di blocco nel dettaglio

Riccardo, 06/12: «la pagina di esva deve mostrare più dettaglio … le mail totali, bloccate anche da altre regole prima dell'inoltro ai motori aggiuntivi e la distinzione per tipologia di definizione di spam … e altre classificazioni»; «intendo le tipologie di blocco che vengono rilevate nel dettaglio».
- **Tre fasi.** La Panoramica mostra il percorso della posta: ricevuti, rifiutati in ingresso dalle regole di connessione (DNS, SPF, destinatario, liste nere), fermati dai motori (spam certo o probabile, phishing, malevoli, allegati), consegnati. Su Link, dal 26/11, sono il 15%, il 10% e il 75% di 61.269 messaggi.
- **Esito per esito.** Una tabella per fase con ogni esito dell'ESVA in italiano e la sua spiegazione. Prima c'erano gli 11 gruppi. «Quali ▸» filtra i messaggi fermati per quell'esito; nell'elenco dei fermati anche l'esito è in italiano.
- **Storico per esito** in `esva_storico_esito`, dal campo `giornaliero_esiti` che manda DA-Link dal 06/12. Una risposta di un Link di prima non tocca niente; i giorni senza dettaglio si contano a parte. I conti `pulite`/`spam`/`gravi` dell'andamento restano per la vetrina.

## 2026-12-06 — SIEM: anomalie in cima, VPN senza rumore

Riccardo, 06/12: «nella console siem dovremmo vedere più che altro informazioni significative, le anomalie… sapere quante volte viene instaurato un tunnel ipsec è insignificante».
- **Anomalie.** In cima alla panoramica ci sono sei misure: logon falliti, accessi riusciti, accessi fuori orario, VPN cadute o fallite, collegamenti NetBird e allarmi critici del firewall. Per ognuna si vedono le ultime 24 ore, il solito (la mediana delle 14 finestre di 24 ore prima, chiuse alla stessa ora) e 15 barre. Una misura è anomala quando arriva ad almeno il triplo del solito e cresce di un minimo di eventi, così una misura rara non si accende per tre eventi. Accanto stanno gli IP e gli account con logon falliti mai visti nei 14 giorni prima. La lettura è un'unica aggregazione: 290 ms sull'hub 533.
- **VPN.** Escono dall'area 1098 eventi Windows su 2254 che Wazuh marca «ipsec» (dispositivo esterno, oggetto di directory, attività pianificata). La routine dello Stormshield (tunnel su, SA chiusa, rekey) è nascosta di serie come MailItemsAccessed in Microsoft 365. Restano visibili le cadute («Remote seems to be dead»). C'è anche la voce NetBird.
- **Accessi NetBird.** Si contano gli accessi degli utenti da un device (codice 49 del management, 27 in 15 giorni). Le connessioni dei peer non arrivano: NetBird non scrive più il loro stato nel suo archivio dal 13/11.

## 2026-12-06 — Dashboard, Log di sicurezza, ESET: le cinque risposte di Riccardo sui numeri

Riccardo, 06/12: «sì a tutte e cinque» alle domande nate dal controllo dei numeri sull'hub 533.
- **Stato host nel tempo.** «Sconosciuti» diventa «Non controllati 24 h»: erano gli host non raggiunti da un controllo nelle 24 ore (84), non gli sconosciuti degli indicatori (0).
- **Riquadro Apparati.** Il contesto dice «senza doppi»: 389 apparati contro 420 indirizzi degli indicatori.
- **Log di sicurezza.** Si contano le occorrenze nei 7 giorni, giorno per giorno, non le righe raggruppate: «Troppi accessi Windows falliti: 4 avvisi» stava accanto a 821 accessi falliti in 24 h. Le fonti sono quelle della colonna Occorrenze degli Allarmi: indexer per gli agenti, `dc_evento` per i domain controller. Le righe ESET, o tutte se l'indexer non risponde entro 5 secondi, valgono un avviso come prima.
- **Accessi falliti 24h.** Contano le 24 ore piene prima dell'ora in corso. Prima erano 23 ore più i minuti di quella in corso, fino a un'ora in meno.
- **Account bloccati 30g.** Si contano gli eventi 4740 sull'indexer. La stima dai gruppi contava due volte i blocchi dei domain controller: arrivano dall'agente Wazuh e dalla lettura diretta. Senza indexer resta la stima, con la nota «stima».
- **ESET, testata.** «63 macchine, 34 ferme da oltre 30 giorni»: la Copertura conta solo le 29 attive.

## 2026-12-06 — Dashboard: due numeri che non tornavano col dato

- **Log di sicurezza, «N tipi».** Il riquadro e il conteggio della pagina dicevano al massimo 30 tipi, perché l'elenco si ferma a 30. Sull'hub di Domarc i tipi dei 7 giorni erano 34. Ora il numero è il totale, l'elenco resta di 30.
- **Health AD, critici e alti.** Contava anche i rilievi diagnostici (il punteggio `DA-A-DomainScore`, le raccolte parziali) che «Rischio del dominio» nasconde. Sulla stessa Dashboard: «4 critici · 11 alti» contro «14 rilievi gravi». Ora 3 + 11. Riccardo, 06/12: «tutti i dati riportati nelle schermate siano coerenti con i dati reali».

## 2026-12-06 — Allarmi e SIEM: numeri coerenti con la finestra scelta

- **Allarmi, colonna Occorrenze.** Ora conta il periodo scelto, e sotto riporta il totale col giorno da cui parte («22.703 dal 26/07»). Prima, con «Ultime 24 ore», mostrava il totale di una riga aperta da luglio. Le righe degli agenti si contano sull'indexer, quelle dei domain controller su `dc_evento`. Il conto parte dalla prima volta della riga e non supera mai il suo totale. Le righe ESET restano col solo totale. Riccardo, 06/12: «ma siamo sicuri che i dati siano veramente delle ultime 24 ore».
- **Allarmi, schede per categoria.** Contano le stesse righe della lista: periodo, stato e sistema. Prima contavano tutti gli aperti di sempre: «Tutte 306» contro i 41 eventi in lista.
- **SIEM, VPN.** La voce «Altre VPN» non riconta più gli eventi IPsec, che portano anche il gruppo «vpn»: 58 + 163 su 182 eventi.
- **SIEM, panoramica.** La nota di «Allarmi da guardare» dice cosa esclude: salute degli agent e nostre sonde. Per questo il numero è 240 e negli Allarmi è 306.
- Verifica: le tessere della panoramica (totale, notevoli, ogni area, ogni linea dell'andamento) coincidono con conteggi indipendenti sull'indexer di Domarc, sulla stessa finestra di 24 ore.

## 2026-12-05 — SIEM: le letture delle caselle di Microsoft 365 nascoste di serie

- Nell'area Microsoft 365 gli eventi «MailItemsAccessed» non si vedono più di serie, né nella tessera della panoramica né nella pagina dell'area. A Domarc erano 102.626 eventi su 120.290 in 7 giorni e coprivano tutto il resto. Una casella «Mostra anche…» li rimette. Si riconoscono dal campo `data.office365.Operation` o dal nome della regola, perché 14.777 di quegli eventi non hanno il campo. Riccardo, 05/12.

## 2026-12-05 — SIEM: una pagina per area, senza passare dalla console di Wazuh

- **Aggiunto** — La voce SIEM del menu diventa un gruppo: Panoramica, Allarmi (la pagina di prima) e una voce per area: Agenti, Vulnerabilità, Sicurezza, Accessi, VPN, File server, Microsoft 365 (Exchange e SharePoint), Posta, Backup, Applicativi, Firewall, Rete. Le aree sono un catalogo di gruppi di regole Wazuh (`src/lib/siem/aree.ts`), uguale per ogni cliente: un'area si accende da sola quando i suoi eventi arrivano, altrimenti resta grigia con «nessun dato». Perché: Riccardo, 05/12, «creiamo un frontend utile senza passare da wazuh», sulla tavola `docs/proposte/2026-12-05-tavola-siem-wazuh.html`.
- **Aggiunto** — Panoramica con cinque numeri e una tessera per area (eventi, notevoli dal livello 10, andamento, tre righe), letta dall'indexer con una sola aggregazione (0,2-0,6 s misurati a Domarc e DTS). Pagina dell'area con gli eventi più recenti, schede per le voci, filtro di livello, ricerca, e host e utente legati a IPAM (per IP di provenienza o per agente; Synology da `data.synology`).
- **Aggiunto** — Vulnerabilità con i filtri contro l'eccesso (Riccardo: «compresi i filtri per evitare l'eccesso di CVE visualizzate»): di serie per programma, solo critiche e alte e solo valide; per CVE, gravità, CVSS minimo, ricerca e agente si chiedono. A Domarc sono 19.943 CVE su 366 programmi: di serie se ne vedono 282 programmi, 50 per pagina.
- **Aggiunto** — Agenti con stato, versione vecchia segnata (minore più bassa della più recente), host di IPAM, allarmi aperti e CVE critiche e alte per agente.

## 2026-12-05 — Dashboard senza accesso: i posti vuoti si riempiono

- **Cambiato** — Un riquadro senza dati (modulo spento, niente server di dominio né SIEM, nessuna misura) non sparisce più: il suo posto lo prende il primo riquadro di riserva con dati, in quest'ordine: salute della rete in 30 giorni, apparati nuovi in 8 settimane, rilievi aperti per gravità, reti per indirizzi occupati, Aggiornamenti, Controllo remoto. Allo stesso modo un numero grande che non si sa lascia il posto al primo candidato con un valore. Solo finite le riserve gli altri si allargano. Perché: Riccardo, 05/12, «però se una sezione manca dovremmo riempirla con un altra».
- **Sicurezza** — Le riserve passano dagli stessi freni (solo numeri, etichette scritte nel codice, nessun nome di rete); prove con fonti avvelenate viste fallire rompendo il freno di una riserva.

## 2026-12-05 — Dashboard senza accesso: lo schermo in ufficio

- **Aggiunto** — La pagina `/vetrina/<chiave>` è ora lo schermo in ufficio della tavola approvata da Riccardo il 05/12 (`docs/proposte/2026-12-05-tavola-dashboard-senza-accesso.html`): fascia di stato (✓/▲/✕, frase, ora dell'aggiornamento e avviso se i numeri hanno più di 10 minuti), cinque numeri grandi col confronto con ieri (scelti in «Componi»), apparati accesi nelle 24 ore, accessi falliti ora per ora con gli account bloccati, Mail Security 14 giorni, Endpoint Security, problemi gravi e alti per settimana, apparati per tipo, piede che si aggiorna ogni minuto. I riquadri dei moduli spenti spariscono. Perché: Riccardo, 05/12, «è davvero minimale, troppo»; si guarda su uno schermo appeso.
- **Aggiunto** — Storico giornaliero dei numeri (`vetrina_storico` nel database del cliente), raccolto dal preriscaldamento anche con la pagina spenta: serve al confronto con ieri e ai problemi per settimana, che prima non erano registrati da nessuna parte. Finché ci sono meno di due settimane lo schermo scrive «storico in raccolta».
- **Aggiunto** — Anteprima a schermo intero per l'amministratore (`/vetrina-anteprima`, con accesso), anche con la pagina spenta; in «Componi» la scelta dei cinque numeri e l'anteprima rimpicciolita al posto della griglia dei riquadri.
- **Sicurezza** — Freni estesi alle serie dei grafici: allo schermo arrivano solo numeri finiti (nemmeno testi di sole cifre) e serie di soli numeri di lunghezza fissa; ogni parola è scritta nel codice. Prove con fonti avvelenate (nomi, indirizzi, MAC, utenti dentro le serie) viste fallire rompendo il freno. La pagina resta spenta di serie.

## 2026-12-05 — Dashboard degli amministratori: moduli preparati, monitoraggio per ultimo

- **Cambiato** — Il riquadro «Moduli» (solo amministratori) si tiene 5 minuti ed entra nel preriscaldamento; il riquadro del monitoraggio, che chiede lo stato al centro di DatIA Mon, arriva dopo il resto come «Da sistemare». Perché: sulle aperture di Riccardo del 05/12 (amministratore) il journal diceva «moduli» 1,9-4,7 s e «monitoring» fino a 3,5 s; con l'utenza di prova in sola lettura quei pezzi non comparivano.

## 2026-12-05 — Menu: «Controllo remoto» di primo livello, «Applicativi» diventa «Console esterne»

- **Cambiato** — «Controllo remoto» (MeshCentral) è una voce di primo livello accanto ad Aggiornamenti, col modulo acceso. Il gruppo «Applicativi», rimasto con quella sola voce e le console, si chiama «Console esterne» e contiene solo le console dei prodotti (si aprono in una scheda nuova); senza console non compare. Manuale allineato. Perché: Riccardo, 05/12, «la pagina applicativi con le singole voci ora ha poco senso; il controllo remoto è una opzione e va promossa a menù».

## 2026-12-05 — Dashboard preriscaldata

- **Aggiunto** — All'avvio (dopo 20 s) e ogni 3 minuti l'IPAM rifà per ogni cliente attivo i conti pesanti della Dashboard («da sistemare» e i dati dei widget) e li tiene pronti per 5 minuti: chi apre la pagina non li paga più. `server.ts` chiama la rotta interna `/api/interno/precarica` sulla stessa macchina con una chiave generata a ogni avvio (senza chiave risponde 404); il conto gira dentro Next per usare la stessa memoria della pagina (`src/lib/dashboard/precarica.ts`). La memoria dei dati ora ha una chiave stabile (prima cambiava a ogni giro e non serviva). Perché: Riccardo, 05/12, «la dashboard è ancora terribilmente lenta, dovresti fare qualcosa per precaricare dei dati»: la prima apertura dopo un riavvio o dopo la scadenza costava ancora 6-8 s.

## 2026-12-05 — Dashboard: il grafico «per rete» non rifà il conto

- **Corretto** — Il grafico dei rilievi per rete della Dashboard usa il conto di «Da sistemare» già in memoria invece di rifarlo (3,3 s a ogni apertura sull'hub 533 dopo la v0.9.1473, visto nel journal come «grafici»). Alla prima apertura dopo un riavvio resta vuoto finché il riquadro non ha contato.

## 2026-12-05 — Dashboard: «Da sistemare» arriva per ultimo

- **Cambiato** — Il riquadro «Da sistemare» e le sue voci in «Cosa richiede attenzione» si calcolano dopo il resto della pagina: la Dashboard si vede subito, il riquadro mostra «Sto contando…» e il pannello «altre in arrivo» finché non sono pronti. Perché: Riccardo, 05/12, «se è lento da sistemare, dovresti visualizzarlo quando arriva a prendere il resto».

## 2026-12-05 — Dashboard più veloce: i conti pesanti tenuti in memoria

- **Cambiato** — «Da sistemare» (rilegge tutti i rilievi del cliente) si tiene 5 minuti, i dati della Dashboard un minuto; scaduti si risponde col risultato tenuto e lo si ricalcola a pagina mandata (`src/lib/memoria-breve.ts`). Perché: Riccardo, 05/12, la Dashboard «ancora lentissima» dopo la v0.9.1469; il journal dell'hub 533 diceva «da sistemare» 3 s e dati della dashboard 2 s su 7-8 s, a ogni apertura.

## 2026-12-05 — Pagine più veloci: niente pagine costruite in anticipo

- **Cambiato** — I collegamenti non chiedono più al server di costruire in anticipo le pagine a cui portano (`prefetch` di Next spento di serie, `src/components/link.tsx`; una prova vieta l'import diretto da `next/link`). La Dashboard mostra subito menu e pulsanti e i riquadri arrivano quando sono pronti; nel journal una riga «[casa] lenta» coi tempi per riquadro quando si superano 500 ms. Perché: Riccardo, 05/12, «perché è così lenta l'apertura della dashboard e di alcune pagine?». Misurato sull'hub 533: Reti faceva costruire 473 pagine in anticipo (9 s con dati pronti in 0,8 s), la Dashboard 43, e la Dashboard teneva fermo l'unico processo 6-8 s, facendo aspettare anche le altre richieste.

## 2026-12-05 — Collector: un file enorme non lo ferma più

- **Corretto** — Collector 0.5.2: con il profilo avanzato (Zeek) le destinazioni esterne dei flussi degli apparati ora si scrivono; nella 0.5.0 il giro dei flussi non riceveva il tetto delle destinazioni e il collector del DA-PX-04 mandava solo quelle della copia.
- **Corretto** — Collector 0.5.1: un file di flussi più grande di 24 MB si mette da parte in `scartati/`, si conta nello stato (`file_scartati`) e si scrive nel log. Perché: sul collector del DA-PX-04 un file da 71 MB (picco dei firewall del 04/12 alle 09:02) superava il tetto di memoria del servizio (256 MB); il processo moriva a ogni avvio sullo stesso file e per circa 16 ore (5.250 riavvii) non ha archiviato niente, mentre l'arretrato cresceva a 880 MB.

## 2026-12-05 — Moduli non attivi in grigio, per farli conoscere

- **Aggiunto** — I moduli che il cliente non ha attivato restano visibili: nel menu al loro posto, testo spento, bordo tratteggiato e scritta «da attivare»; in fondo alla Dashboard un riquadro tratteggiato per modulo con «Scopri ▸». Il clic apre `/moduli/<modulo>`: cosa fa, anteprima grigia con numeri d'esempio (scritto che non sono del cliente), cosa vedresti, cosa serve, «Chiedi informazioni a Domarc» (mail al supporto con modulo e cliente). Vale per Endpoint Security, Mail Security, SIEM, DatIA Mon, Edge, Aggiornamenti, Password manager, Network Services. Perché: Riccardo, 05/12, «per invogliare gli utenti alla sottoscrizione», «vale per tutto»; supera «i moduli si vedono se acquistati» (01/12).
- **Cambiato** — «SIEM» è una voce di primo livello col modulo Wazuh acceso; per ora porta agli allarmi di sicurezza (la console vera è un lavoro a parte). DatIA Mon sale accanto agli altri prodotti, come nella tavola.

## 2026-12-03 — Aggiornamento automatico fermo: ora si vede

- **Aggiunto** — Quando l'ultimo giro dell'aggiornamento automatico è stato rifiutato (canale con versione più vecchia di quella installata, rilascio non firmato, build fallita più volte di fila) compare in basso a destra il pulsante giallo «Aggiornamenti fermi», anche senza versione nuova; la finestra dice il motivo, cosa fare e l'ora dell'ultimo rifiuto. Lo stesso avviso sta in Impostazioni › Aggiornamenti. Perché: Metalrota e 79993-ipam-2 hanno rifiutato ogni giro per una settimana (239 volte su Metalrota) e nessuna pagina lo diceva.

## 2026-12-03 — Cancello del promote: sette prove rosse rimesse a posto

- **Aggiunto** — In Schedulazioni le righe dei giri che mancavano: lettura dei collector di traffico, dati ESET ed ESVA da DA-Link, tentativi di accesso falliti; l'avvio dell'archivio senza secondo fattore dichiarato «fuori» col perché. Guide del manuale per le cinque pagine di Endpoint Security e per Esposizione. Perché: il cancello completo prima del promote dev → main era rosso e questi giri non si vedevano da nessuna parte.
- **Cambiato** — `POST /api/devices/dns` censito come lettura in blocco (l'elenco nel corpo, non scrive), come le altre due. La prova degli eventi dei DC usa eventi di un'ora fa: con la data fissa del 29/10 è diventata rossa il 29/11 per la conservazione di 31 giorni. La soglia di tempo della migrazione LibreNMS passa da 50 a 250 ms: dentro `npm test`, col Mac carico, ne ha presi 59.

## 2026-12-03 — ESVA: clic su un giorno dell'andamento

- **Aggiunto** — In Panoramica ESVA ogni colonna dell'andamento apre «Messaggi fermati» con solo quel giorno (filtro «Giorno» che si toglie, anche nel CSV). Perché: era l'unico punto della tavola approvata il 02/12 non fatto; Riccardo, 03/12: «Sì, così». Restano come sono, confermati: «In quarantena» conta gli ultimi 31 giorni, la colonna «Verso» e il verso ricavato dal mittente.

## 2026-12-05 — Traffico: le destinazioni vere dietro «fuori dalla rete»

- **Aggiunto** — In «Chi parla con chi › Per coppia», sotto «fuori dalla rete» compaiono quante destinazioni ci sono e la più grossa; un clic apre il riquadro «Destinazioni» (nome, indirizzo, paese, fornitore, volume) per quell'host e quel servizio, con «Dai un nome» per segnare una rete nota. In «Fra reti», le righe verso fuori hanno «Destinazioni» per la rete intera. Perché: Riccardo, «fuori dalla rete non vuol dire assolutamente niente se non posso vedere le destinazioni e poter correggere, ad esempio, se è una rete nota». Le destinazioni c'erano già (scheda «Verso l'esterno»), la vista delle coppie non le collegava.
- **Cambiato** — Collector 0.5.0: le destinazioni esterne arrivano anche dai flussi di router e firewall, non solo dalla copia del traffico, con la fonte segnata. IPAM tiene la fonte in `traffico_esterni` (tabella ricostruita una volta, righe vecchie = copia) e prende il massimo fra copia e flussi, mai la somma. Un paese nuovo visto solo da una fonte di flussi nei suoi 14 giorni non fa avviso. Perché: un host visto solo dallo Stormshield non aveva nessuna destinazione.

## 2026-12-03 — Traffico: le telecamere non finiscono più in «Altro»

- **Cambiato** — Anche il video su porte casuali (RTP) delle telecamere si riconosce: una coppia non riconosciuta con un capo in una subnet che nel nome dice videosorveglianza, telecamere, TVCC, CCTV, NVR o camera è delle telecamere. Perché: sull'IPAM di Domarc era un terzo di «Altro» e dalla porta non si può riconoscere. Vale in «Chi parla con chi»; i tipi per interfaccia degli apparati restano per porta (lì gli indirizzi non ci sono).

- **Cambiato** — Il tipo «Voce e video» diventa «Voce, video e telecamere» e riconosce RTSP (554, 8554), RTSPS (322), UniFi Protect (7441, 7447), Dahua (37777) e Xiongmai (34567). Perché: sull'IPAM di Domarc «Altro e non riconosciuto» era il 70% del volume e metà era RTSP delle telecamere. Il flusso video su porte casuali (RTP in UDP) resta in «Altro»: dalla porta non si riconosce.

## 2026-12-03 — Manuale di Traffico: flussi dagli apparati, tipi di traffico, NAT

- **Cambiato** — La guida di Network › Traffico spiega le due fonti (copia del traffico e flussi da router e firewall), i tipi di traffico, il filtro «Raccolto da», le traduzioni NAT in Verso l'esterno e, in Collector e controlli, gli apparati che mandano i flussi, le loro interfacce e il pannello dei comandi; due schermate nuove. La guida di Chi può collegarsi spiega il riquadro degli esportatori in «Ricezione dati». Perché: la pagina era cambiata col Task 6 dei flussi e la guida descriveva ancora solo la copia del traffico.


## 2026-12-03 — DatIA Mon › Apparati: coda al passo del centro, doppioni col nome tecnico, testi

- **Corretto** — La coda dell'aggiunta manda subito al massimo 4 chiamate (erano 8). Perché: il centro DA-Zabbix ne accetta 5 in raffica e alla sesta rispondeva 502.
- **Corretto** — Un apparato che Zabbix ha già, con il nome ripulito che il centro scrive nel campo `host`, non compare più fra i «Da aggiungere». Perché: il centro lo trovava e rispondeva «c'è già», la pagina invece no.
- **Corretto** — Titoli «1 apparato» invece di «1 apparati»; il «Perché» di un modello non pronto dice «manca:» una volta sola; il nome nella riga apre la scheda di lato.

## 2026-12-03 — VA: il registro impianti conosce i fatti nuovi dell'Edge (tappa 3)

- **Aggiunto** — Tre voci nel Registro impianti: «Impianto muto, il giro continua», «Impianti fermati, la rete riparte senza», «Pianificata non partita». Le scrive l'Edge dalla versione in cui la sentinella blocca solo al primo giro e le pianificate si ritentano (sorgente in Vulcan, non ancora sulle sonde).

## 2026-12-03 — VA: registro di chi cambia le pianificazioni e sblocca le reti (tappa 2)

- **Aggiunto** — Ogni volta che la pianificazione VA di una rete viene creata, cambiata, sospesa, riaccesa o tolta resta una riga: quando, chi, com'era, com'è. Lo stesso per lo sblocco di una rete, col motivo del blocco. Si legge in VA › Pianificate e ultime, riquadro «Chi ha cambiato cosa». Perché: su un impianto tutte le cadenze erano diventate mensili in un pomeriggio e nessuna pagina diceva chi era stato; chi vuole nascondere una vulnerabilità comincia da lì.
- **Come** — La riga la scrive il deposito delle pianificazioni nella stessa transazione del cambio, non le singole pagine: qualunque strada salvi passa di lì. L'autore viene dalla sessione della richiesta; un cambio fatto da un automatismo è firmato «sistema». I cambi di prima del 03/12 non ci sono.

## 2026-12-03 — VA: una rete che perde la scansione si vede e avvisa (tappa 1)

- **Aggiunto** — IPAM decide da sé se ogni rete ha la scansione che doveva avere, dalla cadenza che ha salvato e dall'ultima scansione finita bene nel suo database: «bloccata», «scaduta» (il giro previsto non c'è stato; tolleranza 2 giorni per giornaliere e settimanali, 7 per le mensili), «ultima fallita», «a posto». Perché non lo chiede alla sonda: una sonda ferma, spenta o manomessa non lo direbbe (Riccardo, 03/12: «non si possono perdere scansioni così a caso», «un attaccante potrebbe usare il sistema per nascondere le vulnerabilità»).
- **Aggiunto** — Rapporto: il riquadro in cima elenca anche le reti scadute, con l'ultima scansione buona e da quanti giorni; l'amministratore sblocca una rete da lì.
- **Aggiunto** — «Pianificate e ultime»: tre colonne nuove (ultima buona, prossima prevista, stato) e le reti da guardare in cima.
- **Aggiunto** — Avviso sui canali delle notifiche (posta, webhook) quando una rete diventa bloccata, scaduta o fallita: una volta per fatto, non a ogni giro. Parte dopo ogni importazione dalla sonda.
- **Non ancora** — le scansioni «a finestra» non hanno un giro previsto calcolato (non scadono); la copertura «scansionati X su Y» arriva con le tappe sull'Edge.

## 2026-12-03 — VA, Rapporto: filtri per rete e scansione, ordinamento, tasto destro, reti bloccate in vista

- **Aggiunto** — Nel Rapporto del VA due filtri nuovi: «Rete» e «Scansione» (la scansione che ha generato i rilievi, con data, rete, apparati ed esito). Scegliendo una scansione si vedono anche i rilievi che una scansione più recente ha superato. Valgono anche per lo scarico CSV.
- **Aggiunto** — Clic su un'intestazione ordina la tabella (primo clic decrescente, secondo crescente, terzo toglie); tasto destro su una cella: «Mostra solo questo valore» (rete, gravità, scansione, nome, CVE) e «Copia il valore».
- **Aggiunto** — In cima al Rapporto un riquadro elenca le reti che non hanno una scansione buona: bloccate dalla sonda (da quando e perché) o con l'ultima scansione fallita, fermata o parziale, col motivo. Perché: una rete bloccata non veniva più scansionata e il Rapporto continuava a mostrare i dati vecchi senza dirlo (Riccardo, 03/12: «se si verifica un blocco deve essere chiaramente indicato cosa è successo»).

## 2026-12-02 — Menu: «Endpoint Security» e «Mail Security»

- **Cambiato** — Le voci «ESET» ed «ESVA» si chiamano «Endpoint Security» e «Mail Security» (menu, Moduli, riquadri della Dashboard, titoli delle pagine): i nomi di prodotto legavano il menu alle nostre installazioni, quelli generici lasciano posto ad altri programmi. Indirizzi e chiavi dei moduli non cambiano.

## 2026-12-02 — Dashboard: quattro difetti visti a schermo

- **Corretto** — «Accessi falliti · ultime 24 ore» mostrava il totale e l'asse ma nessuna barra: le barre erano alte una percentuale di una colonna senza altezza. Ora il grafico è un disegno che prende l'altezza dalla sua casella.
- **Corretto** — Componendo la dashboard senza accesso la fascia azzurra diceva «per tutti»: ora dice per chi è la pagina.
- **Corretto** — In «Componi» le due fasce di testa («Numeri della rete», «Sicurezza») mostravano solo il titolo: restano come si vedono fuori dalla modifica.
- **Cambiato** — I riquadri dei moduli stanno subito sotto le due fasce di testa, anche in una disposizione già salvata che non li aveva. Perché: in coda finivano in fondo a una pagina lunga, sotto «Moduli» (Riccardo, 02/12: «Sì, sistemali»).

## 2026-12-02 — Dashboard: la build non partiva

- **Corretto** — La pagina della Dashboard chiamava `buttonVariants()` da una pagina server: la build falliva («Failed to collect configuration for /») e l'aggiornamento dell'IPAM tornava ogni volta alla versione di prima, senza dire niente a schermo. Ora i pulsanti in testa usano una classe scritta, come prima. Perché è sfuggito: le tappe della dashboard unica sono uscite coi soli controlli veloci, senza build.

## Non rilasciato — Honeypot: i container della macchina non sono intrusi (02/12/2026)

### Corretto
- In «Chi ha provato a entrare» un container della stessa macchina (lo Scanner-Edge che scansiona anche l'IPAM) compariva come «sconosciuto», si poteva bloccare e faceva partire gli avvisi: sull'IPAM di Domarc era in cima con 1.563 contatti all'esca. Ora la macchina e i suoi container sono «nostri»: restano nell'elenco, segnati, ma non contano nei numeri in cima, non avvisano e non si bloccano. Perché: erano riconosciuti come nostri solo gli indirizzi delle schede di rete, non quelli dei container sulle reti di Docker.

## Non rilasciato — Honeypot e Protezione: menu e testate (02/12/2026)

### Modificato
- **Honeypot** si apre su «Chi ha provato a entrare» (prima sulle esche, che sono la configurazione); «Esche» è la seconda scheda, staccata. In cima tre riquadri a parole, fra cui quante esche sono accese; ogni riga ha un menu «Blocca ▾» al posto di quattro pulsanti.
- **Protezione** è un gruppo del menu con sei voci in tre blocchi («Com'è messa», «Chi entra», «Cosa espone») al posto di una voce con sei schede. Lo stato del filtro degli accessi si dice una volta, in «Stato della protezione», e a parole («In osservazione: non blocca»); ogni altra pagina ha i suoi riquadri. Perché: Riccardo, 01/12: «nascondere le cose in un tab le rende ancora più difficili»; la stessa riga del filtro era ripetuta su sei pagine. Gli indirizzi non cambiano, e nemmeno cosa fanno filtro ed esche.

## Non rilasciato — Aggiornamento: una finestra con l'avanzamento, al posto della fascia (02/12/2026)

### Modificato
- Quando c'è una versione nuova si apre una finestra, non più una fascia in cima a tutte le pagine. «Aggiorna ora» parte dalla finestra, che mostra le otto fasi una per una, anche mentre il programma si riavvia, e alla fine dice a parole com'è andata: se la versione nuova non parte, scrive che sta ancora girando quella di prima e offre «Riprova». Perché: Riccardo, 02/12: «non ho feedback» (tre aggiornamenti falliti erano tornati alla versione di prima senza dirlo) e «deve essere un modale che compare se presente e mostra chiaramente l'avanzamento e non deve richiedere il passaggio dalle impostazioni». La fascia copriva anche la fila delle schede.
- «Più tardi» chiude la finestra fino alla prossima apertura del browser; un pulsante in basso a destra la riapre. La scheda in Impostazioni › Aggiornamenti resta com'è.

## Non rilasciato — Dashboard senza accesso, spenta di serie (02/12/2026)

### Aggiunto
- **Dashboard senza accesso** (`/vetrina/<chiave>`, ADR 0045): una seconda composizione, scelta dall'amministratore in «Componi › Dashboard senza accesso», che si apre con un indirizzo senza nome e password (Riccardo: «visualizzabili da tutti e se necessario anche senza autenticazione»). Solo numeri: un componente a parte riceve numeri ed etichette fisse da un elenco chiuso di riquadri (Numeri della rete, Sicurezza, i riquadri dei moduli; DatIA Mon con le sole anomalie), niente nomi, indirizzi, collegamenti o pulsanti. Si ricarica ogni 5 minuti.
- Chiave di 32 byte casuali; nel database solo lo SHA-256, confronto a tempo costante. L'indirizzo intero si vede una volta, quando la chiave si crea o si cambia; «Cambia chiave» rende inutile quello di prima. Spenta, chiave sbagliata o vecchia: lo stesso 404. Dopo 10 chiavi sbagliate in 10 minuti dallo stesso indirizzo, 429 per 10 minuti. Accendere, spegnere, cambiare chiave e disposizione vanno nel registro `audit/vetrina-*.jsonl` (chi, quando, da dove; mai la chiave). `noindex`, niente cache condivisa.
- **Nasce spenta e vuota**: nessuna installazione la mostra finché un amministratore non la accende. Si apre solo quella pagina: nessuna API nuova pubblica.

## Non rilasciato — Dashboard: un riquadro per modulo (02/12/2026)

### Aggiunto
- **Sette riquadri dei moduli** nella Dashboard: ESET, ESVA, Aggiornamenti, VA, DHCP, DatIA Mon, Honeypot (Riccardo: «moduli installabili in base alle esigenze per ogni lato applicativo»). Ognuno ha pochi numeri e «Apri →» alla pagina del modulo; i numeri vengono dalle funzioni che già alimentano la panoramica o la testata del modulo, nessuna query nuova. DatIA Mon mostra solo le anomalie aperte e quante sono gravi, «✓ tutto regolare» a zero, e porta al suo cruscotto (Riccardo: «sulla dashboard principale sarà solo come indicazione sintetica delle anomalie»). Honeypot solo per gli amministratori, come la sua pagina.
- **Modulo spento, riquadro assente**: non si rende nemmeno se è nella disposizione salvata (niente buchi) e torna dov'era quando il modulo si riaccende. In «Componi» la libreria è divisa in Rete · Sicurezza · Moduli, e i riquadri di un modulo spento stanno in grigio con «Modulo spento · Accendilo in Moduli».

## Non rilasciato — Una dashboard sola, a riquadri (02/12/2026)

### Cambiato
- **La Dashboard è la casa a riquadri** che prima stava in «Vista cliente» (Riccardo: «inutile tenerne due»). Stessi riquadri, stessa griglia, stessa disposizione salvata per cliente; la compone solo l'amministratore con «Componi», gli altri la vedono uguale. I collegamenti dei riquadri portano alle pagine di gestione; l'utente «Cliente» la vede sempre in `/cliente`, coi collegamenti alle sue pagine e gli stessi diritti di prima (il recinto non cambia). Chi non è utente «Cliente» e apre `/cliente` va alla Dashboard. Via la pagina fissa di prima, il pulsante «Vista cliente» e i due pezzi rimasti senza chi li usava (`istogramma-accessi.tsx`, `RigaRilieviPerRete`).
- **Critiche e alte da sistemare senza i kernel non in uso** (decisione 1 del 02/12): su un host dove una CVE sta solo su un kernel Linux installato ma non avviato, quella CVE non conta più nelle barre per rete, e quindi nemmeno nelle tessere della Dashboard, in Findings «Per rete» e nella pagina «Da sistemare» del cliente, che leggono tutte le stesse barre. Prima le righe tutte su kernel fermi erano già fuori, ma un host fermo dentro una riga mista contava ancora.

## Non rilasciato — Quattro decisioni di Riccardo: ESVA per tipo, Aggiornamenti, Password manager, cambi d'indirizzo (02/12/2026)

### Cambiato
- **ESVA: phishing, malevoli, allegati bloccati e RBL locale sono tipi a sé** (Riccardo: «dividili in voci separate»), non più «altro»: nei messaggi fermati, nel filtro per tipo e in un riquadro nuovo «Fermati, tipo per tipo» della Panoramica. I messaggi ripuliti e consegnati non contano più fra i fermati. Il gruppo lo decide DA-Link.
- **«Aggiornamenti» esce da «Applicativi»** (Riccardo: «portiamolo fuori da applicazioni»): voce di primo livello accanto a ESET ed ESVA, col modulo installato. Il modulo in Impostazioni › Moduli si chiama «Aggiornamenti», non più «Patch Management».
- **«Hanno cambiato indirizzo»** in Indirizzi e MAC mostra i MAC degli ultimi 7 giorni, col conto di sempre accanto: quello di sempre può solo crescere e non diceva niente di oggi. La data viene dallo storico che c'era già.

### Aggiunto
- **Password manager come modulo opzionale** (Riccardo: «è opzione»): compare nel catalogo dei moduli e ha un interruttore in fondo alla sua pagina, per gli amministratori. Spento toglie la voce dal menu, le password restano. Senza una scelta resta acceso, perché la voce c'era già per tutti.

## Non rilasciato — ESVA: l'antispoofing spento non è più un avviso (02/12/2026)

### Corretto
- **«▲ senza antispoofing» usciva su tutti i domini**: letto dall'ESVA, l'opzione è spenta su 49 domini su 50 e l'ESVA ferma lo stesso i messaggi con esito «Spoofing». Era rumore (Riccardo, 02/12: «No, controlla»). Ora avvisa solo la RBL spenta; il valore dell'opzione resta nella pagina Domini, come dato.

## Non rilasciato — Menu: VA è un gruppo, una voce per pagina (02/12/2026)

### Cambiato
- **Le schede di VA sono diventate voci del menu** (Riccardo: «la visualizzazione dei dati e la gestione delle scansioni… sono due cose completamente diverse»). Sotto «VA» ora ci sono «Rapporto» (i dati), «Nuova scansione», «Pianificate e ultime», «Registro impianti» e, per gli amministratori, «Configurazione» (la pagina del modulo Edge). In cima alla pagina resta una fila sola, i due modi di lanciare una scansione. Gli indirizzi non cambiano.
## Non rilasciato — ESVA: voce nuova con quattro pagine (02/12/2026)

### Aggiunto
- **Voce «ESVA»** nel menu, solo col modulo acceso per il cliente: Panoramica, Messaggi fermati, Quarantena, Domini. Mostra la posta filtrata dall'ESVA per i domini del cliente. Perché: Riccardo, 02/12, «vorrei aggiungere una ui anche per i servizi esva […] filtreremo per i domini del cliente»; fonte scelta «Da Link». IPAM non parla con l'ESVA: i dati li raccoglie DA-Link e ne dà a ogni installazione solo i domini del suo cliente; IPAM li rilegge ogni ora e tiene lo storico dei giorni. Sola lettura: quarantena, liste e domini si gestiscono sull'ESVA.
- Modulo `esva` nel catalogo (opzione), spento di serie; si accende dalla pagina, e l'accensione fa la prima lettura.

## Non rilasciato — Menu: torna la voce «VA» (02/12/2026)

### Corretto
- **La voce «VA» (scansioni dell'Edge) era sparita dal menu** dal rilascio 0.9.1428 del 01/12: spostando «Credenziali» e «Controller di rete» dentro Network è stata tolta anche la riga accanto, senza che nessuno l'avesse chiesto. La pagina c'era sempre, solo non ci si arrivava. Rimessa dov'era, fra Sicurezza ed ESET, grigia senza Edge. (Riccardo, 02/12: «è scomparsa la voce VA».)

## Non rilasciato — Findings: i kernel non avviati si contano macchina per macchina (02/12/2026)

### Corretto
- **La riga «Togli i kernel Linux vecchi» non compariva mai** sull'IPAM di Domarc, pur con 7.752 righe su kernel non avviati: la regola chiedeva che la CVE non toccasse un kernel avviato su nessuna macchina, e una CVE del kernel tocca quasi sempre almeno una macchina dove gira. Ora si decide macchina per macchina: la CVE sta nella riga del kernel in uso con le macchine dove gira, e in quella dei kernel vecchi con le altre. Le «Versioni installate» del kernel in uso non contano più i pacchetti rimasti sul disco.

## Non rilasciato — ESET come modulo opzionale, copia allargata dei dati di DA-Link (02/12/2026)

### Aggiunto
- **Modulo «ESET» nel catalogo**, offerta «opzione» (Riccardo, 02/12: «sono tutti moduli che si presentano se acquistati»). Acceso col solito interruttore del cliente, che sta in Findings con le macchine da abbinare; le pagine sono sotto la voce «ESET».
- **La lettura da DA-Link chiede la versione 2 del contratto** e tiene anche stato e problemi delle macchine, componenti, isolamento, rischio e date delle vulnerabilità, patch mancanti e fallite, ultima scansione, incidenti con MITRE e rilevamenti degli ultimi 90 giorni (siti bloccati compresi). Perché: servono al pannello ESET e allo storico del cliente. La versione 1 resta accettata.

- **Storico ESET del cliente** (Riccardo, 01/12: «registrare nel tempo per il singolo cliente»): ogni giorno una riga coi numeri (macchine, agganciate, con problemi, mute, vulnerabilità e alte, patch mancanti, di sicurezza e fallite, incidenti aperti, rilevamenti e siti bloccati del giorno), e per ogni vulnerabilità vista dall'agente il giorno in cui è comparsa e quello in cui è sparita. Si scrive solo dopo un giro riuscito, si tiene per sempre; una macchina ferma o sparita non chiude le sue vulnerabilità.

- **Voce «ESET» nel menu con cinque pagine**, solo per i clienti col modulo acceso: Panoramica (copertura, protezione, vulnerabilità, patch mancanti, incidenti aperti; andamento nel tempo a 30/90/365 giorni o dall'inizio, col clic sul giorno per vedere cosa è entrato e uscito; incidenti recenti e vulnerabilità più diffuse con la patch che le chiude), Incidenti e rilevamenti (un elenco solo, siti bloccati compresi, dettaglio al clic), Vulnerabilità per programma, Patch mancanti e fallite, Macchine con l'host agganciato e gli host senza ESET. Perché: Riccardo, 01/12, «un pannello specifico dentro IPAM per tutti i rilievi di ESET… e registrare nel tempo per il singolo cliente». Senza il patch management di ESET le pagine lo dicono, non mostrano zero.

### Corretto
- Pannello ESET, visto coi dati veri: in «Patch» il nome del programma si ricava dalle vulnerabilità che la patch chiude (ESET manda solo l'editore); host agganciato senza nome scritto con l'indirizzo; parole di ESET tradotte.

### Cambiato
- Le macchine che ESET non sente da più di 30 giorni arrivano segnate come ferme: contano nel pannello ma non portano rilievi, quindi Findings, Software e «Macchine ESET da abbinare» restano come prima.

## Non rilasciato — Findings: un aggiornamento per riga, CVE condensate, kernel non in uso a parte (02/12/2026)

### Cambiato
- **Findings si apre su «Cosa aggiornare»**, non più su una riga per CVE. Perché: sull'IPAM di Domarc erano 20.025 rilievi in 401 pagine, tutti «da rivedere»; raccolti per programma sono 273 (Riccardo, 02/12: «vorrei analizzare meglio la pagina findings», poi la tavola approvata).
- **Un prodotto è una riga, qualunque versione sia installata, e le sue CVE non si elencano.** Si mostrano una per una solo le sfruttate attivamente e quelle con exploit pubblico; le altre sono un numero, «chiuse aggiornando». Perché: Riccardo, 02/12, «a parte quelle che hanno degli exploit noti… le altre verranno condensate… non se ci sono 100 versioni».
- **Le viste sono una fila in cima** (Cosa aggiornare, Per host, Per rete, Per CVE e, staccata, Potenziali) al posto di «Raggruppa per»; la testata sono tre riquadri a parole al posto delle tre righe di servizio e di «Dove guardare» chiuso. Le potenziali stanno in un posto solo.
- In «Per CVE»: programma e versione in due colonne (la versione era scritta due volte), colonna «Vista da» con tutte le fonti.

- **Le macchine si vedono**: in «Cosa aggiornare» e «Per rete» la colonna «Macchine» scrive i primi nomi in riquadri separati, e la riga aperta ha una macchina per riquadro (nome, indirizzo, un clic apre la scheda) e una CVE sfruttata per riquadro. Perché: Riccardo, 02/12, «i nomi delle macchine… sono una righina nascosta… devono essere ben definite e anche separate l'una dalle altre».

### Corretto
- «Versioni installate» contava una versione sola quando lo stesso programma era su più host in versioni diverse: una CVE portava solo l'etichetta del primo host.
- Nomi dei pacchetti Debian con la versione attaccata («libavutil56 7:4.4.2-0ubuntu…»): l'epoca davanti alla versione non veniva riconosciuta, e ogni versione faceva riga a sé.
- `GET /api/credentials/esiti` chiede l'amministratore, come le altre rotte delle credenziali.

### Aggiunto
- **Findings › Tabella completa**: una vista in più con una riga per rilievo su una macchina (programma, versione su quella macchina, macchina, rete, CVE, gravità, sfruttata, fonti). Ricerca su qualunque valore, tasto destro su una cella per «Mostra solo» / «Nascondi» / «Copia», ordine per colonna, «Scarica in CSV». Perché: Riccardo, 02/12, «una tabella aggiuntiva che mostra tutto quanto, con la possibilità di filtrare con il tasto destro… e con anche una ricerca completa per un valore qualunque».
- **I kernel Linux installati ma non avviati stanno in una riga loro**, «Togli i kernel Linux vecchi», fuori dai numeri in cima. Perché: Riccardo, 02/12, «sono presenti senza essere stati rimossi e vengono visualizzati come se fossero un disastro». Vale dove l'agente Wazuh dice quale kernel gira; nel dubbio la CVE resta da sistemare. Rapporti e cruscotto non cambiano.

## Non rilasciato — Aggiornamenti (prima «Patch Management»): una fila di schede, testata a parole, italiano (01/12/2026)

### Cambiato
- **La voce di menu si chiama «Aggiornamenti»** e ha una fila sola di schede: «Per computer», «Per programma», «Per CVE» e, staccata, «Operazioni fatte». Perché: Riccardo, 01/12, sulla tavola della revisione di menu e testate; prima sopra l'elenco c'erano tre livelli (schede della sezione, titolo con descrizione, altre due schede «Device» e «Software»). «Per programma» ha un indirizzo suo, `/patch-management/software`; gli altri indirizzi non cambiano.
- **Per computer**: in cima tre riquadri a parole (computer seguiti e se IPAM ci entra; quanti hanno l'elenco dei programmi letto da più di 30 giorni; operazioni fallite negli ultimi 7 giorni, con «Guarda ▸» che apre «Operazioni fatte» già filtrata). Le CVE sono una colonna per gravità, ordinabile, distinta per luminanza e non per tinta.
- **Parole in italiano** nelle quattro pagine: «Ricalcola le CVE» (prima «Calcola matching»), «Con critiche», «Preparazione del computer» (bootstrap), «Verifica di Chocolatey» (probe), «Aggiornamento» (upgrade), «Riuscita» / «Fallita».

### Corretto
- La scritta «▲ dato di N giorni fa» accanto a ogni computer misurava l'ultima verifica di Chocolatey, ma diceva che programmi e CVE erano «quelli letti allora». Ora «Elenco programmi letto» è la data vera dell'inventario (scansione dei programmi o agente Wazuh) e la verifica di Chocolatey ha una colonna sua.

## Non rilasciato — Traffico: «Raccolto da» coi nomi, uscite e pubblicazioni usate davvero (01/12/2026)

### Aggiunto
- **Traffico › Insieme, per coppia**: la colonna «Raccolto da» (prima «Visto da») dice il nome di chi ha raccolto: «▣ nome del collector» per la copia, «⇄ nome dell'apparato» per i flussi. Il filtro «Raccolto da» sceglie un collector o un apparato. Perché: Riccardo, 01/12, «nel traffico si distingua anche chi fa il collect del traffico?».
- **Traffico › Verso internet**: «Con che indirizzo si esce» (una riga per indirizzo pubblico, un clic apre le macchine interne) e «Pubblicazioni usate davvero» (da fuori si chiama → arriva a), raccontati dal firewall. Ogni pubblicazione dice se in Sicurezza › Esposizione risulta dichiarata. I due riquadri compaiono solo se un apparato manda le traduzioni.
- **Sicurezza › Esposizione**: sotto la porta di ogni pubblicazione, «usata: N connessioni in 7 giorni» oppure «mai vista in 7 giorni» (solo se un firewall lo racconta).

## Non rilasciato — Flussi dagli apparati: chi ha visto ogni coppia e traduzioni NAT, nei dati (01/12/2026)

### Aggiunto
- Collector di traffico **0.4.0**: ogni coppia dei flussi dice da quali apparati è passata (`apparati`), e `/v1/nat` dà le traduzioni raccontate da un firewall: con quale indirizzo pubblico esce ogni macchina interna, e le pubblicazioni usate davvero (pubblico e porta → server e porta interni). Perché: Riccardo, 01/12, «nel traffico si distingua anche chi fa il collect del traffico?» → «Anche l'apparato»; e dei campi in più dello Stormshield «Solo applicazione e NAT» (l'applicazione si è rivelata inutile: vale solo «tcp» o «udp»).
- Collector **0.4.1**: lo Stormshield racconta le pubblicazioni al contrario della norma (destinazione = server interno, «dopo il NAT» = indirizzo pubblico): visto sul vivo il 01/12 con lato interno e pubblico scambiati. Ora decide l'indirizzo: dei due, quello di rete privata è l'interno.
- IPAM li legge e li tiene: colonna `apparati` su `traffico_coppie` e `traffico_ore`, tabella `traffico_nat` (per giorno, 90 giorni), `GET /api/traffico/nat`. **A schermo non cambia ancora niente**: prima la tavola.

## Non rilasciato — Traffico: l'apparato che manda i flussi si riconosce da ogni suo indirizzo (01/12/2026)

### Corretto
- In «Apparati che mandano i flussi» il router di core risultava «Non in inventario», col pulsante «Aggiungi agli apparati», pur essendoci (Riccardo, 01/12: «lo hai aggiunto tu ed è il mikrotik»). Perché: i flussi escono con l'indirizzo dell'interfaccia verso il collector, e la pagina confrontava solo l'indirizzo con cui l'apparato è registrato. Ora valgono anche gli indirizzi delle interfacce già lette; così arrivano anche il nome, i nomi delle interfacce e i comandi per i MikroTik.

## Non rilasciato — Cruscotto di monitoraggio: pagina più corta (01/12/2026)

### Modificato
- Il Cruscotto (`/cliente/monitoring`) è ridisegnato. Perché: Riccardo, «ha aree molto belle ma la pagina è troppo lunga e dispersiva; alcune tabelle occupano inutilmente spazio orizzontale quando hanno solo poche colonne». Con 160 apparati erano sei o sette schermate, quasi tutte tabelle per famiglia a larghezza piena.
  - Una fascia sola in cima: frase di stato e numeri del mese sulla stessa riga.
  - Famiglie in una riga di riquadri stretti, coi 30 giorni dentro; il riquadro «Ultimi 30 giorni per famiglia» non c'è più.
  - Un solo riquadro «Apparati» al posto delle tabelle in fila: si apre su «Da guardare» (fermi e attenzione), le linguette o un clic su una famiglia ne aprono una alla volta; le famiglie con una o due misure vanno su due colonne.
  - «Problemi aperti» a fianco, su un terzo della larghezza; i quattro grafici in fondo, più bassi.
  - In stampa restano le tabelle per famiglia, intere.
- Nei riquadri delle famiglie non si scrive più «di 36 non so, su 80» (Riccardo: «porta a domande»): si contano gli apparati che funzionano. Chi gestisce li trova in DatIA Mon › Apparati col filtro nuovo **«Non so»**. Le famiglie senza numeri propri, come «Altro», mostrano i nomi dei primi apparati.
- La disposizione composta a mano di questa pagina **riparte da quella di serie** (i riquadri non sono più gli stessi); famiglie e apparati nascosti al cliente restano come sono.

## Non rilasciato — Flussi dagli apparati: tipi di traffico per interfaccia, esportatori in «Ricezione dati» (01/12/2026)

### Aggiunto
- **Traffico › interfacce di un apparato**: la colonna «Tipi di traffico» dice che cosa è passato da ogni coppia di interfacce (barra per tipo e nome del più grosso). Perché: Riccardo, 01/12, voleva i flussi «separati per tipologia», e per interfaccia mancava perché il collector non teneva la porta. Serve il collector 0.3.0 (`proto` e `porta` in `/v1/apparati`); con uno di prima la cella resta vuota.
- **Protezione › Chi può collegarsi**: nel gruppo «Ricezione dati» un riquadro «Da fare» propone gli apparati che mandano i flussi (NetFlow, IPFIX, sFlow) a un collector su questa appliance e non sono in elenco. Perché: a filtro acceso i loro flussi verrebbero scartati senza che nessuno lo sappia. Entrano solo col pulsante, poi valgono osservazione, prova e conferma come per ogni altro indirizzo.

### Modificato
- Collector di traffico **0.3.0**: per ogni coppia di interfacce tiene i 12 servizi più grossi della finestra, il resto in una riga sola; i totali non cambiano. README coi passi per lo Stormshield (dal manuale, non ancora provati).

## Non rilasciato — Porte degli switch: due viste, per switch e per apparato (01/12/2026)

### Modificato
- La pagina **Porte degli switch** è rifatta in due viste. **Per switch**: l'elenco degli apparati con porte e, per quello scelto, ogni porta con chi c'è attaccato (nome, tipo, IP, VLAN), le porte che vanno a un altro switch e quelle con più apparati. **Per apparato**: si cerca per nome, IP o MAC e si leggono switch e porta. Perché: Riccardo, 01/12: «fornisce dati assolutamente non comprensibili… mi aspetterei un sistema che mi mostra gli apparati e la porta dello switch a cui sono collegati, o gli switch e che device sono collegati». Prima c'erano un elenco di 851 «oggetti», di cui 509 non più in rete, e una scheda «Porte» col solo numero dei MAC.
- Di serie si vede solo ciò che è in rete adesso e ha una porta; due caselle fanno comparire il resto. «Non so la porta» porta il motivo in parole. Spariscono le sigle Certa / Spiegata / Da capire / Non so dalle tabelle (restano nel dettaglio).
- La testata dice quanti apparati danno dati sulle porte e quali no: prima un apparato mai letto aveva solo porte «vuote».
- Ogni apparato porta la data della sua ultima tabella dei MAC: chi è fermo oltre la soglia è segnato «dati vecchi», chi lo è da più di una settimana sta nel gruppo «Non più letti», fuori dai conti. Perché: Riccardo, 01/12: «ci sono dati vecchi»; erano due switch dismessi ancora in archivio e un nodo spento.
- Nella vista **Per apparato** il tipo è la prima colonna, a parole, e l'elenco si apre ordinato per tipo; c'è la tendina «Tutti i tipi» e il tasto destro filtra per Tipo, Switch, Porta e VLAN come nella pagina Apparati. Perché: Riccardo, 01/12: «è più caotica, servirebbe più chiaro il tipo e i filtri sul tipo e l'uso del tasto destro per i filtri».

### Rimosso
- La scheda «Rotte» di questa pagina: le rotte stanno già nella scheda del router.

## Non rilasciato — Credenziali: Controller di rete e Password manager a menu, testate a parole (01/12/2026)

### Modificato
- «Credenziali» e «Controller di rete» stanno dentro **Network**, blocco «Con cosa si legge» (Riccardo, 01/12: «sono parte di network»); «Password manager» (prima scheda «Archivio») è una voce di primo livello; la pagina Credenziali non ha più schede. Perché: i controller hanno un dato loro, e l'archivio delle password è un prodotto a sé (Riccardo, 01/12: «potrebbe stare completamente fuori come VA e altri moduli»). Supera la scelta del 30/11 (Archivio scheda di Credenziali). Gli indirizzi non cambiano.
- **Credenziali**: due riquadri al posto di titolo, descrizione e «Elenco credenziali» (la stessa cosa detta tre volte): quante voci sono in uso, col filtro sulle non usate, e dove nessuna credenziale entra, con l'elenco. Colonna nuova «Esito delle prove». «Test» si chiama «Prova», come nei controller; «Modifica» ed «Elimina» sono pulsanti scritti.
- **Controller di rete**: due riquadri, se i controller rispondono e cosa portano.

### Aggiunto
- `GET /api/credentials/esiti`: su quanti oggetti ogni voce entra o fallisce e chi è rimasto senza un accesso che funziona. Sola lettura di ciò che i giri scrivono già; non prova e non scrive niente.

## Non rilasciato — Topologia: due pagine a menu e testate a parole (01/12/2026)

### Modificato
- «Porte degli switch» (prima scheda «Porte», pagina «Mappa porte») e «Indirizzi e MAC» (prima scheda «Tabella ARP») sono voci di **Network**, sotto Topologia nel blocco «Com'è collegata». Topologia resta con Mappa, Tavola di cablaggio e, staccata, Dati della mappa. Perché: hanno un dato loro, e in una scheda non si trovavano (Riccardo, 01/12: «nascondere le cose in un tab le rende ancora più difficili»). «Porte degli switch» e non «Porte»: sotto c'è già «Porte e servizi». Gli indirizzi non cambiano.
- **Mappa**: tre riquadri a parole in cima (apparati collegati e isolati, collegamenti non visti, vicini non riconosciuti), coi numeri che stavano solo in «Dati della mappa»; la barra dei comandi sta su una riga, con le caselle sotto «Mostra», l'orientamento in un menu, Stampa e draw.io sotto «Esporta». «Testa» si legge «Parte da».
- **Porte degli switch**: tre riquadri al posto della riga «Calcolo acceso · …» e delle quattro tessere con le sigle; «Guarda» e «Quali» filtrano l'elenco.
- **Indirizzi e MAC**: due riquadri, da dove si legge e da quanto, e quanti MAC hanno cambiato indirizzo, col filtro «Mostra solo questi». Prima la pagina non diceva se la lettura funzionava.

### Aggiunto
- In «Dati della mappa» gli elenchi «Apparati isolati» e «Vicini annunciati che non riconosco»: prima c'era solo il numero.

## Non rilasciato — Menu Network: Cambiamenti e Classificazione a menu, tre blocchi (01/12/2026)

### Modificato
- «Cambiamenti» e «Classificazione» (prima scheda «Attribuzione») sono voci di **Network**; «IP esclusi» è una scheda di **Config**; la pagina Apparati non ha più schede in cima. Perché: Riccardo, 01/12: «nascondere le cose in un tab le rende ancora più difficili». Il numero dei cambiamenti da vedere sta ora sulla voce «Cambiamenti». Gli indirizzi non cambiano.
- Network è diviso in tre blocchi: «Cosa c'è» (Subnet, Apparati, Classificazione, Software, Active Directory), «Com'è collegata» (Topologia), «Cosa succede» (Cambiamenti, Porte e servizi, Traffico, Rete rilevata).

## Non rilasciato — DatIA Mon: «Cruscotto», tolta «Configurazione» (01/12/2026)

### Modificato
- Nel menu **DatIA Mon** la voce «Pagina del cliente» si chiama **«Cruscotto»** (Riccardo: «non si può né vedere né raccontare»). La voce «Configurazione» non c'è più quando il monitoraggio è acceso: portava alle impostazioni dei moduli, non a una configurazione del monitoraggio; ci si arriva ancora da Impostazioni › Moduli e dal pulsante nel pannello tecnico. A monitoraggio spento l'amministratore vede una voce sola, «Attiva nei moduli».

## Non rilasciato — Menu: «Rete» in tre voci sotto Network, «Honeypot» (01/12/2026)

### Modificato
- La voce «Rete» di Sicurezza non c'è più: sotto **Network** ci sono tre voci, una per fonte: «Porte e servizi» (le scansioni di IPAM), «Traffico» (collector e flussi degli apparati), «Rete rilevata» (la sonda sul trunk: allarmi, VLAN e indirizzi, apparati annunciati, chi raggiunge cosa). Perché: sono dati di rete, e la fila di sei schede in cima a ogni pagina metteva in fila tre fonti diverse; Riccardo: «si potrebbe separare in voci dedicate». «Porte e servizi» e «Traffico» non hanno più la fila di schede in cima. Il numero degli allarmi segue «Rete rilevata». Gli indirizzi delle pagine non cambiano.
- «Esche e tentativi» si chiama **«Honeypot»** (Riccardo: «anche se è inglese è più chiaro»).

## Non rilasciato — Traffico: la testata in tre riquadri a parole (01/12/2026)

### Modificato
- In cima alla pagina Traffico, al posto della riga dei collector («tutti con Zeek», «ultimo contatto … (il più vecchio)», «copertura 99.9% (…)»), della riga degli avvisi e della fascia con un'etichetta per ogni rete in apprendimento, ci sono tre riquadri in una riga: «Collector in ascolto» (quanti rispondono e chi no, da quando), «Dati persi negli ultimi 7 giorni», «Avvisi sospesi: IPAM sta ancora imparando». Perché: Riccardo non capiva più la testata («non le capisco io che sto sviluppando il sistema»). Il secondo e il terzo compaiono solo se hanno qualcosa da dire. Motore, ultimo contatto e copertura restano, collector per collector, nella scheda «Collector e controlli», dove l'elenco di chi è in apprendimento è ora una tabella.

## Non rilasciato — Esposizione: lo Stormshield legge anche il filtro (01/12/2026)

### Modificato
- Le pubblicazioni NAT dello Stormshield ora passano dalla politica di filtro dello slot attivo, letta in ordine come la legge il firewall: blocchi per paese e per reputazione, aperture solo ad alcune sorgenti, blocco finale. Il voto scende se la pubblicazione è aperta solo a pochi paesi o a sorgenti precise, e il motivo dice chi arriva e cosa incontra prima. Perché: il NAT da solo segnava come aperte a tutti pubblicazioni che il filtro limita (Riccardo: «ci sono molti blocchi geoip e siti precedenti alla pubblicazione»). Amministrazione e SSH tengono conto delle regole implicite, che passano prima del filtro.

## Non rilasciato — Sezione Rete: le voci raggruppate per fonte (01/12/2026)

### Modificato
- Le schede in cima alle pagine di Rete sono ora in tre gruppi che dicono **chi porta il dato**: «IPAM scansiona» (Porte e servizi), «Sonda sul trunk» (Chi raggiunge cosa, Allarmi di rete, VLAN e indirizzi, Apparati annunciati), «Collector e apparati» (Traffico). Perché: i gruppi di prima («Provate dalla sonda», «Viste in ascolto») dicevano il modo e mescolavano le fonti, e Riccardo non li capiva più («non le capisco io che sto sviluppando il sistema»); la matrice «Chi raggiunge cosa» la fa la sonda sul trunk, non le scansioni. Gli indirizzi delle pagine non cambiano.

## Non rilasciato — Subnet: la mappa delle reti, una casella per indirizzo (01/12/2026)

### Aggiunto
- **Archivio: il secondo fattore si accende e si spegne dalla pagina** (Riccardo, 01/12: «per la scelta se usare la 2fa vorrei una opzione da attivare, così sarò autosufficiente»). Scheda «Accessi e codice», col codice dell'amministratore dell'archivio; il cambio va nel registro con il nome; la riga nel file d'ambiente resta e, se c'è, vince. Il riquadro dice chi resterebbe fuori perché non ha la verifica in due passaggi.
- **Pagina Subnet, vista «Mappa»** (Riccardo, 01/12/2026: «una rappresentazione network per network… se una rete sarà maggiore di /24 verrà spezzata nelle zone /24 popolate, nascondendo le altre»). Un blocco per rete, due per riga a schermo largo: nome, VLAN, CIDR, gateway col suo stato, conteggi, ultima scansione, «Scansiona» e il menu «⋯» (apri e modifica, assegna credenziali, esporta CSV, elimina). Sotto, una casella per indirizzo, 64 per riga: così si vede **dove** sono gli host, non solo quanti, e ogni casella occupata apre il suo host. Si è scartata la riga unica (256 caselle da 5 px: le righe dell'offline non si leggono) e la casella da 4 indirizzi del trunk (mescola quattro host). Le reti più grandi di /24 mostrano una griglia per ogni zona /24 con host e contano le vuote, che «Mostra le zone vuote» elenca come intervalli; le reti più piccole hanno solo le caselle che esistono. Stati per forma e luminanza (Riccardo è daltonico): pieno = online, a righe = offline, grigio col bordo = sconosciuto, giallo col bordo scuro = gateway, vuoto = libero.
- Vista «Elenco»: colonna **Occupazione** con la barra a tratti della Dashboard, e la sua legenda.

### Cambiato
- **Barra in cima alla pagina Subnet su una riga sola**: schede Mappa | Elenco, i numeri dell'istanza, ricerca (nella Mappa anche per indirizzo IP), ordinamento e «Solo con offline», a destra le azioni. Niente più titolo e sottotitolo visibili: lo spazio in alto serve alle reti.
- **«Reti viste, da confermare» si apre dal pulsante giallo «Da confermare N»** in cima, non più da un riquadro in fondo alla pagina: sotto la mappa non lo trovava nessuno.
- Guida della pagina (`docs/manuale/pagine/networks.md`) riscritta sulle due viste, con le schermate rifatte (barra, mappa, menu della rete, tabella, selezione, reti da confermare).
- Nella mappa il titolo di una zona /24 apre la pagina della subnet con i soli host di quella zona (`?zona=`), e il filtro si toglie come gli altri.

## Non rilasciato — Protezione accanto alle Impostazioni (01/12/2026)

### Cambiato
- **Menu: «Protezione» sta in fondo, accanto a Impostazioni e Config; sotto Sicurezza resta «Esche e tentativi»** (Riccardo, 01/12/2026: «riguarda più la protezione di IPAM, quindi nelle impostazioni, anche se è importante; al limite le esche e i risultati sono sotto sicurezza»). Stato della protezione, Porte presentate, Chi può collegarsi, Utenti, Sistemi remoti, Moduli e container parlano dell'installazione; Esche e Tentativi e blocchi dicono chi prova a entrare. Gli indirizzi delle pagine non cambiano.

## Non rilasciato — Traffico: tipi di traffico e apparati che mandano i flussi, a schermo (01/12/2026)

### Aggiunto
- **Tipi di traffico** nella scheda «Chi parla con chi»: una barra e tredici tasselli (File e condivisioni, Backup, Web, Accesso, Controllo remoto, Database, Voce e video, Posta, Nomi e rete, Impianti, Gestione, VPN, Altro) che filtrano reti, host e coppie; fra reti la barra dei tipi e «Il più grosso» al posto dei tre servizi a testo; nelle coppie le colonne «Tipo» e «Visto da» (copia o flussi) col filtro. Perché: Riccardo vuole vedere che cosa passa da una rete all'altra, non solo quanto. Il tipo viene da protocollo e porta: è una stima, e ciò che non si riconosce resta visibile come «Altro». Quattro colori per daltonici per tre trame, sempre col nome accanto.
- Scheda «Collector e controlli»: colonna «Flussi dagli apparati» per collector, riquadro «Apparati che mandano i flussi» (stato, protocollo, campionamento, ultimo flusso, fine dell'apprendimento), le interfacce dell'apparato scelto e il pannello «Far mandare i flussi a un collector» coi comandi da copiare per i MikroTik. IPAM non scrive sull'apparato.
- Nella fascia «In apprendimento» compaiono anche le fonti di flussi ancora nei loro 14 giorni.

## Non rilasciato — Flussi dagli apparati: Traffic Flow dei MikroTik letto e comandi proposti (01/12/2026)

### Aggiunto
- Per un MikroTik in inventario e un collector, IPAM dice com'è messo Traffic Flow (spento, verso altri, verso questo collector, timeout lungo, destinazione disattivata) leggendolo dall'ultima copia della configurazione, e prepara i comandi da copiare per accendere e per togliere, più la riga `ESPORTATORI` per il collector (`GET /api/traffico/apparati/proposta`). Perché: senza, i comandi stavano solo nel README e ognuno li riscriveva a mano. IPAM propone e basta: non scrive sull'apparato.
- I comandi non disattivano né riattivano mai una destinazione, e per togliere spengono e riaccendono Traffic Flow: è la trappola trovata il 01/12 su RouterOS 7.24, con una prova che lo tiene fermo.

## Non rilasciato — Flussi dagli apparati: apprendimento per fonte e lettura in IPAM (01/12/2026)

### Aggiunto
- Una fonte di flussi (NetFlow/IPFIX, sFlow) appena arrivata da un collector ha **14 giorni di apprendimento suoi**: le sue righe entrano nelle abitudini ma l'unico avviso che fanno è «host non censito», e non entrano nel giudizio sul volume. Perché: il 01/12 i flussi del router di core di Domarc hanno fatto nascere 10 avvisi in 18 minuti (`vlan_chiuse`, `volume`), perché il router vede traffico che la copia sui nodi non vede. La copia (`mirror`) resta com'era.
- IPAM legge dal collector gli apparati che mandano flussi e i byte per coppia di interfacce (`traffico_apparati`, `traffico_apparati_porte`, 90 giorni), li lega all'inventario per indirizzo e li espone su `GET /api/traffico/apparati`. Chi non è in inventario resta in elenco; un collector di prima (senza la rotta) non è un errore.

## Non rilasciato — Flussi dagli apparati nel collector di traffico (01/12/2026)

### Aggiunto
- Collector di traffico: i flussi esportati da router, firewall e switch (NetFlow v5/v9, IPFIX, sFlow) portano ora **l'apparato che li ha mandati e le interfacce d'ingresso e d'uscita**. Perché: Riccardo vuole la stessa struttura dei flussi vista «dagli oggetti di rete», e senza l'apparato due router sulla stessa strada si sommavano. Fra apparati vale il massimo, non la somma. Rotta nuova `GET /v1/apparati`, apparati visti in `/v1/stato`.
- Elenco chiuso di chi può mandare (`ESPORTATORI` in `collector.env`), applicato tre volte (nftables, file degli ammessi di pmacct, scarto nel servizio): prima `nfacctd` accettava flussi da chiunque arrivasse alla porta. Con l'elenco vuoto i ricevitori non partono.
- `FLUSSI=netflow,sflow` (tutti e due insieme) e `installa.sh --solo-flussi` per le sedi senza copia del traffico. Col profilo avanzato (Zeek) i file dei flussi ora si leggono: prima restavano nella cartella.
- Nel README i comandi per MikroTik e la trappola trovata in prova su RouterOS 7.24: disattivare o togliere una destinazione di Traffic Flow non ferma l'invio.

## Non rilasciato — Esposizione verso internet vista dal router (01/12/2026)

### Aggiunto
- **Archivio: cinque schede, l'uso separato dall'amministrazione** (Riccardo, 01/12: «sono parti separate: la gestione della cartella delle password da quella di amministrazione e di gestione dei gruppi. Usa dei tab»). «Credenziali» per l'uso di tutti i giorni; «Cassette e membri», «Accessi e codice» (il codice dell'amministratore si scrive una volta e si cancella dopo 5 minuti), «Copie e importazione», «Registro» con filtro. Le caselle di codici e password sono testo mascherato: il browser non ci mette più la password salvata.
- Sicurezza › Esposizione (solo amministratore): cosa i router e i firewall MikroTik e Stormshield aprono verso internet (port forward e pubblicazioni NAT, UPnP, servizi di gestione, DNS e proxy aperti, server VPN), ognuno con un voto (pericolo, attenzione, ok) e il motivo. È una voce a sé per tutta l'installazione, non un riquadro nella scheda dell'apparato (Riccardo, 01/12): le voci uguali su più apparati diventano una riga sola con l'elenco degli apparati, e un apparato che pubblica la stessa cosa su più linee compare una volta con le linee insieme. Si legge dalle ultime copie della configurazione, quindi nessun accesso nuovo agli apparati e nessuna tabella. Vulcan vede l'esposizione da fuori; questa dice cosa gli apparati aprono da dentro. Le prove usano configurazioni inventate (il repo è pubblico).

## Non rilasciato — Avviso al cambio di configurazione e copia dei database prima dell'aggiornamento (30/11/2026)

### Aggiunto
- Copie della configurazione: interruttore «avvisami quando cambia» accanto alle copie automatiche (spento di serie). Quando una copia automatica trova la configurazione cambiata, parte un messaggio sui canali delle notifiche (email, webhook) con apparato, righe aggiunte e tolte e sezioni toccate, mai i valori: il messaggio esce dall'installazione. Senza avviso, un cambio lo vedeva solo chi apriva la tab.
- `scripts/update.sh` copia i database che l'app migra (hub, ipam, tenant) in `data/copia-pre-aggiornamento/` prima del riavvio, con `VACUUM INTO` (coerente col servizio acceso). Il ritorno automatico rimetteva la build vecchia ma non i dati; ora c'è la copia per tornare indietro anche con quelli. Una copia sola, sovrascritta; senza sqlite3 o con meno del doppio dello spazio la copia si salta e lo stato dell'aggiornamento lo dice.

### Corretto
- Nel confronto le sezioni ini dei file Stormshield portano il nome del file (`./ldap [Config]`): da sola `[Config]` compare in decine di file e non diceva dove.

## Non rilasciato — Copie Stormshield più pulite (30/11/2026)

### Corretto
- Copie della configurazione Stormshield: `UpdPwd` (politica No/Can/Must) e `MinTokenLifeSpan` (durata) non sono più mascherati come segreti, perché sono impostazioni da leggere nel confronto.
- Confronto fra versioni a tratti, file per file: con più di 3.000 righe cambiate in tutto (il 30/11 sullo Stormshield, 9 file tolti, 3.251 righe) mostrava l'intera configurazione come tolta e riaggiunta. Il tetto ora vale per tratto, e la memoria del confronto non cresce più con la lunghezza del testo.
- Lo scarico salta le copie di riserva del firewall (`*.orig`, `network.g2.5`) e le pagine HTML di blocco del filtro web: cambiavano senza essere configurazione e sporcavano il confronto.

## Non rilasciato — Dati ESET delle postazioni letti da DA-Link (17/11/2026)

- **Copie della configurazione di router e firewall, con le versioni e il confronto** (Riccardo, 30/11/2026, idea presa da rackward). Prima la tab «Configurazione» dei MikroTik leggeva l'export solo in diretta e non ne teneva copia: non si poteva sapere cosa era cambiato. Ora, per MikroTik e Stormshield in SSH e solo per l'amministratore, «Leggi adesso» salva la configurazione e una versione nuova nasce solo quando qualcosa cambia; il confronto affiancato mostra righe tolte (barrate) e aggiunte (marcate) per sezione. I segreti sono mascherati con 4 cifre di un'impronta HMAC (un segreto cambiato si vede, non si legge); la riga con data e ora dell'export MikroTik si toglie, altrimenti ogni lettura sembrerebbe nuova. Le copie automatiche col giro della scansione automatica nascono spente: le accende l'amministratore dalla tab. Si tengono le ultime 100 versioni per apparato. La lettura non passa dal motore di acquisizione, che per scelta non manda mai comandi di export. Stormshield: letti i file di testo di `/usr/Firewall/ConfigFiles`, non ancora provato su un apparato vero. Provato il 30/11 sul router DA-RT-CORE dell'IPAM 4.8: 530 righe, seconda lettura «uguale»; da lì `password-authentication` (impostazione sì/no) non si maschera più. Stormshield provato lo stesso giorno su SNS EVA2: la shell di `admin` è csh, quindi lo script gira in `/bin/sh`; 1.882 file, 52.334 righe, seconda lettura «uguale»; maschera estesa a `ServerKey` di `./ldap` (campi «…Key» con valore lungo) e tolta da timeout, scadenze, porte e protocolli.
- **Pannello frontale degli switch: le porte vengono dal catalogo del modello** (Riccardo, 30/11/2026, idea presa da rackward). Prima ogni switch era disegnato allo stesso modo e le SFP si indovinavano dal nome dell'interfaccia. Ora, se il modello è riconosciuto, il pannello mostra il nome di catalogo, quante porte ha per tipo, le gabbie ottiche raggruppate (SFP, SFP+, SFP28…), la classe PoE di ogni tratto e, tratteggiate col «?», le porte previste che lo switch non ha riportato; aggregati e VLAN non sono più disegnati come porte. Gli apparati non riconosciuti restano col disegno generico, marcato «disposizione approssimativa». I dati sono in `data/catalogo-porte.json.gz` (165 kB, 3.953 modelli dalla `devicetype-library` di NetBox, CC0, più le sigle UniFi dal catalogo pubblico Ubiquiti): l'appliance non scarica niente. La disposizione fisica non è nel catalogo: resta rame su due file. Ritocchi dello stesso giorno: la casella «Porte su» conta le prese del pannello (prima contava anche aggregati e VLAN: «29 / 78» su uno switch da 52 porte) e le scritte delle fasce PoE stanno allineate.
- **Voce VA: rapporto per apparato, scarico in CSV e scheda «Pianificate e ultime»** (Riccardo, 30/11/2026). Il rapporto si legge anche per apparato e si scarica intero coi filtri di adesso; la nuova scheda dice per ogni rete cosa è pianificato, cosa gira e com'è finita l'ultima scansione. Corretta anche la prova del manuale, rotta dalla v0.9.1384: mancava la guida della pagina nuova.
- **Voce VA: scheda «Rapporto» e schede tutte nella fila in alto** (Riccardo, 30/11/2026: «un suo report delle vulnerabilità dedicato che confluirà comunque sotto findings»). Il rapporto mostra solo ciò che ha trovato il VA di Edge, con la sua gravità e i suoi apparati (`/api/vulnerabilities?motore=edge`), e «Apri in Findings» porta là già sul motore Edge. I tre modi di lanciare una scansione, prima una seconda fila dentro la pagina, sono schede della voce.
- **Menu: «VA» è una voce a sé, allo stesso livello di Network e Sicurezza** (Riccardo, 30/11/2026: «essendo un pacchetto separato»). Prima era la scheda «VA dall'Edge» dentro Scansioni; ora Scansioni è la sola pagina delle scansioni interne. La voce è grigia sulle installazioni senza Edge. L'indirizzo della pagina non cambia.
- **Menu: «Credenziali» è una voce a sé, sotto Network e Sicurezza, e «Archivio» è una sua scheda** (Riccardo, 30/11/2026). Prima Credenziali stava dentro Network e l'Archivio dentro Sicurezza e in coda a Protezione: le credenziali si cercavano in tre posti. Gli indirizzi delle pagine non cambiano.

### Corretto
- **Archivio: il browser non riempie più le caselle delle password** (30/11). Riccardo si è dato l'accesso sull'IPAM e la password provvisoria risultava sbagliata: Chrome ignora `autocomplete="off"` sui campi password e ci mette la password salvata per DA-IPAM. Ora le caselle dell'archivio sono segnate come «password nuova» (ignorata anche da 1Password, LastPass, Bitwarden) e c'è «Mostra quello che scrivo».
- **Aggiunta in massa a Zabbix: il passo vale anche tra una finestra e l'altra** (26/11). «Riprendi la coda» ripartiva da zero col conto delle chiamate e il centro (10 scritture al minuto) ne rifiutava metà; ora gli istanti delle chiamate stanno nella coda salvata. Le righe appena aggiunte restano visibili come «Aggiunto ora» finché il centro non le mostra, e l'abbinamento con gli host di Zabbix prova anche hostname e nome personale (un apparato che il centro diceva «c'è già» restava «Da aggiungere»).
- **Collector: «nome conteso» scattava quando rispondeva il server dei nomi** (26/11). DA-DC01 fa da WINS e risponde, anche alle registrazioni orarie, per i nomi degli altri: la stampante `hpe90e6b` sembrava contendersi il nome col controller di dominio, 38 volte in tre giorni. Le risposte col bit «RA» (le dà solo il server dei nomi) non si guardano più; IPv4 e IPv6 si ricordano a parte, perché la stessa macchina risponde in NetBIOS dal suo IPv4 e in LLMNR dal suo `fe80::`.
- **`rilascia-main.sh` si ferma se non è la copia di `origin/dev`** (26/11). Lanciato da una copia del Mac indietro di 71 commit, il vecchio script aveva pubblicato `main` senza la build firmata per le appliance; ora confronta sé stesso con `origin/dev` e indica il comando da una copia aggiornata.
- **Protezione: il filtro guarda solo i tentativi di aprire una connessione** (26/11). Acceso sull'hub per nove ore, aveva contato 19.000 pacchetti sulle porte fuori dai gruppi e messo fra chi «resterebbe fuori» 256 indirizzi su ognuna di quattro porte alte: erano le risposte alle scansioni a pacchetti grezzi che partono dalla macchina stessa. Le scansioni non ne soffrivano (lo scanner legge le risposte prima del filtro, provato sul laboratorio), ma l'elenco e i contatori si riempivano di rumore. Ora un pacchetto TCP che non è un SYN e un UDP verso una porta alta passano senza essere contati. In «Chi può collegarsi» il pulsante «Aggiungi il mio» diventa «Aggiungi quello da cui arrivo», con l'avviso che dietro NetBird, una VPN o un NAT è l'indirizzo dell'instradatore.

### Aggiunto
- **Archivio: cassette personali e condivise** (Riccardo, 30/11: «gestire le password per utente e condividere quelle che si decide di condividere con uno o più utenti»; ADR 0044). Ogni persona ha una cassetta personale; la Comune è l'archivio di prima; le cassette condivise le crea chi ha l'accesso e ne decide i membri, in sola lettura o in lettura e scrittura. Ogni cassetta ha la sua chiave e la riceve solo chi è membro; togliere un membro rifà la chiave. «Condividi» sposta una voce in un'altra cassetta. Il codice dell'amministratore dell'archivio apre tutte le cassette per ridare l'accesso. Il passaggio dall'archivio di prima avviene da solo alla prima apertura.
- **Archivio: tipo di accesso per voce e 2FA dei servizi** (Riccardo, 30/11: «il canale di collegamento, web, ssh, api, token, secretkey, nota… ssh key» e «memorizzare anche le 2fa di un servizio»). Ogni voce è Web, SSH, API, Chiave SSH o Nota sicura, con i suoi campi; le chiavi si caricano da file. La 2FA si salva come link `otpauth://` nel campo `otp` (il formato di KeePassXC, KeeWeb e Keepass2Android), anche letta dall'immagine del QR; il codice del momento lo calcola il server e ogni codice dato va nel registro. L'importazione porta le 2FA di KeePassXC e di KeePass 2.47 (`TimeOtp-*`). Le voci SSH si aprono con `ssh://`.
- **Archivio: l'indirizzo della voce apre il servizio** (Riccardo, 30/11: «avere il link per aprire i servizi»). In elenco e nel dettaglio l'URL è un link che si apre in una scheda nuova, senza dire al servizio da dove si arriva; solo http e https.
- **Archivio: installazione di prova senza il codice a 6 cifre** (Riccardo, 30/11: «per poter testare la UI dovresti abilitare una opzione per utilizzare l'archivio della password senza 2fa»). Spenta di serie; si accende solo dal file d'ambiente della macchina (`DA_ARCHIVIO_SENZA_SECONDO_FATTORE=1` e riavvio), mai dal browser. Toglie solo il secondo fattore: password principale e codice dell'amministratore restano. Accesa si vede: avviso fisso nella pagina, riga da sistemare nello Stato della protezione, righe nel registro quando viene tolta e rimessa.
- **Archivio: copie cifrate, storico, cestino, importazione e registro a schermo** (Riccardo, 26/11: «vorrei trovare un sistema per avere una copia cifrata sicura dell'archivio», poi «procedi con tutti i punti»). A ogni apertura e a ogni modifica DA-IPAM fa una copia cifrata dell'archivio verso una **chiave di recupero** che nasce con l'archivio, si vede una volta sola e non resta sulla macchina: chi ruba il disco o le copie non apre niente, e con quella chiave l'archivio rinasce su un'altra macchina con le password di prima (provato). «Scarica una copia» consegna un file KeePass normale protetto da una frase scelta al momento. In più: storico delle versioni con ripristino, spostamento fra gruppi, cestino in due passi, campi segreti in più, generatore, segni «password corta» e «uguale a un'altra» senza mostrarle, importazione di un file .kdbx, registro leggibile dalla pagina, riga «Copia dell'archivio» nello Stato della protezione. Gli allegati non ci sono.
- **Apparati di DatIA Mon: proponi i modelli, rinomina, segno «a mano», versione dell'agente** (26/11). Dopo la prova della coda 17 apparati su 18 erano entrati con «solo ping», e Riccardo ha chiesto «i modelli devi trovare tutti quelli che possono essere utili»: «Proponi i modelli…» elenca per ogni apparato tutti i modelli utili col perché (quelli a cui manca qualcosa si vedono e non si spuntano); «Rinomina…» con prova a vuoto riga per riga; «✎ a mano» accanto alla famiglia diversa da quella che DA-IPAM darebbe, con «Torna all'automatico»; versione dell'agente con ▲ se più vecchia del centro; «Togli» per modello nella scheda.
- **Archivio: un archivio KeePass per le persone, separato dalle credenziali che DA-IPAM usa** (Riccardo, 26/11: «un kdbx a disposizione degli utenti finali, slegato da quello di uso di ipam», «una password principale e un 2fa per accedere personale e una registrazione degli accessi»; ADR 0043). Voce «Archivio» sotto Sicurezza, visibile a chiunque sia collegato. Si apre con la propria password principale e il codice a sei cifre, si richiude da solo dopo 10 minuti senza gesti; ad archivio chiuso non si vede nemmeno un titolo. I segreti si chiedono uno per volta («Mostra 30 s», «Copia») e ogni lettura va nel registro. Dare, ridare e togliere l'accesso a una persona si fa solo col **codice dell'amministratore dell'archivio**, mostrato una volta alla creazione e sostituibile: il ruolo nell'installazione, superadmin compreso, non dà nessun potere. Scansioni e giri non lo leggono mai.
- **DatIA Mon › Apparati: «Sospendi», «Riattiva» e «Togli da Zabbix»** (Riccardo, 26/11: «manca un comando per rimuovere un oggetto da zabbix, alcuni device non sono più presenti e così evitiamo errori, almeno dovremo pensare di metterlo in offline pausa o eliminarlo»). Sospeso = resta in Zabbix con lo storico ma non viene interrogato e non dà allarmi; ha uno stato suo («‖ Sospeso») e il suo filtro. Togliere cancella anche lo storico: la conferma elenca i nomi, chiede una spunta e offre «Sospendi invece». La colonna e il filtro «Non visto da» segnalano chi è in Zabbix ma DA-IPAM non vede più da 14 giorni; niente viene sospeso o tolto da solo. Servono le rotte `stato` e `togli` del centro (DA-Zabbix, stesso giorno).
- **DatIA Mon › Apparati: l'aggiunta in massa a Zabbix va in coda** (Riccardo, 26/11, sul tetto del centro: «va bene 100»). Prima si sceglievano 50 apparati alla volta e oltre le dieci scritture al minuto le righe finivano in errore. Ora se ne scelgono fino a 500: la finestra va al passo del centro, dice quanto ci vuole e in quanti giorni, si ferma al tetto dei 100 al giorno e lascia «Riprendi la coda» nella pagina. La coda gira nel browser di chi la lancia: niente parte da solo.
- **DatIA Mon: scheda di lato dell'apparato e schede «Modelli», «Agenti», «Centro e proxy»** (Riccardo, 26/11: «gestione dei modelli e degli agenti, impostazioni varie… senza passare dalla UI di da-zabbix»). Un clic sulla riga apre a destra quello che si sa dell'apparato con le sue azioni. «Modelli» dice quali modelli il centro lascia collegare per famiglia e quanti apparati li hanno; «Agenti» è la stessa tabella ristretta a chi l'agente lo deve avere; «Centro e proxy» dice a quale centro si legge, se si scrive e come stanno i proxy, senza mostrare le chiavi.
- **DatIA Mon › Apparati: tabella nuova, punto d'ingresso della gestione di Zabbix** (Riccardo, 26/11: «la tabella è quasi un prototipo: non ci sono filtri, colonne modificabili, utilizzo del tasto destro, raggruppamenti gestibili»). Riga di schede della sezione, stato del centro in una riga con l'azione quando manca la chiave (al posto della fascia fissa), filtri per stato, famiglia, rete, marca, modello Zabbix, agente e credenziale, raggruppamento a scelta, colonne scelte e ordinate che restano salvate per utente, tasto destro con le stesse azioni dei pulsanti. Un fatto per colonna: il primo modello e «quanti altri» sono separati. Piano: `docs/superpowers/plans/2026-11-26-apparati-zabbix-punto-di-ingresso.md`.
- Manuale: tutte le 86 guide portate al livello di Apparati (voci prese dal codice: schede, pulsanti, filtri, colonne, menu della riga e del tasto destro, azioni su più righe, finestre e campi, sola lettura e amministratore, «Come si fa»), con le icone vere e le schermate ritagliate sulla zona. Lo script delle schermate nasconde da solo la fascia «Nuova versione disponibile» e non scambia più gli identificativi SNMP per indirizzi IP. Riccardo, 26/11: «sì, lancia i 4».
- Manuale: nel testo delle guide si scrive `icona:nome` o `tasto:nome` e compare l'icona vera del programma (da sola o dentro un pulsante), al posto della descrizione («la matita», «⋮»); le schermate si possono ritagliare sulla sola zona descritta (`ritaglio` nello script). Apparati e la guida comune rifatte così. Riccardo, 26/11: «servirebbe il simbolo e non la descrizione» e «solo la zona del display, non tutta la schermata».
- Manuale: la guida «Le parti comuni dell'interfaccia» (menu, menu dell'utente, schede, ricerca e filtri, colonne, tasto destro, selezione di più righe, segni e colori, messaggi), raggiungibile dall'indice e da ogni finestra del «?»; la guida di Apparati riscritta per intero come modello (tutte le colonne, le icone del Profilo, il menu della riga per ruolo, le azioni su più righe, esempi d'uso). Riccardo: le guide erano troppo povere di voci e non spiegavano schede, pulsanti e tasto destro.
- **Manuale per pagina: il «?» in alto a destra di ogni pagina apre la guida di quella pagina** (Riccardo, 26/11: «quando si cambia un modulo si possa cambiare solo quella pagina del manuale», il manuale unico «è diventato gigantesco e probabilmente neppure più aggiornato»). Ogni guida è un file in `docs/manuale/pagine/` con le sue schermate in `public/manuale/`: voci, menu e pulsanti spiegati uno per uno, segni numerati sulla schermata. /manual si apre su «Il prodotto», che spiega cosa fa DA-IPAM e rimanda alla guida di ogni voce del menu; il manuale unico passa in Archivio. Le schermate le rifà `scripts/manuale/schermate.cjs`, una guida alla volta, su un IPAM vero in sola lettura e con IP, MAC, email e nomi dei PC finti, perché il repo è pubblico. Una prova fallisce se una pagina nuova non ha la sua guida. Il pulsante «Come si usa» delle schede lascia il posto al «?», e i suoi testi passano nelle guide.
- **Le appliance scaricano IPAM già compilato e firmato invece di compilarlo** (Riccardo, 26/11: «IPAM precompilato»; ADR 0042). Su un G2 limitato a 8 GB la compilazione nella VM da 4 GB portava lo swap a 1,76 GB, e quella del `dev` attuale finiva per memoria esaurita. `rilascia-main.sh` fa compilare GitHub Actions su `rilascio/<versione>` e firma il tag `build-<commit>` con gli sha256; `update.sh` scarica e controlla, altrimenti compila come prima. Prova sul laboratorio: aggiornamento in 24 s, RAM disponibile mai sotto 2,9 GB.
- **Protezione: «Esche» e blocco di un indirizzo** (Riccardo, 25/11: «sistema di honeypot… log di chi si collega… ban»; contrasto solo difensivo, ADR 0041). Sette finti servizi (FTP, Telnet, SMB, SSH, MySQL, RDP, pagina di login) che si accendono dalla scheda «Esche»: li serve un processo a parte senza privilegi, che risponde il minimo e non conserva mai la password provata, solo quanto era lunga. Chi li tocca compare in «Tentativi e blocchi» e, sopra tre contatti in dieci minuti, fa partire un avviso. Da lì una persona blocca un indirizzo per 1 ora, 24 ore o 7 giorni, lo sblocca, o lo mette fra i «mai bloccati»; NetBird/DA-Link, la macchina stessa, i «sempre ammessi» e chi sta lavorando non si bloccano. Il blocco automatico non c'è, per scelta.
- **Protezione › Utenti: «Solo da», un utente entra soltanto da certi indirizzi** (piano del 25/11, strato «ruoli al minimo»). Facoltativo e vuoto di serie: chi non lo usa entra come prima. Con un elenco, una password giusta da un indirizzo fuori elenco viene rifiutata come una sbagliata e finisce fra i tentativi; NetBird/DA-Link passa sempre. Chi cambia il proprio elenco non può togliersi l'indirizzo da cui sta lavorando. La scheda mostra anche da quale indirizzo è entrato ognuno l'ultima volta.
- **Protezione: «Tentativi», chi ha provato a entrare senza riuscirci** (Riccardo, 25/11: «fornendo anche sistemi di alert delle tentate violazioni»). Un elenco solo per i login falliti della pagina, i tentativi su SSH e gli indirizzi scartati dal filtro di rete, con l'indirizzo e i nomi provati (mai una password). Quando un indirizzo supera la soglia in dieci minuti parte un avviso sulle notifiche già configurate (email, webhook), al più uno l'ora per indirizzo; la macchina stessa non conta, perché lo Scanner-Edge prova le credenziali anche su di lei. Il registro degli accessi ora scrive anche da quale indirizzo.
- **Protezione: «Chi può collegarsi», il filtro degli accessi all'installazione** (Riccardo, 25/11: «impostando filtri sugli ip che possono collegarsi e le porte presentate»; ADR 0041). Elenchi di indirizzi per gruppo di porte (pagina web, SSH, console dei moduli, ricezione dati), NetBird/DA-Link sempre ammesso. Nasce spento: «Metti in osservazione» conta chi resterebbe fuori senza scartare nessuno; «Applica in prova» chiude per due minuti e senza conferma rimette le regole di prima; dalla console `scripts/accessi/da-ipam-accessi.sh spegni` toglie tutto. Le regole stanno sul prerouting, prima di Docker, perché le porte pubblicate dai container non passano dalla catena di ingresso.
- **Reti viste dai collector come quelle viste dal trunk** (Riccardo, 25/11: «le reti viste dal collector non vengono presentate come le VLAN viste dal trunk diretto»). In «VLAN e indirizzi» si sceglie da dove si ascolta: la sonda trunk o i collector di una sede; le sedi non si mescolano. «Reti viste, da confermare» comprende anche i collector e dice chi vede ogni rete; quelle da un indirizzo solo stanno in un gruppo chiuso. «Porta in DA-IPAM» crea la rete e gli host già visti, con MAC e nome e senza credenziali; in una rete già censita «Aggiungi gli host che mancano». Solo ARP e DHCP: il traffico instradato farebbe sembrare della sede ogni rete di passaggio. Il collector ascolta soltanto, quindi niente giro ARP.
- **Protezione dell'installazione: cinque schede che dicono cosa è chiuso e cosa resta debole** (Riccardo, 25/11: «vorrei garantire che gli ipam installati non siano facilmente vulnerabili chiudendo ogni strada di accesso»; ADR 0041). Sotto Sicurezza la voce «Protezione», solo per gli amministratori: Stato della protezione (una riga per strato con gravità e rimedio), Porte presentate, Utenti, Sistemi remoti, Moduli e container. Prima tappa: si guarda soltanto, niente viene chiuso né cambiato sulla macchina; il filtro degli accessi arriva con la tappa dopo.
- **Collector anche dove le VM stanno su un bridge senza schede fisiche** (Riccardo, 25/11: «una sonda sul server Proxmox in OVH»). Su DA-PX-OVH copiare la scheda del nodo non mostrerebbe niente: `collector-mirror.sh` ora può copiare ciò che entra nel bridge da ogni porta, ogni pacchetto una volta, anche fra VM dello stesso nodo, e copre da solo le porte delle VM che ripartono. Le VM da non guardare si escludono per porta, VLAN e rete. I nodi di Dalton restano come sono.
- **Traffico: il grafico delle 24 ore si legge anche con un'ora di backup** (Riccardo, 25/11). Il backup notturno (516 GB in un'ora) schiacciava tutte le altre. Ora traffico interno ed esterno sono due colonne affiancate sulla stessa scala, e le ore che superano di oltre 3 volte quella subito sotto (al massimo tre) si tagliano, col valore vero scritto sopra.
- **Traffico: DA-GEO si collega con una procedura guidata** (Riccardo, 25/11: «un riquadro in fondo non visibile è difficile da vedere… la procedura deve essere facile e guidata»). In cima a «Verso l'esterno» una striscia dice se le destinazioni sono controllate. «Collega DA-GEO» apre tre passi: si mostra un numero, si conferma in DA-GEO, IPAM ritira il codice da solo e scarica le liste. Prima il codice andava trovato dentro i comandi MikroTik e incollato in un riquadro in fondo alla pagina. Le due tessere e i due filtri sono diventati i pulsanti della striscia, le liste stanno sotto «Gestisci»; il codice a mano resta.
- **Traffico: liste di DA-GEO in IPAM** (Riccardo, 24/11; scheda «Verso l'esterno»: due tessere, due filtri, il segno accanto alla destinazione e il riquadro «Liste di DA-GEO» per gli amministratori). Le destinazioni esterne si confrontano con le stesse liste che i firewall scaricano da DA-GEO: avviso «Indirizzo compromesso» quando un host apre una connessione verso una lista di reputazione, e quante destinazioni taglierebbe il geoblocking. Si scaricano le liste intere e si cerca in locale: nessun indirizzo esce. Una lista arrivata a metà non sostituisce quella buona.

### Corretto
- **Chi è in sola lettura non vede più i pulsanti che cambiano dati** (Riccardo, 26/11: «sì, sistemali»). Il giro delle guide del manuale aveva trovato Nuovo, Elimina, Sincronizza, Salva, scansioni e installazioni attivi per il ruolo di sola lettura in una trentina di pagine (Credenziali, Subnet, Active Directory, Dispositivi, scheda dell'oggetto, Attribuzione, Reti dal trunk, Alert sicurezza, Health AD, ESET, Notifiche, moduli, Classificazioni, Profili SNMP, Sorgenti DHCP, inventario, Servizi, Patch Management): il server li rifiutava già (`requireAdmin`), ma il pulsante prometteva un'azione che non c'era. Ora sono nascosti (`SoloAdmin`, `useEAdmin`), i campi delle impostazioni si leggono senza modificarli e Trasferimento dati dice che è riservata agli amministratori.
- **Collector: «nome conteso» scattava sulle risposte di stato NetBIOS** (25/11). La risposta al nome `*` (quella di `nbtstat`) la dà ogni macchina, e due macchine diverse sembravano contendersi un nome: 229 avvisi su 231, a gravità alta. Ora non si guarda.
- **Traffico: «IP doppio» su un apparato con più schede** (25/11). Un nodo Proxmox risponde in ARP anche col MAC di un suo bridge: la stessa coppia di MAC su tre reti dava tre avvisi di gravità alta. Se la coppia risponde in due reti /24 diverse l'avviso resta, ma a gravità bassa e con la sua frase; un conflitto vero resta alto. La gravità di un avviso ora si aggiorna quando il fatto si rivede.
- **Collector: una scansione di tutte le porte lo faceva uccidere per memoria** (24/11). Su DA-PX-03 e DA-PX-05 una scansione partita da IPAM ha scritto un `conn.log` da 498 MB in cinque minuti e `collector-traffico` è ricaduto sullo stesso file finché il sorvegliante ha rimesso il profilo leggero. Ora le sonde note (`SONDE_NOTE` in `collector.env`) non si scrivono già in Zeek e non si contano nel leggero, e ogni finestra ha un tetto sulle coppie e sulle righe in memoria: oltre, le porte di quel client finiscono nella porta 0 coi totali giusti, e IPAM lo mostra come «dati persi». Misura sul registro vero, senza sonde note: 33 MB e 5 secondi.
- **Traffico: «MAC cambiato» diviso in tre, con meno rumore** (Riccardo, 24/11). Finiva nello stesso avviso lo switch che risponde col MAC della gestione, la scheda IPAM vecchia e il MAC già censito su un altro indirizzo. Ora il primo non avvisa, gli altri due hanno nome e frase propri e il loro interruttore per rete. Fra macchine virtuali lo stesso prefisso non conta come stesso produttore.
- **Traffico: l'archivio dei paesi si aggiorna da solo ogni mese** (Riccardo, 24/11). Andava riscaricato a mano e sarebbe invecchiato senza che nessuno se ne accorgesse. Il primo scaricamento resta a mano; poi ogni mattina si guarda se manca quello del mese, solo dove c'è un collector attivo. Se db-ip.com non risponde si tiene quello di prima e si ritenta il giorno dopo.
- **Tavola di cablaggio: le postazioni sono un testo sotto la porta** (Riccardo, 25/11: «non come box… non occupiamo posto inutile»). PC, notebook, thin client, tablet, e poi stampanti, telefoni e telecamere, censiti come apparati non hanno più un telaio: il nome sta sotto la porta a cui sono attaccati. Quelli senza una porta nota (senza fili, o dietro un altro apparato) stanno in un elenco chiuso in fondo, con dove sono visti. Anche l'elenco delle VM senza hypervisor ora è chiuso.
- **Tavola di cablaggio: le VM dentro il loro hypervisor** (Riccardo, 24/11: «non come oggetti separati che sono irriconducibili ad un cablaggio»). Una VM censita come apparato aveva un telaio suo, con porte e cavi che non esistono. Ora sta nel telaio del Proxmox (o altro hypervisor) che la contiene, accesa o spenta, col collegamento alla sua scheda; la ricerca la trova lì. Quelle di cui non si sa l'hypervisor stanno in un elenco in fondo. Sulla porta dello switch resta il cavo dell'hypervisor.
- **Tavola di cablaggio: nome dell'armadio sopra le sue righe** (Riccardo, 24/11). Gli apparati erano già raggruppati per armadio, ma non si leggeva quale. Ora la prima riga di ogni armadio porta il nome col percorso dentro la sede («CED › Armadio 1») e quanti apparati ha, in ordine di nome; in fondo «Senza armadio». Dove non ci sono armadi la tavola resta com'è.
- **Tavola di cablaggio: trovare e seguire un cavo** (Riccardo, 24/11). La ricerca porta sul risultato («2 di 7», frecce, Invio) e trova anche il client letto sulla porta: prima evidenziava soltanto, e con molti apparati il risultato restava fuori schermo. Il riquadro del collegamento sta fisso in basso a destra (in cima spingeva giù la tavola e non si vedeva), coi due capi come pulsanti che portano alla porta. Anche una porta senza cavo si clicca. Con le porte libere nascoste spariscono i telai vuoti, e la barra dice quanti.
- **Sicurezza › Rete: nomi che parlano, pagine uguali, «Come si usa»** (Riccardo, 24/11). Porte e servizi, Chi raggiunge cosa, Traffico, Allarmi di rete, VLAN e indirizzi, Apparati annunciati, in due gruppi: provate dalla sonda, viste in ascolto. Ogni pagina comincia con la riga di stato della fonte e i pulsanti, poi i numeri, poi il pannello; le spiegazioni lunghe sono passate nella finestra «Come si usa», una per scheda e per parte interna. Gli indirizzi non cambiano.
- **Topologia: tutte le pagine nella fila di schede in alto** (Riccardo, 24/11). «Tavola di cablaggio» e «Dati della mappa» erano collegamenti sottolineati accanto al titolo, un secondo livello sotto le schede; ora sono schede come Mappa, Porte e Tabella ARP. Tolto dalla Tavola il collegamento «Topologia», doppione della scheda Mappa. Tolta dalla Mappa anche la riga col solo titolo «Topologia»: lo dicono già menu e schede. Lo stesso in Sicurezza › Rete (Servizi di rete, Segmentazione, Traffico, Passiva): la riga di spiegazione e i pulsanti restano.
- **Traffico: in cima alla pagina una riga per collector** (23/11). Con cinque collector la testata era un elenco che spingeva giù le schede. Ora sono quattro riquadri di stato (accesi, ultimo contatto, copertura più bassa, problemi con il nome del collector); il dettaglio per collector, con copertura e motore, sta nella scheda «Collector e controlli». Un buco di dati conta come problema solo nei sette giorni dopo (Riccardo: «basta pochi box che indichino lo stato»).
- **Avvisi ESET da Wazuh senza il nome della macchina** (23/11). Sul Wazuh di DTS l'app di ESET scrive i campi vuoti come testo «null»: i 573 rilevamenti del firewall finivano in una riga sola con macchina «null». Ora «null» vale come assente e la macchina si cerca col suo identificativo ESET nella copia letta da DA-Link (su DTS era `srv-dc01.dts.local`); senza copia resta l'agente, come prima.
- **Collector: le connessioni fallite si vedevano solo sulle porte dell'elenco** (23/11, tappa 5). Sul banco del PX-NAS un servizio spento apposta sulla porta 8099 non compariva. Nel filtro di cattura la clausola del saluto TLS legge il primo byte dei dati: su un pacchetto senza dati (l'apertura o il rifiuto di una connessione) la lettura esce dal pacchetto e il kernel lo scarta senza guardare le clausole dopo. Quella delle aperture e dei rifiuti ora viene prima; una prova ne tiene l'ordine. Da ora il collector legge più pacchetti: misura su `DA-COLLECTOR-PX03` nel piano.
- **Traffico: gli avvisi contavano le scansioni di IPAM** (22/11). Sull'IPAM dell'ufficio, in due giorni, 2.156 avvisi tutti da guardare: 1.102 «host non censito» su 1.114 erano gli indirizzi che IPAM stesso aveva provato, e 172.238 righe di coppie su 193.128 erano le sue scansioni, finite anche nelle abitudini. Ora il traffico delle sonde note (gli indirizzi di IPAM, più quelle aggiunte con `PUT /api/traffico/sonde`) non si salva e non dà avvisi; «host non censito» guarda solo chi ha mandato pacchetti; «VLAN chiuse» non scatta senza una porta di servizio, dove non si sa chi ha aperto. Al primo giro si toglie il già salvato delle sonde e si rifanno gli avvisi ancora «nuova» di quei due tipi; quelli già segnati da una persona restano.

### Aggiunto
- **Tipo «workstation» per gli apparati, automatico dalla classificazione** (Riccardo, 23/11: «assolutamente da fare… i tipi devono essere presenti ed automatici»). Sul 70791 i PC creati dagli apparati automatici erano «switch» (e il giro ne leggeva porte e MAC), alcuni «server» da «Rendi apparato»: `resolveDeviceTypeForCreate` e `deviceTypeDaClassificazione` non avevano un caso per le postazioni. Ora `workstation`, `notebook` e `thin_client` danno «workstation» (`CLASSI_POSTAZIONE`). Il CHECK di `network_devices.device_type` si estende con la ricostruzione già esistente del 09/11 (`migraCheckNetworkDevices`: parte dalla definizione vera, copia gli id, conta righe e violazioni prima e dopo, annulla se non tornano). Gli apparati esistenti si correggono da soli all'apertura del tenant e dopo ogni scansione (`devices/tipo-postazioni.ts`), solo da «switch», «server» e «nas», col nome nel log prima di scrivere.
- **Topologia › Tavola di cablaggio** (Riccardo, 23/11: «quello che hai generato è molto efficace»). Seconda vista della Topologia, sola lettura: ogni apparato della sede è un pannello di porte, colorate e segnate per tipo (linea, fra apparati di rete, server, client, più MAC, libera, da verificare: anche per forma, non solo colore), con sotto la destinazione; i cavi corrono nei corridoi fra le file e dai bordi per le file lontane; al passaggio del mouse resta acceso solo quel collegamento. Stessi collegamenti del modello della mappa, niente ricalcolo: le due viste non possono dire cose diverse. Rotta `GET /api/topology/tavola`, logica in `lib/topology/tavola/`. Sull'hub nessuna sede è definita nella mappa: la scelta «Senza sede» raccoglie gli apparati non assegnati, altrimenti la pagina restava vuota. Dopo un clic il resto della tavola restava al 10 % e non si leggeva (Riccardo, 23/11: «è ancora quasi invisibile»): ora porte, scritte e telai restano sempre pieni, scendono al 25 % solo i cavi fuori dal fuoco, il collegamento scelto si ingrossa e le sue porte hanno un anello; riempimenti delle porte più carichi, destinazioni nel colore del testo; un clic sul vuoto toglie la scelta. La tavola sta nel suo riquadro: l'a capo delle righe tiene conto delle corsie dei cavi lunghi sui bordi, che prima la facevano scorrere.
- **Un PC, un apparato, un asset** (Riccardo, 23/11: «teoricamente questo capiterà di continuo comunque»). Gli «apparati automatici» del 10/11 creavano un apparato WinRM per ogni IP dello stesso portatile, e ognuno col suo asset NIS2: sul 70791 10 PC di AD toccati, 8 apparati doppi. Ora `devices/stesso-pc-apparati.ts`: per ogni PC di AD resta un apparato (quello della riga viva, poi la riga vista per ultima, poi più storia); la storia degli altri gli passa sopra tabella per tabella (inventari software, cambi rilevati, credenziali, porte di switch), gli asset si uniscono tenendo l'assegnatario, poi i doppioni si tolgono e chi resta passa all'IP della riga viva col suo asset. Gira dopo ogni scansione (lo spostamento solo verso una riga online); `scripts/stesso-pc-apparati-cli.ts <cliente> [--applica]` per la prova a vuoto e il primo giro. Un PC con due assegnatari diversi sugli asset si salta. Il tipo «switch» non si cambia: il CHECK della tabella non ammette «workstation» (la classificazione lo è già).
- **Apparati riconosce un PC di AD dal nome del computer**, non da come è stato salvato il gruppo (23/11): PC-LasagniF, salvato come gruppo «per seriale» e con due apparati, restava su due righe.
- **Stesso PC: la riga principale non la decide più l'apparato gestito all'IP vecchio** (23/11). Misura sull'IPAM .8 dopo il rilascio: i gruppi erano giusti, ma Apparati non accorpava. Gli «apparati automatici» del 10/11 avevano creato un apparato WinRM per ogni IP dello stesso PC (NB-AGUZZOLI su 4.172 e 3.108, PC-LasagniF su tre IP, SURFACE-ALAIN su due), e un gruppo con due apparati era «ambiguo» mentre uno solo vinceva anche se offline. Nei gruppi di un PC di AD ora vince la riga viva e più apparati non rendono ambiguo il gruppo. Nuovi doppioni non nascono più: l'automatismo salta già un IP di un apparato che esiste, e ora le righe sono nello stesso gruppo.
- **Lo stesso PC su più indirizzi diventa un oggetto solo** (Riccardo, 23/11: «se lo stesso pc cambia ip dovrebbe riaggiornare i dati mantenendo lo storico, ma senza avere una moltiplicazione di oggetti»). Sul 70791 NB-AGUZZOLI, NB-GIOVANNI, SURFACE-ALAIN, NB-MAX e PC-LasagniF avevano 2-4 righe d'host; la riga mostrata in Apparati era scelta per IP più basso (spesso offline) e utente, legame AD e asset stavano su quelle nascoste. Ora: (1) il nome del computer di AD unisce le righe dello stesso PC anche nella stessa rete e con tre schede (Wi-Fi, cavo, dock); (2) un seriale che unisce un nome di serie («Mac») e uno distintivo («NB-MAX») non unisce più; (3) la riga principale è la viva (online, vista per ultima), poi come prima; se non ha nome, prende quello delle altre righe; (4) Abbinamenti e utente abituale ragionano per PC: una voce sola, accessi e descrizione AD di tutte le righe, asset di qualunque riga, scelta a mano scritta su tutte; (5) le righe passate di un PC di AD si archiviano dopo la soglia di assenza come quelle dei telefoni, e l'utente scelto a mano passa alle altre righe prima dell'archivio. La copia vecchia del motore dei gruppi in `db.ts`, quella chiamata dopo ogni scansione, ora usa quella del tenant.
- **Abbinamenti: proposte anche dalla descrizione del computer di AD** (Riccardo, 23/11: «sì, anche lì»). La regola dell'utente abituale ora sta in un punto solo, `calcolaVoci` di Abbinamenti: un PC con pochi accessi o nessuno, ma con l'ultimo utente scritto in AD negli ultimi 30 giorni, diventa «proposto» con quella persona e si conferma come gli altri (assegnatario da AD, asset se manca). Gli accessi frequenti vincono, server e PC condivisi restano esclusi. La colonna «Accessi» dice «da AD (ultimo accesso)». La colonna di Apparati legge le stesse voci, senza più un calcolo suo.
- **Traffico: chi accede a cosa e programmi dichiarati** (23/11, tappa 7, zona rossa). Il collector legge il nome utente degli accessi Kerberos, SMB e LDAP e com'è andato, mai le password né altro: lo dimostra una prova fatta con catture vere di un controller di dominio finto sul banco, vista fallire prima del codice. Spento di serie due volte: sul collector (`ACCESSI=0`) e in IPAM (interruttore nella scheda «Collector e controlli»); visibile solo agli amministratori nella scheda «Accessi», tenuto 90 giorni, mai negli export. Le versioni che SSH, HTTP, FTP e SMTP dichiarano compaiono come «Programmi dichiarati» nella scheda dell'host, nella stessa forma della sonda con Zeek.
- **Utente abituale: anche dalla descrizione del computer di AD** (Riccardo, 23/11: «l'assegnazione è poco efficace… per i pc in AD dovrebbe essere relativamente facile»). Misura sul 70791: dei 42 PC di AD (non server) solo 5 avevano un utente calcolato, perché gli accessi arrivano da Wazuh e Wazuh vede i PC solo dove c'è l'agente; dai DC tiene i logon di rete verso i server e i ticket Kerberos verso i DC, non chi entra in quale PC. AD però ha già il dato: uno script di accesso scrive nella descrizione del computer `utente - gg/mm/aaaa - OS: … - IP: …` (35 PC su 42, fresca sui PC vivi). Ora, dove gli accessi non decidono, vale l'ultimo utente scritto lì, se è una persona di AD e la data sta nella finestra; un PC non legato a un host si trova con l'IP della descrizione. Gli accessi frequenti vincono ancora sull'ultimo utente, la scelta a mano su tutto; il valore si mostra come «auto» con «Calcolato da AD» e la data. Codice in `assegnatari/descrizione-ad.ts`.
- **Traffico: DNS, certificati e VLAN sbagliata** (23/11, tappa 6). Quattro avvisi nuovi, ognuno con l'interruttore per rete: un servizio di casa con certificato scaduto o autofirmato, un host che chiede i nomi a un DNS fuori dalla rete, un host con molte richieste DNS fallite in cinque minuti, un indirizzo che si annuncia su una VLAN diversa da quella della sua rete censita. Il collector non legge pacchetti in più. L'impronta del programma (JA3) è rimandata: con la cattura di oggi arriverebbe sbagliata.
- **Apparati: colonna «Utente abituale»** (Riccardo, 23/11: «poterlo assegnare e vedere direttamente anche nella pagina degli apparati, rendendolo il più automatico possibile»). Chi usa di più una postazione si vedeva solo in Inventario › Abbinamenti e diventava stabile solo come assegnatario di un asset NIS2: sull'IPAM dell'ufficio 4 asset su 61 hanno un host, quindi in Apparati non si sarebbe visto quasi niente. Ora la lista calcola a ogni lettura la persona prevalente con la stessa regola di Abbinamenti (`calcolaVoci`, nessun calcolo doppio) e la mostra con «auto»; un clic sulla cella (o «Utente abituale…» sulla selezione) sceglie a mano un utente di AD, «Postazione condivisa» o di nuovo il calcolo. La scelta a mano sta sull'host (`hosts.utente_abituale_*`), vince sul calcolo e non viene mai sostituita: se il calcolo indica un'altra persona compare un triangolo, se l'utente è disattivato in AD resta barrato con «da riassegnare». L'assegnatario di un asset già legato all'host vale come scelta a mano, e una scelta fatta in Apparati lo tiene allineato, col diario; da Apparati non nascono asset. Stati distinti per forma (riquadro «auto», lucchetto, triangolo, barrato), non per colore. Col giro «Chi si collega ai PC» spento l'intestazione lo dice.
- **Traffico: connessioni che non vanno** (23/11, tappa 5). Pagina approvata da Riccardo: scheda «Cosa non va» nella pagina Traffico (chi bussa a vuoto, servizi che non rispondono, servizi lenti) e «Servizi usati» nella scheda dell'host, contro le porte note dalle scansioni. Il collector guarda l'apertura delle connessioni TCP e conta chi bussa senza risposta, chi viene rifiutato e quanto ci mette un servizio a rispondere; IPAM tiene 30 giorni e sa confrontare i servizi davvero usati di un host con le porte che conosce dalle scansioni. Le scansioni di IPAM stesso restano fuori. Perché: un servizio spento o lento oggi si scopre solo quando qualcuno si lamenta.
- **Traffico: verso l'esterno, per nome, paese e fornitore** (23/11, tappa 4). Il collector tiene per ogni host i 50 indirizzi esterni più pesanti di ogni finestra, col nome con cui sono stati chiesti al DNS o chiamati in TLS; quello che resta fuori dal tetto è dichiarato (quanti indirizzi, quanti byte). IPAM li tiene 30 giorni e li mostra per destinazione, paese, fornitore o host, cercando paese e fornitore in un archivio scaricato sull'installazione (DB-IP Lite, licenza CC BY 4.0): **nessun indirizzo esce mai verso un servizio esterno**. Avviso nuovo «Paese nuovo», dopo 14 giorni di apprendimento. Perché: finora tutto ciò che andava fuori era una riga sola, «esterno».
- **Traffico: reti viste e oggetti con nome** (23/11, tappa 3; Riccardo: «censire sicuramente le network sconosciute, dando un nome agli oggetti pur non inserendoli tra le subnet interne»). Gli indirizzi interni che parlano ma non stanno in nessuna rete censita si raggruppano per rete, e a una rete o a un indirizzo si può dare un nome con una nota. Non è una subnet: niente scansioni, niente host creati. Il nome prende il posto di «Rete non censita» in «Fra reti» e nel filtro. Perché: finora tutto ciò che stava fuori dal censimento finiva in una riga sola senza nome.
- **Traffico: chi è un indirizzo** (23/11, tappa 2 dei «dati in più»). Il collector legge dalla copia del traffico quale MAC ha quale IP e come l'apparato si presenta (ARP, DHCP, mDNS, NetBIOS, SSDP, LLDP, CDP); IPAM lo tiene e riempie MAC e nome degli host **solo dove mancano**. Due avvisi nuovi: «IP doppio» (due apparati rispondono per lo stesso indirizzo) e «MAC cambiato» (risponde un apparato diverso da quello censito), ognuno col suo interruttore per rete. Un indirizzo che ha cambiato padrone col DHCP porta all'host del MAC visto per ultimo. Perché: il collector vede passare ARP e DHCP di reti dove IPAM non arriva a leggere la tabella di un router.
- **Traffico: le coppie anche per ora** (23/11, primo pezzo dei «dati in più» approvati da Riccardo). IPAM tiene per 7 giorni chi parla con chi ora per ora (`traffico_ore`), oltre che per giorno: serve a «Ultima ora» e all'andamento delle ultime 24 ore, che la pagina «Traffico» mostra con il pulsante «Ultima ora» e il riquadro «Andamento, ultime 24 ore» (barre per ora, la parte da o verso fuori tratteggiata). La vista d'insieme porta anche pacchetti, connessioni e quanti indirizzi esterni contatta un host. Perché: il periodo più corto era «Oggi», e un picco di un'ora non si distingueva da una giornata piena.
- **Collector di traffico: chi parla con chi, dal mirror** (Riccardo, 20/11: una VM leggera, distribuita, alternativa alla sonda pesante con Suricata e Zeek). In `collector-traffico/` il servizio da installare su una Debian: `pmacctd` conta, un programma Python senza dipendenze tiene le coppie in SQLite e le espone su HTTPS; un secondo processo legge l'inizio delle connessioni per i nomi (DNS, TLS) e per dodici controlli sui casi conclamati (credenziali in chiaro, SMB1, TLS vecchio, scritture verso un PLC), salvando il fatto e mai il valore. IPAM legge i collector ogni 5 minuti col cursore, tiene coppie e abitudini per cliente e calcola le anomalie (coppia o porta nuova, molti contatti, impianti, VLAN chiuse, host non censito, volume), con 14 giorni di apprendimento per rete. Perché: sapere chi parla con chi fra gli host senza una sonda che pesi gigabyte. Misurato sul banco: 200 Mbit/s contati per intero col 7% di una vCPU e 153 MB di RAM. **Senza un collector registrato non cambia niente**; NetFlow/sFlow aspettano la prova con un apparato vero.
- **Pagina «Traffico»** (sezione «Rete», accanto a «Segmentazione»; proposta approvata da Riccardo il 20/11): l'elenco delle anomalie con la gravità a segno e parola (○ bassa, △ media, ▲ alta), i filtri per stato, gravità e tipo, «Vista» ed «È normale»; in cima lo stato di ogni collector e le reti ancora in apprendimento. Gli amministratori hanno la scheda «Collector e controlli» per registrare un collector e spegnere un controllo in una rete dove quel traffico è voluto. Nella scheda di un host, tab «Sicurezza», il riquadro «Con chi parla» (compare solo se ci sono dati). Perché: senza pagina le anomalie restavano nel database.

### Aggiunto
- **Traffico: la rete intera in una vista** (Riccardo, 20/11: «la rete è un oggetto globale non un singolo host»). La pagina «Traffico» si apre sulla scheda «Chi parla con chi»: quanti host parlano, quante coppie, quanto volume e quanto va fuori; sotto, lo stesso traffico guardato fra reti (da quale rete verso quale, con i servizi principali), per host o per coppia, con periodo, rete e ricerca per nome, indirizzo o porta. Perché: prima le coppie si vedevano solo aprendo la scheda di un host alla volta, e bisognava già sapere quale.

### Corretto
- **Installatore del collector di traffico**: lanciato da una cartella diversa da `/opt/collector-traffico` non copiava le configurazioni di NetFlow e sFlow e si fermava a metà, lasciando i servizi spenti. Trovato installando il primo collector su un nodo Proxmox dell'ufficio (20/11). Con l'occasione nel repo c'è lo script che su Proxmox copia l'uplink delle VM verso il collector e si rimette da solo a ogni avvio (`collector-traffico/proxmox/`).

### Cambiato
- Subnet: il riquadro «Reti viste, da confermare» nasce chiuso e si apre a richiesta, perché l'elenco delle reti sentite dal trunk spingeva in basso le subnet vere (Riccardo, 20/11).
- **Il DNS di Active Directory anche nel pannello laterale dell'host** (Riccardo, 20/11: «non vedo assolutamente nulla nella scheda che mi dia info sui nomi dns»). Il pannello che si apre dalla riga della subnet mostra nomi, reverse e discrepanze; se il DNS è stato letto ma di quell'indirizzo non sa niente, lo dice.

- **Il trunk tiene aggiornati anche gli host che ci sono già** (Riccardo, 20/11: «Sì, aggiornali»). Prima un host già presente riceveva dal trunk solo il MAC mancante: se gli altri giri non lo raggiungevano sembrava fermo anche mentre parlava in rete. Ora «visto il» segue l'ultima osservazione e lo stato passa a online se è stato visto negli ultimi 15 minuti.

- **Il DNS di Active Directory si vede anche dagli apparati, e dice cosa non torna** (Riccardo, 20/11: «la colonna è solo sotto subnet; viene detto che qualcosa non va, aprendo la scheda non viene mostrato nulla»). Colonna «DNS» nell'elenco degli apparati, riquadro nella scheda dell'apparato, e nel riquadro il dettaglio di ogni discrepanza invece della sola etichetta; il collegamento alla scheda «DNS» porta alle anomalie di quell'indirizzo.

- **Più nomi sullo stesso IP non sono più un difetto dell'host** (Riccardo, 18/11: «spesso su un IP ci sono diversi record registrati per motivi reali»). Un host con più nomi o più reverse nel DNS resta «a posto» nel riquadro e nella colonna «DNS»; «Aggiorna il DNS…» aggiunge il nome di DA-IPAM e lascia gli altri; dopo un cambio di IP si spostano tutti i nomi e i reverse del vecchio indirizzo, non solo il primo. Prima un alias voluto faceva comparire «≠», e uno spostamento lasciava indietro gli altri nomi.

- **Con più nomi sullo stesso IP si segnalano le discrepanze fra nomi e reverse** (Riccardo, 19/11: «segnalare se ci sono discrepanze anche se talvolta sono previste»). Un nome senza il suo reverse e un reverse verso un nome che non punta più a quell'IP compaiono fra le anomalie anche quando un altro nome dello stesso IP è a posto: prima un reverse giusto nascondeva quello sbagliato accanto. La correzione tocca solo il record segnalato. Nel riquadro dell'host «più nomi» e «più reverse» sono scritti come notizia e non cambiano il segno.

### Aggiunto
- **Il DNS di Active Directory accanto a host, apparati e subnet** (Riccardo, 18/11: «sarebbe bello integrarlo con le modifiche delle voci di subnet e apparati»). Nella scheda di un host o di un apparato un riquadro dice se nel DNS il nome c'è, manca o è diverso, con «Aggiorna il DNS…» dove le correzioni sono accese; nella tabella degli host di una subnet una colonna «DNS» col segno (✓ ∅ ≠); dopo un'eliminazione un avviso offre di togliere le voci rimaste. Eliminare o salvare non scrive mai sul DC: si scrive solo dall'anteprima confermata, per la strada delle correzioni. Lo stato viene dall'ultima lettura del DNS, non dal DC.
- **Voce nuova nel DNS di Active Directory, scritta a mano** (Riccardo, 18/11: «il sistema non permette di registrare nuove voci»). Nella scheda «DNS», dove le correzioni sono accese, «Nuova voce…» crea un nome con il suo indirizzo (e il reverse, se si vuole), un alias o un reverse da solo. Stesse garanzie delle correzioni: anteprima, conferma, registro, annulla; mai sui controller di dominio, mai fuori dalle zone lette.
- **Correzioni al DNS di Active Directory dalla scheda «DNS», spente di serie** (Riccardo, 17/11: «mi piacerebbe lavorare sul sistema per correggere i dati»; «si può scrivere via WinRM, ovviamente con richiesta di conferma»). Dove un amministratore le accende, si scelgono una o più anomalie, si guarda l'anteprima col prima e il dopo di ogni record e si conferma: DA-IPAM scrive sul DC via WinRM con i comandi DNS di Windows. Ogni correzione è fatta di soli «aggiungi» e «togli questo record esatto», con l'aggiunta prima: un cambio interrotto lascia un doppione, mai un buco. Prima di ogni passo il record si rilegge dal DC e, se è cambiato, il passo si ferma; il registro (`ad_dns_modifiche` e `audit/dns-ad-*.jsonl`) si scrive prima del comando e da lì una modifica si annulla. Mai record di dominio né dei controller di dominio. Utenza: una voce Windows dedicata al DNS, oppure la voce WinRM del DC solo se un amministratore lo consente (è il caso di Domarc). Nessuna correzione parte da sola.
- **DNS di Active Directory in sola lettura, scheda «DNS» accanto a «DHCP»** (Riccardo, 17/11: «gestire in modo integrato il DNS di Active Directory… analizzare duplicati, doppioni… integrandole con i dati che arrivano anche da DA-IPAM»). A ogni sincronizzazione di AD si leggono via LDAP zone forward e reverse e i soli record degli host (A, AAAA, CNAME, PTR; niente record di dominio), si tengono in archivio (`ad_dns_zone`, `ad_dns_record`) e la scheda elenca coi nomi le anomalie: stesso IP con più nomi, stesso nome con più IP, nome senza reverse, reverse senza nome o con un altro nome, alias rotti, nome diverso da quello di DA-IPAM, host spento da oltre 30 giorni, IP mai visto in una rete censita, computer accesi senza nome. Sul 70791 quasi tutti i record sono statici (181 A su 203): la pulizia per scadenza di Windows non li toglie, serve il confronto. Una lettura fallita non svuota l'archivio: restano i dati di prima e l'errore si vede. «È voluto» toglie una voce dall'elenco e scrive solo in DA-IPAM. Nessuna scrittura verso il DC: le correzioni via WinRM con conferma sono il passo successivo.

### Corretto
- **Correzioni al DNS di AD, i due rilievi minori della revisione del 18/11**: un passo interrotto a metà (servizio morto) lasciava nel registro una riga «in corso» per sempre, e se era di un annulla impediva ogni altro annulla di quella modifica: dopo 10 minuti diventa «non so». I nomi `wpad` e `isatap`, che i client Windows cercano da soli, non si creano più da qui.
- **Correzioni al DNS di AD, dalla revisione del 18/11**: se il DC segnalava un errore e la rilettura di controllo non riusciva, il passo finiva «rifiutato» anche se il comando poteva aver scritto: ora è «non so». Una correzione con un passo non ammesso non parte più a metà (si convalidano tutti i passi prima del primo comando). Due richieste insieme sulla stessa integrazione (doppio clic) vanno in fila: prima il registro poteva segnare due modifiche riuscite per una sola.
- **Eliminare più host bloccava tutta l'applicazione** (Riccardo, 17/11, 192.168.4.8: «provo a eliminare oggetti ma non succede nulla»). `attribution_evidence.superseded_by` punta alla stessa tabella e non aveva indice: per ogni evidenza eliminata in cascata SQLite rileggeva tutte le 184.000 righe. Un host con 55.000 evidenze teneva il processo fermo oltre 45 secondi (0,23 con l'indice), più host per minuti, e intanto nessuna pagina rispondeva. Aggiunto `idx_attr_evidence_superseded_by` nello schema e nella migrazione.
- **Le evidenze superate non le toglieva nessuno** (Riccardo, 17/11: «sì, sfoltisci»). Sul 70791 erano 127.000 righe su 129.000: tre host col produttore che oscilla fra due MAC ne scrivono circa 500 al giorno. Il giro notturno della pulizia host ora toglie le superate osservate da più di 30 giorni (`sfoltisciEvidenzeSuperate`); una superata recente che puntava a una riga tolta resta superata e non torna attiva. La causa dell'oscillazione resta aperta.

### Aggiunto
- **Raccolta dei dati ESET del cliente da DA-Link** (`src/lib/integrations/eset-dalink.ts`, timer ogni 6 ore): macchine, vulnerabilità (viste da ESET e potenziali dal software) e software delle postazioni, letti con la chiave dell'oggetto dell'istanza. Perché: Riccardo, 16/11, «anche la pagina dei findings deve arricchirsi con i dati ricevuti da ESET, come l'archivio dei software». **Spento di serie**, cliente per cliente (`eset.da_dalink`); la risposta di un altro cliente non si scrive, un giro fallito tiene la copia di prima. Le pagine non li mostrano ancora.
- **Rilievi ESET nella pagina dei rilievi**: scheda «ESET» fra i motori; fonte scritta in riga («ESET», «ESET · potenziale dal software»); una CVE già vista da Edge o Wazuh resta una riga sola. Le potenziali dal software stanno nell'elenco ma fuori dai conteggi di gravità in testa, e fuori dalle altre viste. Solo le macchine agganciate a un host danno rilievi.
- **Scheda ESET leggibile** (Riccardo, 17/11: «non si capisce che software e su che pc»): scegliendo «ESET» la pagina si apre per «Cosa aggiornare», una riga per programma; aperta, dice su quali host sta (per nome) e in quali versioni. Nell'elenco per rilievo c'è la colonna «Software» e in «Dove» il nome dell'host al posto dell'IP («da-dc01 e altri 9»). Le potenziali dal software non si mostrano più di serie: si accendono con «Anche le potenziali dal software».
- **«N macchine ESET da abbinare»** nella pagina dei rilievi, con la finestra per agganciarle a mano a un host (IP o nome) o segnarle come non presenti (`/api/eset`, scritture solo per l'amministratore).
- **Software ESET nell'archivio del software**: fonte «ESET» accanto a Wazuh, Probe e Agent, col suo filtro; un host senza scansione ma con ESET non resta vuoto. Si unisce in lettura, le scansioni delle sonde non si toccano.
- **Aggancio delle macchine ESET agli host** (`eset-abbina.ts`): MAC, poi seriale, poi nome; due candidati = «da abbinare», mai a caso; l'aggancio a mano vince.
- **Stesso MAC (o seriale) su due host**: la macchina ESET va all'host visto più di recente, invece di restare «da abbinare» (Riccardo, 17/11: sulla 533 erano 6 macchine su 31, la stessa censita due volte). Due host con lo stesso nome restano da abbinare a mano.

## Non rilasciato — Avvisi Wazuh: categoria ESET (16/11/2026)

### Aggiunto
- **«Rilevamenti ESET» fra gli avvisi di sicurezza** (`src/lib/integrations/wazuh-alerts.ts`): gli avvisi che l'app ufficiale di ESET scrive nel Wazuh del cliente (gruppo `eset`, livello 7 o più: gravità media e alta) entrano in `wazuh_alert_event`. DA-IPAM non ha credenziali ESET: legge dal Wazuh (Riccardo, 16/11). La macchina e l'utente vengono dai campi di ESET, perché l'agente Wazuh che scrive è il server e non la macchina colpita.

## Non rilasciato — Sicurezza: secondo giro (16/11/2026)

### Aggiunto
- **Firewall di DA-Link: le porte interne si possono riservare alla macchina** (`scripts/dalink/firewall-wt0.sh`, chiave `DALINK_FW_PORTE_INTERNE=chiuse`; `prepara-netbird.sh --porte-interne chiuse`). nginx termina il TLS e passa a DA-IPAM (3001) e allo Scanner-Edge (8080): quelle due porte servono solo dentro la macchina. Con «chiuse» la tabella `inet dalink` le lascia alla macchina stessa e ai container di Docker, senza dipendere da un altro firewall. **Nasce spenta** (senza la chiave non cambia niente): nelle installazioni coi nodi separati un altro nodo le chiama. Una riconfigurazione senza l'opzione tiene il valore che c'era.

### Corretto
- **Profilo nmap: del testo libero degli argomenti passano solo le opzioni di scansione** (`scanner/argomenti-nmap-ammessi.ts`). nmap gira da root e gli argomenti arrivavano così com'erano: con `--script`, `-oN`, `-iL` chi amministrava l'interfaccia scriveva file o eseguiva codice sul sistema. La rotta rifiuta (400), e un profilo già salvato con argomenti non ammessi gira con quelli di serie, dicendolo nel registro del giro.
- **Passaggio verso LibreNMS e Wazuh: l'indirizzo chiesto resta sul sistema configurato** anche con una barra doppia nel percorso (oggi la fermava solo Next), e il sistema di là non può scrivere nel browser un cookie col nome di quelli di sessione di DA-IPAM.
- **Il cookie di sessione rinnovato non arriva più a LibreNMS e Wazuh.** Quando il controllo d'accesso rinnova la sessione, Next mette il cookie nuovo sulla richiesta in un'intestazione `set-cookie`, e il passaggio la inoltrava: il taglio del 15/11 guardava solo `cookie`. Visto dal vivo sull'appliance di laboratorio catturando il traffico verso LibreNMS. Ora `set-cookie` e le intestazioni interne di Next non passano mai (`intestazioniVersoDiLa`).
- **Cambio password: stesso freno della conferma sugli utenti** (5 password sbagliate in 15 minuti, stesso conto): da lì la password corrente si provava senza limite.
- **Terminale SSH: il gettone vale per un terminale solo, e la shell si richiude se chi l'ha aperta non è più amministratore** (`ssh-terminal/token.ts`, `ws-handler.ts`; terzo giro, 16/11). Il gettone sta nell'indirizzo del WebSocket e per 60 secondi apriva quante shell si voleva; una shell aperta restava tale dopo «Esci», dopo la cancellazione o il declassamento dell'utente. Ora si ricontrolla ogni minuto. Non provato con un terminale vero aperto.
- **Prova di una credenziale: solo verso reti e oggetti dell'inventario** (`credentials/bersaglio-prova.ts`, rotta `credentials/[id]/test`). L'indirizzo arrivava dal corpo della richiesta senza limiti; ora deve stare in una rete dell'inventario o essere un host o un apparato già conosciuto, altrimenti 400 con la spiegazione. Non provato dall'interfaccia.
- **Firma dei rilasci: di serie è «blocca»** (ADR 0040, `scripts/lib/guardia-firma.sh`). Il primo rilascio firmato è su `main`; in «avvisa» un commit non firmato veniva installato lo stesso. «avvisa» resta, ma va scritto nel file dell'installazione. Chi segue `dev` non cambia.

## Non rilasciato — Sicurezza: rilasci firmati (15/11/2026)

### Aggiunto
- **Le appliance controllano la firma del rilascio prima di aggiornarsi** (`scripts/lib/guardia-firma.sh`, ADR 0039): firma SSH del commit in punta a `main` contro i firmatari della copia installata (`deploy/firmatari-rilasci`). Di serie in modo «avvisa»: una firma mancante si scrive nel journal e nella scheda del canale, e l'aggiornamento procede; con `DA_INVENT_FIRMA_RILASCI=blocca` non parte. Senza firma, chi riusciva a scrivere su `main` comandava da root tutte le appliance.
- **`scripts/rilascia-main.sh`**: il rilascio firmato, dal Mac di chi rilascia; a vuoto di serie.

### Tolto
- **«Promuovi dev → main» dall'installazione centrale** (pulsante, rotta che pubblicava, modulo del gettone GitHub): il rilascio non può più partire da un server. Resta l'anteprima dei commit in attesa.

## Non rilasciato — Sicurezza: le password non si rileggono, conferma sugli utenti (15/11/2026)

### Tolto
- **«Mostra» delle credenziali di sistema nel Launchpad** (rotta `system-credentials/[id]/reveal` e pulsante): Riccardo, 15/11, «Toglila». Era il gemello di «Mostra password» tolta lo stesso giorno: rimandava al browser password e gettoni dei moduli, «Password master moduli» compresa. Per cambiarne una si riscrive.

### Corretto
- **Creare o promuovere un amministratore, reimpostare una password, azzerare o togliere la verifica in due passaggi chiedono una conferma**: il codice dell'app a chi ha la verifica attiva, la propria password agli altri (Riccardo, 15/11). Prima bastava una sessione admin aperta, e con un admin creato così si passava ogni altra conferma. `users/conferma.ts`, dialogo `components/settings/conferma-identita.tsx`.
- **L'accesso d'emergenza è monouso davvero**: chi è entrato con la frase non può darsi una password (prima rientrava ogni volta per altri 60 minuti), l'utente d'emergenza non si modifica né si reimposta dalla pagina Utenti, e due accessi insieme con la stessa frase non passano più entrambi.

## Non rilasciato — Sicurezza: primo gruppo dopo l'analisi del 15/11 (15/11/2026)

### Corretto
- **Il passaggio verso le dashboard di Wazuh e LibreNMS non porta più di là il cookie di sessione di DA-IPAM** né l'intestazione `Authorization`: prima partivano a ogni richiesta (`integrations/reverse-proxy.ts`, `cookieSenzaSessione`).
- **«Promuovi dev → main» è del solo superadmin, solo sull'installazione centrale, col codice in due passaggi e una riga nel registro degli accessi** (`promozione_main`). Un push su `main` è un rilascio a tutte le appliance: prima bastava un admin, su qualunque installazione. L'anteprima resta agli admin.
- **Il gettone GitHub va a git dall'ambiente e non più dentro l'indirizzo del push**, dove lo leggeva chi vedeva i processi della macchina.
- **Il freno ai tentativi d'accesso tiene la storia per 30 minuti come dichiarato**: la pulizia periodica la accorciava a 15.

## Non rilasciato — Sonda trunk: VLAN della scheda principale (14/11/2026)

- **La lettura del trunk dice al sensore la VLAN dei pacchetti senza tag della scheda principale.** Riccardo (14/11): «se viene inserita la seconda scheda di trunk, la scheda principale non legge più nulla; anche lei dovrebbe leggere sulla sua o sue VLAN». Il sensore (DA-Vul-can) ora legge anche la principale, ma i suoi pacchetti senza tag non sono la nativa del trunk. DA-IPAM deduce la loro VLAN con la stessa regola della nativa (la rete dichiarata che contiene almeno metà di quegli IP, se ha una VLAN) e la passa solo quando il sensore non la conosce già. Se quegli IP stanno in una rete dichiarata senza VLAN (la LAN senza tag) DA-IPAM dice 0 e restano senza tag, come la nativa del trunk: su 79993-ipam-2 `192.168.99.0/24` è dichiarata così, e 1322 pacchetti erano fermi in attesa. In nessuna rete dichiarata: non si indovina.

## Non rilasciato — Alert Wazuh: via il rumore che copriva gli attacchi (14/11/2026)

### Corretto
- **Le nostre sonde non finiscono più dentro la riga d'attacco**: la riga si riconosceva per agente e regola, così un accesso fallito dell'appliance si sommava alla riga dei tentativi veri già aperta e le riscriveva utente e indirizzo (DTS: «angelo.doko da 172.16.0.2», 16872 volte). Ora le sonde hanno una riga loro; le righe già mescolate restano com'erano finché non si prendono in carico.
- **«User account changed» (4738) scritto dal sistema senza cambiare nulla non si archivia più**: a DTS erano ~1000 righe per server su 25 macchine, a livello 8, e coprivano i cambi veri. Resta archiviato se lo fa un utente o se le opzioni dell'account cambiano.

## Non rilasciato — Apparati: tutti i cambiamenti in un elenco solo (14/11/2026)

### Cambiato
- **Nel confronto col DNS di Active Directory vale il nome scritto a mano sull'host** (Riccardo, 18/11: «Sì, vale quello»), quando ha la forma di un nome DNS; altrimenti resta il nome trovato dalla scoperta. Cambia l'elenco delle anomalie: un host rinominato a mano compare come «nome diverso» finché il DNS non lo segue. Dopo una rinomina nella tabella della subnet un avviso offre «Aggiorna il DNS…».
- **Apparati → Cambiamenti** raccoglie tutto ciò che cambia nel tempo: oggetti nuovi, apparati nuovi, cambi di IP, MAC cambiato, spostamenti di porta, porte nuove. Prima erano due pagine (Cambiamenti e Anomalie) con fonti diverse, e sull'hub la prima era vuota perché viveva solo del confronto fra due giri uguali.
- Il rumore (indirizzi dati dal DHCP, porte di collegamento fra switch, MAC con molti indirizzi) è nascosto di serie col suo numero in vista: senza, 85 MAC su 91 risultavano «con IP cambiato» in una settimana.
- «Visto» per riga o per tutto l'elenco filtrato; il numero dei cambiamenti da vedere sta accanto ad «Apparati» nel menù.
- Entrano nell'elenco anche le novità e gli allarmi della sonda trunk (MAC non in inventario, VLAN inattese, IP contesi, apparati fuori rete).
- **Giro notturno delle porte**, spento di serie: una subnet per notte, due host alla volta e un tetto di 100 pacchetti al secondo, perché «Porte nuove» si vede solo confrontando due scansioni uguali e il giro rapido lanciato a mano è troppo aggressivo per ripeterlo ogni notte. Si accende per cliente dalla scheda «Porte nuove».
- La voce di menù «Anomalie» non c'è più; disponibilità e latenza anomale restano sulla loro pagina, raggiungibile da Cambiamenti.

## Non rilasciato — Impostazioni: una voce di menu, una fila di schede (14/11/2026)

### Cambiato
- **Impostazioni ha le schede nella forma di tutte le altre pagine**, in una fila sola in cima: Utenti, Aggiornamenti, Moduli e Istanza in testa (Riccardo: «sono fondamentali»), poi Opzioni e Schedulazioni, poi rete, avvisi e appliance, separati da una riga verticale. Prima la barra era fatta a mano e la scheda scelta si riconosceva solo dal colore del testo.
- **Due voci nel menu al posto di quattro** (ADR 0038, al posto della scelta del 22/10): «Impostazioni» per tutti (utenti, aggiornamenti, moduli, istanza, opzioni, schedulazioni, notifiche) e «Config» solo per gli amministratori (scansione, identificazione, alert sicurezza, HTTPS, sistema, cosa esce). Opzioni, Schedulazioni e Cosa esce non sono più voci a sé. Gli indirizzi restano gli stessi, quindi i rimandi continuano a funzionare.
- La card MDM non sta più in Sistema: l'MDM si apre dalla sua riga in Moduli, come gli altri.

- **Dentro le schede di Impostazioni**: Identificazione è divisa in sei parti con una seconda fila di schede (prima otto riquadri uno sotto l'altro, circa 6000 px); in Opzioni i gruppi sono schede col numero; Scansione, Notifiche, Alert sicurezza, Aggiornamenti e Cosa esce usano due colonne invece di lasciare mezza pagina vuota; in Sistema le azioni che cancellano stanno in un riquadro a parte in fondo e l'archivio della pulizia host si apre a richiesta. La riga «Impostazioni vX» non c'è più: la versione si legge in Aggiornamenti.

### Sicurezza
- Volume cifrato per la cartella dati (`scripts/volume-cifrato.sh`): database, vault e file delle chiavi stanno in un contenitore LUKS2; si apre da solo col TPM, con una chiave su supporto esterno o a mano con la passphrase del vault, secondo quanto vuole il cliente. A volume chiuso l'app non parte, così non nasce un database vuoto sul disco in chiaro. Facoltativo: le installazioni esistenti non cambiano finché non lo si crea.
- La ricifra del vault (`scripts/da-vault.ts ricifra`) si fermava con «no such table» sui database che hanno ancora tabelle figlie di una tabella tolta (resti del vecchio agente): trovato accendendo il vault sulla VM di laboratorio. L'UPDATE si prepara solo dove c'è un valore da riscrivere.
- Le password più deboli (le più comuni, ripetute, in sequenza, col nome utente dentro) sono rifiutate alla creazione, al cambio e alla reimpostazione.
- Ogni accesso riuscito, rifiutato o bloccato lascia una riga nel registro degli accessi, conservato 400 giorni.
- Opzioni › «Utenza di servizio nel file» dice se l'installazione ha ancora l'accesso di servizio senza codice.
- Le password non escono più dall'applicazione: tolta «Mostra password», e il pacchetto di trasferimento porta la configurazione senza segreti (password, chiavi e token vanno reinseriti sulla destinazione). Resta «Esporta in KeePass». Perché (Riccardo, 15/11): le password non devono uscire neppure se una sessione di amministratore è compromessa.
- Backup notturno cifrato col vault acceso: database e file delle chiavi finiscono in un file solo, cifrato verso una chiave che il vault custodisce. Si apre con la passphrase del cliente o con la chiave Domarc di recupero, senza buste a parte; `scripts/backup-installazione.ts ripristina` lo ricostruisce in una cartella vuota. Col vault spento il backup resta com'era; col vault acceso ma bloccato e senza chiave, il manifesto lo segnala come errore. Perché: un backup portato via non deve aprirsi, e il cliente deve poter ripristinare con quello che ha già.
- Accesso d'emergenza del cliente: un amministratore prepara da Impostazioni › Utenti una frase da tenere in busta; vale una volta, per 60 minuti, senza codice dell'app, e ogni uso resta nel registro. Dopo un uso tutti gli amministratori vedono un avviso finché uno non rigenera la frase o toglie l'accesso. Perché: il cliente deve poter rientrare senza una shell sul server.
- Il primo avvio può chiedere un codice monouso lasciato dall'installatore (`primo-avvio.codice`): creato il primo utente il codice sparisce. Senza quel file non cambia niente.
- Codici di recupero per la verifica in due passaggi: otto codici monouso da stampare (menu utente › «Codici di recupero…»), che valgono al posto del codice dell'app se si perde il telefono. Prima l'unica via era una riga di comando sul server.
- Le installazioni nuove fatte con `scripts/install.sh` non hanno più l'utenza di servizio Domarc nel file delle chiavi (superadmin senza codice, invisibile al cliente): l'assistenza è un utente come gli altri, con la verifica in due passaggi. Le installazioni esistenti non cambiano.
- Il recupero della password dal server (`scripts/reset-admin-password.cjs`) legge la password dallo stdin, lascia una riga nel registro degli accessi e chiude le sessioni di quell'utente.
- Il gettone che apre il terminale SSH si firma solo con la chiave delle sessioni: prima, se mancava, ripiegava sulla chiave dei dati e poi su una chiave vuota.
- Nuova opzione «Due passaggi per gli amministratori» (Opzioni › Automatismi), spenta di serie: accesa, ogni amministratore entra con password e codice dell'app.
- Un utente cancellato, declassato, senza più la sua istanza o con la password cambiata perde l'accesso alla richiesta successiva: prima il token già emesso valeva fino a 8 ore, col ruolo di quando era entrato. Chi cambia la propria password rientra con quella nuova.
- La community SNMP di una rete non esce più verso chi non è admin (API delle reti e pagine Subnet) e non si scrive più nel log delle scansioni: prima la riceveva qualunque utente autenticato. Lo scarico di `hub.db` non resta in cache. Primo pezzo del piano di sicurezza del 14/11.
- I gettoni dell'agente non escono più dalle API dei profili cliente, e il dettaglio di un profilo lo legge solo chi ci appartiene (o un admin). Sul profilo tecnico il database intero lo scarica solo il superadmin; scarichi di backup ed export lasciano il nome nel journal.
- «Backup database» chiede il codice della verifica in due passaggi prima di scaricare (stessa conferma di «Mostra password», 5 minuti). Chi non ha la verifica attiva non scarica.
- Gli scarichi del database e dei pacchetti di trasferimento restano in un registro su tabella (chi, quando, cosa): il journal si perde con la rotazione. Il dialogo del backup mostra l'ultimo scarico.
- Le note delle credenziali di sistema e la scheda cliente le leggono solo gli admin: sono campi liberi, dove può essere finita una password.
- Il pacchetto di trasferimento che comprende il vault chiede il codice della verifica in due passaggi, come il backup del database.
- L'import di un pacchetto controlla tutto prima di scrivere: rifiuta intero un pacchetto che porta utenti o impostazioni dell'installazione, dice a schermo le tabelle che non ha importato, e sul profilo tecnico lascia al superadmin le risorse comuni a tutti i clienti.
- L'import «con svuotamento», che cancella i dati esistenti del cliente, chiede il codice della verifica in due passaggi.
- Le esportazioni CSV (host, subnet, inventario, Health AD) le scarica solo l'admin; per gli altri i pulsanti sono spenti e dicono perché. Le diagnostiche SNMP non accettano più la community nell'indirizzo e non la riscrivono nella risposta. La Scheda cliente dice a chi non è admin perché è vuota.

### Aggiunto
- Rimandi a pagine che non avevano un ingresso: «Trasferimento configurazione» e «Vault» in Sistema, «Classificazioni del cliente» in Identificazione.

## Non rilasciato — famiglie di DatIA Mon dalla tabella di Riccardo (13/11/2026)

### Cambiato
- Le famiglie della pagina del cliente e di «Apparati» seguono le colonne della tabella di Riccardo: linee dati, firewall, switch, router, Wi-Fi, ponti radio, storage, host di virtualizzazione (Proxmox e VMware), VM, datastore, server Windows e Linux, AD/DNS, database, servizi, UPS, centralino, videosorveglianza. AD/DNS e database sono **servizi** («intendevo il servizio di dominio, non tanto il server»): righe ricavate dal centro, con lo stato deciso là e senza i problemi dell'host (un disco pieno del DC non è un guasto del dominio). Le famiglie nascoste coi codici vecchi restano nascoste.

### Aggiunto
- «Cambia famiglia» in Apparati, e la famiglia scritta in Zabbix all'inserimento partendo dalla classificazione di DA-IPAM: è il tag `famiglia` sull'host, che vince su tutto il resto.

## 2026-11-13 — DatIA Mon: pagina «Apparati» con modelli e agente

### Aggiunto
- **Una pagina sola «Apparati»** (DatIA Mon → Apparati, solo amministratori), al posto di «Apparati monitorati» e «Aggiungi apparati». Perché: Riccardo vuole «gestire in modo accorpato i device, il template o i template associati, e per Windows e Linux la modalità di installazione dell'agent». Elenco unico per famiglia, con gli apparati in Zabbix e quelli che DA-IPAM conosce e Zabbix no; schede per stato, filtro, selezione multipla.
- **Modelli**: per ogni apparato quelli collegati; su più apparati insieme «Aggiungi un modello» e «Togli un modello», scegliendo fra quelli adatti alla famiglia. Sempre prova e poi conferma; togliere cancella le misure di quel modello e lo si dice. Il centro accetta solo modelli del suo elenco e solo sugli apparati del cliente (Riccardo, 13/11: «sì, solo modelli»).
- **Agente**: stato per apparato (attivo, non manda dati, da installare) e «Prepara l'agente» con tre modi: un comando per macchina; un comando solo per tutte le Windows del dominio (GPO o Intune); un comando solo per tutti i Linux. Il comando unico usa il nome della macchina: la finestra elenca i nomi in Zabbix da controllare. L'installazione la fa sempre una persona.
- Il pannello tecnico di prima resta, raggiungibile da «Vista tecnica e abbinamenti».
- Se il centro non sa a quale indirizzo l'agente deve mandare i dati (cliente senza proxy, come Domarc), la finestra lo fa scrivere e lo ricorda per quel cliente (`tenant_settings`, `zabbix.server_active`). Trovato nella prova vera del 13/11.

## 2026-11-13 — Tempo di soluzione: la mediana

### Cambiato
- **Il KPI del tempo di soluzione è la mediana** («Metà dei problemi si chiude entro»), non più la media (Riccardo, 13/11). Perché: dopo il conteggio una volta al giorno, su Domarc la media dava 27 ore, spostata da pochi problemi lunghissimi (due NAS fermi da settimane). Il centro ora dà le chiusure una per una; con un centro vecchio resta la media.

## 2026-11-13 — Il gruppo di menu si chiama «DatIA Mon»

### Cambiato
- Il gruppo del monitoraggio nel menu si chiama «DatIA Mon» (Riccardo, 13/11).

## 2026-11-13 — DATIA MONITORING componibile, con KPI e cosa vede il cliente

### Aggiunto
- **La pagina del cliente si compone come la casa** («Componi questa pagina», solo amministratori): i riquadri si spostano, si allargano, si nascondono e si salvano per cliente. Perché: Riccardo vuole una dashboard «organizzabile con possibilità di nascondere e visualizzare oggetti». La griglia e la disposizione sono quelle della casa, con una libreria di riquadri sua (`monitoring-riquadri.ts`, riga `cliente.monitoring` in `tenant_settings`).
- **KPI e grafici**: disponibilità e incidenti degli ultimi 30 giorni col mese prima, tempo medio di soluzione, prima scadenza di un certificato, disponibilità per giorno, incidenti per settimana (gravi e medi), apparati per stato, spazio più pieno. «Meglio» e «peggio» si scrivono, non si colorano.
- **Cosa vede il cliente**: in «Componi» l'amministratore nasconde famiglie e apparati e dà agli apparati il nome che legge il cliente (tabella `monitoring_visibilita`, non viaggia nei trasferimenti). Un apparato nascosto sparisce del tutto: elenco, conti, frase, problemi, KPI. Per poterlo togliere anche dai conti dello storico, il centro ora li dà per apparato (DA-Zabbix, `per_host`, 60 giorni).
- La disponibilità di una famiglia ora è la media sugli apparati, non più l'unione dei fermi della famiglia: un fermo su uno di dieci apparati pesa un decimo.

## 2026-11-13 — DATIA MONITORING raggiungibile dal menu

### Corretto
- **Gruppo di menu «DATIA MON»** al posto di Zabbix dentro Applicativi (Riccardo, 13/11: «una voce di menu dedicata al monitoraggio… con le impostazioni di Zabbix, la pagina di configurazione e anche la dashboard per il cliente»). Dentro: Pagina del cliente, Apparati monitorati (il pannello Zabbix), Aggiungi apparati, Configurazione. Con il pannello spento o non configurato all'amministratore resta la sola Configurazione, così il monitoraggio si trova anche prima di accenderlo.
- Nella pagina Zabbix c'è anche il pulsante «DATIA MONITORING» verso la pagina del cliente. Perché: la pagina stava solo nella vista cliente, e Riccardo dall'interfaccia normale non la trovava («non ci sono UI dedicate al monitoraggio»). Compare alle stesse condizioni della voce Zabbix: pannello acquistato, configurato e acceso.

## 2026-11-13 — «Metti in monitoraggio»: apparati in Zabbix da DA-IPAM

### Aggiunto
- **Pulsante «Metti in monitoraggio» sulla scheda dell'apparato** (Gestione → Collegamenti esterni, solo amministratori) e **pagina «Aggiungi a Zabbix»** (`/zabbix/aggiungi`) per più apparati insieme. Perché: Riccardo vuole aggiungere gli oggetti in Zabbix da qui, su richiesta, e per Windows e Linux avere lo script dell'agente. Il centro DA-Zabbix decide modello e perimetro con la sua regola di sempre; DA-IPAM manda quello che sa dell'apparato.
- **Sempre due passi**: prima il centro dice cosa farebbe (prova a vuoto, niente scritto), poi si conferma. Nella pagina a gruppi si aggiunge solo ciò che la prova ha accettato.
- **Lo script dell'agente si copia o si scarica (.ps1, .sh) e lo lancia una persona sulla macchina**: DA-IPAM non lo esegue (Riccardo, 13/11: «l'install sarà sempre manuale, solo verso i sistemi monitorati»).
- Con l'apparato vanno al centro anche **gli altri suoi IP** (stesso apparato fisico): provando su Domarc il NAS `drive.domarc.it` (.4.22) era già in Zabbix come `DA-SYN` (.40.22), e senza questo sarebbe nato un doppione.
- **Chiave di scrittura a parte** (`zs1.…`, Impostazioni → Moduli → Zabbix), emessa da DA-Link e diversa da quella di lettura: senza, il pulsante non compare. Tabella sua (`zabbix_scrittura_config`), cifrata, non viaggia nei trasferimenti fra installazioni.

## 2026-11-13 — DATIA MONITORING nella vista cliente

### Aggiunto
- **Scheda e pagina «DATIA MONITORING» nella vista cliente** (`/cliente/monitoring`), solo con il pannello Zabbix acquistato, configurato e acceso. Perché: Riccardo vuole che il cliente veda lo stato dei suoi apparati senza entrare in Zabbix. La pagina legge dal centro due rotte nuove (`famiglie`, `storico`, in DA-Zabbix dal 13/11) con la chiave di sola lettura che c'è già, e mostra una fascia di stato, un riquadro per famiglia (rete, firewall, Windows, Linux, Proxmox, storage e NAS, alimentazione e hardware, certificati), i problemi aperti in italiano da cliente, gli ultimi 30 giorni e una tabella per famiglia con le sue misure.
- Regole scelte con Riccardo: «fermo» è solo chi non risponde; i problemi si vedono da «Media» in su; «preso in carico» diventa «Domarc ci sta lavorando»; «non so» è uno stato a sé (lettura vecchia, collegamento con la sede fermo, nessun segno di vita) e non diventa mai un «funziona» di prima; un oggetto che risponde ma non manda le sue misure si dice.
- Dopo la prova sui dati veri di Domarc (45 apparati): lo stesso problema ripetuto su un oggetto si dice una volta sola col conto («è stato riavviato · 4 volte», una per macchina virtuale di Proxmox), le porte che rallentano hanno la loro frase e il nome del disco è la lettera («C:»), non l'etichetta intera.
- La barra dei 30 giorni conta solo i fermi veri: sui dati di DTS e Domarc i problemi qualunque coprivano quasi tutto il mese.

## [Non rilasciato] — 2026-11-12 · Un modo solo per la classificazione

### Cambiato
- «Attribuzione» e «Controllo classi» facevano lo stesso lavoro da due porte: ora c'è la sola pagina «Attribuzione», aperta dal pulsante della subnet già ristretta alla rete; le righe con fonti in disaccordo si aprono da lì.
- Il motore usa il produttore anche quando dice solo la famiglia (automazione, IoT, VoIP, MikroTik, videosorveglianza, stampanti) e riconosce i nomi da server: su DTS 258 righe erano senza categoria pur avendo il produttore su 179.

## [Non rilasciato] — 2026-11-12 · Discovery: un apparato una riga anche senza apparato censito

### Corretto
- Su DTS quattro MikroTik diversi erano un gruppo solo: il «seriale» `F2510000.USB3` è la porta USB, uguale su ogni router. Un seriale finto non unisce più le righe; lo stesso MAC vero su reti diverse sì (esclusi VRRP, HSRP e MAC casuali).
- Discovery accorpava solo gli IP di un apparato fisico censito: ora anche i gruppi di indirizzi, così un router con dodici indirizzi è una riga.
- La categoria assegnata a mano toglie il segno «da rivedere»: chi l'ha messa ha guardato la riga, e vederla ancora in coda faceva credere che il salvataggio non fosse riuscito.

## [Non rilasciato] — 2026-11-12 · Controllo della classificazione e filtro per produttore

### Aggiunto
- `scripts/controllo-classificazione-cli.ts`: confronta la classe scritta con quella migliore possibile, su una copia del DB. Su DTS la classe scritta coincideva col motore perché viene da lì: servivano regole indipendenti (nome contro classe, «VM» che è un server, sistema non credibile, senza classe col produttore noto, stesso apparato su tante righe) e il ricalcolo delle righe ferme.
- Filtro «Produttore» in Discovery e nella subnet, con i valori trovati dal MAC e il numero di righe: per trovare in un colpo tutti gli apparati di un produttore senza scriverne il nome.

## [Non rilasciato] — 2026-11-11 · Subnet: colonna Funzioni, apparato come segno, via LibreNMS e Wazuh

- **A DA-Vul-can anche la lettura passiva del trunk, a livello statistico** (Riccardo, 11/11/2026). La fotografia dei rilievi porta in più i soli conteggi del sensore: rilievi aperti per tipo, apparati che si annunciano, VLAN e server DHCP, dispositivi e protocolli sentiti. Mai indirizzi, MAC o nomi; senza sensore il campo non parte. Le porte esposte non hanno bisogno di un invio nuovo: Vulcan le calcola dall'inventario.

### Corretto
- **Topologia, esportazione draw.io: le ridondanze non coprono più l'albero.** Sulla mappa dell'hub i collegamenti secondari, disegnati spessi e in diagonale insieme all'albero, rendevano il documento ingestibile. Ora stanno su un livello loro, «Ridondanze», che in draw.io si accende e si spegne da Visualizza › Livelli: sottili, grigio chiaro, a puntini, con le parole al passaggio del mouse invece che sulla linea. Il livello nasce nascosto, visibile se a schermo era acceso «Mostra ridondanze». Il testo dei riquadri è su due righe (nome, poi «tipo · indirizzo») e non esce più dal riquadro.

- **Verso DA-Vul-can non esce il nome dell'utente di fabbrica** (Riccardo, 11/11/2026). Di un login di fabbrica riuscito parte solo «Le credenziali di fabbrica danno accesso.»: il nome dell'utente accettato resta in DA-IPAM.

### Cambiato
- **Topologia: trascinando si sposta solo l'oggetto.** Uno spostamento portava con sé tutto il ramo sotto l'oggetto, e sistemare la mappa a mano era impraticabile: ogni ritocco ne disfaceva altri. Ora si muove solo il riquadro trascinato, coi suoi attaccati e le sue VM; i figli restano dove sono. Con Maiusc premuto vale la regola di prima, tutto il ramo.
- **Topologia: il riquadro grigio degli access point si trascina.** Era fisso sotto il suo apparato. Lo spostamento si salva come gli altri e «Riordina» lo toglie.

### Corretto
- **Topologia, esportazione draw.io: le linee restano separate.** Lasciate al tracciato automatico di draw.io partivano tutte dal centro del lato e si sovrapponevano, con le parole una sull'altra. Ora ogni linea dell'albero ha il percorso dello schermo scritto come punti fissi (uscita, tronco, braccio verso il figlio) e la scritta a metà del braccio; gli attaccati non hanno più linee e sono figli del loro riquadro, che li porta con sé quando lo si sposta; le ridondanze sono curve tratteggiate.

### Aggiunto
- **Topologia, stampa: scala «Un foglio».** La stampa tagliava sempre la mappa in tasselli al 100 % o all'80 %, da ricomporre a mano. «Un foglio» calcola la scala con cui tutta la mappa sta su un foglio solo e gira il foglio dove viene più grande.

### Aggiunto
- **Topologia: le VM riconosciute dal MAC stanno dentro l'hypervisor.** Dove non leggiamo l'hypervisor (alla 72729 non ci sono credenziali VMware) le VM comparivano sotto lo switch che ne vede il MAC. Se in archivio c'è un solo hypervisor fisico, ogni oggetto con un MAC da macchina virtuale (VMware, Hyper-V, KVM/Proxmox, Xen, VirtualBox) ora sta dentro di lui, senza collegamento verso lo switch. Con due o più hypervisor non si deduce nulla: lo dice solo la lettura dell'hypervisor. Un «hypervisor» che ha lui stesso un MAC da VM (un vCenter) non conta come fisico ed è trattato da VM.

Riccardo (11/11): «aggiungiamo una colonna e togliamo aggiungi a LibreNMS e Wazuh, che saranno solo in Discovery; la colonna dispositivo non serve che abbia il nome, basta un badge come per DHCP o AD che indichi che è un dispositivo, con il link».

### Cambiato
- Le funzioni hanno una **colonna loro, «Funzioni»**, invece di stare sotto la categoria: le righe tornano dell'altezza di prima.
- La colonna «Dispositivo» diventa **«App.»**: un segno «APP» che apre la scheda dell'apparato, come i segni DHCP e AD. Il nome era già nella colonna «Nome».
- **Tolte dalla lista della subnet le colonne «LibreNMS» e «Wazuh»**: restano in Discovery. La pagina non fa più le due letture che servivano solo a riempirle.

## [Non rilasciato] — 2026-11-11 · Funzioni degli apparati: si mettono e si tolgono a mano

- **I rilievi delle Scansioni interne vanno a DA-Vul-can** (Riccardo, 11/11/2026: «vale come greenbone o nuclei»). Con l'inventario del giorno parte anche la fotografia dei rilievi dei giri (titolo, gravità, prova, rimedio, IP, porta), solo dove l'invio è acceso. La coda accetta il tipo nuovo dopo una migrazione che ne conserva le righe; la pagina «Cosa esce» lo dichiara. Finché l'hub non ha la rotta, l'invio è scartato con il suo motivo.

- **Topologia: pulsante «draw.io»** (Riccardo, 11/11/2026). Scarica la mappa che si guarda come documento draw.io: ogni riquadro è una forma e ogni linea è agganciata ai suoi estremi, con le stesse parole dello schermo, così la mappa si ritocca e si presenta fuori da DA-IPAM.

### Aggiunto
- Nella lista della subnet, accanto alle funzioni di ogni riga, **«Funzioni»** apre l'elenco a gruppi con la ricerca: la spunta mette o toglie la funzione, la freccia la fa tornare automatica. Una funzione messa a mano il sistema non la toglie; una tolta a mano non la rimette. Se la riga è fra quelle spuntate, la scelta vale per tutte le spuntate.
- `POST /api/hosts/funzioni` (solo amministratori).

## [Non rilasciato] — 2026-11-11 · Funzioni degli apparati: nelle liste e nei filtri

### Corretto
- **Topologia: il riquadro grigio degli access point è largo quanto gli AP che contiene.** Con un AP solo era largo quattro colonne e sembrava un riquadro vuoto (72729). Lo spazio riservato nella disposizione resta lo stesso, così un AP in più non sposta i rami vicini.

### Aggiunto
- **Le funzioni si vedono** nella lista della subnet, sotto la categoria (il suggerimento dice da dove viene ognuna), e c'è il **filtro «Funzione»** in subnet e Discovery.
- **Si ricalcolano a fine scansione** (`funzioni-giro.ts`): scrive solo le righe trovate dal sistema, quelle messe o tolte a mano non si toccano.
- Rotta di sola lettura `GET /api/hosts/funzioni`.

### Corretto
- Due regole strette dopo la prova a vuoto sul 70791: la porta 21 da sola non dice «trasferimento file» (FTP acceso di serie su router MikroTik e stampanti: 13 su 14 erano finti) e la 88 da sola non dice «AD o LDAP» (ogni Mac ha un suo Kerberos).
- «Cancella filtri» nella subnet azzera anche Sistema, Fisico o virtuale e Funzione.

## [Non rilasciato] — 2026-11-11 · Funzioni degli apparati: catalogo e riconoscimento (ancora senza pagina)

Riccardo (11/11): «classificare le funzioni… DNS, DHCP, AD, DB, web… molte si potrebbero determinare direttamente dalle scansioni e servizi». La categoria dice che cosa è l'apparato, la funzione che cosa fa: un server virtuale può fare da firewall, da router o da storage.

### Aggiunto
- **Catalogo delle funzioni** (`src/lib/classification/funzioni.ts`): 32 funzioni in nove gruppi, in un punto solo; aggiungerne una è una riga.
- **Riconoscimento** dalle letture già fatte: servizi in esecuzione letti dagli agenti, porte aperte, elenco dei server di dominio, categoria, ruoli della scheda. Ogni funzione porta scritto da dove viene. Fuori di proposito ciò che c'è su ogni macchina: il client DNS e lo spooler di ogni Windows, le porte 80 e 443, i client VPN, gli agenti.
- Tabella `host_funzioni` e `scripts/funzioni-cli.ts <cliente> [--applica]` (senza `--applica` non scrive). Non è ancora agganciato alle scansioni né mostrato nelle pagine.

## [Non rilasciato] — 2026-11-11 · Filtro «Fisico o virtuale»

Riccardo (11/11): «VM server Windows, VM server Linux… potrebbero essere VM client o VDI». Una macchina virtuale può essere un server o una postazione: «virtuale» è un attributo a sé e non decide la categoria. Sul cliente 70791, 26 server su 28 sono virtuali e non si vedeva.

### Aggiunto
- **Filtro «Fisico o virtuale»** nella lista della subnet e in Discovery (`src/lib/classification/forma.ts`). Virtuale: scheda con un prefisso da hypervisor (VMware, QEMU, Proxmox, Hyper-V, Xen, VirtualBox, Parallels) o classe «VM». Fisico: solo con una scheda di un produttore vero. Con un MAC casuale non si sa.

### Corretto
- **Il filtro «Sistema» in Discovery non si applicava** al cambio di valore (rilasciato un'ora prima, non provato a schermo): mancava fra le dipendenze del calcolo dell'elenco.

## [Non rilasciato] — 2026-11-11 · Filtro «Sistema» in subnet e Discovery

### Cambiato
- **Topologia: switch e access point censiti entrano in mappa anche se non li leggiamo.** Un apparato censito come switch o access point che non risponde in SNMP e non ha altre prove di ruolo finiva in «Da sistemare» o fra gli attaccati. Ora gli basta essere visto su una porta da un altro apparato letto (prova `censito`). Il tipo da solo non basta: sui dati veri di hub e cliente A avrebbe portato in mappa 6 e 5 PC e server Windows censiti per errore come «switch», e nessuno switch vero; per questo un apparato il cui fornitore è un sistema operativo (Windows, Linux, VMware, Proxmox, NAS) resta escluso. Per il firewall censito continua a bastare il tipo.

Riccardo (11/11): «distinguere tra PC Windows, Linux e OSX… come per i server… VM server Windows, VM server Linux». Non sono classi nuove (il 21/10 «Server Windows» e «Server Linux» erano diventati «Server» più il sistema a parte): il sistema è un attributo a sé, e ora è anche un filtro.

### Aggiunto
- **Filtro «Sistema»** (Windows, Linux, macOS, Sistema di rete, Non si sa) nella lista della subnet e in Discovery. Si combina con la categoria: «Server» più «Windows», «PC» più «macOS». Regola in `src/lib/classification/sistema.ts`: vale il motore, poi la famiglia ricavata dal testo, poi il testo grezzo.

## [Non rilasciato] — 2026-11-11 · Categorie: Videosorveglianza e Multimedia

### Cambiato
- **Topologia: il firewall censito è sempre un apparato di rete.** Alla 72729 il FortiGate, che non leggiamo ma che uno switch vede sulla sua porta 1, finiva fra i «+ altri» come un PC perché non aveva «prove di ruolo». Un apparato censito di tipo firewall ora ha la sua prova (`firewall_censito`) e sta nella mappa come riquadro, sotto lo switch a cui è collegato. Vale solo per l'apparato censito: un host che il fingerprint chiama firewall resta com'era.
- **Topologia: «Hypervisor come riquadri».** Un hypervisor di cui non abbiamo letto le VM era una riga fra gli attaccati. Ora un interruttore nella barra, acceso di serie e ricordato nel browser, lo tiene come riquadro; spento, torna la riga. Chi ha VM lette era già un riquadro.

### Cambiato
- «Video» si divide in due categorie (Riccardo, 11/11: «una categoria Multimedia e una Videosorveglianza sono più corrette»): **Videosorveglianza** (Telecamera, Videoregistratore) e **Multimedia** (Smart TV, Decoder, Media player, Console). Le categorie sono undici.

## [Non rilasciato] — 2026-11-11 · Vista cliente: «Porte di rete» nella striscia in testa

Riccardo (11/11): «un box in alto con un link agli apparati di rete che hanno memorizzato uno schema delle porte … per vedere rapidamente che porte sono disponibili, un po' come gli ip nelle network»; «un modulo che si apre», «non direttamente visibile».

### Aggiunto
- **Riquadro «Porte di rete»** in testa alla casa della vista cliente: dice quante porte sono libere e su quanti apparati; al clic apre un modulo con l'elenco degli switch e dei router e, per quello scelto, il pannello delle porte (collegata, libera, dorsale) con chi c'è attaccato. Chiuso occupa solo il suo riquadro.
- **Porte senza stato**: una porta di cui la lettura non ha dato lo stato non conta più come libera; ha un suo segno (bordo tratteggiato, numero col punto di domanda) nel modulo e nella pagina Apparati, e un suo conto.

## [Non rilasciato] — 2026-11-11 · I job si gestiscono in Schedulazioni, non più in due posti

Riccardo (11/11): «i job schedulati a questo punto sono sia nel menù schedulazioni che in setting/schedulazioni» — in realtà in Schedulazioni e in Impostazioni → «Job schedulati»; scelta l'opzione 2 (tutto in Schedulazioni), tavola a sette oggetti approvata («Sì, scrivila»).

### Cambiato
- **Schedulazioni** ora fa tutto sui job: «Nuovo job» in alto a destra (la finestra che stava in Impostazioni), «Esegui ora», «Modifica» per i job «Lettura apparati», «Elimina» con conferma, e l'esito per apparato che si apre dall'esito della riga. La colonna «Dove» è diventata «Azioni».
- **Impostazioni**: tolta la scheda «Job pianificati». Il vecchio indirizzo `/settings?tab=jobs#job-<id>` porta a Schedulazioni sulla riga; aggiornati i rimandi dalla scheda dell'apparato, dalla finestra di Discovery e dalla notifica sullo scheduler.

## [Non rilasciato] — 2026-11-11 · Subnet: la categoria a più righe si capisce

Riccardo (11/11): «la casella categoria abilita una selezione del gruppo, non l'applicazione per il gruppo scelto di una categoria comune». La tendina «Seleziona per tipo» spunta le righe e non assegna niente; il pulsante che assegna era «Categoria…», grigio e poco visibile.

### Cambiato
- Il pulsante diventa **«Assegna categoria a N…»**, in evidenza quando ci sono righe spuntate.
- **La scelta dalla cella «Categoria» di una riga spuntata vale per tutte le righe spuntate**, con l'avviso «Vale per i N host spuntati» in cima al menu.
- «Seleziona per tipo» si chiama **«Spunta le righe di tipo»**, con il suggerimento che dice che non cambia la categoria.

## [Non rilasciato] — 2026-11-11 · Categorie e sottocategorie

### Aggiunto
- **Topologia: «Mostra tutti gli attaccati».** Sotto ogni apparato la mappa elencava i primi quattro oggetti collegati e poi «+ altri N»: per sapere chi fossero gli altri bisognava aprire il riquadro. Ora un interruttore nella barra li elenca tutti; è spento di serie e ricordato nel browser.

Riccardo (11/11): «le categorie dovrebbero essere raggruppate tipo OT → PLC, HMI… POSTAZIONI → PC, Notebook… manca anche il gruppo Telefonia, con Telefoni, Smartphone, Centralino, Convertitori VoIP»; «teniamo separato IoT da OT». Prima i gruppi erano sei, e «Periferiche e servizi» teneva insieme NAS, stampanti, VoIP, telecamere e UPS.

### Cambiato
- **Dieci categorie** al posto di sei (`src/lib/device-classifications.ts`): Postazioni, Telefonia, Server, Archiviazione, Rete, Stampa, Video, OT (impianti), IoT (oggetti connessi), Alimentazione. Le classi nel database non cambiano nome: cambia solo a quale categoria appartengono. Lo smartphone passa da «postazioni» a Telefonia.
- **Filtri a due livelli** nella subnet (filtro «Classificazione» e «Seleziona per tipo») e in Discovery: scegliendo una categoria si prendono tutte le sue classi (`passaFiltroCategoria`).
- «VoIP» si legge ora «Telefono VoIP».

### Aggiunto
- Cinque classi: **Centralino**, **Convertitore VoIP**, **Videoregistratore**, **PDU**, **Thin client**. Le prime quattro il motore le distingueva già ma non avevano una classe a cui arrivare, e andavano perse.

## [Non rilasciato] — 2026-11-11 · Vista cliente: cinque riquadri nuovi dal censimento dei dati

Riccardo, 11/11: «valutiamo che altre fonti di dati utili per l'utente ci sono nel sistema». Censite sul cliente 70791: undici fonti con dati buoni e freschi, quattro oggi non presentabili (anomalie, spostamenti di porta, patch, inventario dei beni). Questo è il primo giro.

### Aggiunto
- **Apparati nuovi in rete**: cosa è comparso negli ultimi 7 giorni, con nome, tipo e giorno.
- **Apparati importanti spenti**: gli apparati tenuti d'occhio che non rispondono, come nella Dashboard dell'amministratore.
- **Disponibilità**: per ogni apparato tenuto d'occhio, la quota dei controlli in cui ha risposto negli ultimi 30 giorni; i peggiori prima.
- **Sistemi operativi**: le versioni in uso e quante macchine hanno un sistema che il produttore non aggiorna più (Windows 10, Windows Server fino al 2012, Ubuntu fino alla 20.04, Debian fino alla 11).
- **Certificati**: quelli scaduti o che scadono entro 30 giorni; quelli firmati da sé non contano.
- Stanno nella libreria della casa (`RIQUADRI_CASA`) e si dispongono, ridimensionano e nascondono come gli altri. Letture in `src/lib/cliente/altri-dati.ts`.

## [Non rilasciato] — 2026-11-11 · La scelta della categoria a gruppi anche in Discovery e dalla griglia

### Cambiato
- **Discovery**: la cella «Classificazione» e il campo della «Modifica in blocco» aprono la scelta a gruppi con ricerca (`components/networks/categoria-in-riga.tsx`), al posto dell'elenco piatto. Le categorie aggiunte dal cliente stanno in un gruppo loro, «Categorie del cliente». «Torna automatica» fa quello che faceva «— Sconosciuta —».
- **Griglia degli indirizzi** (pagina della subnet): il **tasto destro** su un indirizzo apre la stessa scelta. Il clic continua ad aprire la scheda dell'host.

## [Non rilasciato] — 2026-11-11 · Vista cliente: casa a celle, come la home di Entra

Riccardo, 11/11: «pensavo a una modalità simile alla pagina di entra.domarc.it, dove potevo ridimensionare gli oggetti; alcuni ora hanno dimensione fissa e non occupano tutta la casella»; «elenco fallimenti per utente e andamento nel tempo dovrebbero essere due moduli diversi».

### Corretto
- **Casa a celle**: griglia a 12 colonne con righe di altezza fissa. Ogni riquadro ha una larghezza (un quarto, un terzo, metà, due terzi, tre quarti, tutta) e un'altezza in righe, e riempie tutta la sua casella: la curva degli indirizzi si stira, le barre e l'anello crescono, gli elenchi scorrono dentro.
- **Componi la casa** ora si fa sulla casa vera: un riquadro si trascina sopra un altro per cambiargli posto, si allarga, si alza, si nasconde; i nascosti stanno nel cassetto «Riquadri nascosti» e si rimettono da lì. La griglia riempie i buchi da sola, quindi non esistono sovrapposizioni.
- **Accessi falliti in tre riquadri**: «nel tempo» (una barra per ora), «per utente», «da dove». Si dispongono e si nascondono ognuno per conto suo.
- Una provenienza «::1» si legge «il server di dominio stesso».
- Una disposizione salvata con la versione precedente (mezza riga, riga intera) viene letta e convertita.

## [Non rilasciato] — 2026-11-11 · Subnet: una colonna «Categoria» e la scelta a gruppi

Riccardo (11/11): «non capisco da dove viene identificata la categoria» e «un oggetto che non è device deve essere possibile assegnarlo a una categoria in modo efficace». Nella lista della subnet c'erano due colonne affiancate, «Attribuzione» (il motore) e «Rilevato» (l'impronta delle porte), che dicevano cose diverse; la scelta a mano era un elenco piatto di 52 voci.

### Cambiato
- **Una colonna sola, «Categoria»**, con accanto da dove viene («da SNMP», «dalle porte», «a mano»…). «Rilevato» non è più una colonna: l'impronta delle porte resta nel suggerimento della cella.
- **Un clic sulla cella apre la scelta sulla riga** (`components/networks/scegli-categoria.tsx`): ricerca, la proposta del sistema da confermare con un clic, le voci raccolte nei gruppi del catalogo, «Torna automatica».
- La stessa scelta nella finestra «Categoria…» per più righe, al posto dell'elenco piatto.

## [Non rilasciato] — 2026-11-11 · Vista cliente: la casa si compone

Riccardo, 11/11: i riquadri «dovrebbero avere dimensione uguale oppure modificabile in una griglia prestabilita, con la possibilità di spostarli, di nasconderli, di aggiungerne dalla libreria».

### Aggiunto
- **Componi la casa** (solo amministratori, link in fondo alla casa): per ogni cliente si sceglie quali riquadri si vedono, in che ordine e in che misura, mezza riga o riga intera. Griglia fissa a due colonne, frecce e interruttori: niente trascinamento né ridimensionamento a mano, apposta.
- La libreria è `RIQUADRI_CASA` in `src/lib/cliente/casa.ts`; la disposizione sta in `tenant_settings` (chiave `cliente.casa`) e si salva con `PUT /api/vista-cliente/casa`, riservata agli amministratori. Un riquadro nuovo aggiunto alla libreria compare da solo, in coda. La striscia dei moduli e «Cosa richiede attenzione» restano fisse.

## [Non rilasciato] — 2026-11-11 · Riconoscimento: nomi di serie e indirizzi passati di un telefono

Riccardo (11/11): il suo S25 «è rilevato due volte nella subnet». Sull'hub aveva 6 righe: il motore dei gruppi le riuniva già, ma la pulizia non archivia mai una riga di un gruppo, quindi restavano per sempre. E otto iPhone diversi erano un gruppo solo, perché si chiamano tutti «iPhone».

### Corretto
- **Un nome di serie non fa gruppo** (`src/lib/hosts/nomi-generici.ts`: iPhone, iPad, Watch, Mac, MikroTik, Meross…): non riunisce più apparati diversi.
- **Gli indirizzi passati di un apparato personale tornano archiviabili** (`indirizziPassati` in `pulizia-candidati.ts`): MAC privato, nome non di serie e un'altra riga del gruppo vista dopo. Cadono solo le protezioni «gruppo» e «classificazione a mano»; le altre restano. La soglia di assenza è quella di sempre.

## [Non rilasciato] — 2026-11-11 · Vista cliente: accessi falliti nelle ultime 24 ore, con chi e da dove

In casa gli accessi falliti erano sette barre, una al giorno, quasi tutte uguali. Riccardo, 11/11: «su 7 giorni dicono poco: finestra temporale inferiore e dettaglio migliore».

### Corretto
- **Casa**: «Accessi falliti · ultime 24 ore» ha una barra per ora (l'ora peggiore è scura, un pallino segna le ore con un account bloccato), il totale col picco, e accanto chi sbaglia di più e da quali postazioni; un indirizzo noto all'inventario si legge col nome dell'apparato. Occupa una riga intera sotto il grafico grande.
- **Una fonte sola**: i numeri vengono dagli eventi dei server di dominio, come la pagina «Dominio e accessi», e il riquadro in testa usa lo stesso totale (prima la casa mostrava 1414 dai log e 643 dal dominio). Senza gli eventi dei server di dominio restano le barre orarie dei log, senza dettaglio.

## [Non rilasciato] — 2026-11-11 · Riconoscimento: la bonifica tiene il nome, firma dei Samsung S

### Corretto
- **La bonifica delle righe già sporche non toglie più il nome** (`svuotaInquilino` con `tieniNome`): lì il nome è dell'apparato di adesso. L'11/11 sull'hub la prima bonifica l'aveva tolto a 16 righe; rimesso dalla copia fatta prima.

### Aggiunto
- Firma di nome per i Samsung S («S25-Ultra-di-…»): telefono, come già «iPhone», «Galaxy», «Pixel».

## [Non rilasciato] — 2026-11-11 · Vista cliente: la casa con i grafici

La casa era una griglia di riquadri con molto vuoto sotto. Riccardo, 11/11: «qualcosa di più estetico e che fa colpo, preso dalla dashboard iniziale, senza dover aprire i singoli moduli, che potrebbero diventare dei box più piccoli in testa alla pagina».

### Aggiunto
- **Casa**: i moduli sono una striscia di riquadri piccoli in testa (nome, numero, segno di stato). Sotto, cinque grafici: apparati accesi nelle ultime 48 ore, le reti con accesi e spenti da poco, il rischio del dominio, gli accessi falliti a 7 giorni, gravi e alte per rete. Ogni grafico c'è solo se il suo modulo è attivo e porta al modulo.
- I dati vengono dalle stesse fonti della Dashboard, letti dal server (`src/lib/cliente/grafici.ts`): il grafico degli host della Dashboard chiede a una rotta `/api` che al Cliente è vietata. Le barre per rete riusano la lettura di «Da sistemare», senza una seconda passata.

## [Non rilasciato] — 2026-11-11 · Riconoscimento: l'indirizzo passato a un altro apparato

Riccardo (11/11): «il mio Samsung S25 viene rilevato come stampante… un cambio di IP, che dovrebbe essere automaticamente corretto». In `hosts` la riga è l'indirizzo: quando lo prende un altro apparato, la riga cambiava MAC e nome ma teneva dati SNMP, sistema, produttore e porte di quello di prima, e il ricalcolo li riconfermava a ogni giro.

### Aggiunto
- **Cambio di inquilino** (`src/lib/hosts/cambio-inquilino.ts`): quando su una riga arriva il MAC di un altro apparato, i dati d'identità di quello di prima si svuotano e le sue evidenze non manuali si ritirano. Non è un cambio se il nome DHCP è lo stesso (telefono che cambia MAC casuale), se il MAC è di un'altra riga dello stesso apparato, se è un MAC condiviso (VRRP, HSRP) o se sta su più di 4 righe (router che risponde per altri). Restano classe scelta a mano, nome dato a mano, note e codice d'inventario.
- Opzione per cliente «Indirizzo passato a un altro apparato», **spenta di serie**.
- `scripts/cambio-inquilino-cli.ts <cliente> [--applica]`: elenca le righe già sporche (MAC casuale con un produttore o dati SNMP) e, con `--applica`, le svuota. Senza `--applica` non scrive.

## [Non rilasciato] — 2026-11-11 · Vista cliente: rilievi del dominio in parole semplici, attenzione a destra

In casa uscivano i titoli delle regole del controllo del dominio, in inglese («Shadow credentials (KeyCredentialLink) present»), e una riga che non è un difetto («0 · Domain score»). «Cosa richiede attenzione», in testa a tutta larghezza, era la parte più grossa dello schermo (Riccardo, 11/11).

### Corretto
- **Dominio e accessi**: ogni regola ha una frase in italiano (`src/lib/cliente/frasi-dominio.ts`, 80 regole); il punteggio e gli avvisi «non sono riuscito a leggere» non si mostrano; con zero oggetti il conto non si scrive.
- **Casa**: «Cosa richiede attenzione» è una colonna stretta a destra con la sua barra di scorrimento; i riquadri dei moduli stanno a sinistra. In stampa l'elenco esce intero.
## [Non rilasciato] — 2026-11-11 · Vista cliente: prova sull'hub

L'hub è stato allineato alla 0.9.1160. Le pagine della vista, lette sul cliente 70791, mostrano i programmi da aggiornare e non le sigle. Il recinto con l'utente Cliente resta da provare: la sua password non è nel vault.

### Corretto
- **Prova sull'hub**: casa, Reti, Apparati, Da sistemare, Dominio e Log di sicurezza rispondono. Da sistemare elenca 120 programmi, le cose da correggere e i problemi tecnici.

## [Non rilasciato] — 2026-11-11 · Vista cliente: Da sistemare per programma


Per apparato la scheda contava le CVE: su un server uscivano centinaia di gravi, e la cosa più grave era una sigla. Ora dice quale programma aggiornare, su quanti apparati, e se è già stato usato negli attacchi. Le cose che si sistemano cambiando un'impostazione stanno a parte.

### Corretto
- **Da sistemare**: un programma per riga, nell'ordine già calcolato. I conti di CVE non si vedono. In casa al più tre programmi gravi, e una voce per le cose da correggere.

## [Non rilasciato] — 2026-11-11 · Vista cliente: stampa e documenti

La vista cliente si può stampare senza i pulsanti, e nel manuale c'è come creare l'utente che la vede.

### Aggiunto
- In stampa, nell'area del cliente, lo sfondo è bianco, i riquadri non si spezzano fra due pagine, e spariscono «Stampa», «Esci», «Torna alla Dashboard» e «← La tua rete».
- Nel manuale: Impostazioni → Utenti → Nuovo utente → Ruolo «Cliente (vista semplice)» → un solo cliente, e cosa vede.

## [Non rilasciato] — 2026-11-11 · Riconoscimento: la scelta a mano arriva al motore

Riccardo (11/11): «il mio Samsung S25 viene rilevato come stampante… non capisco da dove viene identificata la categoria». Sul cliente 70791 c'erano 106 classi scelte a mano e nessuna era nota al motore: le pagine dell'amministratore mostravano la classe scelta, la vista cliente la categoria del motore, che diceva altro.

### Corretto
- **Una classe scelta a mano diventa un'evidenza `manual` di categoria** a ogni ricalcolo (`src/lib/attribution/scelta-a-mano.ts`), e si ritira quando la scelta torna automatica. Classe e categoria dicono la stessa cosa in ogni pagina. Un punto solo nel ricalcolo, invece di inseguire chi scrive la classe.
- **La scelta a mano vale subito** per il motore: `scriviClassificazione` ricalcola l'host appena scritta la classe, senza aspettare il giro successivo.

## [Non rilasciato] — 2026-11-11 · Vista cliente: log degli ultimi 7 giorni per tipo

Gli avvisi «aperti» non venivano mai chiusi: sul cliente 70791 erano 209 e l'ultimo preso in carico era di luglio, quindi il numero cresceva sempre. La scheda mostra cosa è successo negli ultimi sette giorni, raggruppato per tipo. Le parole «aperti», «chiusi» e «presi in carico» non compaiono più.

### Corretto
- **Log di sicurezza**: sette barre come prima, a destra un tipo per frase. Una riga già presa in carico conta come le altre. In casa entrano al più tre tipi gravi.

## [Non rilasciato] — 2026-11-11 · LibreNMS: la credenziale SNMP validata vince sulla community dei dati

Riccardo (11/11), appliance 70151: «LibreNMS ha rifiutato l'aggiunta: Could not connect to 172.20.9.210». Lo switch aveva nei dati dell'host una community vecchia che non risponde più, e legata all'host la credenziale SNMP validata che risponde: a LibreNMS andava la prima.

### Corretto
- Nell'aggiunta di un oggetto a LibreNMS, singola e in blocco, **si usa prima la credenziale SNMP validata sull'host**; la community rimasta nei dati vale solo se una validata non c'è.

## [Non rilasciato] — 2026-11-11 · Vista cliente: scheda Da sistemare

Il cliente vede, apparato per apparato, le cose critiche e alte da sistemare. I conti in casa sono gli stessi di «Critiche da sistemare» e «Alte da sistemare» sulla Dashboard. L'elenco dei rilievi non porta gli host e si ferma a 200 righe: la scheda legge i gruppi per host, che `elencoRilievi` calcola su tutte le pagine.

### Aggiunto
- **Scheda Da sistemare**: un apparato per riga, i più gravi prima, con il rimedio quando c'è. Media, bassa e informativa non si mostrano. Senza un host preciso la riga non c'è.

## [Non rilasciato] — 2026-11-11 · Vista cliente: scheda Da sistemare ferma

La scheda non è stata scritta. `elencoRilievi` non restituisce gli host di ogni rilievo e rende al più 200 righe: senza quelli il raggruppamento per apparato non si può fare, e non è stato inventato un altro modo di leggere i dati.

## [Non rilasciato] — 2026-11-11 · Vista cliente: scheda Log di sicurezza

Il cliente vede gli avvisi aperti e l'andamento degli ultimi sette giorni, senza numeri di regola e senza il pulsante per prenderli in carico. I titoli in inglese dei venti avvisi più frequenti sul cliente 70791 diventano una frase. Tre ritocchi al dominio, nati dal controllo del Task 5: «100 su 100» sembrava un voto pieno, i nomi non uscivano mai, e troppi rilievi gravi finivano in casa.

### Aggiunto
- **Scheda Log di sicurezza**: sette barre, gli avvisi aperti (i più gravi prima) e quanti computer sono sotto controllo. Gli avvisi di diagnostica non contano.

### Corretto
- Accanto al punteggio del dominio si legge «di rischio su 100» e «più alto è peggio».
- Un nome senza `CN=` si mostra così com'è. In casa al più tre voci di rilievo: se sono di più, la terza riassume gli altri. Il conto dei gravi è su tutti i rilievi del giro, non sui primi dieci.

## [Non rilasciato] — 2026-11-11 · Anomalie e storico delle scansioni

- Anomalie legge le porte archiviate in formato numerico, testuale o a oggetto e confronta elenchi validi dello stesso tipo di scansione.
- I controlli temporali di nuovi host, MAC, disponibilità e latenza interpretano in UTC i timestamp SQLite. La segnalazione di disponibilità indica la direzione corretta.

## [Non rilasciato] — 2026-11-11 · Vista cliente: colori del marchio Domarc

La vista usava i grigi dell'interfaccia. Riccardo ha chiesto i colori del marchio: navy, ciano e giallo solo per «questo è quello scelto». La tavola chiara è approvata; quella scura è una proposta da guardare a schermo.

### Aggiunto
- Fascia navy a tutta larghezza, marchio bianco in tutti e due i temi, filo ciano sotto. I riquadri dei moduli hanno lo stesso filo in alto.
- Barra ciano per le aree del dominio. La griglia e le porte si distinguono per luminosità: scuro, medio, chiaro, vuoto tratteggiato sul chiaro; bianco, medio, scuro, vuoto tratteggiato sullo scuro.

### Corretto
- Senza un apparato scelto, da 1280 px in su compare «Scegli un apparato per vedere i dettagli». Prima restava nascosto.
- Tolta la frase «da ieri», che non usava più nessuno: il tempo lo dice già «da 5 giorni» o «dal 26/10/2026».

## [Non rilasciato] — 2026-11-11 · Vista cliente: correzioni di resa su casa, Reti e Apparati

A schermo, sul tema scuro, il marchio spariva, «spento da» diceva «giorni fa», le reti pubbliche riempivano l'elenco e 99 macchine virtuali risultavano server. Il dettaglio di un apparato finiva sotto l'elenco.

### Aggiunto
- **Macchine virtuali**: `compute.vm` non conta più fra i server. Nell'intestazione, accanto a «Stampa», si passa da chiaro a scuro con la stessa preferenza del resto dell'applicazione.

### Corretto
- Il marchio colorato sta sul tema chiaro e quello bianco sul tema scuro.
- Il tempo si dice «da 5 giorni» o «dal 26/10/2026», non «da 7 giorni fa». Se l'apparato non ha un nome, la voce di attenzione comincia con la categoria.
- Le reti viste sul cavo tengono solo gli indirizzi privati e almeno 3 indirizzi, le più piene prima. La rete scelta ha fondo e bordo. Nella griglia, «assente» e «libero» non si confondono più, e la legenda mostra i quattro quadretti.
- L'elenco di un apparato mostra categoria e produttore. Un sistema «Linux/Unix/embedded» o l'insegna di una porta non compaiono. Il conteggio delle porte è solo degli switch. «1 dorsale», non «1 dorsali».
- Da 1280 px il dettaglio sta nella terza colonna, fermo in alto. La riga scelta ha lo stesso fondo e bordo di una voce scelta.

## [Non rilasciato] — 2026-11-11 · Vista cliente: scheda Dominio e accessi

Il cliente vede il rischio del dominio e gli accessi delle ultime 24 ore, senza i comandi dell'amministratore. Tre ritocchi nati dal controllo del Task 4: la frase «spento da» non si raddoppiava, il pannello porte si apriva anche sui NAS, e una categoria senza foglia perdeva il «cos'è».

### Aggiunto
- **Scheda Dominio e accessi**: punteggio su 100 (più alto è peggio), quattro aree, rilievi e problemi di accesso. Senza un controllo concluso non si inventa un punteggio né un «un mese fa».

### Corretto
- La voce dice «SW-PIANO1 spento da 3 giorni»: sotto le 48 ore è «da ieri», poi i giorni interi. Non più «spento da 2 giorni fa».
- Il pannello delle porte si apre solo per switch e router. Il riquadro conta le porte di rete lette, non gli switch.
- Una categoria con la sola radice (`compute`, `storage`, …) ha un nome.

## [Non rilasciato] — 2026-11-11 · LibreNMS 26.10: l'installazione crea di nuovo il gettone

Riccardo (11/11), appliance 70151: «ho installato LibreNMS ma non riesco ad aggiungere device». L'installazione prendeva sempre l'ultima versione di LibreNMS; la 26.10 non ha più la tabella `api_tokens` (i gettoni stanno in `personal_access_tokens`), e il passo del gettone la aspettava per tre minuti e poi rinunciava: niente utente admin, niente gettone, e ogni aggiunta rispondeva «LibreNMS non configurato o disabilitato».

### Corretto
- Con la tabella nuova il gettone lo crea LibreNMS stesso (`lnms api:token-create`); con la vecchia resta la scrittura diretta.

### Cambiato
- **La versione di LibreNMS è fissata (26.10.2)** invece di `latest`: una versione nuova non arriva più da sola a rompere l'installazione.

## [Non rilasciato] — 2026-11-11 · Vista cliente: scheda Apparati

### Aggiunto
- **Scheda Apparati**: i tipi con un conteggio (computer, server, rete, stampanti, telefoni, cellulari, telecamere, non riconosciuti). A destra l'elenco: accesi, poi spenti, poi quelli che non si vedono da più di 7 giorni, segnati più chiari. Uno switch apre il pannello delle porte: piene se collegate, bordo spesso se sono dorsali, e sotto chi c'è attaccato. Due indirizzi dello stesso apparato contano una volta. Un apparato di rete o un server fermo da mesi non è una notizia: lo è solo se è spento da più di un giorno e da meno di sette.
- **Casa, reti viste**: le VLAN nel riquadro sono quelle diverse, non una per rete. Se le reti non censite sono più di cinque, la quinta voce riassume le altre. Nella griglia di una rete, il quadrato chiaro è un indirizzo che non si vede da più di 7 giorni.

## [Non rilasciato] — 2026-11-11 · Vista cliente: scheda Reti

### Aggiunto
- **Scheda Reti**: le reti del cliente, la VLAN e quanti indirizzi sono in uso. A destra i quadretti degli indirizzi; scegliendone uno si vede l'apparato, dove è collegato e le porte aperte. Le reti sentite sul cavo e mai dichiarate stanno a parte. Se in sessione non c'è un solo cliente, la vista torna alla Dashboard: non apre i dati di un altro.

## [Non rilasciato] — 2026-11-11 · Vista cliente: la casa

### Aggiunto
- **Casa in sola lettura**: un'area a parte, senza il menu di amministrazione. In cima «La tua rete», poi ciò che richiede attenzione e i moduli attivi. Le schede arrivano dopo: per ora la casa dice «Niente da segnalare». Dalla Dashboard un amministratore entra con «Vista cliente».

## [Non rilasciato] — 2026-11-11 · Chocolatey automatico nasce spento

Riccardo (11/11): «Sì, spento di serie». Sull'appliance 70151 l'automatismo, acceso dove nessuno l'aveva scelto, provava ogni notte a installare Chocolatey via WinRM su 31 macchine del cliente: l'MDR del cliente ha aperto un allarme (ticket 1934292).

### Cambiato
- **«Chocolatey automatico» è spento finché non lo si accende**, cliente per cliente (Opzioni, o la pagina di Patch Management). Dove era acceso solo perché nessuno l'aveva mai toccato, con questa versione si spegne: chi lo vuole lo riaccende. Dove era stato acceso o spento a mano resta com'era.

## [Non rilasciato] — 2026-11-11 · Il passaggio a Cliente chiude le sessioni

### Cambiato
- **Il segno vale subito**: se un amministratore accende o spegne «Cliente» su un utente già dentro, le sessioni aperte si chiudono come con «Esci». Il gettone vecchio non tiene più l'interfaccia completa.

## [Non rilasciato] — 2026-11-11 · Utente Cliente chiuso nella sua area

### Aggiunto
- **Utente «Cliente»**: un «Solo lettura» con il segno `vista_cliente`, ammesso solo se appartiene a un solo cliente. In Impostazioni → Utenti la voce è «Cliente (vista semplice)». Le pagine fuori da `/cliente` lo riportano lì e le API diverse da `/api/auth` rispondono 403, così non vede comandi né configurazione.

## [Non rilasciato] — 2026-11-11 · Discovery alimenta Network Changes

- La pagina unica sotto Network mostra gli eventi registrati confrontando giri Discovery con la stessa copertura IPv4 e le stesse opzioni TCP. Filtro per subnet e storico di 90 giorni.

## [Non rilasciato] — 2026-11-10 · Comparatore dei giri IPv4

### Corretto
- **Le stampanti non stampano più durante le scansioni interne.** L'11/11 due Kyocera dell'ufficio hanno stampato fogli: il freno copriva solo 9100-9102 e 515, ma le Kyocera hanno le stampanti logiche fino alla 9103, e la sonda del giro ci ha scritto la sua richiesta. Ora tutta la fascia 9100-9109 è esclusa da nmap, dalle sonde e dai controlli (con un ultimo freno dentro `sondaPorta`), e su una stampante le porte alte sconosciute non si sondano affatto: restano le porte basse e i pannelli web.

- Preparato il confronto puro delle osservazioni. Una porta appena rilevata resta distinta da una porta prima verificata chiusa. Pagina unica «Network Changes» disponibile sotto Network e dal dettaglio subnet. Raccolta delle differenze da Discovery ancora da collegare.

## [Non rilasciato] — 2026-11-10 · Cancello: tre prove rosse sistemate prima della promozione su main

### Corretto
- **Dashboard e Findings danno gli stessi numeri** (Riccardo, 11/11: «i dati devono essere coerenti tra le schermate»): le barre per rete della Dashboard venivano da una query a parte e davano LAN Server 701 contro i 460 di Findings. Ora c'è un conto solo (`rilievi/barre-di-serie.ts`) per Dashboard, Findings e `/api/vulnerabilities/per-rete`. Le tessere «Critiche da sistemare» e «Alte da sistemare» sono la somma delle stesse barre, non più le CVE distinte del solo Edge.

### Corretto
- **Findings, barre per rete**: contavano ancora una tacca per CVE e per host (LAN Server 26.808). Ora, come in Dashboard, contano le cose da sistemare: tutte le CVE dello stesso software sullo stesso host sono una tacca, con la gravità più alta. Sui dati dell'hub: LAN Server 460, Lan Management 426, LAN Base 193, LAN Client 115, LAN DMZ 85.

### Corretto
- **I triage dei rilievi viaggiano col tenant** nell'esportazione: `triage_rilievi` non era nel registro dei trasferimenti, e stato e note decisi a mano sarebbero rimasti indietro.
- `scanner/rilancia-giri` dichiarato fuori da Schedulazioni col perché (gira una volta all'avvio).
- La prova del profilo «sconosciuti» guarda le porte da provare, non la riga intera: la 9100 ora compare in `--exclude-ports` proprio per non toccarla.

## [Non rilasciato] — 2026-11-11 · Gli apparati creati da soli vengono letti

Riccardo (11/11): «Sì, tutti». Sull'hub 533, il giorno dopo la prima creazione, risultava letto 1 apparato su 19: un apparato si legge solo a mano o se sta in un job «Lettura apparati», e quelli nati da soli non li metteva nessuno.

### Aggiunto
- Ogni apparato creato da solo entra nel job **«Apparati creati da soli»** (Lettura apparati, ogni giorno alle 06:30, sole informazioni), che nasce da sé e si vede, si sospende e si modifica come gli altri job. La prima lettura parte subito dopo la creazione. Un apparato già in un job di una persona non si aggiunge.
- `scripts/apparati-automatici-cli.ts`: `--in-lettura-dal AAAA-MM-GG` per recuperare gli apparati già creati, `--leggi` per il primo giro.

## [Non rilasciato] — 2026-11-10 · Una VM con un ruolo prende il ruolo

Riccardo (10/11): «99.13 è un proxmox pbs» — sul 79993 restava «vm».

### Cambiato
- **«VM» dice dove gira, non cosa fa**: se accanto a `compute.vm` (dalla scheda di rete virtuale) c'è un ruolo sopra soglia di calcolo, rete o storage — un server, un router CHR, un firewall virtuale — vince il ruolo. Senza ruolo resta «vm»; un UPS o un telefono non la scavalcano.

## [Non rilasciato] — 2026-11-10 · Apparati creati da soli (interruttore spento di serie)

Riccardo (10/11): «automatizzare … la trasformazione in device se le credenziali funzionano»; «se l'apparato risponde a più protocolli devono essere registrati tutti».

### Aggiunto
- **Opzioni → Automatismi → «Apparati creati da soli»**, per cliente, spento di serie. Acceso, a fine scansione ogni host con una credenziale validata (SNMP, SSH o WinRM) e una classe sicura (scelta a mano, o del motore con confidenza ≥ 80) diventa apparato, con le stesse scelte della finestra «Rendi apparato» e **tutte** le credenziali validate legate. Sull'hub 533 i candidati erano 38 e con la regola del 09/11 (solo classificazione a mano, solo SNMP) nessuno lo sarebbe diventato.
- `scripts/apparati-automatici-cli.ts <tenant> [--applica]`: la prova a vuoto, coi nomi.
- Una VM non prende la piattaforma del suo hypervisor e una postazione non nasce `switch`: alla prima creazione sull'hub «da-sns» era diventato un nodo Proxmox e quattro PC degli switch.
- Un apparato con più IP nasce una volta sola: gli IP dello stesso gruppo (`multihomed_links`, il motore che c'è già) danno un apparato solo, dall'IP primario; gli altri si saltano col motivo.

## [Non rilasciato] — 2026-11-10 · Classi vecchie svuotate, telefoni e prese dal produttore

### Aggiunto
- **I giri lanciati a mano ripartono dopo un riavvio** (Riccardo, 10/11): Discovery e Solo controlli lanciati da `/scans` si scrivono finché girano; se il servizio si riavvia a metà, novanta secondi dopo l'avvio ripartono da capo con le stesse opzioni. Una volta sola, solo se lanciati da meno di due ore, e senza le prove invasive.

### Modificato
- **Dashboard, barre per rete**: contavano le CVE per host, e un solo kernel o una build di Windows ne portano 2.000-3.600: LAN Server risultava a 28.760 (Riccardo, 10/11: «non ritengo possibile che la rete Domarc abbia questi numeri»). Ora contano le cose da sistemare, cioè un pacchetto o un controllo per host con la gravità più alta fra le sue CVE: LAN Server 701. Le CVE restano scritte accanto.

### Corretto
- **L'aggiornamento automatico non riavvia più sopra una scansione**: il 10/11 quattro Discovery lanciate a mano sull'hub sono morte al riavvio di un aggiornamento, senza una riga in cronologia. Ora `auto-update.sh` chiede all'app se c'è un giro in corso (`giri_in_corso` in `/api/health`) e rimanda al tick dopo; oltre 3 ore aggiorna comunque. «Aggiorna ora» dall'interfaccia non aspetta.

### Corretto
- **Scansioni con più reti**: partivano tutte, ma il pannello di avanzamento ne mostra una sola e si apriva sull'ultima: sembrava che le altre non fossero state eseguite (Riccardo, 10/11). Con più reti il pannello non si apre più da solo; l'elenco «Giri in corso» mostra una riga per rete, anche per 5 minuti dopo la fine.

Riccardo (10/11): «Sì, svuotale». Misura sull'hub 533: 75 host non manuali mostravano la classe scritta dal motore ritirato il 28/07, e dei 30 «voip» solo 13 erano telefoni.

### Cambiato
- **Una classe non manuale senza più categoria si svuota** al ricalcolo, invece di restare quella di luglio col motivo «Insufficient evidence». Le scelte manuali non si toccano; una categoria generica senza slug (es. `network`) non svuota.
- **La classe si aggiorna anche sugli host col lucchetto mai impostato** (`classification_manual` NULL, 101 su 384 sull'hub): prima la proiezione li saltava e 57 VM riconosciute restavano «unknown».
- **Firme di nome e di porte**: un indizio certo vale da solo (Winbox + API = router, 8006 + ssh = hypervisor, 17988 = server, `DESKTOP-XXXXXXX` = postazione, iPhone/Pixel/iPad = smartphone o tablet). Prima pesavano tutti 0.15-0.17 e «iPhone» diventava un telefono VoIP. Sommare gli indizi deboli non serviva: sull'hub solo 3 host su 107 ne avevano due concordi.
- **Gemello di MAC** (`attribution/gemelli.ts`, fonte `mac_gemello`): una riga senza categoria prende quella dell'altra riga con lo stesso MAC, se quella se la regge da sé e i gemelli concordano. Un PC che cambia IP lasciava la riga vecchia senza evidenze (19 host sull'hub). Altre firme: Mac mini, Surface, MacBook, Android di serie, PBS (8007 + ssh), console UniFi.
- **Fanvil e Yealink sono telefoni, Meross è IoT** già dal produttore del MAC: il motore nuovo aveva solo il nome host, sotto soglia.

## [Non rilasciato] — 2026-11-10 · Findings, una pagina sola

### Corretto
- **Scansioni, storico**: mostrava le ultime 200 righe di ogni tipo, e il controllo automatico ogni 15 minuti (una riga per host) le riempiva tutte: i giri lanciati a mano non si vedevano. Ora mostra solo i giri, una riga per rete. La rotta dello storico ora chiede l'accesso come le altre.

### Corretto
- **RDP: falso «RDP in chiaro»**. La risposta alla trattativa RDP dei Windows moderni ha i flags diversi da zero (0x1f su Server 2019) e la sonda non la riconosceva: un server con TLS e NLA risultava «Standard, in chiaro» (rilievo High) e senza certificato. Visto su 192.168.4.4 confrontando con Nety il 10/11. Ora la 3389 dà TLS, NLA e certificato.

### Aggiunto
- **Scansioni interne, stessa cautela dell'Edge** (Riccardo, 10/11): oltre agli impianti (IoT, OT, PLC, che Discovery e giro già saltavano), restano fuori anche gli host esclusi a mano nella proposta dell'Edge. In `/scans` il riquadro «Fuori dal giro» dice, per le reti scelte, quanti e quali sono prima del lancio.

### Aggiunto
- **Sonde UDP di protocollo** nel giro dei servizi: DNS 53, NTP 123, NetBIOS 137, SQL Browser 1434. Confrontando gli stessi host con Nety (192.168.4.1 e 192.168.4.4, 10/11) loro sull'UDP leggevano nome, dominio, ruolo di controller di dominio, MAC e istanza SQL; noi avevamo solo «aperta» da nmap. Il MAC letto dal NetBIOS riempie quello dell'host solo se è vuoto.
- **Certificato sulla 3389**: la sonda RDP ora ne legge soggetto e scadenza, come sulle altre porte TLS.
- Porta 47001 (WinRM locale) fra quelle di gestione provate.

### Corretto
- **Discovery, avanzamento**: la fase diceva «Nmap quick TCP» anche quando il profilo provava 1000 porte, e sembrava che la scelta non contasse. Ora dice quante porte prova («Nmap TCP, 1.000 porte»). Il motore le usava già: misurato sull'hub il 10/11.

### Modificato
- **Servizi di rete con la logica dei Findings** (Riccardo, 10/11: «probabilmente dovremmo ridisegnarla con la logica dei findings»). Era un elenco piatto, una riga per porta: sull'hub 1.085 righe, la 22 da sola 133, e 13 certificati scaduti, 12 Telnet e 618 servizi non identificati si scoprivano aprendo una riga alla volta. Ora: fascia «Dove guardare» richiudibile con quattro segnali cliccabili (accessi in chiaro, certificati da sistemare, non identificati, non rivisti da 7 giorni) e i servizi per rete; «Raggruppa per: Servizio · Porta · Prodotto · Host · Rete» con le stesse colonne; filtri a pulsanti col conteggio e ricerca anche per CIDR; sotto ogni porta i rilievi che ne nascono, con lo stato di revisione di Findings (stessa chiave, quindi lo stesso stato nelle due pagine). «Stesso apparato» passa da seconda scheda a pulsante in testata. I rilievi di un servizio si calcolano in un posto solo (`rilievi/del-servizio.ts`), usato anche da Findings. Le porte UDP non contano fra i «non identificati»: le sonde leggono solo il TCP.
- **Gravità dei rilievi** (Riccardo, 10/11: «se manca la password il rilievo è critico, non solo high; anche se funziona una password easy o di default»): diventano Critical l'accesso senza password (Redis, MongoDB, Memcached, Elasticsearch, Kubelet, X11, VNC, Jenkins Script Console, share SMB anonima, SSH con password vuote) e quello con credenziali di fabbrica (login di fabbrica, community SNMP `public` e `private` in scrittura).

### Aggiunto
- **Controlli con credenziali già validate** (Riccardo, 10/11: «solo se validate, per evitare brute force su apparati diversi»): da `/scans`, con la casella «Usa le credenziali già validate», il giro usa la credenziale SSH solo sugli host dove la Discovery l'ha già verificata (`host_credentials.validated = 1`, fuori fermo) e solo su OpenSSH: una sessione, un comando di sola lettura (root con password, password vuote, altri UID 0, aggiornamenti di sicurezza, riavvio richiesto). Per SNMP nessun traffico: un apparato gestito con community v1/v2c validata diventa un rilievo. Nessuna credenziale viene provata su un host nuovo; un rifiuto si conta in cronologia e non si riprova. Mai nei giri automatici.

### Aggiunto
- **Controlli TLS attivi**: il giro prova se un servizio accetta TLS 1.0/1.1 e cifrari deboli (RC4, 3DES, DES, NULL), offrendoglieli. Prima si guardava solo la versione negoziata con un client moderno, e un server che accettava anche il vecchio passava pulito: nel confronto con Nety sulla rete 192.168.99 (10/11) loro avevano 14 rilievi TLS, noi 0. Nessun handshake viene completato.
- **SSH**: i MAC `umac-64` contano fra gli algoritmi deboli (11 host in più nello stesso confronto).

- **Findings**. «Elenco» e «Vulnerabilità» erano due elenchi diversi delle stesse CVE, ognuno coi suoi filtri. Ora la pagina è una: gli stessi rilievi si leggono per rilievo, per cosa aggiornare, per host e per rete, con gli stessi filtri, e in testata una fascia richiudibile dice dove guardare (da rivedere, sfruttate attivamente, aggiornamenti che pesano, host più esposto, rilievi per rete). La tabella di prima resta dietro «Tabella completa» finché non sono portati EPSS, sistema operativo e ordinamenti.

## [Non rilasciato] — 2026-11-10 · Findings a gruppi

### Modificato
- **Scansioni, pagina allineata al lanciatore di Nety** (Riccardo, 10/11: «senza interazioni diverse che portano informazioni sbagliate»): ordine tipo → rete → profilo → parametri; «Targets e parametri» sempre visibile e in sola lettura fuori da «Su misura», così si legge cosa farà il profilo; fasi e «Prove invasive» dentro il riquadro, prima del pulsante; targets ed esclusioni valgono con ogni profilo. Tolto il riquadro delle tecniche da auditor, che mostrava caselle spente senza effetto.
- **Rilievi nel profilo dell'oggetto**: i rilievi dei giri (certificati, servizi esposti, login di fabbrica) compaiono nella tab «Rilievi» della scheda e nel cassetto di Subnet e Discovery, non più solo in Findings.

### Corretto
- **Scansioni, «Solo controlli»**: mostrava il profilo (1000 porte) ma lo ignorava, e in pochi secondi restituiva il controllo senza dire cosa aveva fatto (Riccardo, 10/11: «ho l'impressione che non faccia praticamente nulla»). Come in Nety, il profilo ora compare solo per la Discovery; «Solo controlli» ha un riquadro che dice che non cerca porte nuove, con timeout e concorrenza. La riga in cronologia si scrive a giro finito con servizi risondati, host, risposte e durata (prima restava «avviato» per sempre).

- **Findings › Elenco, «Raggruppa per: Cosa aggiornare»**. Con 2.705 rilievi da rivedere e nessuno rivisto, una riga per CVE non si smaltiva: ora le CVE si raccolgono per software da aggiornare, con quelle sfruttate attivamente in cima, e un gruppo si prende in carico in un colpo. Lo stato resta per CVE.

## [Non rilasciato] — 2026-11-10 · Revisione d'uso dell'hub: correzioni piccole

- **Accesso**. Aperta dall'indirizzo IP, la pagina non offre più l'account Domarc (il cookie di DA-Auth lì non arriva e si tornava al login senza motivo) e lo dice; i rifiuti lasciano una riga nel registro.
- **Anomalie**. Quelle aperte da più di 30 giorni si chiudono da sole: un pallino rosso fisso da giugno non avvisava più di niente.
- **Menu, Subnet, Zabbix, Cosa esce**. «Software» una volta sola; reti pubbliche marcate fra quelle da confermare; «Mostra tutti» i problemi di Zabbix; l'esito dell'ultima scansione non sembra più il totale dell'inventario.

## [Non rilasciato] — 2026-11-10 · Evidenze AD Health

- **Deleghe AD Health**. Evidenze di Enroll e modifica dei template, candidati ESC4 e concessioni estese LAPS sui computer. Le ACE osservate restano diagnostiche finché non si può confermare l'accesso effettivo.
- **LAPS**. La raccolta usa metadati di scadenza e tratta la mancata visibilità come esito ignoto.
- **Appartenenze e account**. Dieci regole nuove dal confronto con ad-doctor: privilegio nascosto nel gruppo primario, disabilitati e computer nei gruppi privilegiati, Schema ed Enterprise Admins popolati, account col solo DES, password in attributi leggibili (solo la presenza, mai il valore), gMSA leggibili da gruppi ampi. Membri non identificati e computer pre-creati restano rilievi da verificare, fuori dal punteggio.
- **Health AD rifatta** (Riccardo, 10/11: «ricostruire la dashboard per ospitare tutto in modo leggibile»). Barra di stato, quattro numeri e quattro sezioni: Rilievi (aree a sinistra che filtrano la tabella; «confermato» e «da verificare» distinti col segno), Privilegi (matrice), Permessi (tipo di rischio → chi può fare cosa), Copertura (cosa è stato letto davvero dal dominio, con le ricerche LDAP fallite). Prima era una colonna sola e la copertura non si vedeva.
- **DNS, infrastruttura ed Entra**. Dodici regole nuove dal confronto con ad-doctor (blocchi D, F, G): zone DNS con aggiornamenti non sicuri o scrivibili da gruppi ampi, operazioni LDAP anonime e AdminSDHolder ridotto in dSHeuristics, SYSVOL ancora su FRS, domain controller fuori dalla loro OU, politica di replica delle password dei RODC, dMSA che succede a un account privilegiato, chiave di Seamless SSO vecchia, account di sincronizzazione Entra privilegiati, privilegiati sincronizzati con Entra. I record jolly restano un indizio fuori dal punteggio. Tutto in sola lettura; una raccolta fallita dà «non letto», mai «a posto».
- **AD CS**. I template sono correlati alle CA della foresta. ESC1 e ESC2 senza verifica dei diritti di enrollment restano candidati diagnostici, fuori dal punteggio.

## [Non rilasciato] — 2026-11-10 · Segmentazione: tecnica di raggiungibilità (diretta / ICMP)

Riccardo (10/11): «la prendo io» — le tecniche di raggiungibilità passano a me (la UI/orchestrazione), l'evasione resta a Cursor.

### Aggiunto
- **Matrice di segmentazione, scelta della tecnica**: «Connessione TCP diretta» (prova il servizio noto ip:porta, default) o **«Ping ICMP»** (misura solo se l'host risponde). Il parametro `protocollo` scende dalla UI fino alla sonda (`lancia-giro` → `giro` → `sensore-trunk` → `/raggiungibilita`).
- Le altre tecniche (IPv6, SYN frammentato, porta sorgente, next-hop, L2) restano **disabilitate** in UI: il giro è IPv4 e la sonda non le fa ancora.

### Nota
- L'esecuzione di `icmp_echo` vive nell'**agente della sonda** (Scanner-Edge, repo DA-Vul-can): cambio su ramo `claude/sonda-icmp-raggiungibilita`, **non ancora sulle sonde**. Finché l'edge non è aggiornato, `icmp_echo` torna un errore chiaro dalla sonda vecchia.

## [Non rilasciato] — 2026-11-10 · Scansioni: UI delle opzioni per modalità

Riccardo (10/11): «fai tutta la pagina». Ora `/scans` manda i knob che il motore (Cursor, v0.9.1079) accetta, con il layout preso dalle schermate di Nety.

### Aggiunto
- **Discovery «Su misura» → pannello «Targets e parametri»**: `targets`/`exclusions` (IPv4/CIDR, font mono), `auto_targets` (acceso di serie; spento vuole almeno un target), porte TCP (Top 100/1000/Tutte/su misura) e UDP, modo di scansione (auto/SYN/connect), rate, timeout, concorrenza, tentativi. I numeri partono come `number`; i campi vuoti si omettono (restano i default del profilo). «Tutte le porte» chiede conferma.
- **Segmentazione → pannelli «Da» (rete sorgente) e «Reti da raggiungere»** (checkbox coi conteggi `servizi · host noti` da `GET /api/scans/reti-bersaglio`; vuoto = tutte le altre). Le tecniche da auditor (ICMP, IPv6, SYN frammentato, porta sorgente, gateway, L2 con avviso) sono mostrate **disabilitate** con «Non ancora disponibile sulla sonda» e non vengono inviate.
- **Sonda L2 → campo «Durata (secondi)»** (1–600; vuoto = lettura immediata).

## [Non rilasciato] — 2026-11-10 · Scansioni: opzioni per modalità

Riccardo (10/11): ogni tipo di giro ha i suoi knob; la UI li manderà quando l'API li accetta.

### Aggiunto
- **Discovery**: `targets`, `exclusions`, `auto_targets`, `tcp_ports`, `udp_ports`, `scan_mode`, `rate_pps`, `retries` (oltre a timeout/concorrenza). `syn` senza root non parte. `all` vuole conferma. Assenti = default del profilo.
- **Segmentazione**: `source_network_id`, `reti_bersaglio`. Tecniche da auditor (ICMP, IPv6, SYN frammentato, porta sorgente, next-hop, L2) → errore chiaro finché la sonda non le sa. `GET /api/scans/reti-bersaglio` dà i conteggi servizi/host per rete.
- **Sonda L2**: `durata_s` (1–600): ascolto in sottofondo poi sync; assente = sync immediato.

## [Non rilasciato] — 2026-11-10 · Fix: la scansione avanzata non fa più stampare le stampanti

Riccardo (10/11): la scansione avanzata faceva stampare la stampante 192.168.99.84 (fogli con caratteri strani).

### Corretto
- **Nmap `-sV` non sonda più le porte di stampa raw** (9100/9101/9102 jetdirect, 515 LPD): i probe di versione su jetdirect venivano stampati. La 9100 è tolta da `ALWAYS_USEFUL_TCP_PORTS`, le porte di stampa (`PORTE_STAMPA_RAW`) sono filtrate dal `-p` e aggiunte a `--exclude-ports` in tutti i comandi nmap (scan mirato post-naabu e scan completo) e nel profilo. Le sonde già le saltavano; il buco era in nmap. Prova di regressione in `scanner/__tests__/porte-stampa-no-sv.test.ts`.

## [Non rilasciato] — 2026-11-10 · Scansioni: timeout e concorrenza per-giro

Riccardo (10/11): il profilo «Su misura» deve poter scegliere timeout e worker; oggi restano i default del motore.

### Aggiunto
- **POST `/api/scans/lancia`**: campi opzionali `timeout_ms` (500–60000) e `concorrenza` (1–256). Fuori range → errore, il giro non parte. Assenti → default (giri automatici e schedulatore invariati).
- Il lanciatore li passa alle sonde (`avviaGiro`) e alla discovery (`network_discovery`: ping, batch nmap, `--host-timeout`); dopo nmap le sonde ricevono gli stessi valori.

## [Non rilasciato] — 2026-11-10 · Scansioni interne: avanzamento in pagina e levetta invasiva (modello Nety)

Riccardo (10/11): la pagina scansioni deve mostrare l'avanzamento, come Nety.

### Aggiunto
- **Avanzamento dal vivo** in «Scansioni interne»: avviando un giro si apre il pannello `ScanProgress` (fase corrente, % reale `esaminati/totale`, host trovati, log, stop) e in pagina compare il riquadro **«Giri in corso»** con fase, percentuale e «Apri».
- La levetta **«Prove invasive»** è in un box evidenziato con il segno «▲ invasiva».

## [Non rilasciato] — 2026-11-10 · Discovery, VNC e NFS

- **Discovery**. Le sonde successive a una scansione riuscita si accodano quando il tenant è occupato, con rete e opzioni originali.
- **VNC e NFS**. Una risposta completa può chiudere un rilievo precedente. Una risposta incompleta conserva l’ultimo riscontro.

## [Non rilasciato] — 2026-11-10 · Findings e perimetro dei giri

- **Giri**. Le sonde rispettano le reti selezionate, escludono gli impianti riconosciuti e condividono il tetto dei tentativi di fabbrica per IP. I controlli usano le porte note del protocollo corretto.
- **Evidenze**. Ristretti i riscontri HTTP, AXFR, NFS e SMTP, rimossi i riscontri storici insufficienti per LDAP signing e Smart Install. I dinieghi espliciti aggiornano i rilievi Redis, LDAP anonimo e alcuni percorsi HTTP. La scadenza TLS è valutata alla lettura.
- **Findings**. I contatori restano coerenti tra le schede, una CVE condivisa compare in entrambi i motori e una sola volta in Tutti. Fonti parziali o indisponibili sono indicate.

## [Non rilasciato] — 2026-11-10 · Findings: slug del controllo e severità a tacche (spunto da Nety)

Riccardo (10/11): riprendere la grafica dei Findings di Nety.

### Cambiato
- **Scheda Elenco di Findings**: accanto al titolo del rilievo compare il **chip dello slug** del controllo (es. `smb-signing`, `redis-no-auth`, `snmp-public`), ricavato dall'id del rilievo; il filtro gravità usa le **pastiglie a tacche** (`BadgeGravita`) coi conteggi, evidenziate quando attive.
- La barra di avanzamento della revisione (vista in Nety) resta fuori: il triage oggi copre solo le CVE, non trunk/giri — da fare quando il triage sarà esteso.

## [Non rilasciato] — 2026-11-10 · Lanciatore: CHECK scan_history

Riccardo (10/11): una scansione da `/scans` falliva con CHECK constraint su `scan_type`.

### Corretto
- **`scan_history`**: il CHECK accetta `sonda_l2`, `segmentazione` e `controlli` (migrazione v6, come per `scan_enrich`). Senza, l'INSERT dello storico esplodeva dopo che il giro era già partito.

## [Non rilasciato] — 2026-11-10 · Findings: tab per motore (Tutti · IPAM/Nety · Edge · Wazuh)

Riccardo (10/11): i tab separati per motore, con Edge e Wazuh distinti.

### Cambiato
- **Fonte dei rilievi spezzata per motore**: la fonte «cve» diventa «edge» e «wazuh» (dalla sorgente del rilievo; Edge vince se una CVE è vista da entrambi, Wazuh resta citato nella prova). `lib/rilievi/tipi.ts`, `unione.ts`.
- **Scheda Elenco di Findings**: la barra di tab ora è per **motore** — Tutti · IPAM / Nety (trunk + giri) · Edge (VA) · Wazuh — coi conteggi; la gravità resta sotto. Tessera «Fonti» aggiornata (Edge · Wazuh · trunk · giri).

## [Non rilasciato] — 2026-11-10 · Findings: la fonte diventa tab, via il doppione

Riccardo (10/11): nella scheda Elenco la separazione per fonte era in pastiglie piccole in mezzo alla gravità; «non ci sono i tab».

### Cambiato
- **Scheda Elenco di Findings**: il filtro per fonte (Tutti · CVE · Trunk · Giri) è ora una barra di tab segmentata su una riga sua, con i conteggi; la gravità resta sotto. Trunk e Giri sono i rilievi interni IPAM/Nety, CVE sono Edge+Wazuh.
- Tolto il doppione di «tab per motore» che avevo messo per errore nella scheda Vulnerabilità (la separazione vera vive nell'Elenco).

## [Non rilasciato] — 2026-11-10 · Controlli dei giri (ondata 3)

Riccardo (10/11): i check Nety ancora aperti, stessa impostazione (senza credenziali; invasivi solo con la levetta su `/scans`).

### Aggiunto
- **Da archivio**: RDP Standard (senza TLS), RPC 135, r-services 512/513/514, IPP 631, pannelli stampante (CUPS/JetDirect/Xerox/Kyocera/Brother).
- **Da sonda**: SSH che offre password, LDAP senza firma, NFS export `*`, DNS AXFR, TFTP, NTP monlist, rsync, Cisco Smart Install, SMTP VRFY, VNC tipo 2, AD CS `/certsrv/`. TLS: cifrario RC4/3DES/NULL e chiave RSA 512/1024/1536 (non EC 256).
- **Dietro la levetta**: SNMP write (`private` SET di sysName), Jenkins Script Console, IPMI RAKP dopo cipher-zero.

## [Non rilasciato] — 2026-11-10 · Findings: tab per motore (Tutti / IPAM-Nety / Edge / Wazuh)

Riccardo (10/11): una pagina Findings con la vista comune più un tab per motore, per separare nativamente le visualizzazioni.

### Aggiunto
- **Tab per motore** in testa a Findings: «Tutti» (vista comune), «IPAM / Nety» (fonti interne: sonde, trunk, controlli), «Edge (VA)» (Greenbone/Nuclei), «Wazuh». Si appoggiano al filtro fonte; il tab IPAM/Nety si popola quando quei rilievi confluiscono in Findings. Sottotitolo aggiornato ai tre motori.

## [Non rilasciato] — 2026-11-10 · Menu: analisi tutta sotto Sicurezza, divisa per motore

Riccardo (10/11): separare nel menu l'analisi del motore Edge da quella interna (IPAM/Nety/trunk), con la gestione scansioni dentro ogni motore, così senza Edge resta comunque un motore.

### Cambiato
- **Gruppo Sicurezza** diviso per motore con sotto-intestazioni: Findings; «Analisi interna (IPAM / Nety)» (Servizi di rete, Matrice di segmentazione, Reti dal trunk, Scansioni interne); «Vulnerability Assessment (Edge)» (Scansioni VA); «Endpoint (Wazuh)» (Alert sicurezza); «Dominio» (Sicurezza del dominio).
- **Da Network** escono «Servizi di rete» e «Scansioni» (ora in Sicurezza, come analisi).

## [Non rilasciato] — 2026-11-10 · Controlli: cipher-zero, LOGIN7, MS17, HTTP extra

Riccardo (10/11): i quattro ritocchi lasciati dopo l'ondata 2.

### Cambiato
- **IPMI**: dopo il ping RMCP, Open Session con cipher suite 0; se lo status è 0 compare il rilievo High.
- **MSSQL**: LOGIN7 `sa` con offset TDS corretti; LOGINACK nel flusso token, non un byte a caso.
- **MS17-010**: PeekNamedPipe come TRANSACTION 0x25 su `\\PIPE\\` FID 0 (il check pubblico).
- **`.git`/`.env`/actuator**: anche sulle porte già viste come HTTP fuori da 80/443/8080.

## [Non rilasciato] — 2026-11-10 · Controlli dei giri (ondata 2)

Riccardo (10/11): seconda ondata in Findings; SMB anonimo sempre come Redis; EternalBlue, IPMI e login DB solo con la levetta già presente su `/scans`.

### Aggiunto
- **Da archivio**: SSH con KEX/cifrari/MAC deboli, Telnet 23, WinRM 5985/5986, WSUS in HTTP (8530).
- **SMB** (probe a parte, `smb2.ts` resta solo CHALLENGE): SMBv1, sessione anonima, Guest, share senza credenziali. Sempre, come Redis.
- **API e cache aperti**: Memcached, ZooKeeper, Elasticsearch, Docker, etcd, CouchDB, Kubelet, X11, `.git`/`.env`/Spring Actuator.
- **Dietro la levetta**: EternalBlue (MS17-010), IPMI (RMCP ping), MySQL/MSSQL/Postgres di fabbrica. Tetto login 3 → 6 per host. Testo della casella: login di fabbrica, EternalBlue e IPMI.

## [Non rilasciato] — 2026-11-10 · Controlli dei giri (ondata 1)

Riccardo (10/11): integrare i check di Nety in Findings, prima ondata da archivio e prove senza login; login di fabbrica solo con levetta a mano.

### Aggiunto
- **Findings dai giri**: oltre al TLS, SMB senza firma, RDP senza NLA, SSH vecchio, LDAP anonimo, Redis e Mongo aperti, NFS, SNMP community `public`, VNC senza password, pannelli web esposti.
- **Levetta su `/scans`**: «Prova anche i login di fabbrica» (FTP anonymous, admin/admin). Spenta di serie, mai nei giri automatici, al massimo 3 tentativi per host.

## [Non rilasciato] — 2026-11-10 · Prima lettura host (OS dalle sonde)

Riccardo (10/11): i dati ci sono già in Subnet e Discovery; manca la prima riga, come in Nety Hosts/Assets.

### Aggiunto
- **OS dalle prove**: se `os_info` è vuoto si riempie da NTLM, sysDescr SNMP o banner SSH, senza nmap -O e senza toccare l'anagrafica già piena. Solo a fine giro (e sul cassetto di un host), non sul GET di Discovery.
- **Cassetto sulla riga** in Discovery e Subnet: OS, dominio, TTL, servizi, chiavi, altri IP; «Scheda completa» resta `/objects`. Se l'anagrafica ha già un OS, il cassetto mostra quello, non la stima NTLM.

## [Non rilasciato] — 2026-11-10 · Vista Vulnerabilità di nuovo in pagina

Riccardo (10/11): la vista per CVE e per host deve restare, con exploit e filtri.

### Cambiato
- **Findings**: due schede. «Elenco» è l'unione (CVE, trunk, giri). «Vulnerabilità» è la pagina di prima, per CVE o per host.

## [Non rilasciato] — 2026-11-10 · Findings e lanciatore dei giri

Riccardo (10/11): in Nety Findings è collegato alle scansioni con tipi e profili.

### Aggiunto
- **Findings** (`/vulnerabilities`): un elenco solo di CVE, allarmi del trunk e rilievi dei giri (TLS scaduto, proto vecchio, autofirmato). Riga che si apre su prova e rimedio; filtri per fonte e gravità. Voce di menu sempre visibile, anche senza Edge.
- **Lanciatore** (`/scans`): quattro tipi (Discovery, Segmentazione, Sonda L2, Solo controlli) e cinque profili (Rapido, Standard, Completo, Lento, Su misura). Completo chiede conferma e non parte dai giri automatici. I motori restano quelli già fatti.

### Cambiato
- Menu Sicurezza: «Vulnerabilità» diventa «Findings». Scansioni VA resta al suo posto.

## [Non rilasciato] — 2026-11-10 · «Reti da confermare» sotto le subnet definite

Riccardo (10/11): l'elenco delle reti viste da confermare va sotto le subnet già definite, non sopra.

### Cambiato
- **Subnet**: il pannello «Reti viste, da confermare» (viste dal trunk) è spostato in fondo alla pagina, dopo l'elenco delle subnet definite.

## [Non rilasciato] — 2026-11-10 · NTLM su RDP e Negotiate, levette in Opzioni

Riccardo (10/11): «fai le altre attività» — RDP, HTTP che offre solo Negotiate, interruttori in Opzioni.

### Aggiunto
- **NTLM da RDP** (3389): Connection Request X.224, TLS, CredSSP TSRequest con Type 1; si legge la CHALLENGE e si chiude. Nessun Type 3.
- **HTTP solo Negotiate**: se `WWW-Authenticate` non dice NTLM, la sonda manda SPNEGO intorno al Type 1 e legge la CHALLENGE dal blob Negotiate.
- **Levette in Opzioni** «Sonde dei servizi di rete» e «Matrice di segmentazione»: accese di serie, spegnibili per cliente. Da Schedulazioni si usa la stessa riga.

## [Non rilasciato] — 2026-11-09 · Copia IP anche in Software e Host monitorati

### Cambiato
- **Software** e **Host monitorati**: l'IP dell'host ha il bottone copia, come in Servizi di rete, ARP e scheda asset.

## [Non rilasciato] — 2026-11-10 · Nome Windows dalla CHALLENGE NTLM (senza password)

Riccardo (10/11): «si andiamo con ntlm» — prova in più per lo stesso apparato, prima di qualsiasi autenticazione.

### Aggiunto
- **Sonda NTLM** sulla 445 (SMB2 NEGOTIATE anonimo) e su HTTP con `WWW-Authenticate: NTLM`: si legge nome computer, dominio e versione OS dalla CHALLENGE. Nessun Type 3, nessuna password. RDP resta fuori (stretta di mano pesante).
- Due IP con lo stesso nome Windows (`ntlm_computer`) diventano una proposta «stesso apparato», come SSH e TLS. WORKGROUP e localhost non contano. Niente fusioni automatiche.

## [Non rilasciato] — 2026-11-09 · Copia IP nell'intestazione della scheda asset

### Cambiato
- **Scheda asset (`/objects/[id]`)**: l'IP nell'intestazione ha il bottone copia — il posto più aperto per prendere al volo l'indirizzo di un apparato.

## [Non rilasciato] — 2026-11-09 · Copia IP e tempo relativo nella tabella ARP

### Cambiato
- **Tabella ARP**: gli IP (attuale e precedente) hanno il bottone copia; «ultima vista» mostra il tempo relativo con la data esatta nel suggerimento. Stessi mattoni di Servizi di rete.

## [Non rilasciato] — 2026-11-09 · Gravità a tacche anche nella scheda host

Riccardo (09/11), rappresentazione: la gravità a tacche uguale in tutta l'app.

### Cambiato
- **Scheda host, card Vulnerabilità**: i badge gravità (rollup, gruppo per prodotto, CVE, finding) ora usano `BadgeGravita` (tacche + colore + parola), al posto dei badge Tailwind. Analytics (anomalie) e Salute AD restano con la loro scala.

## [Non rilasciato] — 2026-11-09 · Riepilogo triage e rilievi per rete in dashboard

Riccardo (09/11): «i rilievi per rete stanno bene anche nella dashboard».

### Aggiunto
- **Riepilogo triage** in testata di Vulnerabilità: «N di M rilievi chiusi» con una barra divisa per stato (Da rivedere · In corso · Rivisto · Ignorato), dai conteggi di `/api/triage`.
- **Card «Rilievi per rete» nella dashboard**: le stesse barre impilate della pagina Vulnerabilità (prime 6 reti), ognuna apre la pagina Vulnerabilità. Usa `getRilieviPerRete` e il mattone `BarraGravita`.

## [Non rilasciato] — 2026-11-09 · Copia-valore e tempo relativo (piccoli mattoni da Nety)

Riccardo (09/11), rappresentazione dei dati: i tocchi d'uso quotidiano di uno strumento di rete.

### Aggiunto
- **`TempoRelativo`** (`console.tsx`, funzione pura): «1 ora fa», «3 giorni fa», con data e ora esatte nel `title`; oltre una settimana mostra la data. Usato per «ultima vista» in Servizi di rete.
- **`BottoneCopia`** (`components/shared/copia.tsx`): icona che copia un IP/MAC/impronta negli appunti con la spunta di conferma. Accanto agli IP in Servizi di rete (riga e dettaglio): un IP si incolla al volo in un terminale.

## [Non rilasciato] — 2026-11-09 · Rilievi per rete in testata di Vulnerabilità (dall'Overview di Nety)

Riccardo (09/11), rappresentazione dei dati: a colpo d'occhio, dove si concentrano i rilievi.

### Aggiunto
- **Pannello «Rilievi per rete»** in cima alla pagina Vulnerabilità: una barra impilata per rete (Critica/Alta/Media/Bassa, coi numeri), col totale e la legenda. Usa il mattone `BarraGravita`. Stessa deduplica della vista per host (una CVE/NVT per host, Edge + Wazuh).
- **`getRilieviPerRete`** (`db-tenant.ts`) e rotta `/api/vulnerabilities/per-rete` (`requireAuth`).

## [Non rilasciato] — 2026-11-09 · Triage dei rilievi per riga (dall'engagement di Nety)

Riccardo (09/11), rappresentazione dei dati: durante la revisione ogni rilievo ha uno stato deciso a mano e una nota.

### Aggiunto
- **Triage nella lista Vulnerabilità** (vista Per vulnerabilità): colonna «Stato» con badge (Da rivedere · In corso · Rivisto · Ignorato, segno + colore di `STILE_STATO`, leggibile per un daltonico) e, aprendo la riga, i quattro stati da scegliere e una nota «cosa ho provato, cosa ho trovato». Stato e nota per chiave di rilievo (`CVE-…` o `nvt:…`), stabili fra una scansione e l'altra.
- **Mattoni `BadgeTriage` e `EditorTriage`** (`components/shared/triage-riga.tsx`), tabella `triage_rilievi` per tenant (`DDL_TRIAGE_RILIEVI`), logica in `lib/triage/db.ts`, rotta `/api/triage` (lettura con `requireAuth`, scrittura con `requireAdmin`). `da_fare` con nota vuota cancella la riga, così i conteggi restano veri.

## [Non rilasciato] — 2026-11-09 · Identità senza credenziali e matrice di segmentazione

Riccardo (09/11): due IP con la stessa impronta SSH o TLS sono lo stesso apparato, da confermare; la matrice misura quali reti raggiungono quali, da dentro ogni VLAN.

### Aggiunto
- **Scheda «Stesso apparato»** in Servizi di rete: le sonde leggono l'impronta SHA-256 della host key SSH (stretta di mano fino a KEX_ECDH_REPLY) e quella del certificato TLS; due IP con la stessa impronta forte (SSH, TLS, SNMP engineID) diventano una proposta. Conferma li collega allo stesso apparato fisico; rifiuto no. Niente fusioni automatiche. Un tenant non vede l'altro.
- **Pagina «Matrice di segmentazione»** (Sicurezza): da ogni VLAN con tag e gateway la sonda prova i servizi già noti delle altre reti (max 40 per cella, prima i servizi di gestione). Tessere, matrice rete × rete «raggiunti / totale · chiusi · filtrati», clic sulla cella → elenco, vista servizio × rete sorgente. Giro settimanale acceso di serie (lunedì 03:23), spegnibile con `segmentazione.automatico = 0`.
- La sonda trunk (DA-Vul-can) ha `/raggiungibilita`: stesso schema del ping per VLAN (sotto-interfaccia col tag, IP libero verificato via ARP, rotta verso il gateway, poi tutto tolto), un lavoro alla volta.

## [Non rilasciato] — 2026-11-09 · Gravità a tacche nella lista Vulnerabilità (dall'idea di Nety)

Riccardo (09/11): «lavoriamo sulla rappresentazione dei dati», riprendendo l'interfaccia di Nety (idee, non codice: Nety è GPL-3.0).

### Cambiato
- **Badge di gravità `BadgeGravita`** (`console.tsx`): tacche 1–4 + colore a luminanza crescente + parola («Critica… Bassa»), al posto dei badge rosso/arancio/giallo/blu di Tailwind. La gravità si legge per forma e luminanza, non per tinta (Riccardo è daltonico). Usato nella lista Vulnerabilità (testata, colonna, conteggi, dettaglio host) e in CVE potenziali.
- **`LegendaGravita` e `BarraGravita`** (barra impilata «rilievi per rete», dall'Overview di Nety): mattoni pronti in `console.tsx`. La scala (tacche + colori-dato) sta in `severity-style.ts` (`GRAVITA_SCALA`).
- Tolti i colori Tailwind «di significato» (`bg-red-600`…) dalla lista Vulnerabilità e da CVE potenziali: ora solo colori-dato con legenda, come chiede STILE-UI.

## [Non rilasciato] — 2026-11-09 · Giro leggero sulle 1000 porte più usate, anche fuori standard

Riccardo (09/11): «le porte da verificare possono essere molto più ampie dello standard per rilevare anche apparati che lavorano su porte fuori standard». Nety di serie prova le 1000 TCP più frequenti.

### Cambiato
- Il giro leggero prova le **1000 porte TCP più frequenti** della classifica di nmap (`nmap-services`, già sull'appliance) più 26 porte di gestione fuori classifica (x443, MikroTik 8291/8728/8729, SSH su 2222, BMC 16992/17988…); senza il file ripiega sulle 47 comuni. Misura dal Mac: 1015 porte in 0,2–0,5 s per host, stesse porte che trova Nety su 192.168.99.1 e .2 (anche 3001, 4443, 8008).
- **Host già provati** segnati in `servizi_rete_prove`: il giro automatico non li riprova per 7 giorni, e prende al massimo 300 host per passata.

## [Non rilasciato] — 2026-11-09 · Servizi di rete in automatico: porte comuni e sonde senza pulsanti

Riccardo (09/11): host confermati dal trunk senza porte, «Sì, alla conferma»; poi «vorrei se possibile però il massimo automatismo».

### Aggiunto
- **Giro leggero di porte comuni** (47 porte TCP: accesso remoto, web e pannelli, posta, file, database, directory), solo connessione e chiusura, senza nmap; le porte trovate entrano in `servizi_rete` (metodo «aperta») e in `hosts.open_ports`, poi le sonde le leggono.
- **Alla conferma di una rete dal trunk** il giro parte da solo sugli host della rete.
- **Giro automatico per ogni cliente** (`servizi-rete/job.ts`, da `server.ts`): 3 minuti dopo l'avvio e ogni 6 ore, porte comuni sugli host visti negli ultimi 7 giorni senza porte note, poi sonde su tutte le porte, le più vecchie per prime. Si spegne per un cliente con `servizi_rete.automatico = 0` nelle impostazioni del tenant. Il freno su campo e stampa vale sempre.

### Corretto
- Lo stato del giro sta su `globalThis`: la pagina vede anche un giro partito dal programmatore o da una scansione (istanze diverse del modulo).

## [Non rilasciato] — 2026-11-09 · Reti viste da confermare, sonde dopo ogni scansione

Riccardo (09/11): «appena partito mi aspetto che molte cose si popolino senza scansioni»; alla domanda se creare da sole le reti viste dal trunk: «proposte da confermare».

### Aggiunto
- **«Reti viste, da confermare»** in cima a Subnet: le reti sentite dal sensore trunk che non si sovrappongono a nessuna rete di DA-IPAM, con VLAN, gateway, indirizzi visti e ultimo giorno attivo. «Porta … in DA-IPAM» è la stessa conferma della pagina «Reti dal trunk» (rete, giro ARP sulla VLAN, host). Senza sensore letto il riquadro non c'è; un suo guasto non toglie l'elenco delle subnet.
- **Sonde dei servizi a fine scansione**: ogni giro di discovery riuscito avvia le sonde sulle porte che ha trovato, senza pulsanti. Un giro già in corso fa saltare l'avvio; le porte restano da sondare per il prossimo.

### Sicurezza
- **Freno delle sonde**: non si toccano le porte di campo e di stampa (sulla 9100 il `GET /` verrebbe stampato) né gli host con produttore di campo; stesso elenco della ricognizione degli sconosciuti (`PORTE_DA_NON_TOCCARE`, ora esportato).

## [Non rilasciato] — 2026-11-09 · Servizi di rete: cosa risponde su ogni porta, senza credenziali

Riccardo (09/11), dopo aver provato Nety: «i dati acquisiti in questa pagina sono eccellenti, nulla che noi siamo riusciti a fare». DA-IPAM salvava il nome della porta secondo nmap e quasi mai la risposta vera.

### Aggiunto
- **Pagina «Servizi di rete»** (Network → Servizi di rete): una riga per porta aperta, filtri per rete, porta, tipo e testo; la riga si apre su banner, risposta HTTP (stato, titolo, server, intestazioni), certificato TLS (intestatario, emittente, nomi, scadenza, autofirmato) e algoritmi SSH. Accanto, *come* lo si sa (TLS + HTTP, HTTP, SSH, banner, tace, solo nmap) con segno e legenda.
- **Sonde senza credenziali** in Node (`lib/servizi-rete/sonde.ts`, scritte da zero: Nety è GPL-3.0): banner spontaneo, GET `/` in chiaro, stretta di mano TLS col GET dentro, scambio SSH fino agli algoritmi. Su 7 porte della LAN di casa: 1,6 s, stessi dati di Nety. Un 400 in chiaro o un rimando a `https://` fanno provare anche TLS (nginx e Proxmox sulle porte TLS).
- **Tabella `servizi_rete`** (tenant, aggiunta pura): si riempie dalle porte già in `hosts.open_ports` e le sonde la aggiornano porta per porta, così un giro interrotto lascia quanto ha visto. Il giro parte dal pulsante della pagina (admin), 32 porte in parallelo, uno per tenant alla volta.

## [Non rilasciato] — 2026-11-09 · Porte xN443 dei pannelli di gestione nella ricognizione

Riccardo (09/11, dati del 72729): un Fortinet risponde sulla 4443, da validare a fondo; «le porte x443 dovremmo aggiungerle per vedere se rispondono». Il giro approfondito aveva 443/8443/9443/10443 ma non la 4443.

### Aggiunto
- **4443 (Fortinet), 6443 e 7443** nel profilo approfondito e in `PORTE_TLS` (`scanner/profili/profili.ts`): la ricognizione delicata le prova, `ssl-cert` ne legge il certificato, e un device che risponde lì finisce «da chiarire». Non sono fra le porte «da non toccare», quindi arrivano anche alla ricognizione degli unknown.
- Di conseguenza il `default-login` dell'Edge (che gira su ogni profilo con la coppia nota del prodotto) raggiunge i pannelli Fortinet, Zyxel e HP su quelle porte, senza alcuna credenziale scritta nel repo.

## [Non rilasciato] — 2026-11-09 · Periferiche col loro tipo, marche dei firewall, stato degli UPS

Riccardo (09/11): stampanti e UPS finivano fra gli switch e il giro ne leggeva porte e MAC; un FortiGate o un Palo Alto diventava «other»; DA-IPAM riconosceva un UPS ma non ne leggeva lo stato.

### Aggiunto
- **Tipi d'apparato `stampante`, `ups`, `voip`, `telecamera`, `iot`** (scelta di Riccardo: un tipo per ciascuno). Prima ripiegavano su `switch`. Le righe già create si correggono da sole all'apertura del tenant (segno `device_type_v22`, elenco per nome nel log prima di scrivere); uno switch vero senza profilo non si muove.
- **Marche di firewall Fortinet, Palo Alto, Check Point, WatchGuard, SonicWall**, con il loro profilo prodotto (`fortinet_firewall`, …): l'apparato è sempre `firewall` con la sua marca, come Stormshield. Si riconoscono da OUI, produttore SNMP e stringhe dell'host; la lettura ARP usa SNMP come per Stormshield. Lettura SNMP dedicata di modello e seriale: più avanti.
- **Vista «UPS» nella scheda dell'apparato**: rete elettrica, batteria, autonomia stimata, carico, ultimo test e allarmi, letti via SNMP dalla UPS-MIB (RFC 1628) e dalla PowerNet di APC (dove rispondono tutte e due vince APC). Soglie d'attenzione: batteria ≤ 30%, autonomia < 10 minuti, carico ≥ 80%.
- **L'apparato nasce dalla classificazione**: classificando a mano un oggetto che non è ancora apparato come switch, router, firewall, access point, stampante o UPS, DA-IPAM crea da solo il lato tecnico, se sull'host c'è già una credenziale SNMP provata con successo. Le scelte sono quelle di «Rendi apparato»; senza credenziale provata non succede niente e l'oggetto resta da rendere apparato a mano. Nella modifica in blocco il messaggio dice quanti apparati sono nati.

### Corretto
- **OID UPS sbagliati** nel profilo SNMP: l'autonomia RFC 1628 si leggeva dalla tensione della batteria (`.2.5`) e la carica dalla corrente (`.2.6`); quella APC dall'indicatore di sostituzione. Ora `.2.3`, `.2.4` e `upsAdvBatteryRunTimeRemaining`.

### Cambiato
- **La tabella `network_devices` si ricostruisce una volta** su ogni tenant perché il CHECK accetti i valori nuovi (SQLite non altera un CHECK). Parte dalla definizione attuale, così ogni colonna resta; porte, MAC e binding tengono i loro apparati; se qualcosa non torna la tabella resta com'era e si riprova al prossimo avvio.

## [Non rilasciato] — 2026-11-09 · Pulsante «Importa estrazione» nella scheda

Riccardo (09/11): «Sì, scrivila» (oggetti 1-5 della proposta).

### Aggiunto
- **«Importa estrazione»** nell'intestazione del riquadro Acquisizione della scheda (tab Gestione), solo per gli admin. Si sceglie il `.json` del tecnico e viene caricato subito. Se riesce, il riquadro si ricarica con il nuovo snapshot e compare un avviso con modifiche e rotte. Un apparato diverso (409, «▲ Apparato diverso») o un file non conforme (422, «✕ Estrazione non valida», con i primi errori) restano scritti nel riquadro, senza un pulsante per forzare l'import.
- Accanto allo snapshot di un collector che il prodotto non ha ancora c'è l'etichetta «collector del tecnico, non ancora nel prodotto». Il nome del collector compare solo se è diverso da quello della fonte.

## [Non rilasciato] — 2026-11-09 · Import dell'estrazione del tecnico (parte A, senza pulsante)

Riccardo (09/11): «Sì, lanciala qui» (parte A del prompt di sviluppo: inghiottire il JSON del tecnico).

### Aggiunto
- **`POST /api/devices/[id]/acquisizione/importa`**: importa la busta `da-ipam-estrazione` 1.0 nell'apparato, con `requireAdmin` e il profilo attivo. Segue lo stesso percorso dell'acquisizione modulare: archivio con `trigger = import_tecnico`, proiezioni sull'apparato, Mappa porte dall'ultimo snapshot. In più scrive le rotte in `routing_table`. Rifiuta un'estrazione di un altro apparato (seriale, o indirizzo se manca il seriale) e una che contiene una credenziale dell'apparato.
- **Sezioni `routes` e `origine` nello snapshot**, opzionali (lo schema resta 1.0). Uno snapshot con `origine.tipo = tecnico` può avere un collector che il catalogo non ha ancora: lo accettano archivio e Mappa porte, e riceve le porte solo se la famiglia è switch o router.
- Il pulsante «Importa estrazione» nella scheda non c'è ancora: l'interfaccia si propone prima di scriverla.

## [Non rilasciato] — 2026-11-09 · Pacchetto di consegna del tecnico e prompt per lo sviluppo

Riccardo (09/11): «servirebbe un prompt per inghiottire sia il json che inserire il collector centralizzato delle installazioni dei tecnici».

### Aggiunto
- **Pacchetto di consegna** nel prompt del tecnico (§4.1), mostrato nella pagina «Estrazione apparati»: script, output grezzi anonimizzati, `atteso.json` e `LEGGIMI.md`, più `controlla_campione.py`, che ferma IP, MAC e nomi veri. Senza un campione non si possono scrivere le prove del collector, e il repo è pubblico.
- **Prompt per lo sviluppo** (`src/lib/estrazione/prompt-sviluppo.md`): fa scrivere una volta sola l'import del JSON d'estrazione e, a ogni consegna, trasforma lo script del tecnico in un collector del catalogo, con una prova d'oro su `atteso.json` e una PR verso `dev`.

## [Non rilasciato] — 2026-11-09 · Pagina «Estrazione apparati» sul PC del tecnico

Riccardo (09/11): «il prompt dovrebbe essere visibile nella UI dell'installazione del tecnico».

### Aggiunto
- **Pagina «Estrazione apparati»** (`/estrazione-apparati`), con la voce di menu accanto a «Profili»: mostra il prompt da incollare nel Claude Code del PC, col pulsante «Copia». Il prompt fa leggere a Claude uno switch o un router in sola lettura e gli fa scrivere il JSON che DA-IPAM importa. Esiste solo con `DA_PROFILO=tecnico`; altrove la voce non c'è e la rotta dà 404. Il testo sta in un file solo, `src/lib/estrazione/prompt-tecnico.md`, così pagina e documentazione non divergono.

## [Non rilasciato] — 2026-11-09 · Scelta per gruppo in «Per device»

Riccardo (09/11): «perché Windows giro minimo e non c'è un'opzione per cambiare per il gruppo la modalità di scansione». Tavola oggetti 45-48 approvata («Sì, scrivila»).

### Aggiunto
- **Greenbone, nuclei e moduli si scelgono per gruppo** nel pannello «2. Famiglie», per la rete. Di serie resta la tabella; un valore scelto ha il bordo tratteggiato e sotto chi, quando e la nota; «↺ Torna alla tabella» lo toglie. Vale per Adesso, A orario e A finestra (nella finestra conta il Greenbone). Una profondità più bassa scelta su un device abbassa ancora il gruppo.
- **Le scelte che alzano il rischio si confermano con una nota**: giro completo su Windows (enum4linux-ng e LDAP sul dominio) o Rete, Greenbone Profondo, nuclei Standard su Rete o Periferiche. La rotta rifiuta la scelta senza nota.
- Gli impianti non si cambiano da qui; «da chiarire» sale al massimo a Bilanciato, senza nuclei né moduli. La regola vale anche al lancio: una scelta non ammessa finita nel database non passa.

## [Non rilasciato] — 2026-11-09 · Avviso d'aggiornamento sul Mac del tecnico

### Corretto
- **Sul Mac del tecnico «Installa aggiornamento» non c'è più**: rispondeva con un errore che parlava di server, systemd e `scripts/update.sh`. L'avviso resta (c'è una versione nuova), con l'istruzione giusta: `sudo da-ipam-tecnico --aggiorna` (`lib/aggiornamento-modo.ts`; il comando lo installa `installa-tecnico-mac.sh`). Anche `POST ?action=apply` lo dice. Su Linux tutto come prima (prova).

## [Non rilasciato] — 2026-11-08 · Sonda trunk: IP ufficiali e gli altri, con il perché

Riccardo (08/11): «troppi IP fuori da quelli ufficiali… un'indicazione per gli IP ufficiali della VLAN e una per tutto il resto con i tag». Misura in sola lettura: su un'appliance solo 73 IP su 1.002 cadevano nella rete dichiarata della loro VLAN. La causa principale: i pacchetti senza tag arrivano come VID 0, la stessa rete in DA-IPAM è la VLAN 1.

### Corretto
- **VLAN nativa**: la VID 0 si legge come la VLAN nativa, dedotta dalla rete di DA-IPAM che contiene almeno metà degli IP senza tag e confermata una volta dalla pagina (`/api/trunk/vlan-nativa`, impostazione `trunk_vlan_nativa`). Con la nativa gli ufficiali diventano 672 su 1.002 e 293 su 488 sull'hub. Vale anche per il rilievo «fuori rete», che segnalava ogni IP senza tag.

### Aggiunto
- **Appartenenza di ogni IP** (`lib/trunk/appartenenza.ts`, prove): ufficiale, altra VLAN (con la rete e la VLAN dove DA-IPAM la mette), fuori rete, VLAN non in DA-IPAM, pubblico, 169.254, instradato (visto solo dentro un pacchetto IP: è il MAC del router). Nella pagina: numeri «ufficiali · altri» per VLAN, colonna «Appartenenza» e filtri nell'elenco; gli instradati sono nascosti di serie.

## [Non rilasciato] — 2026-11-08 · Script che prepara il dominio: account, gruppi e WinRM

Riccardo (08/11): allo script dell'audit va aggiunta «la parte per abilitare WinRM e creare un utente con i diritti corretti». Scelte approvate: script separato, OU obbligatorie, WinRM e WMI solo dall'IP di DA-IPAM.

### Aggiunto
- **`scripts/Configura-Dominio-DA-IPAM.ps1`**, da scaricare dalla pagina «Cosa serve» (`/api/ad-setup/script-dominio`). Crea o riusa `svc-ipam` e il gruppo «DA-IPAM Scansioni», e `svc-ipam-dc` coi suoi gruppi di sola lettura. Poi crea la GPO «DA-IPAM - WinRM» sulle OU indicate: servizio WinRM, listener 5985, firewall WinRM e WMI e Administrators locale al gruppo. Rifiuta la radice del dominio, l'OU dei DC e ogni OU che contiene un DC; non tocca account già esistenti; le password si digitano al momento. `-Prova` non cambia niente. La prova `scripts/prova-configura-dominio.ps1` gira con pwsh e finti comandi di AD.
- **«Non è firmato digitalmente»**: accanto ai due script la pagina dà il comando `Unblock-File`. Windows blocca gli script scaricati da internet e non firmati (Riccardo l'ha incontrato con `Configura-Audit-DC.ps1`).
## [Non rilasciato] — 2026-11-08 · Consenso agli impianti scelti, finestra «Per device»

Riccardo (08/11): l'autorizzazione degli impianti deve poter valere «per tutta la finestra successiva» o essere definitiva dopo un giro senza danni, e «la pianificazione per device non ha la finestra». Tavola oggetti 42-43 approvata; tappe 2 e 3. Vuole la sonda 0.8.271 o seguente.

### Aggiunto
- **«Includi impianti…» autorizza solo gli impianti selezionati**, con tre durate: 4 ore, la prossima finestra della rete (la fascia la dice la sonda), definitiva (si sceglie solo per impianti già scansionati senza danni con un consenso; la sentinella la revoca se interviene). Il server confronta gli IP scelti con l'inventario di oggi. La riga di ogni impianto dice fino a quando è incluso e chi l'ha autorizzato.
- **«A finestra» nel pannello «Quando»**, accanto ad «Adesso» e «A orario»: dalle, alle, giorni. DA-IPAM manda alla sonda i gruppi dei device inclusi, ognuno col suo profilo, e li rimanda quando cambiano (giro di ogni minuto, una sonda che non risponde si riprova dopo 10 minuti); a fine fascia la sonda si ferma e alla fascia dopo riprende. Una sola pianificazione per rete resta la regola: passare da finestra a orario, o spegnere, toglie la finestra dalla sonda. Solo Greenbone: nuclei e moduli nella finestra non partono.

### Corretto (collaudo del 09/11 su 79993-ipam-2)
- Cambiando fra «A orario» e «A finestra» l'esito del modo di prima non resta più in vista, e tornando indietro si ritrovano orario e fascia salvati (prima ripartivano da settimanale 02:00).
- Le spunte «Lancia» si riaprono con le famiglie della pianificazione accesa, invece di tornare tutte accese a ogni ricarica.
- Il riquadro del consenso scrive il nome di chi è entrato, non «te».

### Cambiato
- **Con un consenso che copre l'ora gli impianti entrano anche nelle pianificazioni e nelle finestre** (prima solo «Adesso»), in «Per device» e anche in «Un profilo solo» (Riccardo: «Sì, estendilo»; lo decide la sonda al giro, la colonna «Cosa cambia» lo dice). Senza, restano fuori e l'esito della pianificazione lo dice; la sonda lo ricontrolla comunque al lancio.

## [Non rilasciato] — 2026-11-08 · Sonda trunk sul Mac del tecnico: accesa e azzerata a ogni cliente

Riccardo (08/11): la sonda trunk sul Mac del tecnico deve essere «abilitata per default» e «l'acquisizione deve essere da resettare e riabilitare ad ogni cambio cliente». Il Mac passa da un cliente all'altro, la sonda no.

### Aggiunto
- **`trunk/tecnico.ts`** (solo con `DA_PROFILO=tecnico`): all'accesso e al cambio di profilo si segna il profilo della sonda e «azzerare» (`tecnico-profilo.ts`, solo hub: lo importa `auth.config`, ADR 0002). Il giro di lettura ogni 2 minuti prima chiama `POST /azzera` della sonda, poi accende la lettura del solo profilo scelto col cursore da capo e la spegne negli altri. Se l'azzeramento fallisce non legge niente e riprova: meglio un dato in ritardo che nel cliente sbagliato. Rientrare sullo stesso cliente non azzera.

## [Non rilasciato] — 2026-11-08 · Pagina della subnet: tasto destro e categoria a più host

Riccardo (08/11): assegnare la categoria a più oggetti insieme dalla pagina della subnet, senza farlo uno alla volta, e il tasto destro «come in altre schermate per abilitare i filtri ed avere le funzioni subito pronte».

### Aggiunto
- **Tasto destro sulla lista host** della subnet, come in Discovery: «Mostra solo / Nascondi questo valore» e «Copia il valore» sulla cella premuta (IP, stato, conosciuto, DHCP, AD, nome, classificazione, vendor, note), poi le azioni: categoria, rendi apparato, conosciuti, rimuovi noti, elimina. Valgono sulla selezione se la riga premuta ne fa parte, altrimenti sulla riga sola. I filtri attivi stanno in pastiglie sopra la lista. Regola dei filtri riusata da `lib/discovery/filtri-valore.ts`; testo delle celle in `lib/networks/celle-subnet.ts` (prove).
- **«Categoria…»** nella barra della selezione e nel menu: una finestrella sceglie la categoria, dice quante ne hanno oggi gli host scelti e permette di lasciare stare quelli già messi a mano. Salva con `PATCH /api/hosts/bulk-update` come la «Modifica in blocco» della Discovery: diventa una scelta a mano.
## [Non rilasciato] — 2026-11-08 · Tutti inclusi, a rischio da escludere, scelta firmata

Riccardo (08/11): «teoricamente vale il contrario: mostrare i device a rischio con un'opzione per escluderli o inserirli, e la scelta verrà memorizzata con la firma di autorizzazione; i device IoT partono disabilitati», e un sistema «easy da gestire». Tavola oggetti 40-44 approvata; prima tappa.

### Cambiato
- **Di serie entrano tutti** i device della proposta tranne quelli esclusi a mano; gli impianti restano fuori finché non c'è il consenso. È anche l'elenco degli host che la sonda può toccare. Prima entrava solo chi una persona aveva confermato (regola del 06/11, rovesciata da Riccardo).
- I «da chiarire» partono col profilo prudente: Greenbone Veloce, senza nuclei né moduli.
- Una scelta vale finché una persona non la cambia: un tipo rilevato diverso mostra solo l'avviso «il sistema oggi lo vede come…».
- «Un profilo solo»: una rete con impianti si sceglie e si scansiona con gli impianti esclusi (li toglie la sonda); prima era bloccata senza consenso.
- Prove esistenti riscritte sulla regola nuova, ognuna col rimando alla decisione: `ammessi`, `gruppi`, `quadro`, `lancio`, `forzatura`, `scansioni-va`, `consenso-impianti`.

### Aggiunto
- Pannello 3 «Device a rischio» di serie, con caselle e barra: «Escludi», «Includi come [famiglia]», «Includi impianti…»; firma (chi, quando, nota) su ogni scelta.

## [Non rilasciato] — 2026-11-08 · DA-IPAM «tecnico» su un Mac

Riccardo (08/11): il tecnico può avere macOS o Windows, e vuole «qualcosa che fosse funzionante». Su macOS DA-IPAM gira nativo: provato da questo Mac sulla rete dell'ufficio 192.168.15.0/24 contro l'hub (40 IP vivi in comune su 41, 37 MAC uguali, porte uguali sull'elenco della scoperta rapida). L'installazione la fa `host/installa-tecnico-mac.sh` di Deploy-Appliance.

### Corretto
- **MAC da `arp -a` su macOS** (`normalizeMac`): macOS scrive i byte senza zero davanti (`0:50:56:a5:4b:ab`) e diventavano `05:05:6A:54:BA:`. Ora ogni gruppo si completa prima di unirli; le forme di Linux danno lo stesso risultato di prima (prova con le due forme).
- **Selettore del profilo vuoto** in `tecnico` per chi è entrato prima di avere profili: all'apertura l'hub rinfresca l'elenco anche senza un profilo scelto (callback `jwt`, solo con `DA_PROFILO=tecnico`).

### Aggiunto
- **`DA_ASCOLTO`**: indirizzo su cui ascolta `server.ts`. Sul Mac del tecnico `127.0.0.1`, perché il portatile sta nella LAN del cliente; senza variabile `0.0.0.0` come sempre.

## [Non rilasciato] — 2026-11-08 · Impianti in «Per device», solo col consenso

Piano profili per device, Passo 9, seconda parte (tavola oggetti 35-36). Riccardo l'08/11 ha cambiato la regola «Per device resta senza impianti»: si scansionano col consenso scritto del cliente, a tempo, solo con Greenbone.

### Aggiunto
- Riga «IoT e OT»: «Autorizza gli impianti» apre il consenso di sempre; col consenso valido la riga si lancia, con la scadenza e «Revoca». Il gruppo parte Veloce, senza nuclei né moduli, col nome di chi lancia; il consenso lo ricontrolla la sonda (senza: 409, riga nel registro impianti).
- Il pannello «Quando» tiene gli impianti fuori dalla pianificazione e lo dice: il consenso scade, la pianificazione no.

### Cambiato
- La prova `lancio.test.ts` che diceva «IoT e OT non sono mai lanciabili» ora verifica la regola nuova (solo come gruppo col consenso e con chi lancia).

## [Non rilasciato] — 2026-11-08 · Scansione forzata dei device «Da chiarire»

Riccardo, sulla LAN Base dell'hub: «con l'autorizzazione di un operatore devono essere scansionabili». Piano profili per device, Passo 9, prima parte (tavola oggetti 32-34 e 37 approvata).

### Aggiunto
- **«Forza come…»** sulle righe «Da chiarire» della scheda «Per device»: una persona sceglie la famiglia e il device entra in quel gruppo, confermato e segnato come forzato (chi, quando, nota). Resta valido finché la proposta lo vede ancora «da chiarire»; se il tipo cambia esce dal lancio e torna da rivedere. «Togli» lo rimette com'era. Un impianto non si forza da qui.
- Conteggio dei forzati nella tabella delle famiglie e nell'esito del lancio. Rotta `proposte-va/forza` (solo amministratore, non lancia niente); due colonne additive in `va_proposte`.

## [Non rilasciato] — 2026-11-08 · NIS2 spento di serie sulla ridotta

### Modificato
- **Inventario NIS2 spento di serie sulla ridotta.** Riccardo (08/11): «SI» a spegnerlo di serie, così sulla ridotta Vulnerabilità, Scansioni VA, Inventario e Applicativi sono grigie senza toccare niente. DA-IPAM riconosce la ridotta da `/etc/da-appliance/versione.json` (`"variante": "snella"`), che Deploy-Appliance già scrive all'installazione e rinnova a ogni aggiornamento: nessun cambio nell'installatore. Una scelta fatta in Opzioni vince sempre; sulla piena e fuori da un'immagine resta acceso come prima, e con il file illeggibile pure (lo dice il log). La regola sta in un posto solo, `src/lib/modules/nis2.ts`, usata dal registro dei moduli, da Opzioni (che mostra «di serie: spento» sulla ridotta) e dalla rotta del modulo; prima erano tre copie di «mai impostato = acceso». Le pagine non si chiudono: Riccardo (08/11), «BASTA GRIGIO».

## [Non rilasciato] — 2026-11-08 · Menu: voci grigie senza i loro moduli · Sicurezza del dominio e Health AD in una voce

Sulla ridotta `79993-ipam-7` (niente Edge, Greenbone, Wazuh nell'appliance) Riccardo ha visto voci attive che portano a pagine vuote.

### Modificato
- **Voci grigie quando manca chi le alimenta.** Riccardo (08/11): «se installata senza edge e senza nis2 la pagina Security Vulnerabilità e Scansioni VA devono essere grige e il menù inventario anche lui e anche applicativi». Senza Scanner-Edge registrato **e** con NIS2 spento, «Vulnerabilità», «Scansioni VA» e i gruppi «Inventario» e «Applicativi» sono grigi, con un lucchetto (doppio segnale, non solo il colore) e il motivo nel suggerimento; non si aprono. «Alert sicurezza» segue Wazuh: grigia se l'integrazione Wazuh non è configurata (nell'appliance, in una VM sua o del cliente: conta la configurazione). Regola in `src/lib/modules/voci-condizionate.ts`. Quanto a NIS2, vedi la voce sopra: dall'08/11 è spento di serie sulla ridotta. Solo il menu: le pagine restano raggiungibili dall'indirizzo.
- **«Sicurezza del dominio» e «Health Active Directory» sono una voce sola, su tutte le installazioni.** Riccardo (08/11): «i due menù … dovrebbero essere collassati, mantenendo le informazioni». La pagina `/sicurezza-dominio` ha due schede: «Eventi dei DC» (la pagina di prima, tale e quale) e «Health AD» (la scheda che stava nella pagina Active Directory, spostata in `src/components/ad/health-active-directory.tsx` senza togliere niente, col selettore del dominio quando ce n'è più d'uno). La pagina Active Directory resta con Computer, Utenti, Gruppi e DHCP; il vecchio indirizzo `/active-directory?tab=health` (link salvati) rimanda a `/sicurezza-dominio?tab=health`, e così il riquadro «Health AD» del cruscotto. La prova `src/lib/menu/__tests__/sicurezza-dominio-unita.test.ts` cade se una sezione delle due pagine sparisce o se torna la voce doppia.

## [Non rilasciato] — 2026-11-08 · Discovery: CVE vere per host · credenziali agganciate da sole alle reti

### Corretto
- **Discovery, colonne «CVE» e «CVE C/H/M»: si contano CVE, non righe.** Riccardo (08/11): «i numeri non sono realistici, sembra tutto lo storico». Misurato sull'hub: lo scanner era già all'ultima scansione (1.623 rilievi attuali su 14.947 in archivio); il gonfiore veniva da Wazuh e dal conteggio per righe: la stessa CVE su più porte, più pacchetti o in tutte e due le fonti contava più volte, e il kernel Linux vecchio rimasto installato accanto al nuovo portava le sue CVE. Ora una CVE vale una volta per host con la gravità più alta, e per ogni agente Wazuh conta solo il `linux-image-*` più recente (`src/lib/vuln/riepilogo-host.ts`). Sull'hub: da 70.637 righe (4.611 Critical, 37.080 High) a 51.925 CVE (3.334 Critical, 27.253 High). Il resto è quello che Wazuh dichiara per i Windows: migliaia di CVE per sistema operativo, da guardare a parte.

### Aggiunto
- **Credenziali agganciate da sole alle reti.** Riccardo (08/11): una rete nuova nasce con le credenziali già registrate; una credenziale nuova va in coda alla lista di ogni rete esistente. Vale per SSH, SNMP, Windows e API (AD, UniFi e Omada mai); le voci scelte a mano restano in testa e il form di creazione le propone già, quindi chi ne toglie una la toglie. **Windows dentro per decisione di Riccardo (08/11, «Sì, anche Windows»), col rischio detto**: il freno anti-blocco conta 3 logon rifiutati per account in ogni giro, e i giri sono per rete; una password sbagliata che LDAP non sa verificare su 7 reti può fare 21 tentativi per giro.

## [Non rilasciato] — 2026-11-08 · Tipo d'installazione «tecnico» (interruttore)

ADR 0037, piano `2026-11-08-installazione-tecnico.md`, Task 1. Riccardo (08/11) vuole usare DA-IPAM come tecnico con più profili cliente sullo stesso PC: è un'eccezione voluta alla decisione del 12/10, valida solo per quel tipo d'installazione. Serve un solo posto che dica che tipo d'installazione è, prima di accendere qualsiasi cosa.

### Aggiunto
- **`DA_PROFILO`, variabile del servizio** letta solo da `src/lib/profilo.ts`: assente = `installazione`, cioè com'è oggi; `tecnico` = PC del tecnico. Un valore sconosciuto ferma l'avvio in `server.ts` con un messaggio che dice il valore e quelli ammessi (provato: esce con 1 senza creare file). Ancora nessun comportamento dipende da `tecnico`. La prova di equivalenza fallisce se la variabile viene letta fuori da `profilo.ts`: finché nessuno la legge, le installazioni di oggi non cambiano.

## [Non rilasciato] — 2026-11-08 · Installazione «tecnico»: profili cliente

Piano `2026-11-08-installazione-tecnico.md`, Task 2-5. Tutto vale solo con `DA_PROFILO=tecnico`; ogni regola nuova ha la sua prova coi due profili, e senza variabile risponde come oggi. La variabile resta letta solo in `profilo.ts`; le regole chiedono `isTecnico()`.

### Aggiunto
- **Freno della cifratura** (`profilo-cifratura.ts`): l'app non parte se la cartella dati non sta su un volume cifrato (LUKS, anche contenitore a file; FileVault su macOS se la cartella è sul volume di sistema), né se il controllo non sa rispondere. I dati di più clienti stanno sul PC del tecnico.
- **Profilo pronto subito**: in `POST /api/tenants` il codice deve essere un `codcli` del gestionale, e i job di serie partono senza riavvio. Prima un tenant nuovo restava senza job fino al riavvio (misura dell'08/11: 0 job).
- **Selettore del profilo** in cima alla barra, **fascia** del profilo in cima a ogni pagina (navy; gialla con ▲ per «Tutti i profili» o senza scelta), **pagina «Profili»** al posto di «Istanze», col nuovo profilo in due campi. Proposta approvata da Riccardo l'08/11.

### Corretto
- Fascia del profilo in tema scuro: navy sul fondo scuro non si distingueva; ora è chiara col testo navy (luminanza invertita, Riccardo è daltonico).

### Cambiato
- In `tecnico` il superadmin entra sul primo profilo invece che sulla vista «tutte» (dove ogni pagina rispondeva 409), e senza profilo scelto nessuna rotta o pagina ricade su `DEFAULT`: le rotte rispondono 409 «Scegli un profilo», le liste mostrano l'aggregato e le pagine rimandano a «Profili».

## [Non rilasciato] — 2026-11-08 · Comware: i MAC per porta trovano la porta

Misurato su 70151: i 5 Comware avevano 0 porte con MAC in `switch_ports` contro 800-1.100 MAC nella tabella per apparato. Il percorso storico scrive le porte coi nomi lunghi («GigabitEthernet1/0/8», «Bridge-Aggregation109»), la tabella MAC di Comware usa quelli corti («GE1/0/8», «BAGG109»), e il confronto toglieva solo spazi e maiuscole.

### Corretto
- **Una chiave di confronto che conosce le due forme Comware** (`normalizePortNameForMatch` in `utils.ts`, usata anche da `nomePorta` dei collector): GE, XGE, FGE, HGE, WGE, MGE, BAGG, RAGG. Serve solo ad abbinare; il nome mostrato resta quello letto, e `topology_port_facts.port_key` resta calcolato come prima per non lasciare righe orfane. Prova con i nomi veri di 70151, vista rossa. Misura dei collegamenti sulla copia del DB di 70151: impronta del modello e della mappa dei cavi identiche prima e dopo.

## [Non rilasciato] — 2026-11-08 · Scansioni «Per device» pianificate

Piano profili per device, Passo 6. Riccardo (08/11, «Sì a tutte»): all'ora fissata è DA-IPAM a lanciare i gruppi confermati in quel momento, una pianificazione per rete con le famiglie spuntate, una sola pianificazione per rete. Copiare gli elenchi di IP sulla sonda li avrebbe fatti invecchiare a ogni tipo cambiato.

### Aggiunto
- **Pannello «Quando»** nella scheda «Per device» (Adesso o Pianificata) e riga della pianificazione salvata con prossimo e ultimo giro. Il giro gira ogni minuto da `server.ts` e usa lo stesso lancio del pulsante: rilegge conferme e host e toglie gli impianti. DA-IPAM spento all'ora fissata: entro 2 ore parte, oltre salta e lo scrive.
- **Una sola pianificazione per rete**: salvare «Per device» su una rete con «Un profilo solo» chiede di spegnere quella; salvare «Un profilo solo» spegne «Per device» e lo dice nell'esito.
- Le pianificazioni compaiono in Schedulazioni. Non viaggiano con l'esportazione: su un'altra installazione partirebbero da sole.

## [Non rilasciato] — 2026-11-08 · Mappa porte: hypervisor come switch, Stormshield come firewall, tutto ciò che sa il controller

Riccardo ha chiesto se la mappa prendesse tutti i dati che gli accessi già configurati permettono. Il censimento sull'hub ha detto di no: i Proxmox, lo SNS EVA2 (registrato `server`) e la UDM restavano fuori dal giro dei parser, e degli switch letti solo dal controller si usava la VLAN nativa ma non le tagged. Durante il lavoro ha aggiunto: «gli hypervisor devono essere trattati come switch per le porte», «gli stormshield devono essere rilevati come tali e acquisiti con porte, tabella arp, tabelle di routing, vlan», «acquisire dai controller anche i client collegati e dove sono collegati».

### Aggiunto
- **Proxmox come uno switch.** Il collector `proxmox-ve` legge anche la tabella MAC dei bridge (`bridge -j fdb show`), le VLAN (`bridge -j vlan show`, interfacce `bond0.40`, `tag=` delle VM) e l'ARP del nodo (`ip -j neigh show`), tutti in sola lettura. L'interno del firewall di Proxmox (`fwbr`, `fwln`) non si mostra: la VM sta sulla sua porta `fwprNNNpM` o `tapNNNiM`. Il giro dei parser prende gli hypervisor. Nella mappa la VM su quella porta è «certa»; la porta dello switch verso il nodo resta «hypervisor», perché i MAC del nodo non ne fanno un passaggio.
- **Tab «Porte» nella scheda dell'hypervisor**, dalla Mappa porte e non da `switch_ports`: la Topologia non riceve le porte del nodo. La tabella delle porte è un componente unico, condiviso con la pagina `/port-map`.
- **Collector `stormshield-sns`** (non collaudato): porte, VLAN col padre, aggregati `lagg` e ARP da `ifconfig -a` e `arp -an` di FreeBSD; l'indice di porta e il ripiego restano a SNMP. Famiglia `firewall`, nessuna proiezione su `switch_ports`. Le rotte le dava già il giro SNMP.
- **Dal controller UniFi**, senza un login in più: la matrice VLAN degli switch letti solo dal controller (nativa e tagged da `tagged_vlan_mgmt`/`excluded_networkconf_ids`), scritta solo dove SNMP, collector o MikroTik non hanno una fotografia; i client col loro IP diventano l'ARP visto dal gateway, nel registro della mappa; un client cablato senza `sw_mac` si colloca con `last_uplink_mac`/`last_uplink_remote_port`; il resoconto della lettura dice perché un client non ha trovato posto.

### Cambiato
- **Ogni Stormshield è un firewall.** Conversione una tantum (`device_type_stormshield`, elenco per nome nel log prima di scrivere) e `firewall` alla creazione col profilo Stormshield. Il giro dei parser prende uno Stormshield qualunque tipo abbia.
- **MikroTik: ARP via SSH quando quello via SNMP è a metà** (MK-RTR-CORE sull'hub andava in `SNMP_TIMEOUT` a ogni giro).
- **Controller UniFi: porte col profilo di default.** `forward: "all"` senza nativa né profilo di porta vale LAN di default nativa e tutte le altre reti tagged; su 79993-ipam-2 quasi tutte le porte erano così e restavano «non letto». Con un profilo di porta (`portconf_id`, non letto) resta «non so».
- **Mappa porte, Oggetti filtrati per apparato: anche quello che passa sulle sue porte** (Riccardo, 08/11: sull'hub, filtrando per la UDM Beast non compariva niente, eppure le sue porte trunk erano vive; scelta «B, oggetti visti»; «se gli oggetti sono troppi mostra solo i primi»). Il calcolo scrive dove ogni oggetto è visto (`mappa_porte_avvistamenti`, anche i vicini LLDP degli apparati); filtrando per un apparato compaiono gli oggetti posizionati lì e quelli visti sulle sue porte, con «Qui su <porta>» e sotto la posizione vera, al massimo 20 per porta, e una riga dice quanti ne passano.
- **Mappa porte: colonne ordinabili** (Riccardo, 08/11: «le colonne sono fisse e non è possibile ordinarle come in tutti gli altri moduli»). Oggetti, Porte, Rotte e la tab «Porte» dell'hypervisor: intestazione cliccabile come negli altri moduli, ordine dal server perché le tabelle sono paginate; IP come numeri, vuoti in fondo.
- **MikroTik e Proxmox: 15 s per comando invece di 4.** Su 70151 la tabella MAC del collector andava in `SSH_EXEC_TIMEOUT` su 3 MikroTik di core su 7; un nodo Proxmox con molte VM fa un secondo giro per ognuna.

## [Non rilasciato] — 2026-11-08 · CVE potenziali dalle versioni dei servizi (spente di serie)

Piano `daipam-cve-locali`, deciso da Riccardo il 07/09. Molti clienti non hanno Greenbone, ma nmap legge già quale software gira sulle porte: le CVE note si deducono in casa, senza mandare l'inventario software dei clienti a terzi (ADR 0036).

### Aggiunto
- **Archivio NVD sull'appliance** (`data/cve-intel.db`, fuori da `hub.db`): file annuali di fkie-cad letti in flusso con `xz -dc`, giro completo una volta a settimana, ogni mattina alle 06:30 solo le CVE cambiate. Misurato: 401.807 CVE, 2,5 milioni di regole, 350 MB.
- **Matcher CPE→CVE** con intervalli di versione e confronto numerico (`8.10` > `8.9`); senza versione non si deduce niente. Alias per i nomi che nmap scrive diversi dall'NVD (`igor_sysoev:nginx` → `f5:nginx`).
- **Pannello «CVE potenziali»** sotto l'elenco della pagina Vulnerabilità, separato dai rilievi Greenbone/Wazuh, con KEV ed EPSS dall'archivio exploit. Tabella del cliente `cve_inferred`, ricalcolata ogni ora.
- Levetta `automatismo.cve_potenziali` in Opzioni, **spenta di serie**, e riga nelle schedulazioni.

### Corretto
- **I CPE arrivano davvero in `hosts.open_ports`.** Il fix del parser del 07/09 li leggeva, ma i cinque giri di discovery ricopiavano le porte con soli porta/protocollo/servizio/versione: sulla VM 533 nessun host aveva un CPE. Ora passano da `portaDaSalvare` (anche prodotto e versione separati).
- **…e sopravvivono alla fusione con le porte già salvate.** `parsePortsJson` (in `db-tenant.ts` e nel facade `db.ts`) ricopiava anche lei quattro campi: la prima scansione nmap sulla 533 (LAN Storage, 08/11) ha salvato «OpenSSH 10.5» ma nessun CPE. Gli `scripts` dei profili restano fuori come prima.
## [Non rilasciato] — 2026-11-08 · Collector: giro 7 recuperato, i giri non si riscrivono più le porte

Il giro 7 dei collector (22/10) non era mai entrato in `dev`: l'unione di `collector-modulari` si era fermata al giro 6 e il 03/11 il ramo è finito solo nel tag `archivio/collector-modulari-20261103`. Riportato con il sì di Riccardo dell'08/11. Nello stesso giro, misurato su 70151, il buco di C5 del piano `recupero-dadude3-mknet`.

### Aggiunto
- **Riga «Acquisizione con i collector» in Opzioni**, spenta di serie, stessa impostazione di prima (`acquisizione_modulare.attiva`); in Impostazioni → Sistema resta un rimando.
- **Proxmox dal pulsante col collector** quando l'interruttore è acceso e c'è una credenziale SSH: modello, seriale e produttore del nodo dal DMI, VM accese senza agent senza avviso. Senza chiave SSH il pulsante resta alla scansione di oggi. Sull'hub la scansione storica ha l'hardware di 2 nodi su 5 (misura dell'08/11): ogni nodo è un apparato e il collector legge il DMI del nodo a cui si collega.

### Corretto
- **Il giro SNMP non riscrive i campi del collector quando è accesa `mappa_dati`**, anche a interruttore spento (`acquisizione-modulare/giri.ts`). Il giro dei parser della Mappa porte applica i collector ogni 6 ore senza guardare l'interruttore, e il giro SNMP gli rimetteva sotto la riga intera: su 70151 l'08/11, 2.658 cambi di duplex e 3.174 di PoE in un giorno, sempre gli stessi valori avanti e indietro. Prova vista rossa in `giri.test.ts`.

## [Non rilasciato] — 2026-11-07 · Mappa porte con tutti i dati, router e firewall come gli switch

Riccardo: nella mappa mancavano oggetti che la Topologia ha, e a ogni giro si perdevano dati. La mappa nasceva solo dalle tabelle MAC per porta, ogni lettore riscriveva la riga degli altri, e i parser di MikroTik, HP, Aruba e QNAP partivano solo a mano: sull'hub 0 snapshot.

### Aggiunto
- **Una riga per oggetto, con tutti i MAC e gli IP** (`mappa-porte/completa.ts`): ogni apparato, host e VM, più ciò che sta solo in ARP, DHCP o storico. Un hypervisor con più schede è una riga. Senza porta si dice dove è stato visto, la posizione non si inventa. Gli oggetti non più visti si mostrano col segno.
- **Registro per fonte** (`mappa_porte_fonti`, `_visti`, `_rotte`): ogni lettore ha il suo strato e la mappa li unisce; ARP e rotte si accumulano per un anno. `switch_ports` non cambia, quindi la Topologia non si muove.
- **I parser a giro** (`mappa-porte/giro-parser.ts`, ogni 6 ore) e un adattatore unico dagli snapshot alla mappa (`mappa-porte/parser.ts`): vale per ogni marca che ha un collector.
- **Lettura `mappa_dati`, spenta di serie**: ARP via SNMP su tutti gli apparati, VLAN e tabella MAC di router e firewall, bridge dei MikroTik impostati in SNMP che hanno un accesso SSH provato.
- **Router e firewall hanno le tab Porte, VLAN e Vicini degli switch**. Scheda «Rotte» in Mappa porte. Le rotte del gateway UniFi arrivano dal controller (`rest/routing`, ammesso in sola lettura).

### Corretto
- La scheda mostra il vicino sulla porta vera: il controller scrive `eth0` su ogni vicino di uno switch.
- Il gateway UniFi senza host si collega all'host col suo MAC, così apre la scheda nuova. Misurato: nessun collegamento di Topologia cambia.
- Le tab che vanno a capo non coprono più il pannello.
- LibreNMS dà posizioni solo per gli apparati che il giro non legge: i suoi nomi di porta e le sue voci vecchie mettevano lo stesso MAC su due switch, e la confidenza cambiava con l'ora della sua lettura.

## [Non rilasciato] — 2026-11-07 · Il giro SNMP non cancella più il PoE

Il controller scrive il PoE alle 03:00, il giro di ogni 30 minuti riscriveva la riga intera con null dove non lo legge: su SW-CED-48POE-242 e SW-ING-ProMax-239 i watt non si vedevano mai, e la Mappa porte diceva «non letto». Per il giro un PoE vuoto vuol dire «non letto», non «spento».

### Corretto
- `conservaPoeNonLetto` (`acquisizione-modulare/giri.ts`): se il giro non legge né stato né potenza, restano quelli della riga; una lettura vera vince, anche uno zero. Vale per i giri pianificati, per la scansione dalla pagina Reti e per «Aggiorna» dell'apparato. L'abbinamento è quello dell'unione col collector, nome e poi indice: i nomi dati nel controller non coincidono con quelli SNMP.

## [Non rilasciato] — 2026-11-07 · Storico MAC-IP: i cambi, non i passaggi

`mac_ip_mapping` tiene un IP per MAC: un MAC con più IP insieme lo cambiava a ogni lettura e ogni passaggio finiva nello storico. Sull'hub 13,6 milioni di righe per 772 coppie, e la tabella col suo indice pesa 1,1 GB su 2,2.

### Corretto
- `mac_ip_history`: una coppia MAC/IP già scritta nelle ultime 24 ore non si riscrive (`src/lib/mac-ip-storico.ts`, unica regola per le due copie di `upsertMacIpMapping`). Un IP nuovo si scrive subito. Le righe vecchie restano: la bonifica aspetta il sì di Riccardo.
- Retention dello storico: il job di pulizia toglie le righe oltre 365 giorni (`mac_ip_history_retention_days` nella configurazione del job).
- Indice nuovo `idx_mac_ip_history_coppia`: senza, il controllo scorrerebbe tutte le righe del MAC a ogni passaggio. Si costruisce una volta all'apertura del DB (su 13,6 M righe finte, sul Mac, 12 secondi).
## [Non rilasciato] — 2026-11-07 · Mappa porte

Riccardo voleva una tabella unica che dica cosa c'è sulla rete e dove sta. Le regole a portata di mano davano posizioni false: sui MAC via cavo dell'hub, confrontati col controller, «la porta con meno MAC» sbagliava 11 volte su 60 e `is_trunk`=0 13. La nuova regola sbaglia 1 volta (lo stesso apparato su due porte) e dove non può sapere lo dice.

### Aggiunto
- **Pagina Network → Mappa porte** (`/port-map`), schede «Oggetti» e «Porte»: ogni MAC con posizione, confidenza (certa, spiegata, da capire, non so), fonti e prove; ogni porta o aggregato con modo, PVID, VLAN tagged, PoE, spanning tree e vicino. I membri di un LAG non sono porte a sé: i MAC si contano sull'aggregato.
- **Ricalcolo ogni 30 minuti** (`mappa-porte/job.ts`): non interroga gli apparati e scrive solo nelle sue quattro tabelle `mappa_porte_*`. Gli spostamenti restano 90 giorni, perché dalle sole tabelle dei MAC non si ricostruiscono.

## [Non rilasciato] — 2026-11-07 · Consenso e registro degli impianti

Riccardo: «proprio quegli apparati potrebbero nascondere problemi di security», e il consenso e le attività vanno registrati con l'ora. Una rete con impianti resta bloccata in «Un profilo solo» finché un amministratore non registra un consenso: gli IP vengono dall'inventario, il nome dalla sessione, il riferimento all'autorizzazione del cliente è obbligatorio, 4, 12 o 24 ore. Vale per il lancio immediato, solo Greenbone. Lo applica Edge, DA-IPAM lo rilegge a ogni lancio.

### Aggiunto
- **Scheda «Registro impianti»**, copia del registro di Edge in `va_registro_impianti`, non cancellabile, con esportazione CSV: resta anche se la sonda viene rifatta. Si aggiorna col giro `vuln_sync` e all'apertura.

## [Non rilasciato] — 2026-11-06 · Una VA non deve poter fermare una rete

Al 72729 PLC e marcatempo si sono bloccati dentro le scansioni, causa non accertata. Riccardo: «non posso distruggere una rete per una va». Una persona dà il via: Edge tocca solo gli host confermati.

### Aggiunto
- **Ammessi verso le sonde**: `ensure` manda `ammessi`, gli host confermati nella scheda «Per device» e ancora validi. Con un Edge aggiornato, senza conferme su quella rete non parte nessuna scansione, nemmeno sulla rete intera.
- **Rete bloccata**: se la sentinella di Edge ferma un giro, la scheda «Per device» lo dice e un amministratore la sblocca (`/api/networks/[id]/blocco-va`).

### Corretto
- `known_host_check`: un impianto che non risponde al ping non riceve il ripiego TCP.

## [Non rilasciato] — 2026-11-06 · Ricognizione delicata e proposta di profilo per device

Una rete intera con un profilo solo manda a un PLC gli stessi controlli di un server. Prima si guarda cosa c'è, poi si propone.

### Aggiunto
- **Scheda «Per device» in Scansioni VA**: si sceglie la rete, si vedono le famiglie con i profili che partirebbero davvero, si confermano i device e si scelgono i gruppi da lanciare. IoT/OT restano visibili ma non si spuntano, così si sa chi è rimasto fuori. Una rete con impianti, bloccata con un profilo solo, da qui si scansiona senza toccarli. Dopo il lancio: esito per gruppo, chi è stato tolto e da chi, avanzamento gruppo per gruppo.
- **Lancio per gruppi** (`POST /api/networks/[id]/proposte-va/lancia`): dalle righe confermate nasce un gruppo per famiglia con i suoi profili, e ogni gruppo ha il suo esito. Una sonda vecchia dice «da aggiornare» e non ripiega sulla rete intera; IoT/OT e «Da chiarire» non partono mai. Niente pulsante finché non c'è la pagina per device.
- **Ricognizione delicata** (sequenza `ricognizione`): ping, costruttori dal router, poi solo porte aperte, lente e un host alla volta, senza versioni, sistema operativo né script. Porte solo a chi ha un costruttore noto e non di campo; gli altri restano ai dati passivi.
- **Proposta per device** (`/api/networks/[id]/proposte-va`): famiglia, profilo e motivo in una riga. Tipo sconosciuto, conteso o a bassa confidenza non riceve un profilo. La proposta non lancia niente: conferma una persona, e un impianto non si conferma. Interfaccia in arrivo, dopo la tavola.

 — 2026-11-06 · Il freno sugli impianti vale anche per le scansioni manuali

Il freno copriva Edge e il giro veloce: `nmap`, `snmp`, `ipam_full`, `network_discovery` e gli accessi toccavano ancora gli apparati di campo.

### Corretto
- In ogni giro un impianto resta nel ping, così non finisce offline, ma non riceve nmap, naabu, TCP, SNMP, SSH o WinRM, e le porte già note restano.
- Il profilo Approfondito su un impianto si rifiuta; IoT/OT resta sceglibile host per host.

## [Non rilasciato] — 2026-11-06 · Scansioni VA: si parte dal profilo, poi le reti

Per fare la stessa scansione su tre reti bisognava aprirle una per una e ripetere gli stessi passi, senza una vista d'insieme di cosa aveva ogni rete.

### Aggiunto
- **Pagina Scansioni VA** (gruppo Sicurezza): un profilo, le reti, poi Immediata, Pianificata o A finestra. Il profilo unisce la profondità Greenbone e i moduli di Edge; una voce il cui profilo manca sulla sonda si vede e non si sceglie. Le impostazioni restano della singola rete: il pannello VA Scan continua a servire per ritoccarne una.
- La colonna **Cosa cambia** dice rete per rete cosa succede, anche con l'immediata: il profilo moduli resta salvato sulla rete, quindi una pianificazione esistente lo usa dal giro dopo.
- Edge fa una scansione alla volta: le reti in più restano **in coda** e la pagina lo mostra. Una rete già in corso o in coda non si può scegliere, perché Edge ne accoderebbe una seconda.
- **Freno sugli impianti**: una rete con PLC, HMI, IoT, porte di campo o costruttori di campo non si sceglie e non parte, nemmeno chiamando la rotta. Al 72729 i PLC delle celle frigo sono spariti due volte durante una scansione: la coincidenza non è una prova, ma un clic su più reti non può passarci sopra. Vale solo per questa pagina: il pannello VA Scan e i piani già salvati restano come sono, e una rete mai rilevata non ha host da guardare.
- **Verifica formale** chiede la conferma dell'autorizzazione scritta del cliente, controllata anche dal server. L'esito è per rete, e «Riprova» agisce solo su quelle fallite.
## [Non rilasciato] — 2026-11-06 · Avanzamento per IP e host lenti nel pannello VA Scan

- A scansione aperta il pannello della rete dice quale IP è in analisi e da quanto, quali sono fatti e quali da fare: prima si vedeva solo a fine scansione, o entrando su Edge.
- Gli host lenti di una rete si vedono nello stesso pannello, con il comando per riportarli nella scansione e gli interruttori per escluderli e per riscansionarli in un job separato, tutti e due spenti di serie: al 72729 i PLC sono spariti durante una scansione, e un host lento può essere proprio un apparato che soffre. Cambiarli è da amministratore.
- Lo stesso avanzamento compare nella pagina Scansioni VA, una volta per ogni rete in corso.
- A finestra questi blocchi non compaiono: l'avanzamento c'è già e la regola degli host lenti non scatta.

## [Non rilasciato] — 2026-11-06 · Gli apparati si riconoscono da ciò che dicono di sé

Al 72729 due Cisco SG200-26 con SNMP spento stavano `unknown` e senza modello mentre si annunciavano col CDP ogni 60 secondi.

### Aggiunto
- **Annunci CDP/LLDP del trunk sugli host**: modello e firmware riempiti (mai sovrascritti) e categoria dall'attribuzione. L'host si trova per IP di gestione, poi per MAC del telaio; due host possibili vuol dire nessun legame. Serve il sensore di DA-Vul-can dalla 0.8.257; con uno più vecchio non cambia niente.
- **Levetta «Riconoscimento degli host sconosciuti»** (Opzioni, spenta di serie): ogni notte `-O` su al massimo 10 `unknown`, una volta ogni 30 giorni. Salta 9100, porte di campo e produttori di campo: `-O` manda pacchetti malformati.
- **Levetta «Riconoscimento dai vicini letti via SNMP»** (spenta di serie): è la decisione per cliente che l'ADR 0018 chiede perché una lettura in più cambi le classificazioni.
- La descrizione LLDP dei vicini si legge via SNMP (colonna 10): la tabella si leggeva già intera, nessuna lettura in più.

### Corretto
- Il testo di `-O` dà anche la categoria («Cisco SG200 or SG300 switch»), e un'ipotesi sotto il 95% non diventa sistema operativo.
- Un profilo che riempie solo campi, come `-O` senza script, ora rifà la classificazione: restava ferma fino alla scansione dopo.

## [Non rilasciato] — 2026-11-04 · Accesso Windows automatico e diritti chiari

- **Nuovo**: i rilievi di una scansione ancora aperta arrivano a mano a mano che gli host finiscono, senza aspettare la fine (anche di ore). La sincronia con la sonda li tiene in un giro «in corso» che sostituisce per intero a ogni passaggio; alla chiusura il giro prende i rilievi definitivi, e se una scansione chiude mentre la sincronia sta ancora girando il limite `since` scende apposta, altrimenti quei rilievi non sarebbero mai arrivati. Un giro che la sonda non dà più da 48 ore si chiude come parziale tenendo i rilievi degli host finiti. Una sonda senza le rotte nuove continua come prima. Richiede Edge dalla versione che le espone.

- **Nuovo**: `GET /api/networks/[id]/edge-scan/avanzamento` dà l'avanzamento per IP della scansione aperta di una rete (host finiti, in analisi e da quanto, da fare), letto dalla sonda e abbinato per CIDR. Con una sonda vecchia risponde «da aggiornare», non un errore. Il pannello arriva a parte.

- **Nuovo**: il pulsante «Attribuzione» della rete apre gli **IP contesi**: una riga per ogni dato su cui le fonti non concordano, una colonna per fonte, un clic sulla cella e quel valore diventa la scelta manuale dell'IP. L'anteprima mostrava solo il prima e il dopo, quindi una persona non poteva decidere guardando cosa dice ogni fonte. Si scelgono solo valori detti da una fonte; `compute` accanto a `compute.server` e `proxmox` accanto a `proxmox-server-solutions` non contano come contrasto.

- **Nuovo**: collector Infoblox (`infoblox-nios`) in sola lettura per reti, DHCP e DNS, da riga di comando. Era collaudato su un ramo a parte dal 03/11 e rischiava di invecchiare lì; non scrive ancora nulla nell'inventario, perché il modello dei dati va deciso prima.

- **Sicurezza**: PLC, HMI e apparati di campo restano fuori da ogni motore di Edge, anche quando DA-IPAM li riconosce solo dal costruttore: l'elenco va alla sonda col job di sincronia e il pannello della rete dice quanti sono. Il giro veloce non li prova più in TCP se tacciono. Dopo il 72729: celle frigo bloccate, PLC spariti due volte durante una scansione.

- **Nuovo**: lo scanner usa anche l'account dell'integrazione Active Directory e le credenziali SSH a chiave. L'account AD non entra nella lista della rete, così la discovery continua a non provarlo; una voce Windows legata alla rete ha la precedenza. Richiede Edge dalla 0.8.255.

- **Corretto**: se le credenziali non arrivano allo scanner lo dice il pannello della rete, con il motivo; prima restava nel log della sonda e la scansione partiva senza. Un legame che manca si rimanda da solo col job di sincronia, al massimo una volta al giorno perché accende Greenbone, e solo alle sonde dalla 0.8.249: quelle prima cancellerebbero il legame.

- **Nuovo**: nella scansione a finestra si sceglie quando i rilievi arrivano a Vulcan: a fine passaggio, a fine fascia o a ogni gruppo. Serve Scanner-Edge 0.8.240; le sonde più vecchie inviano a ogni gruppo e la scelta resta spenta.

- **Nuovo**: le scansioni non bloccano più la pagina. Il modale a tutto schermo è diventato un pannello in basso a destra, chiudibile in ogni momento, e il giro continua sul server. La nuova pagina **In esecuzione** (menu Sistema, col contatore) elenca scansioni e job in corso e gli esiti degli ultimi 5 minuti, e da lì si riapre l'avanzamento anche dopo aver cambiato pagina. Elenco in memoria: un riavvio del servizio lo azzera.

- **Nuovo**: una scansione si può fermare, dal pannello o dalla bacheca. I processi vengono uccisi, quello che è già stato scritto resta e **nessun host va offline** per un giro fermato. Vale anche per le scansioni dello scheduler; le interrogazioni di un apparato non si fermano.

- **Nuovo**: «Scoperta host», «Avanzata» e «Accesso agli host» girano sul server: chiudendo la pagina le fasi successive partono lo stesso. In bacheca sono una riga sola, con la fase in corso.

- **Corretto**: i giri dei profili di scansione ora escono dall'elenco dopo 5 minuti come gli altri.

- **Corretto**: l'avanzamento di una scansione si legge solo dal cliente che l'ha avviata.

- **Nuovo**: il pannello dice se il profilo assessment è **fuori sincrono**. Le copie sono due — una qui, una sulla sonda — e a eseguire è quella della sonda; finché si passa dalla pagina restano allineate, ma una modifica fatta fuori (a mano, o dall'interfaccia della sonda) le separava senza che nessuno lo notasse, e alla prima scansione veniva riscritta in silenzio. Il 05/11 sul 72729 le due dicevano cose diverse. Ora il `lookup` della sonda riporta il profilo che esegue davvero e il pannello, quando non combacia, lo scrive dicendo quale dei due vince. Con una sonda più vecchia, che quel campo non lo manda, non si dice niente invece di inventare un disallineamento.

- **Nuovo**: i profili assessment si capiscono dalla pagina. Nella tendina del pannello VA Scan c'erano quattro nomi muti — «Smoke interno», «Completo interno», «Safe esterno», «Validation plus» — e il catalogo dell'edge non porta nessuna spiegazione. Ora ogni voce dice quanti moduli esegue, e sotto la tendina compare la scheda del profilo scelto: a cosa serve, quando sceglierlo e l'elenco dei moduli con una riga ciascuno su cosa fanno davvero (impronta dei servizi, postura, SMB e LDAP anonimi, SNMP con le community di serie, posta, TLS, DNS, nomi pubblici). Un profilo o un modulo che l'edge aggiunge e DA-IPAM non conosce resta scegliibile e si descrive dai suoi moduli, dicendo che non è ancora descritto.

- **Corretto, e si vedeva in sala stampa**: il probe HTTP dell'attribuzione non tocca più la porta **9100**. È JetDirect raw: non parla HTTP e stampa su carta ogni byte che le arriva, così il 04/11 le otto stampanti del 72729 hanno stampato la riga di richiesta del probe (`GET / HTTP/1.1` con `User-Agent: DA-INVENT-probe/1.0`). Non si perde nessun dato: la 9100 non è fra le porte TLS, quindi lì non c'era nemmeno un certificato da leggere e quel tentativo non ha mai prodotto un rilievo.

- **Cambiato**: un MikroTik ha come sistema operativo **`network-os`**, non `linux`. RouterOS è un sistema operativo di rete e lo dice il prodotto stesso sulla porta 21 («MikroTik router ftpd 7.22»); prima si cadeva sul banner «Linux telnetd» della 23. Scelta di Riccardo (05/11). Riguarda i quattro router `192.168.40.165/167/168` e `192.168.4.171` dell'hub.
- **Nuovo**: i prodotti che si presentano per nome vengono riconosciuti. La stringa di versione che la scansione legge su una porta — «Proxmox Virtual Environment REST API 3.0», «Microsoft Windows RPC», «VMware ESXi», «Synology DiskStation», «MikroTik RouterOS», «HP ETHERNET MULTI-ENVIRONMENT» — diventa produttore, categoria e sistema operativo. Prima non la leggeva nessuno: un nodo Proxmox restava «sconosciuto» pur avendo scritto il proprio nome in archivio (provato da Riccardo il 05/11 su 79993-ipam-2, `192.168.99.2`: né il Proxmox `192.168.99.1` né il server Windows `192.168.99.71` venivano riconosciuti). **Vale anche all'indietro**: il dato è già negli host scansionati, basta il prossimo ricalcolo. Produttore e categoria vengono dalla prima porta che nomina un prodotto, il **sistema operativo da tutte**: sul PX-NAS `192.168.99.1` la 3128 dice «Proxmox Virtual Environment» (hypervisor, nessun sistema operativo) e la 22 «OpenSSH 10.0p2 Debian» (linux) — leggendo solo la prima l'host restava senza famiglia.

- **Corretto**: il peso di un'evidenza si riscrive quando la scansione la rivede. È una proprietà della sorgente, non della singola osservazione: prima restava quello del giorno in cui la riga era nata, quindi cambiare i pesi del motore non aveva effetto su ciò che era già in archivio — e la correzione dell'OS qui sopra sarebbe rimasta inerte su tutti gli host già scansionati.

- **Corretto, cosa vede il cliente**: il sistema operativo che nmap riconosce ora arriva in tabella. Il dato c'era in archivio e l'evidenza anche, ma il motore della classificazione le dava un peso tale che **da sola non poteva mai** decidere una famiglia (0,5 × 0,7 = 0,35 contro una soglia di 0,56): così ogni Linux senza SMB restava senza sistema operativo. Sul 72729 erano 9 host, sull'hub 31 su 378. Il peso dell'impronta nmap passa a 0,85 — sopra la soglia, ma sotto chi parla davvero col sistema operativo: se SMB o RDP dicono Windows e nmap dice Linux, vince Windows.
- **Nuovo**: nella lista di una subnet, dove la famiglia non è decisa si legge l'OS **grezzo** («HP iLO 4 or iLO 5», «Crestron XPanel control system»): vale più di una cella vuota. In Discovery la colonna «OS» è visibile di serie (chi ha già salvato le sue colonne la aggiunge da «Gestisci colonne»).
- **Nuovo**: VMware ESXi è riconosciuto come famiglia a sé dal testo del sistema operativo.
- **Cambiato**: la finestra «Attribuzione», quando non c'è niente da proporre, spiega perché — un'evidenza debole da sola non cambia una classificazione, e il valore letto resta visibile nella colonna «OS» — invece di lasciare un messaggio che si legge come «il pulsante non funziona».

- **Nuovo**: i profili di scansione riempiono anche l'apparato, non solo l'IP. Modello, seriale e firmware letti da un profilo arrivano all'apparato collegato all'host, **solo dove la colonna era vuota**; il seriale passa prima dal controllo che scarta le stringhe IEEE 1284 e i nomi di serie, perché è la chiave degli apparati fisici. Prova a vuoto sul 72729: su 22 apparati ne riempirebbe 3 di modello e 1 di seriale.
- **Nuovo**: colonna **«Da rivedere»** in Discovery, con la chip per filtrare e la conferma in blocco sulle righe scelte. Riccardo (05/11): «popolare quanto è vuoto e trovare un sistema per visualizzare i dati senza passare dalla scheda, anche solo un campo in tabella che dice che è richiesta una revisione». Confermare toglie il segno e **non cambia nessun valore**. La colonna è visibile di serie, in fondo a quelle di prima, e si sposta da «Gestisci colonne».
- **Nuovo**: il profilo legge tre script che prima buttava — `snmp-info` (produttore e, quando l'engine ID è in chiaro, il seriale: su un iLO di HPE `CZJ2291NHC`), `vmware-version` (versione e build di ESXi) e `ldap-rootdse` (dominio e nome del domain controller). Sul giro del 72729 erano 6 host su 13 a non dare nessun campo per questo motivo.
- **Corretto**: il testo degli script arriva con le entità XML non decodificate (una riga nuova è `&#xa;`): `snmp-sysdescr` restituiva tutto l'output come una riga sola e `upnp-info` non trovava più modello e produttore dopo la prima riga. Ora il testo si decodifica prima di leggerlo, e vale anche per i rilievi già in archivio.

- **Nuovo**: pagina «Cosa serve», dal pulsante nella pagina Active Directory: diritti degli account per WinRM, WMI e AD, script `Configura-Audit-DC.ps1`, comandi di sola lettura per i fallimenti e la configurazione degli eventi. Prima stavano in due finestre di guida. L'esempio dello script ora usa `svc-ipam-dc`, come la regola dei due account.
- **Cambiato**: le analisi di Edge fallite arrivano in DA-IPAM col motivo, in Impostazioni e nel pannello della rete. Prima passavano solo le riuscite: il 04/11 sul 72729 un'analisi fermata al 98% non lasciava traccia. Una fallita con rilievi diventa `parziale` e aggiorna solo gli host finiti, gli altri tengono i loro.
- **Cambiato**: la scansione prova da sola WinRM e WMI su ogni host e si ferma alla prima strada che riesce,
  con un motivo preciso per ogni esito (porte chiuse, firewall, password rifiutata, diritti mancanti).
  Riccardo (04/11): «testare sia winrm che wmi in automatico senza bloccarsi, non tanto per questo utente ma
  in generale». Un cliente con una sola delle due strade aperte deve avere l'inventario senza interventi.
  Le password errate o non verificabili contano come prima verso il tetto di 3 insuccessi, quindi nessun
  account in più si blocca.
- **Cambiato, cosa vede il cliente**: ogni prova di accesso ha un tetto di 20 secondi per strada, perché una macchina
  muta non deve fermare la scansione: una prova WinRM lenta può risultare firewall. Con la password non verificata WinRM
  usa solo NTLM, un logon solo: la catena completa ne farebbe fino a quattro, e su una macchina solo Kerberos in quel caso
  l'accesso non riesce. A ogni giro c'è un bind LDAP sul DC per ogni voce di dominio, una volta sola per utente e password:
  è la domanda che distingue una password errata da un diritto che manca. Con la password valida, dopo un rifiuto di
  WinRM si prova WMI, perché i diritti delle due strade sono diversi. Un timeout non toglie la validazione a una voce, e
  nemmeno un rifiuto col solo NTLM su una riga già validata: alza solo il fermo. Prima bastava una macchina spenta per
  perdere ciò che funzionava.
- **Cambiato**: la prova a mano di un legame WMI, o WinRM con una voce di dominio, ha gli stessi freni della scansione:
  una password già nota errata non si prova, al massimo 3 logon rifiutati in 15 minuti per utente, e prima si chiede al DC. Cinque
  clic su una password sbagliata bloccavano l'account.
  Lo stesso freno vale ora per il pulsante «Test» di una voce Windows di dominio, per «Cerca la credenziale» e per il «Test»
  di un apparato Windows, salvato o ancora da salvare: il Test ferma al terzo rifiuto in 15 minuti e dice fra quanto riprovare;
  la ricerca conta i logon errati per utente su tutti gli host, non per host, e se il DC dice che la password è errata non fa
  nessun logon sugli host. Resta fuori `/api/ad/kerberos`, la diagnostica dell'integrazione AD, con l'account
  dell'integrazione. SSH, SNMP e API come prima.
- **Cambiato, cosa vede il cliente**: con un'integrazione AD accesa ogni utente Windows conta come account di dominio, anche
  `mario` e `.\mario`: il bridge fa `kinit mario@REALM`, un logon vero sul DC, e prima passavano senza limite. Il limite di 3
  logon rifiutati in 15 minuti conta per utente solo i rifiuti: una prova riuscita, una porta chiusa o un errore senza logon
  non consumano posti, e un successo non azzera i rifiuti di un'altra password. Il «Test» di un apparato Windows ora è solo per gli amministratori: è un logon vero, e un
  account in sola lettura riceve un rifiuto. Un account locale senza integrazione AD non ha limiti, nemmeno sul legame WMI.
- **Cambiato**: la ricerca e il pulsante «Test» leggono l'errore di WinRM come la scansione. Una porta chiusa, pywinrm assente
  o un errore del servizio dopo l'autenticazione non contano e non escludono la voce; un timeout dopo l'avvio del bridge può
  nascondere un rifiuto, quindi conta, alza il fermo e lascia la validazione. Con la password verificata giusta un rifiuto
  dell'host è «diritti mancanti», anche nella prova del legame, e la validazione resta. Il successo di una password non azzera
  più i rifiuti di un'altra password dello stesso utente: la voce giusta faceva ripartire il conto di quella sbagliata a ogni
  host, e il limite non scattava mai.
- **Cambiato**: i diritti hanno una sola definizione, in due famiglie, «utente delle scansioni» e «sicurezza
  del dominio» (`src/lib/credentials/diritti.ts`); le guide dell'applicativo e i manuali la leggono.
  Riccardo (04/11): «deve essere chiara la definizione dei diritti dell'utente necessari per le scansioni».
  Tre guide si contraddicevano: la guida del DC chiedeva Administrators sul DC per WinRM mentre per leggere
  gli eventi bastano Event Log Readers e Remote Management Users, e il manuale WinRM dava Domain Admins come
  «necessario». Ora la regola è una: mai Domain Admins, e l'account delle scansioni (Administrators locale su
  PC e server) è separato da quello di sola lettura dei DC.
- **Aggiunto**: nella pagina Credenziali, ogni voce Windows ha «Diritti»: il pulsante «Controlla account» dice se la
  password vale e, per ogni diritto del catalogo, Sì, In parte, No o Non provato; sotto, quanti diritti mancano per
  ciascuno dei due account e «Copia richiesta per l'IT», una richiesta sola con un blocco per account e i comandi del
  catalogo (mai password). I gruppi dei DC si leggono da `tokenGroups` confrontando i SID: dentro ci sono i gruppi annidati
  e il gruppo primario. Con LDAP giù, senza integrazione AD o con un account locale lo stato è «Non provato», mai «No». Se
  l'account dell'integrazione è la voce stessa e la connessione non è cifrata non si fa il bind in chiaro; negli altri casi
  si entra come la sincronizzazione AD, quindi con StartTLS fallito la password dell'integrazione resta in chiaro in LAN
  come oggi. Sui PC non si prova niente al clic: lo stato viene dagli esiti delle scansioni, e «In parte» vuol dire che su
  alcuni host si entra e su altri mancano i diritti. Perché: Riccardo (04/11), «deve essere chiaro cosa abilitare per
  l'utente e cosa per la sicurezza del dominio».
- **Aggiunto**: «Accesso Windows per host» nella pagina Credenziali e nella Copertura: una colonna per WinRM e una per
  WMI (la stessa voce può entrare da una strada e mancare dei diritti sull'altra), una parola per esito, una sola
  azione dal catalogo, data dell'ultimo tentativo; paginata dal server, una query sola, solo per gli admin. La finestra
  delle credenziali di un host dice il motivo di ogni riga WinRM e WMI. Gli esiti stanno in una tabella loro,
  `accesso_windows_esiti`: anche un host che non ha righe fra le credenziali si vede, con le porte chiuse o la password
  errata. Prima `.207` del 72729 non compariva e la voce diceva «Nessun host provato» dopo una scansione.
- **Aggiunto**: i legami WMI si scelgono di nuovo nelle tendine e si provano a mano con la stessa query leggera
  della scansione (`runWmiIdentita`, solo lettura); un host che non risponde non fa passare il legame per fallito.
- **Corretto**: la prova del legame WMI non risponde più «non disponibile».
- **Corretto**: un host Windows per classificazione ma senza porte note risultava «porte chiuse» senza provare: ora un
  controllo TCP su 5985, 5986 e 135 dice quali porte rispondono, una volta per host, e il motore prova quelle. Se non risponde
  nessuna non parte niente, nemmeno LDAP o SMB. Un errore del database nel leggere le credenziali di un host non ferma più
  tutto il giro: è un errore di quell'host, e il resto va avanti.
- **Corretto**: un host o una voce cancellati durante il giro non fanno più fallire la scrittura degli esiti, e il riepilogo
  non trasforma in fallito un giro già finito: lo scrive nel registro. La password errata non sovrascrive gli esiti di porte
  chiuse, budget esaurito e nessuna voce, dove nessun logon è partito.
- **Corretto**: due guide scrivevano una password d'esempio in chiaro nel comando che crea `svc-ipam`; ora la
  password si legge con `Read-Host -AsSecureString`. Il messaggio d'aiuto del test di connessione non dice più
  che DA-IPAM usa solo WinRM.
## [Non rilasciato] — 2026-11-04 · Conteggio dei rilievi della sonda

- **Corretto**: `vuln_scan_runs.finding_count` si riallinea ai rilievi davvero scaricati a fine sincronizzazione (`lib/vuln/conteggio-rilievi.ts`). Il numero arrivava dalla sonda e veniva scritto così com'è, ma il suo conteggio comprende **solo i rilievi Greenbone**: esclude `nuclei:` e `controllo:`, che pure la sonda restituisce dentro lo stesso scan. Misurato sull'hub: il giro 124 dichiarava 1832 e ne aveva 2402 (Greenbone 1832, controlli 530, Nuclei 40); stesso scarto su 123, 122 e 121. Un giro di cui non abbiamo ancora scaricato i rilievi conserva il numero della sonda, invece di azzerarsi.
- **Corretto**: nel pannello della subnet l'ultimo scan diceva «N CVE». Sul giro 124, 2135 rilievi su 2402 sono di livello Log, cioè informativi: ora dice «N rilievi».
- **Nota**: il difetto a monte resta della sonda ed è annotato nel TASKS di DA-Vul-can. Dove quel numero si vede, DA-IPAM lo chiede alla sonda al volo (`/api/v1/networks/lookup`), quindi finché non è corretto di là resta sottostimato; la colonna in archivio invece ora è vera.

## [Non rilasciato] — 2026-11-04 · Profili di scansione: Approfondito e IoT/OT

- **Aggiunto**: due **profili di scansione** sugli host scelti nella lista della rete (pulsante «Profilo», attivo solo con una selezione, come «Accesso agli host»). **Approfondito**: riconoscimento del sistema operativo (`-O`), probe di versione piene e 30 script NSE di sola lettura — nome DNS, nome NetBIOS, dominio e build di Windows dalla 3389 (`rdp-ntlm-info`), certificato dalla 443 (`ssl-cert`), nome NetBIOS dalla UDP 137 (`nbstat`), impronta della chiave SSH, titolo e favicon delle pagine web, sysDescr SNMP, BMC dalla UDP 623. Niente credenziali. **IoT/OT**: porte di campo (Modbus 502, Siemens S7 102, EtherNet/IP 44818, BACnet UDP 47808, OPC UA 4840, DNP3, FINS, GE SRTP, MQTT 1883/8883, CoAP) con gli script che danno modello, firmware e **numero di serie** degli apparati di campo.
- **Aggiunto**: `parseNmapXml` raccoglie l'output di **tutti** gli script NSE, porta per porta e a livello host, appiattendo le table annidate. Prima leggeva solo `snmp-info` e buttava il resto: chiedere `--script=…` non produceva nulla.
- **Aggiunto**: tassonomia dell'attribuzione — radice **`ot`** (`plc`, `hmi`, `drive`, `rtu`, `io_remoto`, `gateway`) separata da `iot`. Prima un PLC e una lampadina smart finivano entrambi nella classe `iot`: ora Weintek dà `hmi`, CREVIS `plc`, gli azionamenti `rete_ot`. Sorgenti nuove `ot_probe` (dichiarativa per la categoria: una risposta S7 o CIP È il protocollo che si dichiara) e `rdp_ntlm`, fase `scan_profilo`.
- **Aggiunto**: tab **«Rilievi»** nella scheda dell'apparato (`/objects/[id]`), dove si vede cosa hanno letto i profili: una **tabella dei campi significativi** — campo, valore, lo script e la porta da cui arriva, quando è stato raccolto — non il dump grezzo di nmap. Compare solo sugli host che hanno almeno un rilievo, col numero dei campi accanto al nome. Due script che dicono lo stesso valore fanno una riga sola con tutte le fonti; due valori diversi dello stesso campo restano due righe, col più affidabile in cima. Gli script che hanno risposto senza dare nessun campo si elencano a parte invece di sparire. Riccardo (04/11): «devono essere riportati in tabella i rilievi — i campi significativi». La lettura è la **stessa** che riempie le colonne dell'host (`fattiDaScript`), quindi la tabella non può dire una cosa diversa da quella che è stata scritta.
- **Aggiunto**: tabella `host_profilo_rilievi` (un rilievo per script che ha risposto) e riempimento dei campi vuoti dell'host — modello, seriale, firmware, produttore, nome, sistema operativo. **Si riempie, non si sovrascrive**: un valore già presente non viene toccato, il rilievo grezzo si salva comunque.
- **Corretto**: i valori degli script non vengono più convertiti in numeri. Un numero di serie esadecimale come `0x60c12345`, che `enip-info` riporta sui PLC Allen-Bradley, diventava `1623270213`.
- **Corretto**: il testo libero degli script NSE non veniva mai letto (sta nell'attributo `output`, non in un nodo figlio): i lettori che ci si appoggiano — `nbstat`, `upnp-info` — restavano vuoti.
- **Nota**: nessuno script di categoria `intrusive` o `exploit`, in nessun profilo, e una prova lo verifica. Restano fuori `modbus-discover` (enumera gli unit ID) e `iec-identify`: su apparati di campo vecchi possono fare danno. Sulla 502 e sulla 2404 si vede la porta aperta, non si interroga.
- **Nota**: `-O` e la fase UDP vogliono i privilegi per i raw socket. Senza, il profilo **degrada e lo scrive nel registro del giro** invece di fallire in silenzio. Gli script che non sono presenti sulla macchina si filtrano e si dichiarano: con un nome di script inesistente nmap aborta l'intera scansione.
- **Nota**: `mqtt-subscribe` è incluso per scelta di Riccardo (04/11) e salva anche i messaggi del broker, cioè dati di processo del cliente, con un tetto di 2 KB per rilievo.

## [Non rilasciato] — 2026-11-04 · Dati stampanti via SNMP (Printer-MIB)

- **Aggiunto**: lettura stampanti via Printer-MIB (RFC 3805) + Host Resources — modello, seriale, contatore pagine, materiali di consumo (toner/inchiostro/tamburo) coi livelli %, vassoi, stato ed errori. Prima una stampante classificata mostrava solo i dati SNMP generici (sysDescr/modello/seriale). Collector `src/lib/devices/printer-acquisition.ts`, agganciato a `getDeviceInfo` quando l'apparato è una stampante; snapshot in `device_info.printer_inventory`.
- **Aggiunto**: tipo scheda «stampante» (`/objects/[id]`) con Panoramica (pagine, stato, materiali coi livelli, errori) e tab **Materiali e contatori** (barre colorate per colorante, vassoi, modello/seriale). Prima le stampanti cadevano nella scheda generica.
- La lettura parte con una scansione SNMP/Nmap/«Aggiorna» dell'apparato (non con la scoperta host). La Printer-MIB è standard: niente vincolo di vendor.

## [Non rilasciato] — 2026-11-04 · Detect dei vendor OT non classificati

- **Aggiunto**: riconoscimento di apparati OT che restavano `unknown` alla 72729. Dall'OUI: **Weintek** → HMI, **CREVIS** → PLC (remote I/O di campo), **Kronotech** (Zucchetti, terminali presenze/accessi) → IoT. Dalle porte, vendor-neutro: **Modbus TCP 502** e **EtherNet/IP 44818** → PLC. Regole builtin in `device_fingerprint_rules` (seed idempotente per gli hub esistenti) e nel classifier di fallback.
- **Corretto**: il `mac_vendor` ora concorre alla classificazione anche quando il device non ha SNMP né banner — prima un apparato riconosciuto solo dall'OUI di un vendor fuori elenco non veniva toccato dalle regole testuali.
- **Nota**: l'OUI **Microchip Technology** non classifica da solo (è un OUI di chip — LAN8xxx, moduli WiFi — montato da device di terzi): questi apparati si classificano solo dalle porte (es. Modbus 502 → PLC), non dal vendor.

## [Non rilasciato] — 2026-11-04 · Detect OT: la categoria arriva dall'OUI

- **Corretto**: Weintek, CREVIS, Kronotech, Control Techniques e Vacon ora prendono una categoria dall'OUI. L'attribuzione v2 è l'unico motore che scrive `hosts.classification`, e dall'OUI prendeva solo il produttore: alla 72729 restavano 30 apparati `unknown` anche con le regole di fingerprint attive, perché quel percorso vede «Weintek HMI» ma non scrive la classe. Microchip resta fuori: è un chip montato da terzi.

## [Non rilasciato] — 2026-11-04 · Stampanti: seriale e part number veri; regole OT sulle appliance

- **Corretto**: seriale delle stampanti. Il profilo `hp_printer` leggeva la stringa IEEE 1284 («MFG:HP;CMD:…»), `epson` e `printer_generic` il nome della stampante. Alla 72729 il seriale vero rispondeva su 9 stampanti su 10, ma il finto non era vuoto e bloccava ogni ripiego; due ET-5805 avevano lo stesso «seriale», che è la chiave degli apparati fisici. Le righe di serie degli hub già installati si correggono all'avvio, le modifiche dell'utente restano.
- **Aggiunto**: part number delle HP (`…11.2.4.3.1.10.0`, es. W1A29A), mostrato in Gestione e nei Materiali; modello preciso da `hrDeviceDescr`; firmware HP; profilo `kyocera`. Epson e Kyocera il part number via SNMP non lo espongono.
- **Corretto**: un seriale finto già salvato non blocca più la scansione: il seriale vero lo sostituisce.
- **Corretto**: le regole OT (Weintek, CREVIS, Kronotech, Modbus, EtherNet/IP) della 0.9.959 stavano solo nel seed di `db.ts`: le appliance seminano da `db-hub.ts` e non le avevano. Una prova confronta i due seed.

## [Non rilasciato] — 2026-11-04 · Marca rilevata degli apparati sotto «Altro»

- **Aggiunto**: nella tab Gestione la riga «Marca» per gli apparati sotto «Altro», ricavata da ciò che la scansione sa già. Riccardo (04/11): il GS1900 è uno Zyxel. La piattaforma dice come si legge un apparato, non chi lo produce: la marca si mostra senza toccare il CHECK di `network_devices.vendor`, così una marca nuova non chiede una ricostruzione della tabella su ogni appliance.
- **Corretto**: il campo Piattaforma stampava lo slug grezzo (`other`, `hp`), ora il nome («Altro», «HPE»). L'intestazione della scheda mostra la marca senza ragione sociale.

## [Non rilasciato] — 2026-11-04 · Zyxel GS1900 e switch di marche fuori elenco

- **Aggiunto**: profilo SNMP `zyxel_gs1900` (modello, seriale e firmware dagli OID Zyxel) e riconoscimento come switch dal sysObjectID. Alla 72729 il GS1900-48HP rispondeva, ma nessun profilo lo conosceva e l'ENTITY-MIB ha il telaio all'indice 67108992, non 1: modello e firmware restavano vuoti.
- **Aggiunto**: profilo prodotto `generic_switch` sotto la piattaforma «Altro». Prima «Altro» non offriva nessuno switch: il GS1900 era stato creato come HP ProCurve, classificato server, e la scheda non aveva le tab Porte, VLAN e Vicini pur con i dati già letti. Uno switch sotto «Altro» si interroga come switch, non come Linux.
- **Corretto**: il duplex si legge da EtherLike-MIB quando la MAU-MIB manca; sul GS1900 era nullo su tutte le porte.
- **Corretto**: un root STP che non è un BridgeId di 8 ottetti resta sconosciuto, con la sua porta. Il GS1900 lo scrive come testo e usciva un id senza senso, con la porta radice 52 su uno switch a 50 porte.

## [Non rilasciato] — 2026-11-03 · Contesto integrazione Infoblox

### Documentazione

- Aggiornata la consegna infrastruttura con fonti del collector Infoblox, contratto DDI, collaudo completo e vincoli del modello reti/DHCP: serve a integrare il codice senza confondere viste o importare dati implicitamente. Nessuna modifica funzionale.

## [Non rilasciato] — 2026-11-03 · Wazuh: due verifiche TLS; rete dell'appliance verso DA-Link

- **Aggiunto**: verifica TLS dell'indexer (9200) separata da quella della Manager API (55000), PR #59. Su
  DA-WAZUH la 55000 ha il certificato pubblico e la 9200 quello della CA interna di Wazuh: con una casella
  sola si spegneva la verifica anche dove si poteva fare. Mai salvata, vale come quella della Manager API,
  quindi le installazioni di oggi non cambiano. Anche la salute del modulo usa la verifica dell'indexer.
- **Aggiunto**: il segnale verso DA-Link porta la rete dell'appliance (interfaccia, IP/prefisso, gateway,
  DNS), rifatto su dev dalla PR #49. Riccardo (29/10): DA-Link deve sapere come raggiungere le
  installazioni e con che IP; DA-Link lo accettava già, DA-IPAM non lo mandava.

## [Non rilasciato] — 2026-11-03 · Collector Aruba AOS-CX

### Aggiunto

- Pubblicato il collector dedicato `aruba-cx`, già collaudato su 6100 JL675A / PL.10.12.0006: identità, porte, VLAN, FDB, LLDP, MSTP, PoE, temperature e rete tramite SSH. Dati non letti espliciti; LACP popolato da completare. Nessuna attivazione implicita o gestione firmware.

## [Non rilasciato] — 2026-11-03 · Sicurezza del dominio: in elenco solo i DC scelti

- **Corretto**: l'elenco delle letture dei DC (pagina Sicurezza del dominio e grafici senza Wazuh)
  mostrava tutti i DC con una riga in `dc_lettura`, anche quelli non più scelti, con errori di giri vecchi.
  Su 70151 se ne leggevano 2 e l'elenco ne mostrava 11, tutti rossi. Ora mostra solo i DC scelti. Le righe
  degli altri DC restano nel DB e il loro cursore riparte se si riscelgono (chiesto da Riccardo il 03/11).
- **Corretto**: dal secondo giro la lettura di un DC chiedeva gli eventi «dal più vecchio» (`-Oldest`) e Windows
  scorreva tutto il registro Sicurezza dall'inizio. Su GAMODCOP01 di 70151 non finiva nemmeno in 270 s, a ogni
  giro. Ora si legge dal più nuovo indietro e ci si ferma al record del cursore, messo nella query come confine;
  poi si tengono i più vecchi fino al massimo per giro, così il cursore non salta eventi.
- **Corretto**: una lettura andata in timeout lasciava aperta la shell WinRM sul DC (fino a 2 ore). Su
  GAMODCOP01 se ne erano accumulate 23 e il DC rifiutava le nuove sessioni. Ora il bridge chiude sempre la shell,
  anche quando viene fermato, e lo script sul DC si ferma da solo dopo 200 s (sotto i 270 del bridge) senza
  saltare eventi.

## [Non rilasciato] — 2026-11-02 · Vault: OpenBao tolto dal codice

### Tolto

- **OpenBao**: il backend (`openbao.ts`), la copia una tantum verso DA-Link e la riga «Credenziali da OpenBao» nelle
  Opzioni. Le password dell'hub stanno solo in DA-Link (`DA_VAULT_DALINK=1`). Se `DA_VAULT_OPENBAO=1` è rimasto nel
  file, l'avvio lo rifiuta col motivo «OpenBao è stato tolto il 02/11, usa DA_VAULT_DALINK=1» e le scansioni restano
  in pausa finché non si toglie la riga.

### Cambiato

- La migrazione delle credenziali cambiate dalla pagina si chiama ora `scripts/da-vault-migra-verso-dalink.ts` e va
  solo verso DA-Link. `/api/vault/stato` dà il vault remoto sotto `remoto` (prima `openbao`).

## [Non rilasciato] — 2026-10-29 · Vault: condizioni prima di accendere DA-Link

### Cambiato

- **Migrazione col backend acceso**: `scripts/da-vault-migra-openbao.ts` scrive in DA-Link se è acceso
  `DA_VAULT_DALINK=1` (in OpenBao come prima a interruttori spenti o con `DA_VAULT_OPENBAO=1`). Serve perché una
  credenziale cambiata dalla pagina torna sulla colonna finché la migrazione non la riporta nel vault: con DA-Link
  acceso niente la riportava. Dopo ogni scrittura rilegge la voce da DA-Link e rimette il riferimento solo se torna uguale.
- **24 ore per voce** nella cache di DA-Link: una voce rimandata sempre malformata non resta più senza scadenza.
  Prima del primo giro la cache non si usa (come in DA-Vul-can).

## [Non rilasciato] — 2026-10-29 · Vulnerabilità: rilievi riagganciati agli host scoperti dopo

- **Corretto** — un rilievo della sonda si agganciava all'host per IP solo all'arrivo: se la sonda
  aveva scansionato prima che DA-IPAM scoprisse la rete, restava «senza match» per sempre (prova
  79994-ipam-3). Ora a ogni sincronia si riagganciano quelli liberi, se l'IP è di un host solo.

## [Non rilasciato] — 2026-10-29 · Vulnerabilità: la fonte dice lo strumento (Edge-G, Edge-N, Edge-C)

- **Cambiato** — dalla sonda DA-Vul-can 0.8.208 arrivano anche i rilievi di Nuclei e dei controlli in
  più, oltre a Greenbone; la colonna «Sorgenti» diceva «Edge» per tutti. Ora dice Edge-G (Greenbone),
  Edge-N (Nuclei), Edge-C (controlli), letto da `nvt_oid` come lo scrive la sonda (`fonteEdgeSql`), e
  il filtro ha un bottone per ciascuno. Scelta di Riccardo («va bene edge-G edge-N edge-C»).

## [Non rilasciato] — 2026-10-29 · Vault: backend DA-Link (spento)

### Aggiunto

- **Backend `dalink` del vault** (`src/lib/vault/dalink.ts`): con `DA_VAULT_DALINK=1` le password si chiedono a
  DA-Link (sulla 8443, gettone `DALINK_VAULT_GETTONE`, certificato verificato per impronta `DALINK_VAULT_IMPRONTA`)
  invece che a OpenBao, che DA-Link sostituisce (vault semplice, decisione di Riccardo del 27/10). Stessa interfaccia
  `SecretStore`: lettori e scrittori dei segreti non cambiano. Cache in memoria fino a 24 ore: se DA-Link non risponde
  si tiene quello che si ha, mai «non ci sono password». I due interruttori insieme sono rifiutati. Spento di serie.
- **`scripts/da-vault-copia-verso-dalink.ts`**: copia e verifica voce per voce da OpenBao a DA-Link (passo 7), a vuoto
  di serie, mai i valori a schermo. Piano: DA-Link `docs/superpowers/plans/2026-10-29-vault-passo6-app.md`.

## [Non rilasciato] — 2026-10-29 · Active Directory nella pagina Opzioni

### Aggiunto

- **Active Directory nelle Opzioni**: una levetta per ogni integrazione (la accende o la spegne, e accesa garantisce la sincronizzazione automatica) e la riga «Sincronizzazione Active Directory», una per tutte le integrazioni, con acceso/spento e ritmo (1, 6, 12 o 24 ore). Il job `ad_sync` non compare più fra i job generici e i rimandi dalla pagina dei job portano a questa riga. Senza integrazioni c'è la riga che porta ad aggiungerne una. Perché: Riccardo (29/10) «sarebbe comodo averla nella pagina delle opzioni».

## [Non rilasciato] — 2026-10-29 · Active Directory: sincronizzazione anche se accesa dopo, interruttore in vista

### Corretto

- **Accendere un'integrazione AD da «Modifica» crea la sua sincronizzazione automatica** (`ad_sync`, ogni 6 ore), come già alla creazione. Su un'appliance (29/10) l'integrazione era stata salvata spenta e accesa dopo: risultava «abilitata» ma il job non c'era, quindi l'AD non si aggiornava più da solo. La funzione sta in `src/lib/ad/sincronizzazione.ts` e la usano le due rotte.

### Cambiato

- **Interruttore «Abilitata» accanto a «Test»** nella pagina Active Directory, con segno e fondo (✓ Abilitata su verde pieno, – Disabilitata tratteggiato): prima lo stato era un badge e si cambiava solo da «Modifica», così una spunta dimenticata non si vedeva (Riccardo, 29/10).

## [Non rilasciato] — 2026-10-29 · Login senza indirizzo interno

### Corretto

- **Il rimando al login non porta più `callbackUrl=https://0.0.0.0:3001/`** nella barra del browser: era l'indirizzo interno del server dietro nginx, aggiunto da NextAuth (visto il 29/10 sulla 79994-ipam-4 preparata per il video). Ora il rimando a `/login` lo fa `authorized` di `auth.config.ts`, senza parametri: la pagina di login non li usava.

## [Non rilasciato] — 2026-10-28 · Reti viste sul trunk nel wizard

### Aggiunto

- **Il passo «Subnet» del wizard propone le reti viste dalla sonda trunk**: sotto la rete nativa, ogni rete del trunk con VLAN, gateway, dispositivi visti e da dove viene la maschera; si spunta, si correggono nome, rete e gateway, e «Crea rete» la crea insieme alla nativa (stesso router, DNS e credenziali), con gli host già visti sul trunk. Le reti già in DA-IPAM restano in elenco, segnate. Pulsante «Rileggi il trunk». API `/api/onboarding/reti-trunk`. Perché: si saltava un passaggio dopo l'installazione (Riccardo, 28/10).
- **Dopo la prova reale sul Proxmox 40.6 (28/10, VM 79994-ipam-2, 13 VLAN)**: il gateway dedotto dall'ARP non si precompila più (cambiava fra una lettura e l'altra) e si mostra come «gw?» (in grigio, col perché al passaggio del mouse); la stessa rete vista su due VLAN si segna «▲ dubbia» su quella con meno dispositivi (un QNAP con due indirizzi); la rete nativa ha il campo «VLAN» proposto dalla sonda (l'appliance stava sulla VLAN 40 e la rete nasceva senza).
- **Lettura della sonda accesa da sola** su un'installazione da un cliente con la sonda sulla stessa VM (`accendiLetturaSeSondaLocale`), se nessuno l'ha mai scelta in Opzioni: uno «spento» a mano resta spento; con più clienti resta a mano.

### Corretto

- `fs.existsSync` passa da `esiste()` di `src/lib/percorsi.ts`: scritto nel modulo con un percorso da ambiente, faceva tracciare `data/` alla build.

## [Non rilasciato] — 2026-10-28 · Host spariti da più di 90 giorni fuori dalle vulnerabilità

### Corretto

- **I rilievi di un host non visto da più di 90 giorni non sono più attuali**: né il discovery (`hosts.last_seen`) né una scansione l'hanno visto da 90 giorni, quindi esce dalla pagina Vulnerabilità, dall'elenco host, da patch, cruscotto ed esportazioni; resta nell'archivio (pulsante «precedenti»). Per Wazuh vale l'ultimo contatto dell'agente (`last_keep_alive`); senza nessuna data non si nasconde nulla. Perché: sulla 533 StefanoNB mostrava una vulnerabilità sfruttata di giugno, host mai più visto (Riccardo, 28/10). Le prove con date fisse sono diventate relative, altrimenti scadrebbero.

## [Non rilasciato] — 2026-10-27 · Rilievi attuali per host, non per rete

### Corretto

- **`vuln_findings_attuali` e la pagina Vulnerabilità ragionano per host**: per ogni IP valgono i rilievi della sua ultima scansione buona, cioè l'ultima in cui l'IP compare con almeno una riga (anche solo informativa). Un host spento all'ultima scansione tiene i rilievi della precedente; un rilievo sparisce solo quando una scansione successiva dello stesso IP non lo trova più. Indice `idx_vuln_findings_ip_run`. Perché: la 0.9.922-0.9.923 prendeva l'ultima scansione della rete e un host spento in quel momento perdeva i suoi rilievi (Riccardo, 27/10 sera).

## [Non rilasciato] — 2026-10-27 · Rilievi attuali anche in elenco host, scheda, patch e cruscotto

### Cambiato

- **Vista `vuln_findings_attuali`** (solo l'ultima scansione buona di ogni rete): la leggono i conteggi dell'elenco host e della discovery, la scheda dell'host, il dettaglio di una CVE, le pagine Patch (CVE, host, dispositivo), il motore delle patch e il cruscotto. `vuln_findings` resta l'archivio storico. Perché: Riccardo, 27/10 sera, «le CVE superate dagli aggiornamenti non dovrebbero essere visualizzabili, servono solo a livello storico».

## [Non rilasciato] — 2026-10-27 · Vulnerabilità: di base solo l'ultima scansione

### Cambiato

- **La pagina Vulnerabilità (per CVE e per host) mostra di base solo i rilievi dell'ultima scansione buona di ogni rete**; quelli delle scansioni superate con «Mostra anche le scansioni precedenti». Una scansione fallita non nasconde l'ultima buona. Perché: sulla 533 la pagina mescolava rilievi da maggio a ottobre (Riccardo, 27/10 sera: «di base devono essere visualizzate quelle presenti nell'ultima scansione e le precedenti solo con la pressione di un pulsante»).

## [Non rilasciato] — 2026-10-27 · Sistema operativo degli host all'edge

### Corretto

- **Con /networks/ensure gli host vanno all'edge col sistema operativo** (`os_info`): l'edge non ne sapeva niente mentre DA-IPAM ne conosce diversi (Riccardo, 27/10 sera). L'edge lo legge dalla 0.8.189; le versioni prima ignorano il campo.

## [Non rilasciato] — 2026-10-27 · Trunk: anche la rete senza VLAN prende i MAC

### Corretto

- **Una rete senza VLAN prende host e MAC dalle osservazioni senza tag (VID 0, la nativa del trunk)**. Perché: sulla VM 999 (0.9.919) le reti con VLAN si sono riempite (VLAN 4: 43 host su 43 col MAC; VLAN 6: 12 su 12), ma la nativa 192.168.40.0/24 aveva 42 host e nessun MAC pur con 43 osservazioni senza tag.

## [Non rilasciato] — 2026-10-27 · Reti dal sensore trunk con host e MAC

### Corretto

- **Le reti con VLAN prendono host e MAC dal sensore trunk**: dopo ogni lettura (ogni 2 minuti) le osservazioni dello stesso VID con un IP della rete diventano host se mancano, o completano il MAC (e produttore e nome) se manca. Un MAC già presente non si tocca: quello dell'ARP del router o dello scan resta la fonte. Solo osservazioni degli ultimi 30 giorni. Perché: sul mini PC dimostrativo (72729-ipam, 27/10) le reti aggiunte dal trunk restavano senza host e, nelle VLAN senza tabella ARP del router, senza MAC; le osservazioni finivano solo in `mac_ip_mapping` (`src/lib/trunk/host-dal-trunk.ts`).
- **«Porta in DA-IPAM» fa prima un giro ARP sul VID** (la sonda usa `arp-scan` col tag e senza IP), aspetta che la sonda finisca (al massimo 90 s), legge il trunk e crea la rete con gli host trovati; il messaggio dice quanti. Se la sonda non risponde la rete entra lo stesso con gli host già osservati (`src/lib/trunk/aggiungi-rete.ts`). Richiesta di Riccardo del 27/10.

## [Non rilasciato] — 2026-10-27 · Vault semplice, passo 1: il formato KDBX

### Aggiunto

- **`src/lib/vault/kdbx.ts`**: il formato comune dei vault Domarc (archivio KDBX 4, AES-256, Argon2id 64 MiB / 3 / 2, aperto dal solo key file: con il `.kdbx` e il file chiave KeePassXC apre tutto). Voci a gruppi annidati per percorso (`clienti/<codcli>/<sistema>/<servizio>`), storico di 10 versioni, controllo di versione per le scritture, un solo scrittore, salvataggio atomico con la copia di prima. Lo stesso contratto è in DA-Link (`dalink/vault_kdbx.py`): le prove aprono un archivio scritto da ciascuno dei due. Non ancora usato dall'app: arriva con i passi 6 e 8 del piano.

## [Non rilasciato] — 2026-10-27 · Prova del trasporto Zabbix indipendente dal carico della macchina

### Corretto

- **«Connessione che non completa il TLS»** (`zabbix-lettura/__tests__/trasporto.test.ts`) non misura più l'orologio: `Date.now() - t0 < 1_500` è fallito a 19,9 s nel cancello prima della promozione, col Mac a carico 24. Quale limite scatta lo dice già il messaggio (apertura, non totale); il limite totale ora è di 120 s, così un limite di apertura rotto non si nasconde, e un `timeout` di 30 s sulla prova ferma un blocco. Vista fallire rompendo il limite di apertura nel codice.

## [Non rilasciato] — 2026-10-27 · Next.js 16.4.2 senza leggere `data/` in build (sicurezza)

### Sicurezza

- **Di nuovo Next.js 16.4.2**, per le due RCE non autenticate e il DoS della 16.1.6 (GHSA-673q-mjm6-r5xr, CVE-2026-96889, CVE-2026-94482), stavolta con la build che non tocca i dati.

### Corretto

- **La build non traccia più `data/`.** Il meccanismo, misurato su un'app minima: Turbopack 16.4 fa di ogni `path.join(…)`/`path.resolve(…)` scritto in un modulo un riferimento a file, e con un pezzo fisso e uno variabile (`path.join(TENANTS_DIR, `${codice}.db`)`, ma anche `path.join(os.tmpdir(), `${x}.db`)`) un glob su tutto il progetto; lo stesso fa una chiamata `fs` su un valore misto, come `ambiente || "/var/backups/…"`, un elenco con percorsi assoluti accanto a valori ignoti o il ripiego `|| ""`. I file trovati li legge: per questo la memoria cresceva coi dati e `turbopackIgnore` su `process.cwd()` non bastava (il glob nasce anche da un prefisso ignoto). Correzione: `src/lib/percorsi.ts` con `unisci`/`risolvi`, che passano i pezzi a `path` dagli argomenti di un altro modulo, dove l'analisi non li vede; usate al posto di `path.join`/`path.resolve` in tutto `src/` (51 file, stesso comportamento), più tre valori misti resi opachi (radice delle copie in `backup/engine.ts`, certificato dell'appliance in MeshCentral, `krb5.conf` in Kerberos) e `find-bridge-python.ts`. Misure sul Mac con file finti in `data/tenants` e `data/backups`: prima 441 rotte su 454 tracciavano `data/`, dopo nessuna; picco della build 3,4 GB con 18 GB di dati finti, come senza dati. Su un'app minima: 0,9 GB senza riferimenti, 3,8 GB con 4 GB finti tracciati, e `outputFileTracingExcludes` non cambia niente (toglie i file dall'elenco dopo averli letti).

### Aggiunto

- **Due freni perché non torni.** ESLint vieta `path.join`/`path.resolve` (e `import { join, resolve } from "path"`) in `src/` fuori da `percorsi.ts` e dalle prove. `scripts/controlla-tracciamento.mjs` gira come `postbuild` di `npm run build` (quindi anche in `scripts/update.sh`): se un `.nft.json` elenca file sotto `data/` o `DA_INVENT_DATA_DIR` la build fallisce con le rotte colpevoli, e fallisce anche se non trova niente da guardare. Le forme miste con `fs` non le vede ESLint: le ferma questo controllo, purché nella `data/` di chi costruisce ci sia qualcosa.

## [Non rilasciato] — 2026-10-27 · Next.js torna a 16.1.6 (la build della 16.4.2 non sta in memoria sull'hub)

### Annullato

- **Next.js 16.4.2 → 16.1.6.** Sull'hub (VM 533) la build della 16.4.2 è stata uccisa per memoria esaurita, con 12 GB e poi con 20 GB: Turbopack 16.4 legge i database di `data/` (54 GB fra `tenants/` e `backups/`) attraverso `resolveDataDir()`. Prova sull'hub: la stessa build senza `data/` passa in 1'46" con 3,3 GB di picco; con `data/` montata in sola lettura viene uccisa al limite di 8 GB. `/* turbopackIgnore: true */` sui `path.join(process.cwd(), "data")` toglie `data/backups` ma non `data/tenants` (441 rotte nei `.nft.json`): correzione da studiare fuori produzione. Le falle della 16.1.6 (GHSA-673q-mjm6-r5xr, CVE-2026-96889, CVE-2026-94482) restano aperte finché la 16.4 non si costruisce sull'hub e sulle appliance.

## [Non rilasciato] — 2026-10-27 · Next.js 16.4.2 (sicurezza)

### Sicurezza

- **Next.js 16.1.6 → 16.4.2.** La 16.1.6 era esposta a due esecuzioni di codice da remoto senza autenticazione (avviso di Next.js del 14/10/2026: GHSA-673q-mjm6-r5xr nelle funzioni «use cache», CVE-2026-96889 nell'ottimizzazione delle immagini SVG) e a un DoS dei Server Actions (CVE-2026-94482); corrette dalla 16.4.1, la 16.4.2 è quella già in DA-Vul-can. Solo `next`: `eslint-config-next` resta 16.1.6, perché la 16.4.2 porta `eslint-plugin-react-hooks` 7.1.1 con 14 errori nuovi da sistemare a parte. Lint (0 errori, 72 avvisi come prima), `tsc`, build e 6.150 prove verdi.

## [Non rilasciato] — 2026-10-25 · Schede grandi e visibili (SchedePagina)

### Cambiato

- **Le schede di «Reti dal trunk» ora si vedono.** Le schede `Tabs` di shadcn erano alte 32 px con testo grigio: Riccardo non le trovava («due pulsantini microscopici»). Nuovo mattone `SchedePagina` in `console.tsx`: una colonna per scheda a tutta larghezza, titolo a 16 px, una riga con cosa contiene (allarmi, esposizioni, novità; VLAN e indirizzi), segno ✕ degli allarmi gravi; la scheda scelta ha il fondo navy e la barra ciano. Regola in `docs/STILE-UI.md`: per dividere una pagina si usa `SchedePagina`, non `Tabs`; oltre 4 parti, voci di menu separate.

## [Non rilasciato] — 2026-10-25 · Reti dal trunk in due schede

### Cambiato

- **Reti dal trunk divisa in due schede**, «Sicurezza della rete» (prima, con le tessere Allarmi/Esposizioni e i rilievi) e «VLAN e reti» (tessere VLAN/IP, VLAN, reti, dettaglio, indirizzi). Barra della sonda e stato della lettura restano sopra, comuni. Su richiesta di Riccardo: in una pagina sola era troppo lunga. La scheda sta nell'indirizzo (`#sicurezza`, `#reti`); quella della sicurezza mostra il numero degli allarmi gravi.

## [Non rilasciato] — 2026-10-25 · Reti dal trunk: rilievi di sicurezza dalla sonda passiva, voce nel gruppo Sicurezza

### Aggiunto

- **Pannello «Sicurezza della rete» in Reti dal trunk.** A ogni lettura del sensore (ogni 2 minuti) DA-IPAM confronta quello che la sonda vede sul trunk con inventario, reti e sorgenti DHCP, e tiene i rilievi in `rete_rilievi` (`src/lib/trunk/rilievi.ts`, regole pure e provate). Allarmi: server DHCP non previsto (grave se in una VLAN ce n'è più d'uno), IP conteso da due schede (grave se è il gateway; MAC virtuali VRRP/HSRP esclusi), indirizzo fuori dalla sua rete. Esposizioni: apparati che usano LLMNR/NetBIOS, stesso MAC in più VLAN, switch che si annunciano con CDP/LLDP. Novità: apparati non in inventario (MAC casuali a parte), VLAN che passano sul trunk senza una rete in DA-IPAM. Un rilievo si chiude da solo quando la condizione sparisce; «Prendi in carico» resta. Nessun pacchetto in più in rete: sono gli stessi broadcast, multicast e ARP che il sensore legge già.
- Server DHCP per VLAN (`trunk_vlan.server_dhcp`, da `/vlan`) e vicini CDP/LLDP (`trunk_vicini`, da `/vicini`; dall'edge con DA-Vul-can v0.8.164) copiati nel DB del tenant. Nell'elenco degli indirizzi un segno per i rilievi aperti su quel MAC.
- La colonna `fonte` dei rilievi lascia la porta aperta a una futura sonda con porta specchio.

### Cambiato

- **«Reti dal trunk» passa dal gruppo Network al gruppo Sicurezza** (Riccardo, 25/10), con il numero rosso degli allarmi gravi da prendere in carico. L'indirizzo della pagina resta `/arp-table/trunk`. Le tessere in alto mostrano prima allarmi ed esposizioni.

## [Non rilasciato] — 2026-10-24 · Configurazione iniziale: rete dell'appliance proposta e passi a schede

### Aggiunto

- **La prima subnet parte dalla rete dell'appliance.** Il wizard legge interfacce, rotta predefinita e `resolv.conf` della macchina (`src/lib/onboarding/rete-appliance.ts`, puro e provato) e riempie CIDR, gateway e DNS della prima subnet, il DNS predefinito e, se c'è un dominio di ricerca, dominio e Base DN di Active Directory. Sceglie l'interfaccia di `APPLIANCE_LAN_IP`, poi quella della rotta predefinita; Docker, NetBird (`wt0`), WireGuard e link-local esclusi. Solo proposte: si scrive con «Crea rete», e una rete o un DNS già salvati non si toccano. Nel passo Router un pulsante offre il gateway come router (non precompilato: senza credenziale fermerebbe «Avanti»).
- **Passi a schede.** In testa al wizard le cinque schede (Credenziali, Router, DNS, Active Directory, Subnet) con la spunta su ciò che è già salvato; si salta a qualunque passo. Lasciando un passo i suoi dati si salvano: andando avanti un errore ferma, andando indietro si va comunque con un avviso. «Crea rete» salva comunque router, DNS e AD prima di creare la rete.

## [Non rilasciato] — 2026-10-23 · da-vault: archivio a slot, «Mostra password», KeePass, OpenBao per l'hub (tutto spento di serie)

### Aggiunto

- **Archivio locale a slot (appliance dei clienti, `DA_VAULT_LOCALE=1`, spento di serie).** Oggi le credenziali sono cifrate con `ENCRYPTION_KEY`, che sta in `.env.local` accanto ai dati: chi ha il disco ha tutto. Con l'interruttore acceso la chiave dei dati è casuale ed esiste solo dentro gli slot age: passphrase del cliente, chiave Domarc (recupero, D3/D5), TPM della macchina (si sblocca da sola all'avvio). Ogni `encrypt()` dell'app passa da lì, senza toccare i chiamanti (ADR 0034). Senza TPM l'archivio resta **bloccato**: banner in testa alle pagine, scansioni in pausa col motivo, sblocco con la passphrase in **Impostazioni › Vault**.
- **Ricifra** (`scripts/da-vault.ts ricifra`): dalla chiave di `ENCRYPTION_KEY` a quella degli slot, a vuoto di serie, `--applica` esplicito; tutto o niente per database, verificata col lettore unico delle credenziali, poi `VACUUM`. Ripetibile; dopo un crash ogni valore resta leggibile.
- **«Mostra password»** nella pagina Credenziali (D2): solo admin, con la **verifica in due passaggi dell'utente collegato** (ADR 0023), non con la passphrase del cliente; vale 5 minuti. Ogni visualizzazione va nel registro con utente e ora, e il cliente lo legge in Impostazioni › Vault («Chi ha visto cosa»).
- **«Esporta in KeePass»**: un file KDBX 4 (Argon2id) con tutte le credenziali, che si apre con la passphrase del cliente più un key file tenuto nell'archivio. È l'indipendenza del cliente da Domarc, senza un secondo archivio vivo.
- **`scripts/da-vault-recover.ts`** (reset-password, export-keyfile, rotate) con la chiave privata Domarc **solo dallo stdin**, un ticket obbligatorio e una riga per uso in `recuperi.jsonl`.
- **OpenBao per l'hub (`DA_VAULT_OPENBAO=1`, spento di serie).** Libreria `src/lib/vault` (interfaccia `SecretStore`, backend `openbao` con solo `fetch`, AppRole, token di 20 minuti, cache a tempo, `X-Domarc-Utente` per le letture per conto di una persona). Colonna `credentials.credential_ref`: con l'interruttore acceso le credenziali dei device si leggono da OpenBao; OpenBao giù oltre la cache = scansioni in pausa e letture rifiutate, mai un ripiego sulla colonna. `scripts/da-vault-migra-openbao.ts` (a vuoto di serie, `--applica`, `--verifica`) con doppia lettura per una versione.
- Col vault acceso il backup notturno copia anche l'archivio (slot già cifrati): un ripristino dei database ricifrati ha gli slot che li aprono.

### Corretto dopo la revisione (23/10)

- `/api/health` col vault bloccato risponde **200 «degraded»** (503 solo con `?strict=1`): `update.sh` e `auto-update.sh` aspettano un 200 dopo il riavvio e prima tornavano a una build che non legge i valori ricifrati.
- Ricifra: con `--applica` checkpoint e `VACUUM` si fanno **sempre** (un crash fra COMMIT e VACUUM lasciava i valori vecchi nelle pagine libere); una cartella dati senza `hub.db` è un errore e la cartella usata si stampa; `ricifra --inversa` (dalla chiave degli slot a `ENCRYPTION_KEY`); dopo `--applica` il CLI elenca i backup rimasti con la chiave vecchia e propone `--purga-backup` (a vuoto di serie).
- `age-encryption` si carica solo dentro le funzioni che lo usano: l'avvio dell'app non lo raggiunge più a interruttori spenti (su Node 20.x vecchi non partiva).
- OpenBao: un `credential_ref` malformato salta quella voce con un avviso (cliente e voce) invece di fermare la cache; `X-Domarc-Utente` percent-encoded con l'id; credenziale eliminata = cancellati i metadata del percorso (se OpenBao non risponde, avviso e `--verifica` elenca gli orfani).
- Passphrase: limite di tentativi **per utente**, condiviso fra sblocco e KeePass, e tetto alle derivazioni scrypt in corso (429); spazi ai bordi rifiutati sia da `crea` sia dal recupero.
- `crea --senza-domarc` vuole `--richiesta-cliente` e la scrive nell'archivio e in `recuperi.jsonl`; i registri dei recuperi scrivono l'intento prima e l'esito dopo. «Chi ha visto cosa» solo agli admin. All'avvio il vault parte prima delle altre inizializzazioni.
- OpenBao: un riferimento nuovo non ancora in cache (dopo `--applica` ad app accesa) fa partire **un** giro (uno alla volta, al più ogni 30 s) e la lettura dopo lo trova, senza aspettare i 5 minuti; il file del secret_id mancante o illeggibile dà `ErroreVault(configurazione)` con messaggio controllato, senza il percorso grezzo.

### Perché così

- Interruttori nel file dell'appliance e non in Opzioni: ogni push su `dev` arriva a tutte le installazioni, e il vault si accende un'appliance alla volta, dopo aver creato l'archivio, con un riavvio (piano, «Rischi»).
- I segreti della 2FA restano sulla chiave d'installazione: col vault bloccato un admin deve poter entrare a sbloccarlo (ADR 0034).
- Stesso formato dei valori cifrati: la chiave la dice GCM, così i controlli «è già cifrato?» sparsi nell'app non cifrano due volte.

### Interruttori spenti

- Nessun cambiamento di comportamento: provato contro una copia del `crypto.ts` di prima, con i job che girano, senza banner, senza «Mostra», col backup di sempre. Cambia solo lo schema (additivo): `credentials.credential_ref` e la tabella `vault_visualizzazioni`.

## [0.9.896] — 2026-10-23 · Abbinamenti: asset con lo stesso nome

### Cambiato

- **Se in inventario c'è già un asset col nome del PC, la riga chiede «Collega a n. X» o «Crea nuovo»** e non si conferma senza scelta. Alla prima conferma vera NB-AGUZZOLI è finito con due asset: il n. 31, stesso nome ma legato all'IP passato a un iPhone, e il n. 36 nuovo. «Collega» sposta l'asset sull'host del PC, toglie il legame vecchio con l'apparato e scrive ogni campo cambiato nel diario. Il controllo è sul nome del PC, non sulla persona: più asset per persona restano normali.

## [0.9.895] — 2026-10-23 · Abbinamenti: chi usa i PC → asset e assegnatari

### Aggiunto

- **Inventario › Abbinamenti.** Prima la proposta si vedeva solo aprendo un asset alla volta, e i PC non ancora in inventario non comparivano da nessuna parte. Ora una pagina elenca tutti gli host con accessi, divisi in proposti, da rivedere (assegnati a un altro), già abbinati, pochi dati ed esclusi (server, apparati, condivisi, col perché). La conferma, a spunte, crea l'assegnatario da AD e l'asset se mancano e assegna, in una transazione che ricalcola ogni voce; i «da rivedere» non sono mai spuntati di serie. La categoria dell'asset nuovo viene dalla classificazione dell'host (workstation → Desktop, notebook → Laptop); quando non basta si sceglie nella riga. La pagina Assegnatari rimanda qui («N PC hanno un utente prevalente da abbinare»).

## [0.9.892 – 0.9.894] — 2026-10-23 · Assegnatari NIS2 da Active Directory e utente prevalente dei PC

### Aggiunto

- **«Importa da Active Directory» nella pagina Assegnatari.** Prima ogni assegnatario si scriveva a mano. Ora l'anteprima propone le persone di AD (abilitate, con nome e cognome, accesso recente, niente account di servizio o amministrativi), dice per ognuna se è nuova, da aggiornare, da controllare (manca il cognome o la mail, omonimo) o invariata, e mostra i PC dove si collega; si importa a spunte. L'assegnatario resta legato all'utente per objectGUID: a ogni lettura di AD riprende nome, mail, reparto e ruolo, e se l'utente viene disattivato la pagina avvisa che i suoi asset vanno riassegnati. **L'importazione non tocca gli asset.**
- **Chi si collega ai PC.** Un giro orario (spento di serie, si accende per istanza in Opzioni › «Chi si collega ai PC», ed è in Schedulazioni) conta gli accessi 4624 da Wazuh: alla tastiera dall'agente sul PC, di rete dai server per nome della postazione; in più l'utente collegato letto da WinRM e quello dell'agente GLPI. Gli accessi si tengono 90 giorni.
- **Assegnatario proposto sulla scheda dell'asset.** Si propone chi fa più della metà degli accessi di persone al PC negli ultimi 30 giorni, con almeno 5 accessi (soglie in Opzioni › Parametri). Accanto la tabella di chi si è collegato, con il perché di chi non conta. Si scrive solo col clic («Accetta», «PC condiviso, non proporre»), con la riga nel diario dell'asset; un'assegnazione fatta a mano non si sostituisce mai: se si collega soprattutto un altro, lo dice in grigio.

### Perché così

- Solo proposte con conferma e soglia «più della metà»: decisione di Riccardo del 23/10. La misura sul Wazuh dell'hub (707 mila accessi in 30 giorni) ha mostrato postazioni con centinaia di migliaia di accessi di un solo account e proposte appoggiate su pochi accessi: da qui il minimo di 5 e il conteggio delle sole persone di AD.
- Il giro non è un tipo nuovo di job: il CHECK su `scheduled_jobs.job_type` avrebbe voluto ricostruire la tabella. È un timer di `server.ts`, come i dati sugli exploit.
- L'host dell'asset si prende anche dall'apparato collegato (0.9.893): sull'hub 32 asset su 34 avevano solo quello.

## [Non rilasciato] — 2026-10-23 · «Esci» che chiude davvero, istanza controllata e ricordata, «cliente» diventa «istanza»

### Corretto

- **«Esci» non chiudeva la sessione** (ADR 0033). Le richieste della dashboard partite un attimo prima dell'uscita tornavano dopo e rimettevano il cookie, perché il JWT si rinnova a ogni risposta: tornando su `/` si era ancora dentro. Ora l'uscita segna l'ora sull'utente (`users.sessioni_valide_da`) e un token nato da un accesso precedente non vale più, da qualunque richiesta arrivi. «Esci» chiude la sessione su tutti i browser dell'utente.
- **Il cambio d'istanza accettava qualsiasi codice dal browser.** Un utente con la sola istanza A poteva chiedere B o la vista «tutte». Ora passa solo verso istanze dell'utente (lette dal DB) e «tutte» solo per il superadmin; un rifiuto lascia l'istanza di prima e lo dice a schermo.

### Cambiato

- **L'hub riparte dall'ultima istanza usata** (`users.ultima_istanza`), se l'accesso c'è ancora; chi non ne ha mai scelta una entra come prima (superadmin nella vista «tutte»).
- **La scelta dell'istanza è in Impostazioni → Istanza** (Riccardo, 23/10), visibile solo con più istanze. Nella barra resta una riga da leggere sotto l'utente («Domarc Srl · 70791»), che porta lì. «Cliente» diventa «istanza» nella scelta, in «Dati istanza», «Config istanza» e nella pagina «Istanze» (prima «Clienti»).

## [Non rilasciato] — 2026-10-23 · Scansione veloce, soglie della pulizia e MDM da Opzioni; «Esegui ora» in Schedulazioni

### Cambiato

- **I tre numeri della scansione veloce si cambiano da Opzioni** (proposta approvata da Riccardo il 23/10): host in
  parallelo, attesa per host e tempo massimo di Nmap. Ordine: Opzioni › riga del file `.env.local` › di serie, sempre
  nei limiti di prima (1-24 host, 5-20 s, 10-90 s). Chiavi nuove `scansione_veloce.*`: le `quick_scan_*` salvate dalla
  vecchia scheda e mai lette restano ignorate, perché un valore dimenticato non cambi il ritmo delle scansioni al rilascio.
- **Soglie della pulizia degli host e limite di errori di MDM per cliente, da Opzioni**: assenza prima dell'archivio
  (di serie 60 giorni) e archivio prima della cancellazione (di serie 90), da 30 a 365 giorni (il minimo è voluto: la
  pulizia cancella righe); errori di fila prima che MDM si spenga da sola (di serie 5, da 1 a 20). Le leggono la
  pulizia notturna, l'anteprima di Impostazioni › Sistema e la sincronizzazione di MDM.

### Aggiunto

- **«Esegui ora» sulle righe dei job in Schedulazioni**, con la stessa rotta della pagina dei job. Non c'è sulla pulizia
  degli host, che gira solo di notte, né sui timer dell'appliance.

## [Non rilasciato] — 2026-10-23 · Opzioni con parametri e soglie, voce «Schedulazioni» nel menu

### Aggiunto

- **Opzioni: gruppo «Parametri e soglie»** (tavola del 22/10, oggetti 14-20, approvata da Riccardo il 23/10). Riccardo:
  «raccogliere tutti i parametri che sono opzioni e inserirli tutti nel menu». Porte TCP e percorso di Naabu della
  scansione veloce, livello, categorie e riepilogo delle notifiche, conservazione degli eventi di sicurezza si cambiano
  da Opzioni, con i limiti delle rotte di prima, «chi l'ha cambiato» e «Torna a …». Col lucchetto, in sola lettura, i
  valori che da lì non si cambiano: i tre numeri della scansione veloce (valgono quelli del file dell'appliance), le
  soglie della pulizia degli host (60 e 90 giorni) e il limite di errori di MDM. La prova di completezza legge le chiavi
  dai sorgenti di scanner, notifiche e moduli: un parametro nuovo che non entra in Opzioni né in `fuori-catalogo.ts` la
  fa fallire. Le schede Scansione, Notifiche e Alert sicurezza mostrano il riepilogo con «cambia da Opzioni ›».
- **Voce «Schedulazioni» nel menu** (`/settings/schedulazioni`, oggetti 21-30): tutto ciò che parte da solo era in sei
  posti (job del cliente, job per rete, controller, scansioni Edge per rete, timer dell'appliance, MDM). Ora un elenco
  unico ordinato per prossimo giro, con su cosa, quando, ultimo esito (anche i fallimenti in serie dello scheduler) e
  «Dove ›» verso la pagina che la configura; si accende e si spegne da qui (i job di serie passano da Opzioni, con la
  lapide); Edge e timer dicono dove si cambiano. Una prova fa fallire un tipo di job o un timer di `server.ts` nuovi
  che non compaiono.

### Corretto

- **Scansione veloce: tre numeri che la scheda salvava ma nessuno leggeva.** «Host paralleli», «Timeout per host» e
  «Limite exec Nmap» finivano nel database, mentre lo scanner usa solo `DA_INVENT_NMAP_DISCOVERY_*` del file (di serie
  12, 10 s, 22 s): la scheda mostrava valori che non contavano. Ora Opzioni dice il valore vero e dove si cambia.
## [Non rilasciato] — 2026-10-23 · Barra laterale compatta, «Cambia password» che si apre, URL dell'hub in Impostazioni

### Corretto

- **«Esci» portava a una pagina vuota** (Riccardo, 23/10). Auth.js costruisce l'indirizzo di ritorno dal nome su cui ascolta il server: sull'hub `/api/auth/signout` rispondeva `https://0.0.0.0/login`. Ora l'uscita non chiede il ritorno al server e il browser va su `/login` da solo. «Esci» è passato nel menu dell'utente.
- **«Cambia password» nel menu dell'utente non apriva niente** (segnalato a Riccardo il 23/10). La voce usava `onSelect`, che è di Radix: i menu di DA-IPAM sono Base UI, che risponde a `onClick`. Il clic chiudeva il menu e la finestra non compariva. Rotta e database erano giusti.

### Cambiato

- **Barra laterale: tutto in alto, niente blocco in fondo** (tavola approvata da Riccardo il 23/10, variante «tutto in alto»). Testata in una riga (logo alto 24 px invece di 56, «DA-IPAM», pulsante «Comprimi menu» col bordo perché si veda) e sotto l'utente con «Esci» a un clic. Il tema scuro/chiaro è una voce del menu dell'utente. Il piede con tema, comprimi, utente ed esci (≈200 px) non c'è più: la lista arriva fino in fondo. A menu compresso, in cima c'è solo il simbolo Domarc (la freccia cian, `public/simbolo-domarc.png` da DA-Template): il logo intero ridotto a 44 px non si leggeva.
- **«URL dell'hub» è in Impostazioni → Sistema** (Riccardo: «quasi inutile nel menu»). `/agents` resta e rimanda lì; il Launchpad punta direttamente alla nuova posizione.

## [Non rilasciato] — 2026-10-23 · LibreNMS nell'interfaccia (esclusione, candidati, aggiunta in blocco) e VLAN degli switch MikroTik via SSH

### Aggiunto

- **LibreNMS nell'interfaccia** (tavola `docs/proposte/2026-10-23-librenms-esclusione-e-blocco.html`, approvata da Riccardo il 23/10). Nella scheda di un oggetto che non è in LibreNMS, la riga «Dati da» dice lo stato dell'aggiunta automatica: in coda (SNMP verificato), rifiutato col motivo, escluso. Accanto c'è «Non aggiungere a LibreNMS» / «Togli l'esclusione» (solo admin); «Aggiungi a LibreNMS» resta, perché l'esclusione ferma solo il giro automatico. Nella pagina del modulo ci sono le liste «Con SNMP verificato» (con «Escludi») ed «Esclusi» (con «Togli»), e il riepilogo dell'ultimo giro conta i candidati aggiunti.
- **Discovery: «Aggiungi a LibreNMS (N)» sugli host selezionati.** Usa la stessa rotta di una sola aggiunta, un oggetto alla volta, mai forzata. La finestra mostra l'esito riga per riga (aggiunto, già presente e aggiornato, rifiutato col motivo, senza SNMP) e ha «Ferma dopo questo». Prima si aggiungeva solo dal menu di ogni riga.
- **VLAN degli switch MikroTik letti in SSH nella matrice** (punto 5 del giro, strada scelta da Riccardo il 23/10). RouterOS non dà le VLAN del bridge via SNMP: i sei CORE di 70151 ne mostravano 0. Uno switch MikroTik in SSH ora legge `/interface bridge vlan` e `/interface bridge port` (due comandi in sola lettura) e li scrive nelle tabelle VLAN della scheda degli switch: porte per nome tradotte negli ifIndex della tabella delle porte (letta in SNMP accanto all'SSH), PVID dalle porte del bridge, fonte «mikrotik». Vale con lo stesso interruttore, la stessa cadenza oraria e lo stesso lucchetto della lettura VLAN degli switch, nel giro, in «Interroga» e nel job degli apparati scelti (che ora offre la «VLAN» anche a questi switch). Prima la lettura delle VLAN di bridge c'era solo per i router, e gli switch MikroTik in SSH erano esclusi dalla lettura VLAN.

## [Non rilasciato] — 2026-10-23 · Switch e router con SSH e SNMP, LibreNMS su tutti gli oggetti SNMP, matrice VLAN leggibile

### Aggiunto

- **LibreNMS: aggiunta automatica estesa a tutti gli oggetti con SNMP verificato** (Riccardo, 22/10). Prima i candidati erano solo i vicini LLDP che LibreNMS vede ma non interroga: sulla sede 70151 nessuno, mentre 76 oggetti avevano una SNMP validata. Ora il giro (5 per giro, rifiutati riprovati dopo 24 ore, mai `force_add`, senza SNMP mai) prende anche gli apparati con un binding SNMP riuscito o con la SNMP validata sul loro host, e gli host senza apparato con la SNMP validata. «SNMP verificato» comprende la credenziale validata sull'host perché sulla stessa sede solo 4 apparati su 16 avevano il binding «riuscito»: gli altri erano «non provati» ma letti in SNMP ogni ora. Gli oggetti SNMP si aggiungono solo se la fotografia degli apparati di LibreNMS è stata letta in quel giro (senza, non si sa chi c'è già e si aggiungerebbero doppi).
- **Esclusione per oggetto «Non aggiungere a LibreNMS»**: tabella `librenms_esclusione` (migrazione `librenms_esclusione_v21`, additiva) e rotta `POST/DELETE /api/hosts/[id]/librenms/esclusione` (admin). Vale solo per il giro automatico. L'elenco degli esclusi e dei candidati SNMP è nella risposta dei candidati; lo stato (SNMP verificato, escluso, ultimo rifiuto) nei dati LibreNMS della scheda. L'interfaccia arriva dopo l'ok sulla tavola.

### Cambiato

- **Proposta di un apparato: switch e router con SSH principale e SNMP accanto** (Riccardo, 22/10: «somma le due acquisizioni; SSH principale se c'è ed è meglio»). Con l'SNMP dedotto come protocollo la finestra non proponeva mai l'SSH, anche con una credenziale SSH validata. Ora, per switch e router di piattaforme che si leggono di preferenza in SSH (MikroTik, HP, Cisco, Omada, Stormshield), una SSH validata diventa la credenziale principale e la SNMP validata va in «SNMP aggiuntivo». Ubiquiti resta SNMP. Gli apparati già creati non cambiano.
- **LibreNMS: un host senza community nei dati SNMP usa la credenziale SNMP validata sull'host** (anche v3) invece di finire in «senza SNMP».

### Corretto

- **Matrice VLAN: intestazione e colonne Porta/Stato/PVID fisse, altezza limitata.** Con 24 VLAN e 50 porte la tabella era alta ~2500 px e la barra orizzontale stava in fondo, fuori vista: le colonne a destra sembravano tagliate. Ora la tabella scorre in un riquadro alto al più il 70% dello schermo, con la barra in vista. Resa verificata a 1280 e 1920 con dati finti.

## [Non rilasciato] — 2026-10-22 · Comware: VLAN e porte taggate dal collector via SSH

### Aggiunto

- **Le VLAN lette dal collector vanno nella matrice della scheda.** Sui Comware IRF (sede 70151) l'SNMP risponde *tooBig* anche a una sola riga delle liste di porte Q-BRIDGE: una riga è più grande del pacchetto massimo dello switch, quindi nessun modo di chiederla via SNMP la fa arrivare. Il collector `hp-comware` le legge via SSH (`display vlan all`); l'acquisizione ora le scrive nelle tabelle VLAN della scheda (VLAN coi nomi, porte taggate e non taggate per ifIndex, PVID, fonte «collector»), solo da una sezione `ok` e solo se cambiano. Il riquadro dell'acquisizione registra la riga «VLAN».

### Corretto

- **SSH verso firmware vecchi.** HP5700-Storage (Comware 7.1.045 R2422P02, 70151) offre solo cifrature CBC: il client dell'app proponeva solo GCM/CTR/ChaCha e l'SSH falliva con la credenziale giusta. AES-CBC ora sta in fondo all'elenco delle cifrature (si usa solo se l'apparato non offre altro); 3DES e DES restano fuori.
- **Comware: l'acquisizione dall'app con i tempi del collaudo.** L'app chiedeva al collector 4 s per comando e 90 s in tutto (valori di serie); su uno stack IRF `display interface brief` supera i 4 s, il giro si fermava lì e `display vlan all` non partiva (70151, 22/10). Il descrittore del collector porta ora i suoi limiti: Comware 15 s per comando, 240 s in tutto (sotto i 5 minuti del lucchetto del job sugli apparati scelti).
- **La lettura SNMP oraria non cancella più le VLAN del collector.** Sui Comware la lettura riusciva solo per PVID e mappa del bridge e scriveva una fotografia con zero VLAN: ora una lettura senza tabelle VLAN lascia la fotografia del collector; una lettura con le tabelle vere la sostituisce come prima.

## [Non rilasciato] — 2026-10-22 · Vulnerabilità per host ed exploit noti

### Aggiunto

- **Vista «Per host» nella pagina Vulnerabilità** (Riccardo, 22/10). Oltre all'elenco per CVE si poteva vedere quali vulnerabilità ha un PC solo aprendo la sua scheda, una alla volta. Ora un selettore «Per vulnerabilità | Per host» (anche `?vista=host`) mostra una riga per host, o per IP senza match nell'inventario, con i conteggi per severità. Una CVE trovata su più porte dello stesso host conta una volta. La riga si apre su tutte le vulnerabilità dell'host, le sfruttate in cima (200 alla volta: un PC Windows con Wazuh ne ha 4.420 sul cliente A). La ricerca, in entrambe le viste, trova anche per IP e nome dell'host.
- **Exploit noti per ogni vulnerabilità.** CVSS e severità non dicono se qualcuno sta già usando la falla. Tre feed pubblici, scaricati ogni mattina alle 06:00 (e all'avvio se mancano o hanno più di 26 ore): **CISA KEV** («Sfruttata», badge scuro pieno col triangolo; «R» se è usata dai ransomware), **Exploit-DB** («Exploit pubblico», badge chiaro bordato col quadrato) ed **EPSS** (probabilità di sfruttamento a 30 giorni). Badge distinti per luminanza e forma. Ci sono il filtro «Sfruttate / Con exploit pubblico», l'ordinamento per exploit, le colonne anche nella scheda dell'host, lo stato dei feed sotto i filtri e «Aggiorna ora» per gli admin. Sul cliente A (22/10): 94 vulnerabilità sfruttate su 13.588, su 25 host su 231.
- **Levetta «Dati sugli exploit» in Opzioni**, accesa di default per decisione di Riccardo: è una sola lettura da fonti pubbliche, non tocca apparati né dati dei clienti.

### Note

- I feed stanno in `exploit-intel.db` nella cartella dati, non in `hub.db`. Sono ~17 MB pubblici e riscaricabili, e non devono finire nei backup dell'hub: cancellare il file non perde niente.
- Una fonte che non risponde, o che manda un file vuoto o dimezzato, non cancella i dati del giorno prima. L'errore compare sotto i filtri e in Opzioni.

## [Non rilasciato] — 2026-10-22 · Comware: VLAN via SNMP e profilo giusto dal sysDescr

### Corretto

- **VLAN e porte taggate dei Comware via SNMP.** Gli switch Comware IRF (sede 70151) rispondono *tooBig* al GETBULK di 20 righe sulle tabelle Q-BRIDGE, perché le liste di porte sono lunghe: delle 7 walk della lettura VLAN ne riuscivano 2 (PVID e mappa del bridge), quindi 0 VLAN e nessuna porta taggata. Il lettore comune (`walkConSessioneSua`) dopo un *tooBig* rifà la walk da capo a 5 righe per richiesta, poi a 1; se fallisce anche così resta il rifiuto `SNMP_STATO_1`, mai una tabella vuota.
- **Profilo HP corretto dal sysDescr.** Cinque Comware creati in blocco col profilo di serie ProCurve non ricevevano mai comandi né collector Comware, anche se il sysDescr letto diceva «HPE Comware Platform Software». La lettura delle informazioni ora corregge profilo e sottotipo in Comware (o in ProCurve, se il sysDescr dice ProCurve/Aruba su un apparato registrato Comware; AOS-CX non si tocca) e lo scrive nel registro della lettura.

## [Non rilasciato] — 2026-10-21 · Un elenco solo dei MAC virtuali

### Corretto
- La mappa riconosceva come virtuali solo VRRP e HSRP v1, mentre gli apparati fisici conoscevano anche HSRPv2 e HSRP IPv6: due elenchi diversi in `topology/identity.ts` e `devices/physical-device-db.ts`. Un MAC HSRPv2 o GLBP visto su due router poteva fondere due apparati nella mappa, e la forma a punti Cisco (`0000.0c9f.f001`) non veniva letta. Ora c'è un elenco solo, `devices/mac-virtuali.ts` (VRRP v4/v6, HSRP v1/v2/IPv6, GLBP), usato da entrambi. Misura sui DB dell'hub (21/10): 0 MAC cambiano esito su oltre 13 milioni letti.

## [Non rilasciato] — 2026-10-22 · QNAP via SNMP con gli OID giusti, Proxmox alla parità sui dati

### Corretto

- **QNAP: il firmware non è più la memoria.** Gli OID `…24681.1.2.1/.2/.3` sono CPU %, memoria totale e libera, non modello/firmware/seriale (un QNAP mostrava firmware «15979.0 MB»). Collector e profilo SNMP storico `qnap` (seed, righe `builtin` già nell'hub) usano gli OID del walk; il firmware via SNMP resta assente. Un valore con unità (MB, %, C, rpm) non è mai modello, firmware o seriale.

### Aggiunto

- **Collector `proxmox-ve`**: dati hardware dei nodi (CPU, kernel, disco root, seriale, produttore, modello, stato abbonamento — mai la chiave) e IP delle VM dall'agent QEMU, con tre forme di `pvesh get` per nodo/VM nell'allowlist. Proiezione verso `last_proxmox_scan_result` e inventario solo per gli snapshot del collector. Resta fuori dal pulsante.

## [Non rilasciato] — 2026-10-22 · Pagina Opzioni e job di serie

Piano `docs/superpowers/plans/2026-10-22-pagina-opzioni.md`, ADR 0032.

### Aggiunto

- **Pagina `/settings/opzioni`**: ogni funzione che si accende o si spegne in un posto solo, con stato, valore di serie, chi
  l'ha cambiata, esito e ritmo. Perché: il 22/10 c'erano 34 interruttori in 13 pagine con valori di serie opposti, e su
  70151 i dati mancavano senza che nessuna pagina lo dicesse.
- **Quattro job di serie** (giro ARP 30 min, hypervisor ogni notte, DNS ogni giorno, scansione veloce ogni 12 ore per
  rete) creati all'avvio se mancano; uno spento o cancellato da un admin lascia la lapide e non rinasce. Perché: su 70151
  nessun job leggeva gli apparati, si creavano a mano.

### Cambiato

- Le levette delle altre pagine sono diventate rimandi a Opzioni; restano nelle schede i dati da inserire. Installa e
  disinstalla dei moduli in `lib/modules/installa.ts`, usato dalla rotta e da Opzioni. MeshCentral si installa ancora solo
  dalla sua scheda (l'assistente crea il server).

## [Non rilasciato] — 2026-10-22 · Letture degli apparati accese di serie

### Cambiato

- **Le sei letture in più degli apparati partono accese** (ADR 0031): VLAN, DNS e utenti dei MikroTik, spanning tree e
  bridge dei MikroTik, VLAN degli switch via SNMP, LLDP via SNMP, campi del controller, LLDP degli hypervisor. Una chiave
  assente vale «accesa»; si spengono solo da «Dati della mappa», cliente per cliente. Perché: sull'appliance di 70151 il
  router era leggibile ma la scheda non aveva le VLAN, perché la lettura nasceva spenta e andava accesa a mano, appliance
  per appliance. La mappa nuova resta spenta di serie.

## [Non rilasciato] — 2026-10-22 · Invio di AD Health e inventario a DA-Vul-can (v0.9.869-871)

Piano `docs/superpowers/plans/2026-10-22-invio-ad-inventario-a-vulcan.md` (A-IPAM della spec DA-Vul-can del 21/10).

### Aggiunto

- **Invio automatico all'hub DA-Vul-can** (`src/lib/vulcan/`): l'export di ogni esecuzione AD Health riuscita, una
  fotografia dell'inventario al giorno (03:00 italiane) e un battito ogni 15 minuti, con una coda nel DB del cliente
  (`vulcan_coda`, segno `vulcan_coda_v21`) che ritenta col backoff della sonda e si ferma da sola su un gettone
  rifiutato. Perché: oggi l'AD arriva all'hub solo a mano (download qui, «Carica» là), e l'hub non sapeva se
  un'istanza è viva né cosa contiene la sua rete. Il download resta come ripiego.
- **Spento senza `VULCAN_TOKEN`** in `/etc/dalink/oggetto.env`: nessuna rete, nessuna riga, nessun audit. Perché: le
  chiavi le scrive DA-Link (A-Link) e la rete la apre la policy NetBird P9; finché non ci sono, il rilascio non
  cambia niente sulle appliance.
- **Inventario a lista bianca**: colonne scelte una per una; non escono mai credenziali, community SNMP, `snmp_data`,
  `detection_json`, utenti, note, assegnatari, licenze (prova sentinella). Perché: i dati del cliente escono dalla
  sua rete e devono essere solo quelli che servono all'analisi.
- **TLS verificato normale** (niente pin, mai `rejectUnauthorized: false`), gettone solo nell'intestazione, niente
  redirect, risposta letta fino a 64 KB. Perché: l'hub ha un certificato pubblico valido, e il gettone vale come una
  password.
- **Riquadro in «Cosa esce»** (stato, coda, ultimo battito, ultimo AD e inventario, ultimo errore, «Invia ora» solo
  admin) e riga nella pagina AD. Perché: un invio che non si vede nell'interfaccia non si sa se esiste.
- Collaudo del 22/10 contro DA-Vul-can locale (worktree di `origin/HEAD`, DB vuoto, TLS con una CA di prova solo per
  il processo di collaudo): 503 con `ipam.ingest` spento → riga in coda da ritentare; acceso → AD 201 (report 1),
  battito 200, inventario 201 (351 oggetti); stesso run reinviato → 200 doppione, una riga sola sull'hub; gettone
  sbagliato → 401 e «sospeso», tolto da solo col gettone giusto; fonte revocata → 403 e «sospeso».

## [Non rilasciato] — 2026-10-22 · Collector: uno per famiglia, agganciati al pulsante

### Cambiato

- **Un collector per famiglia.** QNAP NAS, MikroTik e Synology (rinominato `synology-dsm`) usano il motore d'inventario collaudato su apparati veri; dal collector scritto senza apparati si sono tenuti firmware QNAP vero, condivisioni e pacchetti dei NAS, velocità/PoE/FDB/STP di MikroTik. Perché: due versioni dello stesso collector erano un doppione, e quella collaudata è l'unica che ha letto un apparato.
- **Porte da switch solo a switch e router.** NAS, server, hypervisor, controller e access point non ricevono più `switch_ports` dalla proiezione.
- **Il pulsante «Aggiorna» e la scansione dei router da Reti** usano il collector per QNAP NAS, Synology, MikroTik, Ubiquiti e Proxmox quando l'interruttore dell'acquisizione modulare è acceso (spento di default: nessun cambiamento).
- Corretto: vicini e bond MikroTik letti da un'uscita illeggibile non sono più dati per «letti, lista vuota».

## [Non rilasciato] — 2026-10-22 · Un apparato, una riga; matrice VLAN degli switch

Piano `docs/superpowers/plans/2026-10-22-accorpamento-ip-e-vlan-switch.md` (decisioni di Riccardo del 22/10).

### Aggiunto

- **Discovery: un apparato fisico, una riga.** Gli IP dello stesso cluster fisico si accorpano sotto la riga
  principale (l'IP dell'apparato gestito, altrimenti quello scelto con «Scegli come principale», altrimenti il più
  basso) con «+N IP» che apre gli altri. Perché: un router con sette IP occupava sette righe, ognuna con la sua
  scheda, e contatori e filtri contavano sette apparati. Con due apparati nello stesso cluster non si accorpa niente.
- **Ogni filtro guarda anche gli IP accorpati** (stato, classificazione, CVE, ricerca su IP, nome e MAC): la riga
  principale compare con «↳ corrisponde <IP> (IP secondario)». Perché: nella prima stesura i filtri scartavano le
  righe prima dell'accorpamento, e un problema solo su un IP secondario (CVE critiche, un IP giù) spariva dalla lista.
  Il CSV ha in fondo la colonna «Altri IP» (ip · rete), che senza righe proprie altrimenti si perdevano.
- **Matrice porte × VLAN degli switch** (Q-BRIDGE-MIB via SNMP, qualunque marca): tabelle `switch_vlan*` per
  apparato, lettura `switch_vlan` nata **spenta** (ADR 0018), tab VLAN della scheda switch con la striscia
  (VLAN, trunk, access, senza VLAN) e la stessa matrice dei MikroTik, estratta in un componente condiviso. Perché:
  per gli switch si vedeva solo il PVID per porta, non quali VLAN passano taggate.
- **VLAN native dal controller UniFi** (Task 13, ok di Riccardo del 22/10): la lista bianca del client UniFi ammette
  `GET rest/networkconf` (unico `rest/`, solo GET, senza id); con la lettura `switch_vlan` accesa la sync UniFi che
  già gira legge anche le reti nella stessa sessione e scrive la VLAN nativa per porta (`native_networkconf_id`) in
  `switch_vlan_nativa` (segno `switch_vlan_nativa_v21`). La matrice usa la nativa solo dove l'SNMP non dichiara gli
  untagged; un untagged dichiarato vince sempre. Perché: la ProMax non dichiara gli untagged e la U era dedotta dal
  PVID. Misurato sull'hub: sui 4 switch che li dichiarano, nativa del controller = PVID SNMP su 99 porte su 99.
  La lista bianca passa da «niente `rest/`» a **solo** `GET rest/networkconf` (ogni altro `rest/`, con id o query, e ogni
  metodo diverso da GET restano rifiutati), con l'ok di Riccardo. Sulla ProMax la lettura SNMP e il controller non
  tornano (PVID diverso su 6 porte su 14): la riga delle fonti mostra «▲ nativa N (controller)» accanto al PVID.
- **Scansione automatica dei device scelti** (Riccardo, 22/10): dalla Discovery si scelgono gli apparati e un nuovo tipo
  di job `apparati_scelti` li rilegge da solo (ogni ora, ogni 4 ore o ogni giorno all'ora italiana), con esito per
  apparato nella pagina dei job (✓/▲/✕ n/m) e una pastiglia nella testata della scheda. Riusa le letture di «Interroga» e
  del giro ARP, con un lucchetto per apparato condiviso con le rotte e rispettando gli interruttori (`switch_vlan`).
  Perché: gli apparati si leggevano solo con «Aggiorna» e l'hub non ha il job `arp_poll`, quindi le tabelle MAC e le
  VLAN degli switch invecchiavano. Idoneo con credenziale provata sull'host **o** collegamento credenziale riuscito
  (diverso dalla regola della testata). Sull'hub: job #25 «Switch e router del CED», ogni 4 ore, sei apparati.

### Corretto

- **«Rendi apparato» non fa due apparati dello stesso device**: un IP che è già di un apparato, o un altro IP del suo
  cluster fisico, risponde 409 «Questo IP è già dell'apparato X» (singolo e in blocco); per un IP del gruppo il
  messaggio dice di toglierlo prima dal gruppo nella scheda di X. Lo stesso blocco vale ora per la modifica dell'IP di
  un apparato e per l'apparato DHCP che la sincronizzazione AD crea per il DC. Perché: il 21/10 sull'hub è nato così
  un secondo apparato per il router di sede.
- **«È un apparato» vuol dire la stessa cosa ovunque** (`sqlApparatoDellHost`): legato all'host, o con l'IP scritto
  se è un apparato vecchio senza legame. Prima Discovery contava solo il legame e il blocco anche l'IP, così un
  apparato vecchio era principale per uno e non per l'altro.

## [Non rilasciato] — 2026-10-22 · Topologia: il cavo a mano vince

- **Un apparato, una scheda, da qualunque suo IP** (Riccardo, 22/10): aprendo `/objects/<host>` di un IP che appartiene a un apparato fisico il cui cluster ha UN solo apparato gestito, si vede la scheda di quell'apparato (stesso tipo, tab, dati); l'intestazione mostra l'IP aperto e «stesso apparato di <nome> · N indirizzi» col link. Con due apparati nel cluster o con nessuno non cambia nulla. Prima gli altri IP del router si aprivano come host semplici con una scheda diversa. `lib/devices/apparato-del-cluster.ts`.
- **Il collegamento tracciato a mano vince sempre** (Riccardo, 22/10) su quelli solo letti o dedotti, dopo la ★: un
  server o un hypervisor collegato a mano a uno switch sta sotto quello switch anche se un altro lo vede nella tabella
  MAC. Prima la fiducia «a mano» era l'ultima della chiave del Prim e il cavo finiva fra le ridondanze.
- **Una partenza che è un oggetto finale** (hypervisor, server, client) si appende al suo switch: trascinato in una
  mappa «passo passo» prima di collegarlo diventava partenza, e il Prim partiva da lui senza poter crescere. Ora fa da
  radice solo se nessuno lo raggiunge.
- **La mappa occupa tutta l'altezza**: i 9rem tolti erano della barra in alto, rimossa il 20/10 (~80 px vuoti in fondo).

## [Non rilasciato] — 2026-10-22 · La scheda MikroTik copiata dal Manager (v0.9.832-842)

- **Ritocchi alla scheda apparato** (22/10): numeri accanto al nome delle tab (porte, VLAN, vicini e MAC, rotte e ARP, bridge, VM, nodi, dischi, volumi…) solo dai dati già caricati; nei vicini LLDP/CDP/MNDP (MikroTik e switch) «· non in IPAM» o il link all'host (IP, poi MAC, stessa restrizione di «Dispositivi»); striscia MikroTik: il firmware compare solo se aggiornabile e il suo posto lo prende il pool DHCP più pieno (≥85%, solo dalla cache della tab DHCP), «Acceso da» passa nel riquadro Risorse.

La pagina del router MikroTik del Manager mostrava più cose della scheda di DA-IPAM, che per i router non aveva
risorse, hardware, bridge, VLAN né stato delle interfacce. Si porta quello che il Manager mostra, ma i dati li legge
DA-IPAM dal router (nessun collegamento col Manager). Piano `docs/superpowers/plans/2026-10-21-scheda-mikrotik-dal-manager.md`,
ADR 0027. Non si portano: IP Scan del router, backup binari, generatore di script, archivio delle configurazioni.

### Aggiunto

- **Scheda del router MikroTik** (`components/scheda/tipi/router/mikrotik/`, `lib/devices/mikrotik-scheda.ts`):
  Panoramica con risorse, hardware e firmware aggiornabile, interfacce raggruppate per tipo con stato, MTU e commento,
  dispositivi visti dal router, ARP con stato, tab Bridge e VLAN (matrice dai PVID, VLAN con la madre), DNS, utenti
  del router (solo admin) e Configurazione. Tabelle `mikrotik_*` per apparato, migrazione `scheda_mikrotik_v21` (v3).
- **Lettura `mikrotik_scheda`, nata spenta**: bridge vlan, vlan, DNS e utenti con comandi in più sul router solo se
  un admin la accende. Perché: nessun comando nuovo ai router dei clienti senza un ok esplicito.

### Corretto

- **Server DHCP disabilitati letti come attivi**: il flag `X` in testa alla riga non veniva letto (solo `disabled=`),
  quindi i pool di un server spento contavano.
- **Export della configurazione ripulito sul server**: `GET /api/devices/[id]/mikrotik` (`config` e `all`, solo
  admin) esce già senza `/system script` e `/system scheduler`: sui router con lo script di backup del Manager lì c'è
  la password SFTP, e la vecchia pagina `/devices/[id]` la mostrava e la scaricava così com'era.
- **Host IPAM abbinati per IP**: con lo stesso IP in due reti, un host di un'altra sede teneva in vita l'ARP «failed»
  e prestava il nome. Ora vale solo un host delle reti servite dal router.
- **Lease nella vista Dispositivi**: si tengono quelli con `last_synced` entro 1 giorno dall'ultima lettura, e non
  restano per sempre.
- **Seriale e part number letti via SNMP** non vengono più cancellati dalla lettura SSH quando il routerboard è vuoto (CHR).

## [Non rilasciato] — 2026-10-21 · VLAN delle porte UniFi

### Corretto
- Le porte degli switch Ubiquiti restavano senza VLAN: la sincronizzazione notturna del controller UniFi sostituiva tutte le porte dell'apparato e cancellava VLAN e stato STP letti via SNMP (il controller non li dà). Ora si conservano i valori già nel DB per le colonne che il controller non fornisce (abbinamento per nome di porta, poi per indice); un valore del controller vince sempre.
- Lo scan SNMP scartava la VLAN sugli agenti con `dot1dBasePortIfIndex` vuota ma `dot1qPvid` piena (SW-ING-ProMax-239): in quel caso l'indice del PVID vale come ifIndex.

## [Non rilasciato] — 2026-10-21 · La scheda dell'apparato cambia secondo il tipo (v0.9.822-829)

La scheda `/objects/[id]` aveva sette tab uguali per ogni apparato: uno switch trovava «Software» con la frase
«non applicabile», un NAS i dischi sotto «Sistema», una VM Proxmox sotto «Network», e le cose più utili
(porte, interfacce, servizi, controller di dominio) erano persi, nascosti o rimasti nella pagina `/devices/[id]`
che nessuno apre. Piano `docs/superpowers/plans/2026-10-21-scheda-apparato-per-tipo.md`, tavola grafica approvata
da Riccardo il 21/10.

### Aggiunto

- **Tab per tipo** (`components/scheda/tipi/<tipo>/`): switch (pannello frontale, porte da guardare, VLAN, vicini e MAC),
  router e firewall (interfacce, routing e ARP, DHCP, configurazione), storage (dischi e RAID, volumi, servizi),
  hypervisor (VM e container abbinate agli host, nodi, storage, rete), server Windows e Linux (sistema, servizi,
  aggiornamenti, software, utenti, Active Directory per i DC, dipendenze). In comune a tutti: intestazione in una
  riga, striscia di numeri, Panoramica che entra in una schermata, Sicurezza · Gestione · Storico.
- **Un solo punto che decide il tipo**: `tipoScheda()` (`lib/scheda/tipo-scheda.ts`) legge classificazione e
  piattaforma, mai `device_type`; `tabDelTipo()` elenca le tab. Il punto di innesto per i tipi nuovi è
  `components/scheda/tab-scheda.tsx`.
- **Gestione anche per l'host non gestito**: classificazione, seriale, inventario, note e asset NIS2 si modificano dalla
  scheda dell'host (Discovery) senza «Rendi apparato». In Gestione, il riquadro «Rete e SNMP» riporta SNMP, IP collegati
  e «Sulla mappa» per i tipi le cui tab non li mostrano (NAS, server, host, switch e hypervisor solo SNMP).
- **Nuove letture** in sola lettura, tutte dietro login: `GET /api/devices/[id]/interfacce`,
  `GET /api/devices/[id]/proxmox-match` (il POST, che scrive, resta solo admin), `GET /api/hosts/[id]/proxmox-vm`,
  `/api/hosts/[id]/ad`, `/api/hosts/[id]/dipendenze`.

### Cambiato

- **`device_type` dei server vecchi**: lo schema d'origine non ammetteva `server`, quindi i server Windows e Linux
  erano salvati come `switch` e le query dell'API sceglievano il ramo sbagliato. Conversione una tantum
  (`lib/devices/migra-device-type-v21.ts`, segno `device_type_v21`, elenco per nome nel log prima di scrivere);
  gli apparati senza classificazione non si toccano.
- **Export della configurazione MikroTik** (`GET /api/devices/[id]/mikrotik?action=config`): ora solo admin. Prima
  bastava una sessione qualunque per scaricare l'intera configurazione del router.
- La scheda `/objects/[id]` è passata da 2889 righe a poco più di 500: i blocchi sono stati spostati nei componenti, non riscritti.

### Corretto

- Il conteggio delle VM Proxmox usava un'espressione con un errore di precedenza (`?? … > 0`): ora è `numeroVm()`,
  con prova.

### Tolto

- La tab «Dettagli» per switch, router, firewall, storage, hypervisor e server: i loro blocchi stanno nelle tab del
  tipo. Resta solo per il tipo `generico` (stampanti, access point, UPS, postazioni), che non ha tab sue.
- Il testo «Aggiungi a dispositivi da Discovery» (per promuovere un host c'è la finestra «Rendi apparato»).

## [Non rilasciato] — ONTAP/MetroCluster e consegna del modello (solo locale)

## [Non rilasciato] — collector modulari e consegna del modello (solo locale)

- Prima copertura parziale Synology DSM, QNAP NAS, MikroTik RouterOS, Ubiquiti diretto e Proxmox VE nella CLI comune: letture statiche, tabelle con fonti/stati e capacità df esatte; errori conservati senza scritture DB.

- Collector locale UniFi via API key nella CLI comune: conserva offline e topologia per apparato, senza DB; copertura parziale esplicita (radio/client rinviati).

- Collector `netapp-ontap`, REST GET con CA/pin, paginazione vincolata e stato per
  collezione: cluster/nodi/DR, SVM/LIF, aggregati, volumi/LUN e mapping, dischi/shelf
  e rete. Cluster logico distinto dai controller, nessuna operazione di gestione.
- Capacità JSON grandi preservate dal token originale; zero/false e località dei
  dischi mantenuti. Prove su conteggi, TLS, next link, 401/403/404 e dati parziali.
- SOAP: risposte grandi con entità standard gestite senza espansione DTD; NFS4.1
  conserva tutti i server. Consegna per lo sviluppo con logica di osservazioni,
  identità scoped, relazioni e prove; vCenter resta una prova locale, non profilo UI.

## [Non rilasciato] — collector VMware ESXi via vSphere (solo locale)

- Profilo `vmware-esxi` API diretta con stesso JSON/CLI/adapter: hardware, rete
  fisica/virtuale, VMkernel, datastore/LUN/multipath, VM/vNIC/dischi/snapshot e sensori.
  Riferimenti e byte esatti preservati; IP dei Tools distinti da una scansione.
- HTTPS con CA oppure impronta esplicita prima delle credenziali; sessione limitata,
  proprietà selezionate, paginazione e logout. Endpoint vCenter rifiutati.
- Corretta la collisione XML tra type del ManagedObjectReference e xsi:type,
  con regressioni per singleton, route/pNIC, byte grandi, TLS e risposte parziali.
  Nessuna persistenza, modifica dell’host, attivazione UI o pubblicazione.

## [Non rilasciato] — inventario modulare e Comware IRF (solo locale)

- ProCurve 5406R zl2: inventario ENTITY e moduli nativi, mantenendo le porte senza
  modulo osservato anziché confonderle con porte installate o cancellarle.
- Collector `hp-comware`: profilo SSH exec separato e limitato; VLAN, porte, LLDP,
  MAC, LAG/STP e inventario IRF nello stesso JSON/CLI. CPU e memoria per membro,
  temperature, ventole e alimentatori distinti dalla potenza PoE.
- Campi opzionali compatibili con i JSON QNAP precedenti; errori e letture parziali
  espliciti. Nessuna persistenza, scheduler, nuova rotta o pubblicazione automatica.

## [Non rilasciato] — collector ProCurve / ArubaOS-Switch (solo locale)

- Profilo `hp-procurve` nel registry e nella stessa CLI del QNAP: collaudo Aruba
  2540 JL357A con operator, letture SSH/SNMP senza promozione di privilegi o DB.
- Porte fisiche e LAG distinti, membership VLAN/PVID espliciti, LLDP dettagliato,
  FDB, STP CIST, PoE assorbito dai dispositivi, CPU/memoria e salute delle ventole.
  Risorse/ambiente e part-number/ROM sono estensioni opzionali compatibili con JSON 1.0.
- Corretto il footer del pager HP incollato alle righe: Enter/Return non causano più
  perdita silenziosa di porte o MAC. Allowlist per famiglia, prompt operator e
  conteggi verificati; test e snapshot QNAP precedenti restano validi. Nessun rilascio.

## [Non rilasciato] — collector modulari QNAP (solo locale)

- Collector `qnap-switch` richiamabile da CLI e adapter senza DB, per acquisire lo
  stesso JSON versionato dal banco e dall'app senza duplicare i parser. Trasporti
  SNMP centralizzati e console SSH QSS con timeout, paginazione e allowlist read-only.
- Sezioni e errori espliciti per identità, porte, VLAN, FDB, LLDP, STP, LAG, sensori
  e IP/ARP; risultati parziali non diventano liste vuote autorevoli. Credenziali solo
  da file privato fuori git, output reale fuori repo; nessuno scheduler o rilascio.
- Motivazione, limiti e prove: ADR 0024 e `docs/modules/acquisition.md`.

## [Non rilasciato] — 2026-10-21 · «Rendi apparato», classificazione unica, voci senza doppioni (v0.9.815-820)

Riccardo, creando apparati, trovava la finestra caotica (stesse domande ripetute, credenziale scelta alla
cieca) e la classificazione da correggere dopo. Piano `docs/superpowers/plans/2026-10-21-tappe-3-5-rendi-apparato.md`,
decisioni nella proposta `docs/proposte/2026-10-21-tappe-3-5-interfaccia.md`.

### Aggiunto

- **Finestra unica «Rendi apparato»** (`components/devices/rendi-apparato-*.tsx`) da scheda oggetto, Discovery,
  pagina della rete e lista per classificazione, per uno o più host (fino a 50): cos'è (classificazione,
  piattaforma, variante solo se la piattaforma ne ha più d'una, ruoli per i server), come ci arrivo (porta con
  segno standard/non standard), credenziale con «Prova», «nuova nell'archivio», «SNMP aggiuntivo» e «Trova in
  automatico». Tipo dispositivo, scan target e sottotipo non si chiedono più: si deducono (la variante decide il
  tipo: Proxmox VE → hypervisor). Si crea anche senza credenziale provata, con l'avviso.
- **Ricerca della credenziale** (`lib/credentials/trova.ts`, `POST/GET /api/hosts/trova-credenziale`): prima le
  validate sull'host, poi la lista della rete, poi l'archivio; una credenziale già rifiutata su quell'host è
  **esclusa e detta** (si riabilita con «Prova»); su WinRM **al massimo 3 tentativi per host** e, nel giro su più
  host, un account rifiutato 3 volte non si prova più; host che non risponde = la ricerca si ferma senza
  escludere niente. Ogni prova (anche il pulsante «Prova») registra successo e fallimento.
- **Ruoli dei server** (`server_roles` su host e apparati): DC, DNS, DHCP, posta, web, database, backup, NFS.
- **Scelta a mano anche sugli apparati** (`network_devices.classification_manual`) e un solo punto di scrittura
  (`lib/classification/scrivi.ts`) che scrive host e apparato insieme; «Torna automatica»
  (`POST /api/classificazione/automatica`). Le scansioni non toccano una scelta a mano.
- In scheda (linguetta «Asset & Credenziali»): classificazione con ruoli, «Credenziali assegnate» con ultimo
  esito, badge «▲ senza credenziale provata» e «a mano» anche nelle liste.

### Cambiato

- **Catalogo delle classificazioni senza doppioni** (`lib/classification/canonico.ts`): «Server Windows/Linux» →
  Server + piattaforma; «NAS Synology/QNAP» e «Storage» → «NAS / Storage»; i tre controller → «Controller di
  rete»; fotocopiatrice → «Stampante multifunzione»; ONT → «Modem / ONT»; i server DNS/DHCP/posta/web/database/
  backup/NFS → Server + ruolo. Le scritture convertono da sole gli slug vecchi che i classificatori emettono
  ancora; conversione una tantum dei dati (segno `classificazioni_v21`: sull'hub 47 host e 13 apparati il 21/10).
  «unknown» si legge «Non classificato», etichette con maiuscole e sigle giuste.
- Salvare un apparato fissa la classificazione «a mano» solo se cambia.

### Tolto

- `components/devices/promote-host-dialog.tsx` e i moduli di creazione propri di Discovery, rete e lista.

## [Non rilasciato] — 2026-10-21 · Chocolatey si installa da solo sugli host Windows

Decisione di Riccardo (21/10): fino a oggi Chocolatey si installava solo a mano, host per host, dal
bootstrap della pagina del dispositivo (60-120 s, solo admin). Un host dimenticato restava senza patch e
nessuno lo diceva. Ora, con il modulo Patch Management attivo, parte da solo.

### Aggiunto

- **Installazione automatica** (`lib/patch/choco-automatico.ts`) sugli host Windows (`os_family`) con una
  credenziale WinRM secondo la regola del loader delle patch (`hostConCredenzialeWinrmDb`, compreso
  l'account WinRM dell'integrazione AD): (1) subito, in sottofondo, quando una credenziale WinRM di un host
  viene salvata (riga dell'host, modifica in blocco) o verificata con successo (prova della voce, prova del
  binding dell'apparato, «validata» a mano); (2) ogni notte alle 02:00 (ora del server, cron in
  `server.ts`) per chi non ha Chocolatey o ha un tentativo fallito. Ogni tentativo è un bootstrap vero
  (`executeBootstrap`): riga in `patch_operations` con `user_id = 0`, che lo storico mostra come
  «Automatico», con esito e motivo dell'errore (WinRM rifiutato, niente internet, timeout).
- **Freni**: già installato (ultimo probe senza `CHOCO_MISSING` o ultimo bootstrap riuscito) → non si tocca;
  un'operazione in coda o in corso sull'host, o un'installazione già avviata da questo processo → si salta
  (mai due insieme sullo stesso host); al massimo **3 installazioni insieme** in tutto il processo; di notte
  al massimo **3 tentativi automatici falliti**, poi l'host resta fermo finché un admin non lo riprova a
  mano (un bootstrap con utente vero azzera il conto). Il salvataggio di una credenziale prova comunque una
  volta: è un gesto di un admin.
- **Interruttore «Installa Chocolatey automaticamente»** nella pagina del modulo Patch Management
  (`/settings/moduli/patch_management`), **acceso di default**, impostazione del tenant
  `patch.choco_automatico` («0» = spento); rotta `GET/PUT /api/patch/choco-automatico` (lettura con
  sessione e modulo attivo, scrittura admin). La card dice quanti host Windows con WinRM sono installati,
  da installare, da ritentare e fermi.
- **Prove** `lib/patch/__tests__/choco-automatico.test.ts` (viste fallire togliendo ogni freno): credenziali
  salvate → un solo bootstrap anche con due richieste insieme; Linux, senza WinRM, interruttore spento,
  modulo spento, già installato, operazione in corso → niente; errore → storico col motivo e nuovo tentativo
  fino a 3 notti, poi fermo e sbloccato da un admin; mai più di 3 installazioni insieme.

### Da sapere

- `dev` arriva da solo alle appliance su quel canale: con l'interruttore acceso di default, dopo il
  rilascio Chocolatey parte sugli host Windows con credenziale WinRM delle appliance che hanno il modulo
  Patch Management attivo (al primo salvataggio/verifica di una credenziale, e comunque la notte dopo).
- Le credenziali WinRM trovate dalla discovery non fanno partire niente subito: le prende il giro notturno.

## [Non rilasciato] — 2026-10-21 · I link verso l'appliance usano l'host del browser

Riccardo (21/10, «ok per 1»): l'installatore (Deploy-Appliance `connect_bootstrap_launchpad`) registra gli
URL dei servizi con l'IP LAN dell'appliance (`https://192.168.99.61:6443`). Chi apre DA-IPAM da un nome DNS o
da NetBird finiva, coi pulsanti, su un indirizzo irraggiungibile o con un certificato che non corrisponde.

### Cambiato

- **Regola unica `urlPerIlBrowser`** (`lib/integrations/url-per-browser.ts`, prove in
  `url-per-browser.test.ts`): un URL il cui host è l'appliance stessa si apre con l'host del browser
  (`window.location.hostname`), con porta, percorso e schema salvati; un URL di un'altra macchina (Proxmox,
  Wazuh o LibreNMS in una VM loro, servizi del cliente) resta com'è. Lo schema non si forza a https: gli URL
  dell'installatore lo sono già, e un `http://` salvato a mano che funzionava continua a funzionare. **Nel
  database resta l'URL vero**: cambia solo cosa si apre.
- **Chi è «l'appliance stessa»** (`host-appliance-server.ts`): loopback, nome della macchina, indirizzi delle
  interfacce vere (non Docker, non link-local: l'IP LAN c'è anche se `APPLIANCE_LAN_IP` manca dall'ambiente
  del servizio), variabili dell'host pubblico e di `NEXTAUTH_URL`/`AUTH_URL`/`DA_IPAM_PUBLIC_URL`, voce
  «DA-IPAM (this)» del vault. Il layout le passa al client con l'Host della richiesta
  (`components/shared/url-per-browser.tsx`, `useUrlPerBrowser`); dopo l'idratazione vale `window.location`.
  La stessa lista serve ora all'accesso automatico di LibreNMS (`librenmsHostAllineabili`), che prima leggeva
  solo le variabili d'ambiente.
- **Dove si applica**: console esterne del menu Applicativi, riquadri dei moduli in dashboard, «Apri» delle
  credenziali di sistema, card delle integrazioni e di Wazuh, Scanner-Edge, viewer delle dashboard (riquadro,
  «Apri in nuova scheda», scorciatoie), link a LibreNMS da Discovery e dalla scheda dell'oggetto, Wazuh dal
  badge dell'host, MeshCentral (console, riquadro della sessione, «Apri»), MDM, «Apri e accetta il
  certificato» della verifica di apertura.
- Fuori: gli script di installazione dell'agente d'inventario (li usano altre macchine, non il browser) e il
  «Apri servizio web» di Discovery (URL scritto a mano dall'operatore).

## [Non rilasciato] — 2026-10-20 · Via le rotte ferme dell'agente remoto

### Rimosso

- **Rotte dell'agente Python remoto** (`/api/agents`, `/api/tenant-agents/**`, `/api/tenants/[id]/agent/**`),
  **`/agent-install.sh`** (con la sua voce fra i percorsi pubblici di `auth.config.ts`), la **pagina
  `/tenants/[id]/agent`** e l'helper `lib/agente-remoto-tolto.ts`. Con la v0.9.810 erano rimaste ferme (410)
  per un giro, perché un `update.sh` più vecchio della v0.9.805 legge i tipi della build in uso che le citano e
  la build nuova sarebbe caduta (trappola di `/api/search`). La condizione è verificata il 20/10 sera, in sola
  lettura: da-invent 0.9.808, DTS 0.9.810, PX-NAS 0.9.810, tutte con lo script nuovo. La prova
  `rotte-agente-tolte.test.ts` impedisce che tornino; `/agents` («URL dell'hub») resta. Nel DB restano, senza
  uso, `tenant_agents` e `tenants.agent_*` (niente DROP). Matrice delle guardie (`docs/auth-matrix.md`)
  rigenerata.

## [Non rilasciato] — 2026-10-20 · Via la VPN precedente: l'overlay è solo NetBird

Riccardo (20/10 notte): la VPN precedente non esiste più su nessun dispositivo (verificato su Proxmox
Domarc, hub, da-invent, DTS, DA-VA-OVH, Mac) e va tolta da codice e documenti, storia compresa.
L'overlay è solo NetBird, governato da DA-Link (ADR 0011).

### Rimosso

- **Tipo di credenziale della VPN precedente** dalle API del caveau e dal pannello: un solo elenco dei tipi
  ammessi per creazione, modifica e bootstrap (`credentials-vault-tipi.ts`). Sul live 0 righe; niente
  migrazione che cancella: una riga vecchia di un tipo tolto si legge ancora e l'interfaccia la mostra come
  «Altro» (prova `overlay-precedente.test.ts`).
- **Nome dell'hub nella VPN precedente** come ripiego dell'indirizzo dell'hub (impostazione vuota sul live):
  non si legge, non si scrive e non nasce più nei DB nuovi; `GET /api/settings/hub-url` usa solo
  `public_hub_url`. La riga resta nei DB vecchi (niente DROP), nessuno la legge.
- **Agente Python remoto** (`agent/`, decisione 26 della spec NetBird: «si toglie nella tappa C1»; nessuno lo
  usava, una sola riga sull'hub mai collegata): via il pacchetto con installatore, unità, `openapi.json` e prove,
  il job di CI, l'esecutore remoto, l'elenco e il wizard degli agenti, la pagina agente del cliente e il suo
  pulsante, la scheda del modulo e il playbook. **Restano, ferme**, le rotte (`/api/agents`,
  `/api/tenant-agents/**`, `/api/tenants/[id]/agent/**`, `/agent-install.sh`: 410) e la pagina
  `/tenants/[id]/agent`, per un giro: chi aggiorna con un `update.sh` più vecchio della v0.9.805 legge ancora i
  tipi della build attiva che le citano (trappola di `/api/search`). Nel DB restano, senza uso, la tabella
  `tenant_agents` e le colonne `tenants.agent_*` (niente DROP). Un cliente rimasto con `agent_mode='remote'`
  non ripiega in silenzio sull'hub (manderebbe offline host che da lì non si vedono): il giro di scansione
  fallisce con un messaggio che dice di riportarlo in locale (prova `modalita-remota-tolta.test.ts`).
- **Doppio binario in `prepara-netbird.sh`**: lo script prepara solo NetBird e il firewall di `wt0`.
- **Policy ACL e playbook di migrazione della VPN precedente**: cancellati (la storia è in git).

### Modificato

- **`/agents` è ora «URL dell'hub»** (stessa voce di menu, solo superadmin): resta solo il riquadro di
  `public_hub_url`, che serve anche agli script dell'agente d'inventario e a cui rimanda il Launchpad.
- **Launchpad**: aprire in modifica una credenziale di un tipo non più ammesso e salvarla rimandava il suo tipo
  e prendeva 400; ora il tipo si manda solo se cambiato (`tipoDaInviare`). Gli schemi delle tre rotte delle
  credenziali stanno in `credentials-vault-tipi.ts` e sono provati col tipo tolto.
- **Playbook di oggi** (nuovo hub, nuovo bridge, DR, rotazione della chiave) riscritti su NetBird e DA-Link
  senza l'agente remoto; manuale utente allineato. Nella storia (CHANGELOG, spec, piani, ADR) il nome è
  diventato «la VPN precedente», i fatti restano quelli.

## [Non rilasciato] — 2026-10-20 · Testata delle scansioni semplificata

### Modificato

- **Pagina della rete: quattro comandi di scansione invece di dodici** (Riccardo, 20/10: «troppe voci»). Gli stessi
  strumenti comparivano due volte, una per la subnet e una per gli host selezionati (Nmap, SNMP), e «Credenziali»
  stava nel gruppo «intera subnet» pur lavorando solo sugli host selezionati. Ora la portata la decide la selezione
  nella lista: **Scoperta host** (sempre sulla subnet); **Avanzata** (subnet: ping → Nmap -sV → SNMP → Enrich in un
  giro solo lato server; host selezionati: Nmap profilo completo poi SNMP deep), con le fasi singole e la loro ultima
  esecuzione nel menu a fianco; **Accesso agli host** (solo selezione: verifica credenziali se la rete ne ha, poi
  WinRM, poi SSH, ferma alla prima fase in errore); **Attribuzione** (apre l'anteprima, col conteggio a livello 2 sul
  pulsante). «Applica diretto» è diventato «Applica tutto senza rivedere» dentro l'anteprima; VA Scan resta a destra.
  Nessuna funzione tolta: ogni comando di prima è a uno o due clic.
- **La scansione periodica entra nella stessa barra** (Riccardo, 20/10): era una riga pieghevole sotto, alta
  quanto la barra; ora è il pulsante «Scansione periodica · ogni 15 minuti» (o «· sospesa») che apre gli stessi
  controlli in una finestra.

## [Non rilasciato] — 2026-10-20 · Pagina d'accesso nuova e verifica in due passaggi

### Aggiunto

- **Verifica in due passaggi per utente** (Riccardo, 20/10; ADR 0023): un admin la chiede da Impostazioni → Utenti
  (colonna «Due passaggi»: Richiedi, Azzera, Togli); al primo accesso dopo, l'utente inquadra un QR e la attiva con
  un codice; poi entra con password e codice a 6 cifre. Chi entra con l'account Domarc (entra.domarc.it) non ha
  bisogno di niente; l'utenza di servizio `domarc` resta com'è. Nessun accesso cambia finché un admin non la chiede a
  qualcuno. Registro delle azioni in `data/audit/accessi-*.jsonl`; recupero dal server con
  `scripts/seconda-verifica.ts`.

### Modificato

- **Pagina d'accesso in due metà**, come DA-Template: marchio su fondo navy a sinistra (testata sul telefono), modulo
  bianco a destra; codice e QR nella stessa scheda; errori e blocco in avvisi col simbolo, il blocco con l'ora di
  sblocco.

### Sicurezza

- Password dell'utenza di servizio `domarc` confrontata a tempo costante.
- I tentativi d'accesso si contano prima di ogni attesa: in parallelo il blocco ora tiene (prima 60 richieste
  insieme passavano tutte il controllo).
- Un nome inesistente risponde nello stesso tempo di una password sbagliata (prima 0,1 ms contro 49 ms: si capiva
  se il nome esisteva).

## [Non rilasciato] — 2026-10-20 · Dashboard e Alert sicurezza ridisegnate

### Modificato

- **Dashboard a tre colonne** (mockup e scelta di Riccardo, 20/10): indicatori in card basse con l'anello della
  Health; Sicurezza in card bianche con la striscia a tinta piena del token e il simbolo (niente pastello: Riccardo è
  daltonico); a sinistra stato host e accessi falliti, al centro host offline (alta quanto la lista) e transizioni, a
  destra subnet e moduli. I moduli non configurati stanno in una riga sola invece di due file di riquadri grigi.
- **Barre delle subnet proporzionali**: una rete da 6 host non è più lunga come una da 100; l'offline ha la trama
  diagonale oltre al colore (verde e rosso hanno quasi la stessa luminanza).
- **Accessi falliti**: istogramma snello con media e picco. I conteggi orari vengono dall'indexer di Wazuh (gli stessi
  della pagina Alert, 5 minuti in memoria): la stima di prima ripartiva ogni gruppo d'allarme sulla sua durata e dava
  24 barre quasi uguali (massimo 13 in un'ora sull'hub). Se l'indexer non risponde si torna alla stima e c'è scritto.
- **«Uptime 24 h»** al posto di «Health» nel grafico dello stato host: conta gli host controllati nelle ultime 24 ore,
  mentre la Health in alto conta anche gli offline visti negli ultimi 7 giorni (74% contro 94% sull'hub).
- **Alert sicurezza in una schermata**: lo stato di Wazuh in quattro pastiglie sulla testata, tutti i filtri in alto,
  la coda degli eventi a sinistra (scorre con le intestazioni ferme), grafico nel tempo e classifiche in linguette a
  destra. Prima il lavoro da fare stava in fondo a tre schermate. Via la torta (ripeteva i conteggi delle categorie)
  e le frasi di spiegazione (ora nei `title`). Livelli coi token pieni al posto del pastello.

- **Colori ben distinguibili** (Riccardo, 20/10), misurati col validatore per daltonici della skill dataviz.
  Stato degli host (grafico, barre delle subnet, transizioni): online verde scuro pieno, offline **arancio a righe**,
  sconosciuti grigio chiaro (distanza minima 18,6; prima verde/rosso 7,4). Transizioni con la pastiglia ▲ online /
  ▼ offline. Categorie degli alert: tre colori fissi (accessi falliti navy, account privilegiati arancio, ransomware
  blu) e le altre grigio chiaro (prima sei tinte, coppia peggiore 3,2). Il «● da verificare» dei moduli diventa grigio
  chiaro con testo navy: il grigio pieno dei token stava a 6,2 dal verde «ok» (solo in DA-IPAM; per DA-Template resta
  una proposta). Colori in un posto solo: `--host-*` e `--alert-cat-*` in `globals.css`.

- **Via la barra in alto** (Riccardo, 20/10): ogni pagina guadagna circa 53 px. Tema chiaro/scuro, riga utente (nome e
  ruolo, il clic apre «Cambia password») ed «Esci» stanno in fondo al menu a sinistra; col menu compresso restano le
  icone. **Tolta la ricerca generale** (e ⌘K, con la rotta `/api/search`): si cerca nelle tabelle che hanno il loro
  campo, IP/MAC/hostname in Discovery.

- **Paginazione in alto** (Riccardo, 20/10: «perché tutto quello spazio inutilmente utilizzato in basso?»): sotto le
  tabelle la riga «Righe per pagina… Pagina 1 di 7» e i suoi margini toglievano ~100 px. Ora è compatta
  («[50] 1–50 di 348 « ‹ 1/7 › »») nella riga del titolo (Discovery: a destra della riga «Vista»; Active Directory:
  accanto alla ricerca di ogni linguetta), su tutte le 9 pagine che la usano; lo spazio riservato sotto le tabelle
  scende da 72 a 40 px. Discovery a 1920×1080: 18 righe visibili invece di 13.

### Corretto

- **Aggiornamento bloccato da una rotta tolta**: la v0.9.804 non si è installata sull'hub (tornato da solo alla
  v0.9.803). La build nuova controllava anche i tipi generati dalla build in uso, che citavano `/api/search` appena
  tolta. `update.sh` ora li svuota prima di costruire; `/api/search` resta come rotta ferma (risponde 410) finché
  tutte le installazioni non hanno lo script nuovo, perché chi aggiorna esegue ancora quello vecchio.
- Menu utente: il clic faceva cadere la pagina (Base UI vuole l'etichetta dentro un gruppo), quindi «Cambia password»
  non si raggiungeva.
- Alert sicurezza: senza indexer «Alert nel periodo», «Agent» e «Regole» dicevano 0 mentre la tabella mostrava gli
  eventi; ora dicono «—» col motivo.

## [Non rilasciato] — 2026-10-20 · Pulizia degli host assenti e dei cambi di IP (spenta)

Da questo rilascio la numerazione passa da 0.3.x a **0.9.801** (Riccardo, 20/10: «siamo a uno stato quasi
definitivo»). Il numero si mostra soltanto: gli aggiornamenti decidono sul commit, non sulla versione.

### Aggiunto

- **Pulizia degli host assenti** (Impostazioni → Sistema, solo admin; ADR 0022). Richiesta di Riccardo: sull'hub 178
  host offline, molti non visti da mesi, gonfiavano liste e conteggi. Si archiviano gli host offline da oltre 60
  giorni e, subito, il vecchio IP di un MAC che ha cambiato indirizzo nella stessa rete, solo se il MAC sta su due host
  esatti con nomi coerenti (sull'hub un router in proxy ARP aveva lo stesso MAC di 13 macchine diverse); dopo 90 giorni
  d'archivio si cancellano. Esclusi: apparati, host monitorati, nome scritto a mano, classificazione a mano, asset, credenziali,
  unioni a mano, multihomed, sessioni remote registrate, host recuperati a mano, MAC su più host online. Anteprima coi
  nomi e il motivo, «Applica» col numero scritto, recupero con un clic (torna l'identità, non lo storico), registro
  JSONL di ogni operazione (`data/audit/pulizia-host-*.jsonl`, 400 giorni).
- **Job notturno `pulizia_host`** alle 04:00, **spento**: si accende solo dall'interruttore della pulizia, con
  conferma; nella pagina dei job è in sola lettura e le sue rotte lo rifiutano. Gli host di una rete in scansione si
  rimandano.
- **«Archiviati»** in dashboard accanto ad «Assenti», **«IP precedenti»** nella scheda dell'oggetto.

### Cambiato

- **Il job `cleanup` («Pulizia tabelle MAC») non tocca più gli host**: dopo 30 giorni sovrascriveva la
  classificazione con `stale` e dopo 90 cancellava senza nessuna esclusione (apparati, credenziali, asset). Resta la
  pulizia di `mac_port_entries`; le soglie vecchie nelle config si ignorano.
## [Non rilasciato] — 2026-10-20 · Stato della sonda locale nel segnale verso DA-Link

Parte DA-IPAM delle «sonde integrate con DA-Link» (spec DA-Vul-can
`docs/superpowers/specs/2026-10-20-sonde-integrate-dalink-design.md`, §8.2), approvata da
Riccardo il 20/10. Perché: il 19/10 PX-NAS taceva perché non risolveva il nome dell'hub e
DA-VA-OVH perché aveva il disco pieno; la sonda lo sapeva, Domarc no.

### Aggiunto

- **Blocco `edge` nel segnale di vita** (`lib/dalink/edge-segnale.ts`, `edge-sonda.ts`):
  `{ raggiungibile, versione_vera, hub, aggiornamento, disco }` letto da `/api/v1/health`
  della sonda del cliente, copiato a lista bianca coi campi e gli elenchi chiusi della §8.1
  (valori fuori elenco → null, versioni e date solo nella loro forma, mai messaggi liberi né
  il nome dell'istanza). `raggiungibile: false` e il resto null quando la sonda non risponde,
  risponde con un errore, con qualcosa che non è JSON, o con un certificato diverso dal pin:
  un errore di trasporto non è un «ok». Sonda vecchia (solo `ok`/`version`): raggiungibile,
  il resto null, e `version` non diventa `versione_vera` (è il pyproject).
- Il blocco **non esce** se il modulo edge non è configurato (nessuna riga in
  `vuln_scanners`) o se l'istanza non ha il cliente di DA-Link. Stessa fiducia TLS delle
  altre chiamate alla sonda (pin SPKI di `cert_pin`, `leggiSaluteEdge`), timeout totale di
  3 secondi, lettura in parallelo alle sonde dei moduli: il segnale non rallenta e non
  fallisce per la sonda. DA-Link oggi ignora i campi che non conosce (`Segnale`,
  `extra="ignore"`): il segnale non prende 422; verificato col modello di `origin/main`.
- `LIMITI` del segnale in `lib/dalink/segnale-limiti.ts` (riesportati da `segnale.ts`), per
  usarli anche nel blocco della sonda senza import circolari.

### Corretto (revisione del 20/10, stesso ramo)

- **Stesse forme di DA-Link** (`dalink/sonde/forma.py` del suo ramo sonde): versioni e
  commit `^[0-9A-Za-z][0-9A-Za-z.+_-]{0,31}$` **senza tagliare** (prima si tagliavano a 64:
  una versione tagliata è un'altra versione, e DA-Link l'avrebbe scartata), interi fino a un
  miliardo, disco solo con tutti e due i numeri validi, totale > 0 e liberi ≤ totale, motivo
  del contatto con l'hub solo con esito «errore». Così nessun valore cambia significato
  attraversando il confine.
- **Modulo edge spento per scelta** (`enabled=0` senza `auto_disabled_at`): il blocco non
  esce, come chiede il contratto («assente se il modulo edge non c'è»). Resta quando lo ha
  spento la sequenza di errori: lì serve sapere se la sonda risponde.
- **Allo scadere dei 3 secondi la connessione si chiude davvero** (`AbortSignal` fino al
  socket) e il corpo ha un tetto di 64 KB: il timeout del socket di `rawRequest` è di
  inattività, e una sonda che risponde a goccia lo rinnovava all'infinito, lasciando la
  richiesta appesa dietro al segnale. `signal` e `maxBytes` sono facoltativi: le altre
  chiamate alla sonda restano come prima.

## [Non rilasciato] — 2026-10-20 · Salute coerente e passaggi a offline nello storico

### Corretto

- **Passaggio a offline delle scansioni nello storico** (`markHostsOffline`): cambiava lo
  stato senza scrivere `status_history`, quindi grafico e «Transizioni recenti» non vedevano
  chi andava offline per una scansione (sull'hub 34 host «online» nello storico e offline
  nello stato attuale). Vale da ora in avanti.
- **Salute in alto e grafico dicevano due cose** (51% contro 98% sull'hub): la riga in alto
  contava tutti gli offline, il grafico solo chi aveva controlli recenti. Decisione di
  Riccardo: «offline» = visto negli ultimi 7 giorni; gli host offline non visti da più di 7
  giorni sono «assenti» (`lib/hosts/assenti.ts`), un indicatore a parte, fuori dalla salute
  e dal grafico.

## [Non rilasciato] — 2026-10-20 · Colori ufficiali degli stati, accessi falliti nelle 24 ore

### Cambiato

- **Colori degli stati dai token di DA-Template** (design system Domarc): ✓ verde pieno
  `#1F7A4D` = funziona, ▲ giallo `#FFD400` = attenzione, ✕ rosso pieno `#8E1B20` = guasto,
  ● grigio pieno `#5B6B77` = da verificare, – grigio tratteggiato = non configurato; valori
  scuri dei token in modalità scura. Prima il verde era `green-800`, più scuro, e attenzione
  un ambra pallido («il verde deve essere un verde», Riccardo). Valgono per riquadri, riga
  Sicurezza, etichette della dashboard ed elenco di Impostazioni → Moduli.
- **Accessi falliti**: il grafico parte dalle ultime 24 ore, ora per ora in ora italiana, con
  l'interruttore per i 14 giorni (Riccardo: «è utile avere le ultime 24 ore»).

## [Non rilasciato] — 2026-10-20 · Dashboard: KPI di sicurezza

Richiesta di Riccardo del 20/10, dati misurati sull'hub prima del codice.

### Cambiato

- **Riga «Sicurezza»** (`lib/security/kpi-dashboard.ts`): vulnerabilità critiche e alte dello
  Scanner-Edge (contate come la pagina Vulnerabilità: CVE, o NVT quando la CVE manca; host
  colpiti), accessi falliti nelle ultime 24 ore con la tendenza, account bloccati in 30
  giorni, alert da gestire (dagli alert di Wazuh, diagnostici esclusi), Health AD (rilievi,
  età, tentativo fallito). Una fonte non configurata è grigia, non «0».
- **«Accessi falliti, 14 giorni»** al posto di «Attività scan recente»: barre per giorno
  italiano, account bloccati segnati sopra.
- Gli alert di Wazuh sono raggruppati e un gruppo resta aperto per mesi: ogni gruppo si
  ripartisce sul periodo in cui è rimasto aperto. Contarlo tutto nel giorno dell'ultima
  occorrenza dava 41.223 accessi falliti in 24 ore sull'hub contro circa 530 (revisione del
  20/10). Resta un'approssimazione: niente contatore giornaliero (scelta di Riccardo).

## [Non rilasciato] — 2026-10-20 · Dashboard in una schermata, stato moduli a riquadri

Richiesta di Riccardo del 20/10, proposta approvata prima del codice.

### Cambiato

- **Dashboard senza scorrere** (1920×1080, 1366×768, 1280×720): titolo e indicatori su una
  riga; «Stato moduli» a riquadri; sotto tre colonne a tutta altezza (grafico e transizioni,
  host conosciuti offline, subnet e scansioni) con le liste che scorrono dentro il riquadro.
- **Stato moduli a riquadri piccoli**, uno per applicativo: nome, ultimo aggiornamento in
  forma breve (ora esatta e dettaglio al passaggio), stato dal colore con simbolo e
  luminanza (✓ verde pieno, ! ambra, ✕ rosso pieno, ? bianco, – grigio tratteggiato). Tutti
  i moduli possibili: i non configurati o spenti in grigio, anche Inventario NIS2, Zabbix e
  Active Directory se assenti. Zabbix prende lo stato dall'esito delle letture.
- Colori degli stati in un file solo (`components/shared/stile-stato-modulo.ts`), lo stesso
  dell'elenco in Impostazioni → Moduli.

## [Non rilasciato] — 2026-10-20 · Intestazioni ferme anche sulle pagine secondarie

### Cambiato

- `<Table fissa>` sulle liste principali delle altre pagine: Subnet, Tabella ARP, Scansioni,
  Agenti remoti, IP esclusi, Anomalie, Clienti, Dispositivi (e la lista per classificazione),
  Ubicazioni, Licenze, Assegnatari, Servizi NIS2, Sorgenti DHCP, Host conosciuti, Patch
  (dispositivi e software), CVE del Patch, Storico Patch, Classificazioni, e nelle Impostazioni
  le tabelle di MAC→prodotto, identificazione dispositivi e sysObjectID. Restano come prima le
  pagine di dettaglio con più tabelle e le tabelle nei dialoghi.
- Le intestazioni ferme valgono anche per un `thead` scritto con celle normali (Anomalie).

### Corretto

- Menu: sulla Health di Active Directory non si accende anche «Active Directory» in Network,
  e il gruppo Sicurezza si apre da solo.

## [Non rilasciato] — 2026-10-20 · Tabelle con le intestazioni ferme, testate più basse

Richiesta di Riccardo del 20/10 («le intestazioni sono enormi; intestazioni e colonne
scorrono col contenuto»), proposta approvata prima del codice.

### Cambiato

- **Intestazioni delle colonne ferme**: `ScorrimentoTabella` e `<Table fissa>`
  (`components/ui/table.tsx`, hook `use-altezza-disponibile.ts`), la regola del kit di
  DA-Template: la tabella è alta quanto lo spazio che resta sullo schermo e scorre lei;
  titolo, filtri e paginazione restano dove sono. Accese su Discovery, dettaglio subnet,
  Credenziali, Inventario, Controller, Software, Vulnerabilità, Alert sicurezza e le quattro
  liste di Active Directory. Le sottotabelle delle righe espanse non si incollano.
- **Discovery**: titolo, contatori e filtri su una riga; vista e categorie su una riga. La
  tabella parte a ~180 px invece di ~410 (a 1920).
- **Dettaglio subnet**: contatori, gateway e router accanto al titolo; i quattro riquadri
  «Azioni» diventano gruppi in linea (data dell'ultima esecuzione nel suggerimento,
  «obsoleta» a vista); vista e filtri della lista nella barra della selezione; «Seleziona
  per tipo» accanto al conteggio della selezione (aggiunge, non filtra). La tabella parte a
  ~380 px invece di ~600.

## [Non rilasciato] — 2026-10-19 · Menu: Applicativi e Sicurezza al posto del Launchpad

Richiesta di Riccardo del 19/10 sera, proposta approvata prima del codice.

### Cambiato

- **Gruppo «Applicativi»** nel menu al posto del Launchpad a tessere e delle voci sparse dei
  moduli (un doppione): Patch Management (Panoramica, CVE, Storico), Controllo remoto
  (Dispositivi, console MeshCentral), Zabbix, e le console esterne (Scanner-Edge, Wazuh, UniFi,
  LibreNMS, Graylog, MDM) in una scheda nuova. Solo i moduli accesi. `/launchpad`,
  `/integrations` e `/appliance` portano a Impostazioni → Moduli; le righe dei moduli esterni
  in dashboard alla pagina del modulo.
- **Gruppo «Sicurezza»**: Vulnerabilità, Alert sicurezza e Health Active Directory (la pagina AD
  si apre sulla scheda Health con `?tab=health`).
- **Network**: «Credenziali» come sezione con Credenziali e Controller di rete.
- Nel menu è evidenziata solo la voce più precisa (su CVE del Patch non anche «Panoramica»,
  su Assegnatari non anche «Asset»).

### Corretto

- Riga MDM della dashboard verso `/settings/mdm` (andava a «Modulo sconosciuto»); messaggi
  d'apertura che citavano «la Launchpad»; manuale (§22 riscritta, albero del menu).

## [Non rilasciato] — 2026-10-19 · Moduli, MDM e Discovery più leggibili (F09-F11)

Proposta approvata da Riccardo il 19/10, oggetto per oggetto.

### Cambiato

- **Moduli: un elenco e una pagina per modulo** (F10). La scheda mostrava insieme
  configurazione, installazione, salute, certificati e vault di tutti i moduli (49 pulsanti):
  ora è una riga per modulo (nome, «Opzione», stato con fondo, bordo e simbolo, salute in
  parole, «Apri») e ogni modulo ha `/settings/moduli/<chiave>`. I collegamenti di prima
  (`#module-…`, `#int-…`) portano lì.
- **Desktop remoto senza agente: interruttore nella pagina di MeshCentral** (F10). Stava solo in
  `.env.local` e dall'interfaccia non si vedeva: sull'hub la voce RDP mancava per questo.
  Ora è un'impostazione del tenant; `MESHCENTRAL_SENZA_AGENTE=1` resta e vince.
- **MDM come gli altri moduli** (F11): nell'elenco, nella salute (dall'esito della
  sincronizzazione, senza sonde di rete) e nel Launchpad solo con la console configurata.
- **Un solo reset** in Impostazioni: «Reset lab» faceva la stessa cosa di «Reset per nuovo cliente».
- **Discovery** (F09): viste per attività (Inventario, Sicurezza, Rete) che filtrano le colonne
  senza toccare l'ordine salvato (l'ordine delle 19 colonne è una decisione di Riccardo, 23/05);
  le sigle (Cred, Conf, CVE C/H/M, DHCP, AD, MH…) si spiegano passando sull'intestazione; i
  filtri rapidi di serie in italiano, quelli a zero dietro «Altre categorie». «Più IP» e
  «Altro» contavano sempre 0: ora contano con la loro regola.

### Corretto

- **Filtri rapidi personali di Discovery** (`user:<slug>`): cliccandoli la tabella si svuotava
  (confrontava la classificazione con «user:…»). Ora tabella e conteggi usano una regola sola
  (`prendePreset`); un filtro di serie rinominato dall'utente tiene il suo nome.
- **verify-install verso l'host locale** non controlla più il nome del certificato (`-k` solo
  per `https://127.0.0.1` e `https://localhost`): sull'hub ogni aggiornamento finiva «con avvisi».

## [Non rilasciato] — 2026-10-19 · Correzioni dell'analisi del 19/10 (F01-F04, F06-F08)

### Corretto

- **Import per unione** (F01): falliva sempre su un'installazione vera («UNIQUE constraint
  failed: tenant_settings.key», le migrazioni scrivono 4 chiavi anche su un tenant nuovo) e
  annullava tutto. Decisione di Riccardo: **vince la destinazione**. Sulle tabelle a chiave
  naturale la riga del bundle si salta e la pagina elenca le chiavi rimaste quelle di prima;
  sulle tabelle a id numerico un id già presente ferma l'import prima di scrivere, con le
  tabelle e i conteggi: l'unione non rinumera, e saltare la riga attaccherebbe le righe figlie
  del bundle a quella sbagliata. Anche gli indici UNIQUE parziali o su espressione seguono la
  regola, e il segno delle conversioni si legge dal bundle: una sorgente già convertita non si
  riconverte, come con lo svuotamento.
- **Reset per nuovo cliente** (F02): la rotta chiamava la gemella di `db.ts`, che dentro un
  tenant cercava `users` nel DB del cliente («no such table: users»): non ha mai funzionato.
  Decisione di Riccardo: **restano le impostazioni del cliente e gli utenti**. La rotta usa lo
  stesso reset del laboratorio e riapre il wizard; la gemella di `db.ts` dentro un tenant passa
  a quella del tenant. Il reset ora dichiara cosa **resta** (`TABELLE_TENUTE`: impostazioni,
  configurazione dei moduli dell'appliance, classificazioni personalizzate) e svuota ogni altra
  tabella del tenant: le due liste a mano lasciavano controller di rete con le password,
  telefoni, Wazuh, vulnerabilità, apparati e topologia del cliente di prima. Non scrive più il
  flag d'onboarding globale dell'hub (apriva `requireAdminOrOnboarding` a tutti i tenant).
- **Aggiornamento con servizio fermo** (F03): `update.sh` chiudeva «riuscito» senza riavvio né
  salute, e il commit risultava avviato. Ora l'esito è `pronto_non_avviato`, il commit avviato
  resta quello di prima, `auto-update` non rifà la build ogni 15 minuti finché il servizio è
  fermo, e verso DA-Link (che accetta quattro esiti) va come «interrotto», fase «avvio».
  Ogni build scrive il suo commit in `DA_COMMIT`: un ritorno indietro torna al codice della
  build in uso, non al commit avviato (dopo un «pronto_non_avviato» non coincidono).
- **verify-install fallito** (F04): l'esito resta «riuscito» (salute buona), ma la scheda
  Aggiornamenti dice «riuscito, con avvisi» e «Aggiorna ora» riporta l'avviso.
- **`stato-aggiornamento.mjs` non partiva da una cartella dietro un collegamento simbolico**
  (macOS `/var/folders`): le 9 prove «rosse per `flock`» del Mac erano questo. Si confrontano
  i percorsi reali.
- **Menu compatto da tastiera** (F06): Invio/Spazio aprono il flyout, Tab ci entra, Escape lo
  chiude e torna al pulsante; `aria-expanded` e `aria-haspopup`.
- **Azioni riservate al viewer** (F07): Discovery offriva al viewer terminale SSH, desktop
  remoto, test credenziali, installazioni, LibreNMS ed eliminazioni, che il server poi
  rifiutava. Regola unica `eAdmin` (`src/lib/permessi/ruolo.ts`, hook `useEAdmin`); per il
  viewer «Apri la scheda».
- **Controllo remoto che spariva su un errore** (F08): una lettura non riuscita diventava
  «nessun nodo». Ora la scheda dice «non riesco a leggere» con il codice e un Riprova.

## [Non rilasciato] — 2026-10-19 · Segnale verso DA-Link: stati dei moduli sulle basi modulari

### Novità

- **MeshCentral negli `stati_componenti`** (terzo modulo della base modulare di
  Deploy-Appliance, 19/10): container `meshcentral`; `operativo` solo se gira e la sua UI su
  127.0.0.1:4443 risponde con un codice < 400 (o col suo healthcheck), mai dal file-segno.
  Senza, con IPAM acceso DA-Link non vedeva lo stato di MeshCentral (VM 900).

- **`stati_componenti` nel segnale verso DA-Link** sulle basi modulari di Deploy-Appliance
  (file `/etc/da-appliance/modules/modular-v1`): IPAM `operativo`, Edge dal container
  (`operativo` solo se healthy, Docker muto = omesso). Perché: sulla base trasmette un
  mittente alla volta, e con IPAM acceso DA-Link mostrava ancora l'ultima fotografia della
  base («ipam disattivato»), vista nel collaudo M5.1 sulla VM 900. Le appliance legacy non
  mandano il campo.

## [Non rilasciato] — 2026-10-18 · MeshCentral: desktop remoto senza agente

### Novità

- **RDP e VNC senza agente** dalla scheda host (card «Controllo remoto»): per gli host senza agente MeshCentral con la
  3389 o la 5900-5902 aperte. La sessione la apre il server MeshCentral dell'appliance, dentro DA-IPAM, senza
  installare niente sulla postazione; le credenziali si inseriscono nella sessione. DA-IPAM crea alla bisogna il
  gruppo «Domarc Senza Agente» e il device. **Spento di default** (`MESHCENTRAL_SENZA_AGENTE=1`), da provare sul
  pilota. Dettagli in `docs/modules/interni/meshcentral-rmm.md`.
- **Terminale SSH dalla scheda host**: con la porta 22 aperta la card «Controllo remoto» offre anche il terminale SSH
  di DA-IPAM (prima solo dal menu di /discovery), con le credenziali salvate dell'host. Non dipende dal flag.

## [Non rilasciato] — 2026-10-18 · DA-Link: nodi delle sedi oltre la prima

Un'appliance per sede per cliente (decisione del 18/10/2026): dalla seconda sede il nodo si chiama
`<codice>-ipam-<n>`.

### Correzioni

- **`DALINK_NODO=<codice>-ipam-<n>` accettato** (n da 2 a 99, senza zeri davanti) in `src/lib/dalink/config.ts` e in
  `scripts/dalink/prepara-netbird.sh`: prima solo `<codice>-ipam`, e un'appliance di seconda sede risultava «non
  valida» (nessun segnale a DA-Link) e non poteva entrare in NetBird. Il codice cliente del nodo deve restare quello di
  `DALINK_CODCLI`.
- **Prove SSH stabili** (`ssh-chiave`, `ssh-connessione-caduta`, `chiave-ssh-percorsi`): la causa non era il carico.
  `utils.generateKeyPairSync("ed25519")` di ssh2 scrive male circa una chiave su 256 (toglie il byte 0 in testa alla
  pubblica) e poi la rifiuta con «Malformed OpenSSH private key». Le prove ora prendono la chiave da `ed25519Prova()`,
  che la rigenera finché ssh2 la rilegge. Solo codice di prova.

## [Non rilasciato] — 2026-10-16 · pannello Zabbix in sola lettura (opzione)

Passo 7.4-7.5 del piano di solidità. Perché: DA-IPAM sapeva solo se il proxy Zabbix gira sulla macchina; il pannello
mostra cosa il centro sa degli apparati di questo cliente, dall'API di lettura per cliente di DA-Zabbix (design
`docs/2026-10-16-api-lettura-per-cliente-design.md` in DA-Zabbix, ancora da approvare: decisioni provvisorie sotto).

### Modifiche

- **Pagina `/zabbix`** (voce «Zabbix» nel menu solo se acquistato, configurato e acceso) e scheda in Impostazioni →
  Moduli, con l'etichetta «Opzione». Stati: non acquistato · da configurare · spento · guasto · attivo. **Senza
  configurazione, spento o non acquistato: zero richieste al centro.**
- **Configurazione nel DB del cliente** (tabelle nuove `zabbix_lettura_config`, `zabbix_abbinamenti` in
  `db-tenant-schema.ts`, `CREATE TABLE IF NOT EXISTS`): indirizzo https del centro, chiave di lettura `zl1.<id>.<segreto>`
  cifrata a riposo e mai restituita, impronta TLS facoltativa (`sha256//…` come DA-Link o SHA-256 del certificato),
  codice cliente atteso (proposto da `/etc/dalink/oggetto.env` se c'è), nome del proxy della macchina (facoltativo:
  altrimenti `Hostname=` del file del proxy). Un indirizzo nuovo vuole la chiave riscritta.
- **Client** (`src/lib/zabbix-lettura/`): TLS sempre verificato, senza interruttore (catena e nome, oppure l'impronta,
  controllata prima di mandare la chiave sullo stesso socket); 5 s per aprire, 15 s in tutto; attesa crescente dopo
  i fallimenti (15 s, 30 s … fino a 5 minuti, persistente, `Retry-After` rispettato), «Riprova adesso» per un admin.
  Ogni risposta deve portare il `codcli` di questa istanza: un altro codice è **«guasto: cliente errato»** e nessun
  dato si mostra. Le risposte si validano con Zod; un campo strano diventa «non so» / «vecchio», mai «sì».
- **Dati vecchi** (§6): con `vecchio: true` o `dati_affidabili: false` la disponibilità è «non so» (accanto l'ultimo
  valore noto), i valori sono segnati vecchi, mai «tutto ok». Guasto: l'ora dell'ultima lettura buona e nessun dato.
- **Abbinamento host ↔ DA-IPAM** (§5): hostid verificato tenuto; IP unico → «proposto» finché una persona non
  conferma; IP condiviso (o doppio in DA-IPAM) → «ambiguo» coi candidati, niente salvato; verificato che cambia IP o
  sparisce → «perso», mai riabbinato da solo. Si salvano solo le conferme.
- **Proxy della macchina come componente locale**: se gira lo dice la macchina, se è in linea lo dice il centro.
  DA-IPAM non lo avvia, non lo ferma e non lo riavvia, nemmeno quando si aggiorna (lo prova un test).
- **Rotte**: `GET /api/zabbix/pannello` (sessione), `POST` stesso percorso = «Riprova adesso» (admin);
  `GET|PUT|DELETE /api/zabbix/config` (admin); `POST|DELETE /api/zabbix/abbinamenti` (admin). Elenco host paginato a
  50, misure chieste solo per la pagina (le sette chiavi della v1). `docs/auth-matrix.md` rigenerata.
- `/api/modules` restituisce anche `pannelli.zabbix` (per il menu, nessuna rete). Il pannello non entra nel catalogo
  dei moduli: il segnale verso DA-Link non cambia (il proxy lo conosce già come `zbx`).

### Decisioni provvisorie (da confermare con Riccardo, domande del §8 del design)

- Strada di rete: overlay NetBird; TLS per catena o per impronta.
- Più sedi: si mostrano tutti gli host del cliente col loro proxy, segnando quelli di questa macchina (filtro «Solo
  questa macchina»).
- Misure: le sette chiavi della v1. Diritto: `opzioneAcquistata("zabbix")`, sempre vero fino alla licenza di DA-Link.

### Installazioni esistenti

Le due tabelle nascono vuote alla prima apertura del DB del cliente. Nessuna configurazione = pannello «da
configurare», nessuna voce di menu, nessun traffico. Oggi l'API del centro non esiste ancora (spenta finché
DA-Zabbix non la pubblica).

## [Non rilasciato] — 2026-10-16 · LibreNMS «appliance» dall'import JSON

Seguito del passo 5 del piano di solidità. Perché: Deploy-Appliance ora dichiara il LibreNMS che installa lui
(`extra.mode = "appliance"` nell'import JSON dei moduli, `mode: "appliance"` nel PUT di ripiego), ma l'import
scriveva sempre `external`, e la scheda proponeva «Converti» a ogni installazione nuova.

### Modifiche

- **Import JSON dei moduli** (`POST /api/modules/import`): per LibreNMS con `extra.mode` uguale a `"appliance"` scrive
  il modo `appliance`; senza `extra.mode` (installatore vecchio), con un altro valore o per Graylog scrive `external`
  come prima. Logica in `modules/import-integrazione.ts` (pura, provata in `import-integrazione.test.ts`).
- Il PUT di ripiego (`/api/integrations/librenms`) accettava già `mode: "appliance"` dal passo 5: niente da cambiare.
- **Installazioni esistenti**: nessuna migrazione. Una riga `external` resta tale finché un import nuovo con
  `extra.mode` o «Converti» non la riscrive.

## [Non rilasciato] — 2026-10-16 · apertura delle interfacce dei moduli: «Verifica» dice perché non si aprono

Passo 4b del piano di solidità del 16/10 (parte DA-IPAM; analisi `2026-10-16-catena-apertura-interfacce-moduli.md`).
Perché: «Verifica» provava solo l'URL dell'API, mai quello che apre il browser. Un'interfaccia che non si apriva dava
un riquadro vuoto o la pagina di login, senza una causa.

### Modifiche

- **Verifica «apertura per il browser»** accanto a quella dell'API, nel modulo comune di salute
  (`verificaAperturaModulo` in `modules/health.ts`, motore `modules/apertura-browser.ts`, URL per modulo
  `modules/apertura-bersagli.ts`, rotta `GET /api/modules/[key]/apertura?origine=…`, sessione richiesta). Esiti:
  certificato non fidato, nome errato, scaduto (tre controlli indipendenti: OpenSSL si ferma al primo), login
  richiesto, riquadro bloccato (X-Frame-Options, CSP `frame-ancestors`, contenuto misto), risposta di un'API invece
  dell'interfaccia, errore HTTP, non raggiungibile, nessun indirizzo. Ogni esito ha la spiegazione in italiano; con un
  problema di certificato, finché non c'è la CA interna di DA-Link, l'istruzione per accettarlo una volta e
  l'**impronta SHA-256** da confrontare. Il certificato si legge senza rifiutarlo e lo si giudica nel codice; la GET che
  segue non porta credenziali. **Modulo spento: nessuna chiamata** (verdetto `off` della sonda, prima di tutto).
- **Pagina dei moduli** (Impostazioni → Moduli): per Scanner-Edge, LibreNMS, Graylog, Wazuh, MeshCentral e controller,
  il riquadro «Verifica» con due righe distinte, «API» e «Apertura per il browser».
- **LibreNMS**: il login automatico si giudica dal contenuto della risposta (rinvio a `/login`, campo password, 419),
  non dalla presenza di `laravel_session`, che Laravel dà anche con la password sbagliata: `/sso` risponde con un errore
  spiegato invece di un 302 verso il login. Prima di usare la sessione in cache si controlla che apra ancora LibreNMS:
  se finisce sul login, cache svuotata e login nuovo (anche nel proxy; `clearLibreNMSWebSessionCache` non aveva
  chiamanti). Il 302 porta a LibreNMS sullo stesso nome con cui il browser ha aperto DA-IPAM, dove finiscono i cookie,
  se LibreNMS è servito da nginx dell'appliance; altrimenti una pagina spiega che l'accesso automatico non può
  funzionare da quel nome. `insecureTls` del login resta (certificato autofirmato dell'appliance), ma la verifica lo
  dice e mostra l'impronta.
- **MeshCentral**: la sessione nel riquadro chiede subito la verifica e mostra la causa vera: certificato (con
  l'impronta) oppure origine non ammessa da `frame-ancestors`, con le origini ammesse e quelle **da ammettere**
  (quella di adesso più l'host dell'appliance). `allowedFramingOrigins` lo scrive l'installatore, non DA-IPAM.
- **Scanner-Edge**: l'URL dell'interfaccia viene dal nodo che serve davvero la 6443 (`resolveEdgeBrowserUrl`: voce
  «edge» del vault scritta dall'installatore, poi host pubblico dell'appliance), non dall'host di `base_url` (in
  consolidated 127.0.0.1, niente pulsante; in full l'IP dell'edge, porta sbagliata). Launchpad, card e verifica usano
  la stessa funzione; `deriveEdgeUiBase` resta solo come ripiego per un edge fuori dall'appliance.
- **Wazuh e Graylog**: la Launchpad e il viewer leggono la stessa fonte (`resolveWazuhBrowserUrl`,
  `resolveIntegrationBrowserUrl`). Il vault si legge con qualunque etichetta del tipo («Wazuh SIEM» dell'installatore
  compresa, mai l'API :55000), non più solo «dashboard». Graylog ripiega sulla 9443 di nginx, non sulla 9000. Le porte
  dell'appliance sono in una tabella sola (`PORTE_UI_APPLIANCE` in `integrations/public-url.ts`).

### Prove

- `modules/__tests__/apertura-browser.test.ts`: server `https.createServer` finti su 127.0.0.1 con certificati
  generati sul momento (`certificati-finti.ts`, X.509 v3 con SAN, senza openssl): fidato, autofirmato, nome errato,
  scaduto, login richiesto, X-Frame-Options DENY, CSP `frame-ancestors`, JSON 401, porta chiusa.
- `integrations/__tests__/librenms-sessione-web.test.ts`: Laravel finto che dà il cookie anche col login sbagliato.
- `modules/__tests__/apertura-moduli.test.ts`: spento = nessuna chiamata; edge in full; Wazuh/Graylog stessa fonte;
  MeshCentral con l'origine non ammessa.

### Da verificare su un'appliance vera

- LibreNMS aperto con un nome diverso da `APP_URL`: se genera link assoluti verso l'IP, i cookie non li seguono.
- Le intestazioni vere di MeshCentral con `allowedFramingOrigins`, e quelle di Graylog e LibreNMS nel viewer.
## [Non rilasciato] — 2026-10-16 · MDM: il job segue l'interruttore, spegnimento automatico spiegato

Passo 3 del piano di solidità del 16/10. Perché: «sincronizzazione automatica abilitata» non creava nessun job
`mdm_sync` (nessuno lo creava), dopo cinque errori l'MDM si spegneva da solo e riaccenderlo lasciava il contatore a
cinque (il primo errore lo rispegneva), e la pagina era aperta anche a chi non è admin.

### Modifiche

- **`saveMdmConfig` allinea il job `mdm_sync`** in una transazione (come `ensureWazuhSyncJobForAllTenants`): acceso →
  il job c'è ed è acceso (creato ogni 60 minuti, o riacceso, mai doppio); spento → il job si toglie. `PUT /api/mdm/config`
  ricarica lo scheduler del tenant quando il job cambia, e ora restituisce l'errore della vista aggregata invece di
  ignorarlo.
- **Riattivare azzera `consecutive_errors`** (anche dopo lo spegnimento automatico); salvare da acceso non lo tocca.
- **Colonne nuove `last_attempt_at` e `last_success_at`** in `mdm_config`: nella CREATE di `db-tenant-schema.ts` e,
  sui DB esistenti, con `ALTER TABLE ADD COLUMN` idempotente nello stesso file (`assicuraColonneMdmConfig`), chiamata
  da `mdm-config.ts` all'apertura della connessione. `db-tenant.ts` non è toccato. `last_sync_at` resta com'era.
- **Pagina /settings/mdm solo per admin** (gli altri tornano a /settings), come le sue API. Lo spegnimento automatico è
  spiegato in pagina (quanti errori, il limite, come riattivare); ultimo tentativo e ultima riuscita separati.
- **Testi**: «Android» al posto di «Android/iOS» (pagina MDM e scheda in Impostazioni).

### Invariato

- Il job resta in tabella dopo lo spegnimento automatico e gira a vuoto («disabled») finché l'admin non salva:
  toglierlo dall'interno del job lascerebbe allo scheduler un cron senza riga.

## [Non rilasciato] — 2026-10-16 · LibreNMS solo locale: modo «Installato dall'appliance»

Passo 5 del piano di solidità del 16/10, parte DA-IPAM. Perché: LibreNMS è integrato e solo locale (decisione di
Riccardo), ma l'installatore dell'appliance lo registra come «Istanza esterna» e la scheda offriva ancora di puntare un
LibreNMS esterno.

### Aggiunte

- **Modo nuovo `appliance`** (`IntegrationMode`): LibreNMS installato dall'installatore dell'appliance. Accettato dove si
  accetta `managed` (PUT `/api/integrations/librenms`); per sync, grafici, accesso automatico e salute vale come
  `external` (URL + token). DA-IPAM non ne gestisce il contenitore: avvio, arresto e rimozione restano solo per `managed`.
  Solo per LibreNMS: Graylog e Loki lo rifiutano (400, motivo in italiano). Logica pura in `integrations/librenms-modo.ts`.
- **«Istanza esterna» sparisce dalla tendina di LibreNMS** per le configurazioni nuove (`vociModalita`); al suo posto
  «Installato dall'appliance». Graylog e Loki come prima.
- **«Converti in «Installato dall'appliance»…»**: unico passaggio da `external` ad `appliance`, nella scheda di
  LibreNMS con conferma in italiano, e `POST /api/integrations/librenms/converti` (solo admin, corpo
  `{ "conferma": true }`). Cambia solo il modo: indirizzo, token e password restano. Rifiutato (409) se il modo non è
  `external` o se manca l'indirizzo.

### Invariato

- **Le righe `external` esistenti restano leggibili e funzionanti**: nessuna migrazione automatica; in tendina compaiono
  come «Istanza esterna (da convertire)». Il PUT continua ad accettare `external`: lo manda ancora Deploy-Appliance
  (`connect.sh`), e così l'import del JSON dei moduli.
- Da fare fuori da qui: censimento in sola lettura su hub, cliente A e pilota; Deploy-Appliance `connect.sh` che scrive
  `appliance`; il kit di DA-Link (K2a).

## [Non rilasciato] — 2026-10-16 · moduli opzionali: campo «offerta» ed etichetta «Opzione»

Passo 4c del piano di solidità del 16/10. Perché: Riccardo ha deciso che MDM, Patch/Chocolatey, MeshCentral, Wazuh e
Zabbix sono moduli opzionali, potenzialmente a pagamento, mentre LibreNMS è integrato. La fonte del diritto sarà la
licenza consegnata da DA-Link, che non esiste ancora: si prepara solo il campo e la presentazione.

### Aggiunte

- **Campo `offerta: "base" | "opzione"`** nel descrittore dei moduli (`modules/registry.ts`), letto dalla tabella pura
  `OFFERTA_MODULO` (`modules/offerta.ts`). Opzioni nel catalogo: Patch Management, MeshCentral, Wazuh. LibreNMS e gli
  altri: base. **MDM e Zabbix non hanno una voce nel catalogo**: non se ne inventa una (l'MDM ha comunque l'etichetta
  sulla sua scheda in Impostazioni → Sistema).
- **Stato di presentazione** delle opzioni, funzione pura `statoOfferta`: non acquistato · acquistato da configurare ·
  spento · attivo · guasto. L'ingresso `acquistato` oggi è sempre vero (`opzioneAcquistata`), col perché scritto nel codice.
- **Etichetta «Opzione»** nella griglia della Launchpad (lo stato nel suggerimento), nelle sezioni del tab Moduli e
  sulla scheda MDM.

### Invariato

- **Nessun blocco e nessun cambio di comportamento** su hub, cliente A e pilota: nessun modulo si spegne, nessuna sonda
  di salute cambia, il segnale verso DA-Link è lo stesso.

## [Non rilasciato] — 2026-10-16 · salute dei moduli: «spento» non è «guasto»

Passo 4 del piano di solidità del 16/10. Perché: su un'istanza appena installata ogni sonda di un modulo spento diceva
`fail` (visto a schermo il 15/10), Patch Management diceva `ok` solo perché l'interruttore era acceso, Inventory Agent
non aveva sonda e Network Services era «ok» con un 200 anche con Unbound fermo.

### Modifiche

- **Verdetto nuovo `off`** (`ModuleHealthVerdict` in `modules/health.ts`): modulo spento o mai configurato, nessuna
  chiamata, status «never» (fuori dal conteggio di errori e avvisi). Vale per Scanner-Edge, Wazuh, LibreNMS, Graylog,
  MeshCentral (ora segue l'interruttore: spento non chiama più il server anche coi parametri rimasti), Network
  Services, Patch, Inventory Agent e controller UniFi. Un modulo **acceso a metà** (LibreNMS o Graylog senza URL,
  Wazuh senza URL, MeshCentral senza parametri, Network Services senza bridge) resta un guasto: `fail`.
- **Patch Management acceso: «locale, non verificato»** (`unverified`) invece di `ok` dedotto dall'interruttore.
- **Inventory Agent ha una sonda**: l'età dell'ultimo inventario ricevuto (`inv_agent_endpoint.last_seen_at`), non
  l'interruttore. Fino a 48 ore ok, fino a 8 giorni degradato (l'intervallo massimo degli agenti è 7), oltre guasto;
  mai ricevuto = degradato.
- **Network Services letto dal contenuto di `/api/v1/status`**: un verdetto per servizio (Unbound, AdGuard, PowerDNS,
  Kea; `network-services/salute.ts`): acceso ok, fermo ma abilitato guasto, fermo e disabilitato spento. Il modulo è
  degradato con un servizio guasto, guasto se nessuno è acceso. La pagina /network-services mostra lo stesso verdetto
  per servizio e, a tutti, «configurazione dalle variabili d'ambiente» quando `source` è `env` (anche nel dettaglio
  della sonda).
- **Consumatori**: Launchpad (pallino e scritta «Spento» / «Locale, non verificato»), dashboard («Locale, non
  verificato» al posto di «Mai eseguita»), «Ripara» (un modulo spento non è riparato: dice di accenderlo),
  notifica di salute dell'appliance (salta i verdetti che non sono una misura).

### Invariato

- **Segnale verso DA-Link**: parte solo la salute dei moduli accesi (più il sistema), e solo con `ok` | `degraded` |
  `fail`. `unverified` va come `ok` (come prima per Patch), `off` non parte (`verdettoPerDaLink` in `dalink/fatti.ts`).
  Inventory Agent acceso ora ha la sua voce.
- **Deploy-Appliance `connect.sh`**: legge `verdict`; un modulo `off` cade nel ramo «health non determinato» (avviso,
  l'installazione prosegue) invece che in `fail`.
## [Non rilasciato] — 2026-10-16 · errori e operazioni lunghe nell'interfaccia dei moduli

Passo 2 del piano di solidità del 16/10. Perché: nella pagina Moduli un errore si vedeva come uno stato («Docker non
trovato», «Non configurato», «Non installato», scheda «Disabilitato») e il polling di un'installazione con la sessione
scaduta, il servizio riavviato o la rete giù girava per sempre senza dire niente.

### Modifiche

- **Caricamenti con `fetchJson` + `LoadError`** in `integration-card.tsx` e `modules-tab.tsx` (stato di Docker, moduli
  opzionali, Network Services, configurazione di LibreNMS/Graylog/Loki): con un errore compare il riquadro «Impossibile
  caricare…» con «Riprova»; durante il caricamento «Caricamento…», non «Non installato».
- **Polling dell'installazione** (integrazioni e Docker) da un modulo puro, `src/lib/integrations/polling-job.ts`, e
  dall'hook `useJobPolling` (un giro alla volta, fermo all'uscita dalla pagina). 401 → «Sessione scaduta», polling fermo;
  404 → «Esito sconosciuto: il servizio è stato riavviato», polling fermo; rete giù o 5xx → messaggio col tentativo
  («tentativo 2 di 5»), e al quinto di fila polling fermo col perché. Il messaggio resta accanto al log.
- **Un solo `toggleServizio`** (`src/lib/network-services/toggle-servizio.ts`) per Network Services e DNS: non lancia
  mai, dà sempre un messaggio; a schermo resta lo stato di prima finché la rilettura del bridge non lo cambia.
- **`job-store.ts`**: log tenuto alle ultime 500 righe (la prima dice quante ne mancano) e job finiti tolti dopo un'ora,
  alla prima creazione o lettura dell'elenco. L'esecutore fuori processo resta nella tappa 4 del piano del 12/10.

### Prove

- `polling-job.test.ts` (200 in corso e finito, 401, 404, 500 fino alla soglia, rete giù, conto azzerato, corpo strano),
  `job-store.test.ts` (tetto del log, pulizia), `toggle-servizio.test.ts` (riuscito, 502, ok:false, 401, rete giù).
## [Non rilasciato] — 2026-10-16 · lo stato dell'aggiornamento nel segnale verso DA-Link

Passo 1d del piano di solidità (metà DA-IPAM; la metà DA-Link è in DA-Link, con le email ad allarmiDA@domarc.it).
Perché: DA-Link vedeva versione e salute, ma non che un'appliance era ferma su un aggiornamento fallito.

### Aggiunte

- **Campo `aggiornamento` nel segnale**: commit avviato, ramo, esito, fase, commit tentato, tentativi e date, da
  `data/aggiornamento.json`. Solo stato: messaggi e avvisi restano sull'istanza (possono contenere percorsi).
  Assente se l'istanza non ha ancora uno stato; una lettura rotta non ferma il segnale.

## [Non rilasciato] — 2026-10-16 · «Aggiorna ora» passa dal servizio d'aggiornamento

Passo 1c del piano di solidità. Perché: c'erano due strade d'aggiornamento. Il timer usava `update.sh` (ora con
build separata, salute e ritorno indietro), mentre «Aggiorna ora» faceva pull, `npm install` e build dentro il
processo acceso, sopra la sua `.next`, con un ritorno indietro tutto suo.

### Cambiate

- **«Aggiorna ora»** (Impostazioni → Aggiornamenti e banner) lascia `data/aggiornamento-richiesto` e avvia
  `<servizio>-update.service` con `systemctl --no-block start`. La rotta non esegue più comandi; risponde
  `started` con l'ora della richiesta. `auto-update.sh` consuma il file e lo tratta come
  `DA_INVENT_FORZA_AGGIORNAMENTO=1`: chi preme il pulsante riprova anche un commit già fallito 3 volte.
- **Ogni giro di `auto-update.sh` lascia il suo esito** in `ultimo_controllo` (già aggiornato, solo documentazione,
  aggiornamento avviato, commit fallito in attesa, fetch fallito), così il pulsante non resta mai senza risposta.
- **Scheda «Stato dell'aggiornamento»**: codice scaricato e avviato, ultimo tentativo con fase, esito, tentativi e
  avvisi. Dopo il clic la segue fase per fase anche durante il riavvio (fino a 5 minuti senza risposta), e a
  esito riuscito ricarica la pagina. Un aggiornamento già in corso all'apertura si segue lo stesso.
- «Riavvia» controlla la build in uso (`.next-attiva`), non per forza `.next`.
- Fuori da systemd (sviluppo) «Aggiorna ora» spiega di usare `scripts/update.sh --restart`.

### Documenti

- Piano del 12/10: MDM, GLPI e «Verifica» per modulo nella tappa 6; la tappa 9 riscritta (elenco delle
  appliance e stato dell'aggiornamento a DA-Link, nessun comando verso le appliance).

## [Non rilasciato] — 2026-10-16 · aggiornamento automatico: ritenta e non lascia l'app rotta

Passo 1 del piano di solidità (1a + 1b). Perché: `auto-update.sh` confrontava origin con HEAD, e HEAD avanza col pull
prima del build. Un build fallito lasciava HEAD = origin, il giro dopo diceva «già aggiornato» e non ritentava più;
intanto il build era stato fatto sopra la cartella `.next` del processo acceso.

### Cambiate

- **Build in una cartella separata**: `update.sh` costruisce nella cartella libera fra `.next-a` e `.next-b` mentre
  l'app continua a girare dall'altra (provato: 141 richieste su 141 a 200 durante un build). Il nome della cartella in
  uso sta in `.next-attiva`, letto da `next.config.ts`; si cambia solo a build riuscita. Perché: Next scrive la
  cartella dentro i file compilati, quindi una build non si può rinominare dopo.
- **Controllo di salute dopo il riavvio**: fino a 90 s (`DA_INVENT_ATTESA_SALUTE`) per un 200 da `/api/health`; se non
  arriva, torna al commit e alla cartella di prima (con `npm install` se è cambiato il lock) e riavvia.
- **Stato su file** (`data/aggiornamento.json`, `scripts/stato-aggiornamento.mjs`): commit avviato, ultimo tentativo
  con fase, esito, tentativi e avvisi. `auto-update.sh` confronta origin col commit avviato e ritenta un commit fallito
  al massimo 3 volte (`DA_INVENT_MAX_TENTATIVI`), poi aspetta un commit nuovo; `DA_INVENT_FORZA_AGGIORNAMENTO=1` riprova
  subito. Un giro morto a metà conta come «interrotto». Lo leggeranno la pagina Aggiornamenti e il segnale verso DA-Link
  (passi 1c e 1d).
- **Solo documentazione** resta senza build né riavvio, ma solo se la build accesa è quella di HEAD.

### Invariato

- Al primo giro senza stato si assume che HEAD giri, come prima. Le installazioni con la sola `.next` passano alle due
  cartelle al primo aggiornamento riuscito.

## [Non rilasciato] — 2026-10-16 · topologia: unire e separare a mano gli oggetti della mappa

Piano `docs/superpowers/plans/2026-10-16-apparati-multihomed-unisci.md`, decisione in ADR 0021. Perché: un apparato con
più schede su più reti (il NAS dell'hub: quattro indirizzi, tre reti, MAC diversi) era tre oggetti sulla mappa, e nessuna
regola automatica può dire che sono uno solo. Riccardo (16/10): **nessuna regola automatica nuova, si unisce solo a mano**.

### Aggiunte

- **«Unisci con…» e «Separa…»** nel tasto destro della mappa (di oggi e per cavo), nella scheda dell'oggetto (sezione
  «Sulla mappa») e nella barra della Discovery («Unisci (N)…» con più righe). Solo gli admin; prima di scrivere
  un'anteprima obbligatoria («Vedi cosa succede»). Perché: decidere l'oggetto giusto vedendo che cosa cambia.
- **«Separa…» toglie anche una fusione automatica sbagliata** (per MAC, nome, apparato fisico), mai l'indirizzo
  dell'apparato né quello con l'IP di gestione. Perché: oggi una fusione sbagliata non aveva rimedio.
- **Due tabelle nel DB del cliente** (`topology_unioni`, `topology_separazioni`), migrazione additiva e idempotente
  all'apertura; le righe non si cancellano mai (chi e quando restano). Perché: `physical_device_id` lo riscrive il
  risolutore e guida le scansioni, che un gesto sulla mappa non deve toccare.
- **`misura-cavi --unisci/--separa/--unioni`**: le unioni in memoria su una copia, prima di farle davvero.
- **Ogni «Unisci» in un gruppo nuovo**, con un 409 chiaro se cambierebbe un'altra unione già fatta. Perché: con «il gruppo
  più basso» un'unione nuova poteva portare via un indirizzo a una vecchia senza dirlo (revisione finale, casi provati).

### Invariato

- **Senza righe la mappa è identica a prima**, nelle due mappe (impronte uguali sulle copie dell'hub e del cliente A).
  «Stesso device fisico» delle scansioni resta com'è: convivono due funzioni simili (confermato da Riccardo).

## [Non rilasciato] — 2026-10-16 · credenziali 2g (T27): via colonne e tabelle vecchie, archivio unico completo

**Rilasciata e applicata il 16/10** (v0.3.310): pulizia su hub, cliente A e pilota fra le 16:12 e le 16:19, ognuno
con il suo backup accanto; sull'hub prima un `VACUUM` della rete principale, perché le 4 pagine «never used» facevano
fallire (giustamente) il controllo del backup. Controller e Active Directory riletti subito dopo: tutti «ok».

Piano `docs/superpowers/plans/2026-10-15-tappa2-archivio-credenziali.md`, sotto-tappa 2g, Task 27. Perché: dal T26
nessuno legge più le fonti vecchie, ma i segreti sono ancora lì, fuori dall'archivio (colonne di `network_devices`,
di `network_controllers` e di `ad_integrations`, catene vecchie). La pulizia dei dati è **uno script**, non una
migrazione di `getTenantDb`: su un'appliance che riceve `main` girerebbe all'apertura, senza prova a vuoto, backup e
conferma. Lo lancia la sessione principale sul server, a servizio fermo, con l'ok di Riccardo per ognuno.

### Aggiunte

- `scripts/credenziali/pulizia-t2.ts` (regole in `src/lib/credentials/pulizia-t2.ts`): a vuoto di base, coi nomi a
  terminale; `--applica` chiede la conferma scritta (il codice del tenant), fa il backup `.bak-YYYYMMDD-HHMMSS`
  accanto al DB (spazio controllato prima) e pulisce un tenant alla volta, in una transazione col segno
  `credenziali_t2_pulizia`. Prima controlla le condizioni del T26 (segni chiusi, lasciati della 2e uguali a
  `--lasciati-accettati`, nessuna riga Omada, registro dei ripieghi a zero dal rilascio della 2f: niente attesa di
  giorni). Due modi sempre dichiarati: `--copia` (guardia delle copie) o `--servizio <unità>` (dati veri: servizio e
  timer dell'aggiornamento devono essere fermi, letti da `systemctl show`, perché `is-active` di un'unità che non
  esiste risponde «inactive» come un servizio fermo).
- `scripts/credenziali/togli-chiavi-hub.ts`: toglie da hub.db le due chiavi «di default» (D3) e le
  `integration_unifi_*`, solo quando nessuno le leggerà più (con un tenant attivo, la sua 2d e la sua migrazione
  UniFi devono essere già fatte; altrimenti restano, col perché). A vuoto stampa solo i nomi, mai i valori.

### Modifiche

- **Cosa si svuota** (decisioni di Riccardo del 16/10): le colonne dei soli apparati lasciati accettati che hanno
  già un binding equivalente (la definizione della 2e, ora una funzione sola usata da conversione e pulizia); un
  apparato con una colonna piena fuori dall'elenco, uno accettato con una colonna senza equivalente o un binding
  inline **bloccano il tenant**, elencati. Controller e AD si svuotano (`''`) solo dove c'è la voce: le righe senza
  voce restano com'erano e si elencano. Le due tabelle delle catene vecchie si tolgono con due `DROP` nella stessa
  transazione: se una fallisce torna indietro tutto. L'elenco dei lasciati accettati va nel segno.
- **Ripieghi da confermare**: il registro scrive caso, tenant e firma, non l'apparato. Con dei lasciati accettati,
  i `cred_colonna_apparato` dal rilascio della 2f possono venire proprio da loro: non bloccano da soli, si stampano
  per firma col conteggio e si confermano nella stessa conferma scritta, col numero (`<tenant> <n>`). Lo script
  delle condizioni del T26 li dice «DA CONFERMARE» (uscita 3), mai «in regola».
- **Schema dei tenant nuovi senza le catene vecchie** (`network_host_credentials`, `host_detect_credential` e il loro
  indice): un tenant nuovo nasce senza, la 2d non ha niente da convertire. Nei DB di prima le toglie la pulizia.
- **Script di misura della topologia e dei MAC per porta**: l'utente del controller viene dalla voce (la colonna
  della riga, dopo la pulizia, è vuota); senza voce o se non si decifra, errore invece di un utente vuoto.

### Correzioni della revisione

- **`--servizio da-ipam.service` apriva il freno del timer.** La guardia ricavava il timer come
  `<unità>-update.timer`, quindi guardava `da-ipam.service-update.timer`, che non esiste, e lasciava scrivere col vero
  `da-ipam-update.timer` acceso (pull, npm install e build sotto lo script). Ora il nome si accetta con o senza
  `.service` e timer e aggiornamento si ricavano dal nome dell'app; un altro suffisso o un punto nel nome è un errore.
  Il timer che non c'è passa solo se non c'è nemmeno `<app>-update.service`; e deve essere fermo anche
  `<app>-update.service`, perché fermare il timer non ferma un aggiornamento già partito, che alla fine riavvia il
  servizio. Gli script stampano le tre unità guardate col loro stato.
- **Via `--dal`** da `pulizia-t2.ts` e `condizioni-2g.ts`: sostituiva la data del segno della 2f anche con una data più
  tarda, e un ripiego vero dopo il rilascio spariva dal conto (con `--applica` la pulizia partiva). I ripieghi contano
  dalla data del segno, come dice il piano. I due script rifiutano le opzioni che non conoscono (uscita 2): ignorata,
  un'opzione tolta o scritta male farebbe girare lo script senza quello che si credeva di chiedere.

### Effetto accettato

- Dopo la pulizia i due apparati lasciati dell'hub non hanno più nemmeno le colonne: restano senza credenziale
  valida finché una Prova dalla scheda non riesce (il binding fallito resta, ed è la strada per tornare ad avere
  accesso). Tornare indietro dalla pulizia vuol dire il `.bak` di quel tenant: si perde quello che è stato scritto
  dopo l'ora del backup.

## [Non rilasciato] — 2026-10-16 · credenziali 2g (T26): il vecchio non si legge più

Piano `docs/superpowers/plans/2026-10-15-tappa2-archivio-credenziali.md`, sotto-tappa 2g, Task 26. Perché:
dalla 2e e dalla 2f le credenziali stanno nell'archivio, ma il motore e i lettori ripiegavano ancora sui posti
vecchi; finché li leggono, svuotarli (T27) cambierebbe in silenzio la credenziale di qualcuno. Due decisioni di
Riccardo del 16/10: **niente attesa di 14 giorni** (D9 rivista: bastano i segni chiusi, il registro dei
ripieghi a zero dal rilascio della 2f e i giri del giorno andati bene) e **i due apparati lasciati dell'hub
accettati così**.

### Modifiche

- **Il motore legge solo l'archivio**: niente più binding inline, colonne di `network_devices`
  (`credential_id`, `snmp_credential_id`, utente e password, `community_string`, `api_token`), catene vecchie
  (`network_host_credentials`, `host_detect_credential`) né chiavi «di default» dell'hub, nemmeno in un tenant
  senza il segno della 2d. Il «public» dichiarato (D5) resta. Perché: erano i ripieghi che la 2g toglie, e un
  tenant mai convertito li avrebbe ripresi.
- **Effetto accettato da Riccardo (16/10)**: sull'hub i due apparati che la 2e ha lasciato (binding fallito
  verso la stessa voce della colonna, uno SSH e uno WinRM) da qui hanno la scelta «nessuna» e restano senza
  credenziale valida finché una Prova dalla scheda non riesce.
- **Controller e AD senza voce dicono «Credenziale mancante»**, qualunque sia il segno della 2f: le colonne della
  riga non si leggono più e la «forma vecchia» sparisce dalla finestra del controller e dalla pagina AD. Le
  righe Omada lasciate dalla 2f restano senza voce, e bloccano la pulizia.
- **Gli usi di una voce** (D8) non contano più colonne dell'apparato, catene vecchie e pin: una voce rimasta
  solo lì si può eliminare (le colonne hanno ON DELETE SET NULL).
- **La prova dalla finestra** (apparato non salvato) porta le voci scelte (`voci_provvisorie`), non più le
  colonne dell'oggetto.
- **Le rotte degli apparati non mandano più le colonne vecchie**, nemmeno mascherate: una `SELECT *` le
  porta ancora e un segreto rimasto (cifrato) non deve uscire.
- **Export e import**: catene vecchie e pin non si esportano più; un bundle di prima della 2d si importa anche
  in un DB senza quelle tabelle, con le righe convertite in memoria (tabelle temporanee) nella lista della
  rete e nelle righe host, con le regole di sempre. La conversione della 2d su un DB senza le tabelle vecchie
  non ha niente da convertire (`done:`).
- **La conversione della 2e** ricostruisce lei la scelta di prima (binding inline e colonne passati al motore
  solo per il suo controllo «prima/dopo»): serve ancora per i bundle di prima e per le appliance che arrivano
  da prima della 2e; senza, ogni apparato con le sole colonne risulterebbe lasciato, cioè senza accesso.

### Tolte

- `getHostDetectCredentialId`, `setHostDetectCredential`, `getNetworkHostCredentialIds`,
  `replaceNetworkHostCredentials` (le due gemelle): nessuno le chiamava più.
- `resetConfiguration` (le due gemelle) non nomina più le due tabelle vecchie: dove ci sono, le loro righe se ne
  vanno con la cascata; dove la pulizia le avrà tolte, la DELETE avrebbe fatto fallire tutto il reset.
- I campi vecchi delle credenziali dal tipo `NetworkDevice` e da chi li scriveva (a NULL). Le colonne restano
  nello schema: toglierle vorrebbe dire ricostruire la tabella più collegata.

### Aggiunte

- `scripts/credenziali/condizioni-2g.ts`: le condizioni per partire con la 2g, sulla copia dei dati, in sola
  lettura (segni, lasciati della 2e e della 2f ricalcolati a vuoto, registro dei ripieghi dal rilascio della
  2f). Un `parziale:` della 2e passa solo con `--lasciati-accettati <tenant>:<id>,<id>` uguale ai lasciati di
  adesso: mai dedotto, mai di default. La regola sta in `src/lib/credentials/condizioni-2g.ts`, che userà anche
  la pulizia (T27).

## [Non rilasciato] — 2026-10-16 · topologia T3: la mappa per cavo, spenta per cliente

Spec `docs/superpowers/specs/2026-10-14-topologia-collegamenti-reali-design.md` §13.11.4, piano
`docs/superpowers/plans/2026-10-15-topologia-collegamenti-T3.md`, decisione in ADR 0020. Perché: la mappa di oggi
disegna una linea per coppia e un albero dalle tabelle degli indirizzi; la mappa nuova disegna una linea per
cavo e l'albero dallo spanning tree, ma due modelli che decidono lo stesso albero si accendono solo uno
alla volta. **Con l'interruttore spento la mappa è identica a prima** (impronte uguali sulle copie dell'hub e
del cliente A, dopo ogni correzione).

### Aggiunte

- **La mappa nuova, per cliente, spenta**: «Dati della mappa → Mappa nuova» (`topologia.mappa.cavi`, solo
  gli admin accendono e spengono). Perché per cliente: si accende dove ogni differenza della traccia è
  spiegata, e si spegne con un clic se qualcosa non torna (torna la mappa di prima, nessun dato perso).
- **«Anomalie della rete»** in «Dati della mappa»: i casi in cui l'albero non regge (per esempio un core sotto un
  accesso), per nome, con la porta. Perché: oggi si vedono solo guardando la mappa.
- **«Candidati per porta»** nel pannello dell'oggetto: per ogni porta, gli apparati che la sentono e le prove (da
  quale lettura, a che ora). Perché: scegliere il cavo giusto per una ★ senza indovinare.
- **Ruoli «Core» e «Accesso»** nel menu del ruolo, accanto a «Apparato di rete», «Attaccato» e «Decide il
  sistema». Perché: l'albero ha una testa e una gerarchia, e a volte la rete non la dice.
- **Tipo «tunnel»** per i collegamenti a mano. Perché: un tunnel fra due sedi non è un cavo e non va confuso
  con uno.
- **Il nodo scelto evidenzia i suoi collegamenti** (ciano pieno, gli altri sbiaditi; lo spessore dice ancora la
  velocità). Richiesta di Riccardo sulla bozza; solo con la mappa nuova.
- **Istanze MSTP sui bridge MikroTik in MSTP**: 2 comandi in più in sola lettura (`/interface bridge msti
  print` e il suo `monitor`), **solo su quei bridge**; sugli altri i comandi restano 6 (router) e 8 (switch).
  Perché: un tunnel fra due bridge della stessa regione può essere bloccato nell'albero comune e attivo per
  alcune VLAN; senza le istanze si vede solo «bloccato».
- Una ★ vale **per collegamento**, non più per coppia; il segmento è un oggetto con le sue voci («Togli dal
  segmento»); un fascio si ignora cavo per cavo. Perché: con due cavi fra due apparati la coppia non
  dice quale.

### Correzioni

- **Un fatto vecchio non fa più «giù» un cavo visto oggi** (M5): un `running = 0` di 90 giorni fa, di una fonte
  non più letta, diventava «giù» anche se il cavo era visto oggi da un'altra. La soglia usa l'orologio passato
  alla funzione.
- **`PUT /api/topology/settings/letture` ha le sue prove** (M6): prima nessuna prova ne fissava il comportamento
  (corpo non valido, apparato non disponibile).
- I quattro casi trovati misurando sui dati veri fanno parte del **modello nuovo**, non sono correzioni della
  mappa di prima (che resta com'è): una porta che sente due apparati non dà un cavo; un bond è il suo fascio e
  mai «instradato»; un router o firewall dentro una VM sta dentro il suo hypervisor; due porte con lo stesso
  nome si distinguono per indice. I collegamenti «dalle VM» non principali stanno nei dettagli
  dell'hypervisor («visto dalle VM anche su ‹porta›»). Perché: la misura sul cliente A ne ha trovati 2, tutti
  verso lo stesso hypervisor, nessuno nella mappa attesa.
- Nessuna migrazione: nessuna tabella o colonna nuova.

## [Non rilasciato] — 2026-10-16 · credenziali tappa 2f: controller e AD dall'archivio

Piano `docs/superpowers/plans/2026-10-15-tappa2-archivio-credenziali.md` (sotto-tappa 2f, zona rossa).
Perché: chiave e password dei controller UniFi e l'account LDAP dell'AD stavano nelle righe delle loro tabelle,
fuori dall'archivio: non si vedevano nella pagina Credenziali e non si potevano riusare né contare fra gli usi.

### Modifiche

- **Le credenziali dei controller e dell'AD diventano voci dell'archivio, una volta sola**
  (`converti-integrazioni.ts`, segno `credenziali_t2_integrazioni`): «UniFi · <nome>» (chiave, oppure utente e
  password: anche una console UniFi OS con utente locale, ADR 0019) e «AD · <nome>». Per ogni riga il segreto
  si decifra in memoria prima e dopo e deve essere uguale, altrimenti ROLLBACK. Le colonne vecchie restano
  piene fino alla 2g, per poter tornare al codice di prima.
- **Controller e AD leggono la voce**. Le colonne della riga valgono solo per una riga mai convertita, e il
  ripiego si registra; con la conversione chiusa una riga senza voce dice «Credenziale mancante» e non parte
  nessuna connessione.
- **Un cambio d'indirizzo del controller o del DC scollega la voce e svuota le colonne** (D12), a meno che la
  stessa richiesta non scelga di nuovo una voce: così una chiave o una password non partono verso un host
  nuovo che nessuno ha confermato.
- Una voce di controller o di AD non si elimina finché è in uso (409 con l'uso elencato).
- Il WinRM del DHCP dell'AD e la sonda WinRM accettano solo una voce Windows e usano la sua porta (prima
  5985 fissa).
- Nella finestra del controller una voce nuova vuole tutti i campi del suo metodo; il server rifiuta un
  utente nuovo senza password invece di scartarlo.
- **Omada**: le righe Omada non si convertono (Omada non si legge ancora e i suoi segreti non hanno un
  formato): si lasciano come sono e il segno resta `parziale:`. Oggi non ce ne sono.

## [Non rilasciato] — 2026-10-16 · credenziali tappa 2e: le credenziali degli apparati nell'archivio

Piano `docs/superpowers/plans/2026-10-15-tappa2-archivio-credenziali.md` (sotto-tappa 2e, zona rossa).
Perché: le credenziali di un apparato stavano in tre posti (binding d'archivio, binding «inline» con utente e
password nel binding, colonne vecchie di `network_devices`), e la pagina ne mostrava uno solo; un «Nessuna»
scelto dall'utente poteva essere scavalcato da una colonna invisibile.

### Modifiche

- **Binding inline e colonne vecchie diventano voci e binding d'archivio, una volta sola**
  (`converti-apparati.ts`, segno `credenziali_t2_apparati`): ogni inline diventa la voce «<apparato> ·
  <protocollo>» con lo stesso segreto cifrato e la stessa storia di prova; una colonna senza binding equivalente
  diventa un binding non provato; poi le colonne si svuotano. Per ogni apparato si controlla che la scelta resti
  la stessa leggendo solo i binding (impronta e porta): se cambierebbe, l'apparato si lascia com'era e si elenca.
- **Chi scrive scrive solo nell'archivio**: creazione dell'apparato, modifica del singolo, modifica in blocco,
  assegnazione ai router delle reti, apparato DHCP del DC, tabella delle credenziali dell'apparato. Una voce
  scelta va in testa ai binding del protocollo e quelli che c'erano restano con la loro storia; «Nessuna» toglie
  i binding di quel protocollo dopo una conferma che dice quanti (anche quelli riusciti).
- **Una voce scelta che è già fallita su quell'apparato resta esclusa, e la risposta lo dice** (prima passava
  per riuscita).
- **Utente senza password** in creazione o modifica: 400, invece di un binding incompleto.
- Il token di Omada viene dall'archivio; il wizard del router trova la voce da sostituire fra i binding.
- `delete`/`update` di un binding di un altro apparato rispondono 404 (prima lo cancellavano).

## [Non rilasciato] — 2026-10-16 · credenziali tappa 2d: una lista sola per rete

Piano `docs/superpowers/plans/2026-10-15-tappa2-archivio-credenziali.md` (sotto-tappa 2d, zona rossa).
Perché: le credenziali di una rete stavano in tre posti (lista della rete, catene vecchie per ruolo, chiave
«di default» dell'hub) e in un quarto per host (i pin del rilevamento); la pagina ne mostrava uno solo.

### Modifiche

- **Catene vecchie e pin entrano nella lista della rete, una volta sola** (`converti-catene.ts`, segno
  `credenziali_t2_catene`): le voci già presenti non si duplicano, quelle di un tipo che non vale per il
  protocollo si saltano e si contano. Le tabelle vecchie restano congelate fino alla 2g.
- **Il motore non legge più catene vecchie né chiave dell'hub** dopo la conversione: una voce tolta dalla
  lista non torna, e sull'hub la chiave «di default» non si accoda più alle reti.
- **Rilevamento sul motore** (Windows, SSH, fase 4 della scansione completa): prova prima la voce che
  funzionava, poi il resto della lista; prima un pin provava solo se stesso e un host con la password
  cambiata restava non rilevato. La scansione completa non salta più la fase SSH con la lista vuota.
- **Reti**: i quattro campi per ruolo si accodano alla lista con un avviso; la GET non restituisce più le
  catene vecchie. `detect_credentials` dell'host risponde 400 («campo superato»). Via la scheda «Credenziali
  host di default» da Impostazioni → Sistema.
- **Anteprima per lo scanner edge**: gli slot vengono dalla catena del motore, uguali prima e dopo.
- **Usi di una voce**: catene e pin congelati non contano più; una voce tolta dalla lista si elimina.
- **Import**: un bundle esportato dopo la 2d (segno chiuso) non si riconverte, così le voci tolte non
  tornano; un bundle di prima si converte come prima.

## [Non rilasciato] — 2026-10-16 · credenziali tappa 2c: archivio coi tipi per esteso

Piano `docs/superpowers/plans/2026-10-15-tappa2-archivio-credenziali.md` (sotto-tappa 2c, zona rossa), ADR 0017.
Perché: la spec chiede otto tipi per esteso e un archivio unico; il CHECK della tabella ne ammetteva cinque.

### Modifiche

- **La tabella `credentials` si ricostruisce una volta senza il CHECK sui tipi**, partendo dalla sua
  definizione attuale, con figli, violazioni e contatore degli id controllati prima e dopo (se non tornano,
  ROLLBACK). I tipi validi stanno in `src/lib/credentials/tipi.ts`.
- **«Linux» confluisce in SSH** ovunque (sull'hub 1 voce convertita, stesso id e stesso segreto); le v3 vecchie
  diventano del tipo SNMP v3. Un segno in `tenant_settings` impedisce di rifare la conversione.
- **Chiave SSH** come metodo della voce SSH, nel trasporto principale (D6); paramiko e il terminale la
  rifiutano con un messaggio. Una password SSH sbagliata ora dà subito «credenziali rifiutate» invece di un
  timeout dopo 15 secondi (i fallimenti registrati passano da [connect_timeout] ad [auth_failed]).
- **Pagina Credenziali e API sui tipi per esteso**: eliminare una voce in uso risponde 409 con l'elenco degli
  usi (D8); una voce non si lega più a un protocollo per cui non vale (400); le API non restituiscono più le
  colonne `encrypted_*` ma `ha_*`; la creazione rapida offre solo i tipi del protocollo.
- **Finestra «Modifica Rete»**: salva rete e lista credenziali in un colpo solo e un errore si vede; una rete
  senza gateway si salva; le catene vecchie nascoste non vengono più riscritte.
- `PATCH /api/hosts/bulk-update` restituisce `credentials_failed`: prima l'errore si ingoiava.
- **Attenzione all'export**: un bundle esportato da questa versione, importato in un'installazione di prima
  della 2c, viene annullato per intero se contiene voci SNMP v3, UniFi, Omada o AD; le voci SSH a chiave vi
  arrivano senza la chiave.

## [Non rilasciato] — 2026-10-16 · la porta segue il protocollo anche in modifica

- **Nella finestra di modifica dell'apparato la porta segue il protocollo, e una porta di un altro protocollo
  si segnala.** Perché: sul pilota un MikroTik creato in SNMP e passato a SSH dalla modifica è rimasto con
  protocol=ssh, port=161 (la finestra non aveva il campo porta), e l'acquisizione SSH, che usa la porta
  dell'apparato, falliva: niente tabella MAC né vicini, col binding SSH sulla 22 provato con successo. Ora la
  finestra mostra la porta e la manda nel PUT se cambiata; cambiando protocollo la porta passa a quella del primo
  binding del nuovo protocollo (la stessa regola del motore: un binding SSH sulla 2222 dà 2222), poi a quella
  propria della credenziale compatibile, poi allo standard (SSH 22, WinRM 5985, API 443). Verso SNMP la porta non
  si tocca: per un apparato SNMP è quella del ripiego SSH della tabella MAC, e portarla a 161 lo rompeva.
  Tornando al protocollo salvato torna la porta salvata, una porta scritta a mano dopo il cambio resta, e Proxmox
  tiene la porta dell'API. PUT e creazione restituiscono un avviso (non un rifiuto) se la porta
  è lo standard di un altro protocollo: un rifiuto bloccherebbe anche il cambio del nome degli apparati già
  storti, e Proxmox tiene la porta dell'API anche in SSH.
- **Le scansioni non spostano più un apparato SSH su una porta che non è SSH.** Se la porta salvata non risulta aperta, si cercano prima le porte del protocollo (22, 2222); le porte del produttore (per MikroTik 8291 Winbox e 8728 API) valgono solo per l'accesso API. Prima uno switch MikroTik in SSH finiva sulla 8291 e la lettura SSH continuava a fallire (pilota, 16/10).

## [Non rilasciato] — 2026-10-16 · una firma di porte non è un modello

- **Il modello non viene più dall'impronta di sole porte, e quello già scritto così si corregge.** Perché: sul
  pilota il UniFi Cloud Gateway Fiber (192.168.99.250) aveva modello «QNAP QTS», perché la firma 8080+22+443
  vinceva fra le porte aperte, e le scansioni successive lo preservavano anche davanti al sysDescr SNMP. Ora
  l'etichetta dell'impronta fa da modello solo se c'è una fonte che non sia di porte o TTL (SNMP, banner, regola su
  sysDescr/OID/hostname/MAC, profilo vendor); il sysDescr «Ubiquiti UniFi UCG-Fiber 5.1.33 …» dà `UCG-Fiber`; un
  modello salvato uguale all'etichetta di un'impronta di sole porte viene sostituito dal modello nuovo o azzerato
  alla scansione successiva. I modelli scritti a mano, da SNMP o dagli agenti non si toccano.
- **Correzioni dalla revisione.** Perché: banner HTTP/SSH, SNMP e SMB entrano fra le fonti appena la sonda risponde
  ma non decidono l'etichetta, e col banner della porta 22 «QNAP QTS» tornava modello; ora contano solo una regola
  con una condizione non di porte o il profilo vendor. Il modello si azzera solo se TUTTE le impronte con
  quell'etichetta sono di porte: una scansione senza SNMP non cancella più un «QNAP QTS» venuto da una regola OID
  (le regole del seed condividono le etichette). Senza una colonna sulla provenienza resta un salto: due scansioni
  di sole porte di fila lo azzerano alla seconda. L'override del profilo vendor è una funzione provata.

## [Non rilasciato] — 2026-10-16 · credenziali tappa 2b: un motore solo sceglie le credenziali

Piano `docs/superpowers/plans/2026-10-15-tappa2-archivio-credenziali.md` (sotto-tappa 2b, nessun dato toccato).
Perché: sette funzioni sceglievano la credenziale con ordini diversi; ora le sceglie un motore solo
(`src/lib/credentials/resolve.ts`), che legge anche le fonti vecchie come fonti dichiarate e registrate.

### Modifiche

- **L'acquisizione degli apparati, l'inventario, le patch e il terminale scelgono col motore unico.** Sugli
  apparati resta sulle fonti dell'apparato (binding, inline, colonne), come prima (D1b).
- **Un binding che ha fallito la prova si salta** finché una prova non riesce (D10): l'apparato passa al
  candidato successivo fra le sue fonti, o resta senza credenziale invece di usarne una che non funziona.
  Fotografia sulla stessa copia dei dati del 15/10: sull'hub 3 apparati cambiano per questo (2 WinRM restano
  senza credenziale, 1 SSH passa alla voce d'archivio successiva).
- **Le chiavi globali dell'hub entrano nelle catene delle reti solo se puntano a una voce che esiste ed è del
  tipo giusto** (sull'hub, nel secondo tenant, spariscono da una rete dove non puntavano a niente).
- **Un apparato con l'SNMP solo in un binding risulta «ha SNMP»**: per access point, stampanti, telecamere e
  simili il piano di acquisizione diventa «periferica SNMP» (al cliente A: 2 ponti radio classificati access
  point, che prima erano letti come switch con la tabella MAC via SSH).
- **Patch: le righe WinRM in fermo non si usano più**; il ripiego sull'account dell'AD resta, dentro il motore
  (D4). Corretto prima del rilascio l'ordine con più integrazioni AD.
- Le scelte delle fonti vecchie (colonne, catene vecchie, chiave dell'hub, «public») si annotano nel registro
  dei ripieghi: servono a decidere quando togliere il vecchio (2g).

## [Non rilasciato] — 2026-10-16 · controller UDM anche con utente locale e password

Chiesto da Riccardo il 16/10 (ADR 0019). Perché: sull'appliance pilota il controller è un UDM con un account
locale (`rgadmin`) che non può creare la chiave API, l'unico modo con cui si leggevano le console UniFi OS; salvato
come self-hosted falliva sempre, anche con la password giusta, senza dire perché.

### Modifiche

- **UDM / console UniFi OS: «Chiave API» oppure «Utente locale e password»** nella finestra del controller. Con
  l'utente: `POST /api/auth/login`, letture col cookie `TOKEN` e il CSRF, `POST /api/auth/logout` alla fine; stesso
  certificato fissato al primo uso. Il metodo scelto viaggia col salvataggio e il server rifiuta i campi dell'altro
  (una password scritta senza utente non sparisce più lasciando entrare la chiave salvata); niente colonne nuove; un
  controller self-hosted con utente e password passa a UDM senza riscrivere la password.
- **Login rifiutato detto chiaro e mai ritentato**: 401 utente o password, 403 (o 499) account senza permessi
  sull'app Network o con la 2FA, 429 console che ha bloccato i tentativi. Un secondo tentativo potrebbe bloccare
  l'account. Un 404 o un rinvio al login dicono che l'indirizzo non è una console UniFi OS (tipo self-hosted).
- **«Questo indirizzo è una console UniFi OS: scegli UDM»**: lo dicono la prova e il salvataggio di un controller
  self-hosted puntato a un UDM (una `GET /` anonima, dal suo cancello: niente corpo, niente cookie, chiave o CSRF).

## [Non rilasciato] — 2026-10-15 · credenziali tappa 4: il wizard usa l'archivio delle credenziali

Proposta approvata da Riccardo il 15/10. Perché: il wizard apriva, ma chiedeva le stesse cose di prima. Il router
voleva utente, password e community in linea (finivano sull'apparato, fuori dall'archivio), il passo «Credenziali»
richiedeva di nuovo SNMP, SSH, Windows e Linux in quattro blocchi fissi (una voce per tipo) e la subnet sceglieva
solo fra quei quattro. «Indietro» ignorava quanto già creato ed «Esci» dimenticava il punto raggiunto.

### Modifiche

- **Credenziali per prime**: il primo passo mostra l'archivio (nome, tipo, utente mascherato, porta) e lo gestisce
  con lo stesso modulo della pagina Credenziali, ora un componente condiviso: più voci per tipo, modifica ed
  eliminazione, nessuna obbligatoria. I tipi sono quelli che l'archivio accetta, con le etichette di
  `credentials/tipi.ts` («Linux» come SSH): i tipi nuovi delle sotto-tappe 2c/2f compaiono da soli.
- **Router dall'archivio**: «Credenziale» e «SNMP per porte/LLDP» sono tendine delle voci adatte all'accesso
  (regola unica tipo ↔ protocollo), con «nuova nell'archivio» che crea e seleziona, e «Prova connessione».
  Tornando indietro il router già creato si modifica, mandando solo i campi toccati (`/api/onboarding/router`).
- **Active Directory**: la credenziale WinRM si sceglie fra le voci Windows dell'archivio.
- **Prima subnet**: tutte le voci dell'archivio, con casella e frecce per l'ordine (prima SNMP, poi SSH, Windows, le
  altre), nella lista nuova delle credenziali della rete.
- **Punto raggiunto ricordato** (`/api/onboarding/progresso`, impostazione `onboarding_progresso:<cliente>`): «Esci»
  segna il wizard completato come prima, ma riaprendolo da Impostazioni si riparte da lì; router, rete e integrazione
  AD già creati non si ricreano. Il wizard non scrive più `host_windows_credential_id` / `host_linux_credential_id`.

### Correzioni della revisione

- **Le credenziali cambiate nel router già creato si usano davvero**: tornando «Indietro» il wizard mandava il PUT
  dell'apparato, che scrive solo le colonne; i binding creati alla registrazione e la porta restavano quelli di prima,
  e il polling continuava con la voce vecchia mentre il wizard diceva «Router aggiornato». Ora la modifica passa da
  `/api/onboarding/router`, che in una transazione aggiorna colonne, porta della voce (2222, o 22/161 cambiando
  accesso) e i due binding che le rispecchiano; gli altri binding dell'apparato restano. Un router con lo stesso
  indirizzo già registrato (dal vecchio wizard, o con il punto non salvato) non si crea una seconda volta: si propone
  di usarlo, e le sue credenziali in linea passano alle voci scelte.
- **Router registrato dopo la rete**: «Completa e apri la rete» lo collega alla rete già creata (prima il collegamento
  si faceva solo alla creazione).
- **«Reset lab» azzera anche il punto raggiunto**, e un punto con oggetti spariti riparte dal passo che li crea (dalle
  credenziali se sono spariti tutti) invece che dall'ultimo passo con niente dietro.
- **Archivio non caricato = niente creazioni alla cieca**: router, Active Directory e rete non si creano senza
  credenziali come se l'archivio fosse vuoto; le tendine dicono «Caricamento…» o «Archivio non caricato» invece di
  «nessuna voce, creane una».
- **DNS svuotato = DNS cancellato** (prima il campo vuoto si ignorava); «Indietro» aspetta il salvataggio del punto.
- **SNMP v3 riconoscibile**: il tipo si chiama «SNMP (v1/v2c o v3)» finché l'archivio non ha un tipo v3 suo, una voce
  col livello di sicurezza si mostra «SNMP v3», e «nuova nell'archivio» con accesso SNMP v3 apre il modulo già in
  authPriv.
- **Active Directory già creata**: la credenziale WinRM si cambia anche dal wizard (l'account resta della sua pagina).
- **Telefono**: il modulo della voce scorre quando è più alto dello schermo (SNMPv3 authPriv), e nella lista della
  prima subnet il nome della voce sta sopra il tipo; i pulsanti piccoli a 13 px.

### Da sapere

- La modifica del singolo apparato **fuori dal wizard** aggiorna ancora solo le colonne, non i binding: si sistema con
  la sotto-tappa 2e (che lì aggiunge la voce in testa invece di sostituirla).

## [Non rilasciato] — 2026-10-15 · topologia T2.5: la lettura degli hypervisor (lldpd e bond), spenta

Spec §13.5.5, piano di T2 Task 7. Perché: dove sugli host Proxmox gira `lldpd`, l'host dice da sé a quale porta di
quale switch è attaccata ogni scheda, compresi i cavi di riserva dei bond che non portano VM e che oggi la mappa
non vede; e il MAC permanente dei membri dei bond è quello con cui le schede si annunciano agli switch.

### Aggiunte

- **«LLDP e bond degli hypervisor» si può accendere** in «Dati della mappa → Letture in più per la mappa» (prima
  diceva «non disponibile in questa versione»). Nasce spenta. Accesa, la lettura notturna degli hypervisor, dopo
  la scansione e al più una volta l'ora per apparato, manda su ogni nodo tre comandi in sola lettura, ognuno a
  parte: `command -v lldpcli`, `lldpcli -f json0 show neighbors details` (solo se c'è), `ip -d -j link show`.
  Scrive i vicini LLDP dell'host, il tipo e lo stato delle schede, il membro attivo o «di riserva» di ogni bond e
  i MAC permanenti: servono al modello per cavo e **la mappa di oggi non cambia**; i vicini LLDP dell'host
  compaiono anche nella scheda «Neighbors» dell'apparato, che non filtra per fonte. Un host senza `lldpd` non è un
  errore; un comando che non risponde o dà un'uscita che non si capisce non scrive niente al posto suo, e
  l'esito per apparato lo dice col codice. Il lettore è scritto sull'uscita vera di un nodo dell'hub con `lldpd`.

## [Non rilasciato] — 2026-10-15 · credenziali tappa 2a: SNMPv3 letto per intero, modifica in blocco che non azzera

Piano `docs/superpowers/plans/2026-10-15-tappa2-archivio-credenziali.md` (sotto-tappa 2a, solo codice,
nessun dato toccato). Fotografia delle scelte delle credenziali prima/dopo sulla stessa copia dei dati
del 15/10: 0 differenze su hub e cliente A.

### Correzioni

- **SNMPv3 letto per intero**: la chiave di autenticazione si legge da `encrypted_auth_key` (prima da
  `encrypted_password`) e i protocolli dalla credenziale (prima MD5/authNoPriv fissi in cinque sessioni).
  Un lettore solo dei segreti (`src/lib/credentials/segreti.ts`) e una sola regola dei tipi
  (`src/lib/credentials/tipi.ts`), così le sotto-tappe dopo cambiano un punto e non sette.
- **Niente community al posto di una v3**: un apparato v3 senza una v3 leggibile dà «Credenziale SNMPv3
  assente o illeggibile» invece di provare la community (anche «public») in chiaro; vale per le cinque
  sessioni v3 e per quella degli switch e della topologia. Il 15/10 gli apparati v3 erano 0 su hub e
  cliente A. Resta da fare: il profilo vendor di `getDeviceInfo` apre ancora una v2c prima della v3 (passa
  al motore unico nella 2b); la validazione v3 della discovery non salva sysDescr/sysObjectID (rinviata).
- **La modifica in blocco e quella del singolo apparato non azzerano più le credenziali** quando si
  lascia «Non modificare»: si mandano solo i campi toccati.
- **Tolta la rotta `/api/credentials/[id]/test-snmp`**: la prova SNMP sta in quella generale, col ramo v3.

### Aggiunte

- Script di sola lettura per i rilasci della tappa 2 (`scripts/credenziali/`: copia dei dati con l'API di
  backup di SQLite, fotografia delle scelte, misure), con una guardia che rifiuta di aprire i dati del
  servizio invece della copia.

## [Non rilasciato] — 2026-10-15 · mappa topologia T2: letture in più spente e «Cosa cambierebbe»

Spec `docs/superpowers/specs/2026-10-14-topologia-collegamenti-reali-design.md` §13.11.3, piano
`docs/superpowers/plans/2026-10-15-topologia-collegamenti-T2.md`, decisione in ADR 0018. Perché: la mappa «una
linea per cavo, albero dallo spanning tree» ha bisogno di dati che oggi non si leggono (stato delle porte nello
spanning tree, fasci, indici delle porte). Leggerli vuol dire carico in più sugli apparati dei clienti: si
legge prima con tutto spento, poi si accende un cliente alla volta, e si guarda che cosa cambierebbe prima di
cambiare la mappa. **A schermo la mappa non cambia**, nemmeno con le letture accese.

### Aggiunte

- **Letture in più per la mappa, spente**: spanning tree e fasci dei MikroTik via SSH (6 comandi in sola
  lettura sul router, 8 sugli switch MikroTik, al più una volta l'ora), campi in più che il controller manda
  già nella lettura notturna, letture SNMP sugli switch che non sono del controller (16 letture in sola
  lettura, al più una volta l'ora). Ognuna si accende **per cliente** da «Dati della mappa → Letture in più
  per la mappa», con l'esito per apparato in parole. La lettura degli hypervisor e le istanze MSTP non sono
  disponibili: aspettano le uscite vere degli apparati.
- **«Cosa cambierebbe con la mappa nuova (una linea per cavo)»**, in «Dati della mappa», solo per gli
  amministratori: si calcola quando si preme «Calcola» (mai all'apertura), in memoria, senza scrivere niente.
  Dice quanti oggetti avrebbero un altro padre e perché, chi entra o esce dall'albero, i collegamenti per
  genere e le anomalie per nome. Serve a decidere quando accendere la mappa nuova, a differenze spiegate.
- **Tabelle e colonne nuove nel DB di ogni cliente**, aggiunte da sole alla prima apertura (una riga
  `topologia cavi (T2), aggiunto …` nel journal): restano vuote finché le letture sono spente. Nessuna
  tabella ricostruita, nessun dato di oggi toccato.

### Correzioni

- **La lettura a mano dello spanning tree via SNMP perdeva otto letture su nove** (pagina dell'apparato e
  scansione in blocco degli apparati di una rete): la prima chiudeva la sessione usata anche dalle altre.
  Adesso ogni lettura ha la sua.
- **La lettura a mano dello spanning tree dei MikroTik via SSH** legge priorità e bridge-id nelle due forme
  di RouterOS (`/interface bridge print terse without-paging` e `/interface bridge monitor [find] once`, in
  sola lettura): prima la priorità usciva nulla (stava due righe sotto quella letta), il bridge-id si capiva
  in una forma sola e un bridge in MSTP diventava «nessuno spanning tree».
- Revisione finale (tutte senza effetto a letture spente): nel calcolo in ombra la velocità di una porta col
  nome doppio, come nella mappa di oggi (sull'hub un hypervisor cambiava padre solo per questo); via SNMP la
  porta locale di un vicino LLDP presa dal nome quando il numero dell'apparato è un'altra porta; uno switch
  che smette di rispondere a metà giro si salta dopo due letture senza risposta; l'avviso «il controller non
  riporta vicini» conta solo le righe del controller e delle letture di oggi.

## [Non rilasciato] — 2026-10-15 · promozione: una tendina SNMP sola

### Modifiche

- **Promozione di un IP con SNMP come protocollo: niente seconda tendina «SNMP aggiuntivo».** La
  credenziale principale è già la SNMP e la seconda ripeteva la stessa scelta (le finestre in blocco la
  nascondevano già). Resta visibile se l'apparato ne ha già una salvata, per non nascondere un valore.

## [Non rilasciato] — 2026-10-15 · Apple e macOS fra gli apparati (tappa 1b credenziali)

### Correzioni

- **Un Mac si può promuovere ad apparato**: la tabella `network_devices` accetta la marca `apple` e la
  scansione `macos` (la scansione macOS e il validatore li conoscevano già, il vincolo della tabella li
  rifiutava e la promozione finiva in un errore). Accettati anche dalla creazione in blocco e dalla prova
  provvisoria, che validano per conto loro. Perché ora: dalla tappa 1 le finestre propongono «apple» per i
  Mac invece di ripiegare su Linux o «other».
- **Come**: SQLite non cambia un vincolo, la tabella si ricostruisce
  (`src/lib/devices/migra-apple-macos.ts`) partendo dalla sua definizione attuale in `sqlite_master`: cambiano
  solo i due elenchi, nessuna colonna si perde (le ricostruzioni vecchie riscrivono un elenco fisso).
  Chiavi esterne spente fuori dalla transazione, indici ricreati, conteggio e `foreign_key_check` dentro: se
  non tornano si annulla. Prova a vuoto del 15/10 sulle copie dei DB di hub (3 tenant) e cliente A: stesse
  colonne, righe e binding, nessuna violazione nuova, un Mac si inserisce.

## [Non rilasciato] — 2026-10-15 · credenziali, promozione IP → apparato, wizard (tappa 1)

Spec `docs/superpowers/specs/2026-10-15-credenziali-promozione-wizard-design.md`, piano
`docs/superpowers/plans/2026-10-15-tappa1-credenziali-promozione.md`. Perché: in una creazione
iniziale Riccardo ha trovato la finestra di promozione caotica, le credenziali da correggere dopo e il
wizard che spariva; l'analisi del 15/10 ha confermato i difetti qui sotto.

### Aggiunte

- **Porta facoltativa sulla credenziale** (`credentials.port`, vuota = porta standard del protocollo):
  campo e colonna nella pagina Credenziali; la usano il motore di scelta delle credenziali (catena della
  rete e catene vecchie), la discovery (prove SSH e validazione SSH/SNMP) e le finestre di promozione.
  Perché: una credenziale SSH sulla 2022 veniva provata sulla 22 e sembrava sbagliata. Limite: il giro
  SNMP generale della discovery prova le community sulla 161.

### Correzioni

- **Una regola sola su quale credenziale vale per quale protocollo** (`tipiCredenzialePerProtocollo`):
  SSH → SSH e Linux, WinRM → Windows, SNMP → SNMP, API → API e SSH, Redfish/ONVIF → API. Perché: c'erano
  cinque regole; per SSH le tendine offrivano le Windows e nascondevano le Linux, per WinRM le SSH che la
  prova WinRM rifiuta.
- **Promuovere un IP propone l'apparato dal sistema operativo**, non dal produttore dell'hardware: un
  server Windows su HP è Windows + WinRM (prima «hp» + SSH + ProCurve), una marca dedotta «microsoft»
  diventa Windows; la classificazione è sempre un valore dell'elenco («printer» → stampante, la scelta
  manuale dell'host vince, sconosciuto = da scegliere e «Crea» bloccato); credenziale proposta = quella
  validata sull'host con tipo compatibile, sulla porta con cui è stata validata. Una sola logica
  (`src/lib/devices/proposta-apparato.ts`) per le quattro finestre: scheda dell'oggetto, «Aggiungi
  dispositivi» della rete (prima partiva sempre da «server + Altro + UPS + SNMP v2»), discovery, lista
  per classificazione («Configura» proponeva «hp + SNMP» per tutto).
- **Promozione singola senza campi finti**: tolti username/password/community inline che nessuno
  leggeva e modello/seriale/firmware (stanno sull'host); porta modificabile; la spunta «sorgente ARP»
  tolta resta tolta (si manda 0). Con SNMP come protocollo la tendina principale è la SNMP; al cambio di
  protocollo una credenziale incompatibile si azzera.
- **Creazione apparato senza ripiego su «hypervisor»**: senza classificazione vale il tipo dispositivo
  (prima un server diventava hypervisor, anche sull'host); classificazioni fuori elenco rifiutate con un
  messaggio; il binding SNMP usa la porta della credenziale.
- **Modificare una credenziale non cancella più il segreto**: password e chiavi SNMPv3 vuote = non
  modificare (prima `""` azzerava il campo, e la pagina in modifica la mandava vuota). Campo «Username
  SNMPv3» nella pagina (il testo rimandava a un campo che non c'era).
- **Community dei binding SNMP inline nel campo cifrato**: prima finiva nello username, in chiaro, e chi
  legge la community non la trovava. Conversione idempotente delle righe vecchie all'apertura del tenant
  (il 15/10 erano 0 sull'hub e sul cliente A).
- **Prova dei binding senza ripieghi**: SNMP senza community = «Community mancante» (prima provava
  «public»); su API/Redfish/ONVIF la prova non c'è e il binding non si marca più fallito (il motore delle
  credenziali scarta i falliti), il pulsante «Test» lì non compare. Lo username inline dei binding lo
  vede solo l'admin.
- **Le scansioni non spostano la porta degli apparati in SNMP**: la 161 è UDP e non compare fra le TCP
  aperte, quindi un MikroTik in SNMP finiva sulla 8291.
- **Wizard**: su un tenant vuoto il flag «da configurare» si scrive all'apertura (prima il router del
  primo passo contava come «dati presenti» e una ricarica faceva sparire il wizard); la rete creata
  riceve la lista credenziali nuova, quella che mostra la pagina della rete; il campo della rete è vuoto
  con 192.168.1.0/24 solo come suggerimento. La rete «192.168.0.0/24» vista da Riccardo non si riproduce
  su hub e cliente A.

## [Non rilasciato] — 2026-10-15 · topologia T1b: il ruolo dalle prove e «Perché questo collegamento»

### Modifiche

- **Nella mappa automatica uno switch, un router o un access point sta nell'albero solo se ha una prova
  sua** (vede vicini, ha una porta con spanning tree attivo, ha apparati dietro le porte, è letto da un
  controller, ospita VM, si annuncia come apparato…). Gli altri escono dall'albero e vanno nel gruppo
  «Da sistemare» dell'elenco con «senza prove di ruolo»; il motivo intero si legge passandoci sopra col
  mouse. Perché: sulla rete B PC, server e uno scanner registrati come «switch» per l'inventario stavano
  nell'albero come apparati di rete (vincolo 7 di Riccardo), e host che la classificazione automatica
  dice router (un telefono, un notebook) anche. Un oggetto «da sistemare» conta come un client: la sua
  tabella MAC non fa più da apparato di passaggio. Spec §13.8.2.
- **«Ruolo nella mappa ▸ Apparato di rete · Attaccato (server, PC) · Decide il sistema»** nel menu del
  tasto destro di un apparato (solo admin), per la via d'uscita a mano: un apparato vero che non si legge
  torna nell'albero, un server registrato come switch diventa una foglia. Scrive `topology_role`
  (`PATCH /api/topology/nodes/role`); «Decide il sistema» toglie la scelta. Su un host il menu dice
  «prima Promuovi ad apparato».
- **Nessuna radice sola, «hypervisor» solo con una prova, spanning tree solo se attivo** (passaggio
  universale, spec §13.16): un oggetto di rete con una prova ma senza collegamenti va in «Da sistemare»
  con «nessun collegamento» invece di fare da seconda radice (sulle copie del 15/10: rete B da 5 radici a
  1, cliente A da 2 a 1); un nodo «hypervisor» senza VM né scansione è un attaccato; uno stato
  `disabled` dello spanning tree non è una prova.

### Aggiunte

- **«Perché questo collegamento»** nei dettagli di una linea: chi vede chi, con quale lettura e a che ora
  (ora italiana), se il cavo è confermato dai due capi, quando l'uplink del controller è la stessa
  osservazione e non una seconda prova, e perché le righe scartate sulla coppia non sono un cavo
  («in mezzo c'è un apparato che non si legge», un nome scelto a mano che non si sa se è una porta).
  Perché: senza, una linea sulla mappa non si poteva verificare senza aprire il DB.

### Correzioni

- **«Attaccato (server, PC)» sposta davvero l'oggetto nella fascia degli attaccati.** Visto a schermo
  prima del rilascio: il ruolo si salvava ma il disegno leggeva ancora il tipo dichiarato. Ora il disegno
  legge la classe della mappa; per lo stesso motivo un «hypervisor» senza prove compare fra gli attaccati
  del suo padre.

## [Non rilasciato] — 2026-10-15 · LibreNMS dell'appliance riconosciuto nella scheda

### Correzioni

- **La scheda LibreNMS (Impostazioni → Moduli) riconosce il LibreNMS messo dall'installatore
  dell'appliance.** Se sulla macchina c'è il contenitore `appliance-librenms`, la modalità si
  chiama «Installato dall'appliance» invece di «Istanza esterna», «Docker locale» non si può
  scegliere e il pulsante «Installa» sparisce. Anche il server rifiuta l'installazione (409, col
  motivo a schermo). Perché: sul pilota PX-NAS (15/10) la scheda faceva sembrare assente il
  LibreNMS che c'era, e «Installa» ha avviato un secondo LibreNMS (`da-librenms`, porta 8090,
  vuoto) che a fine lavoro avrebbe preso il posto di quello dell'installatore. Prova:
  `src/lib/integrations/__tests__/librenms-appliance.test.ts`.
- **Lo stato di un contenitore senza controllo di salute non risulta più «assente».** La
  lettura (`getContainerStatus`) chiedeva sempre `{{.State.Health.Status}}`: su un contenitore
  senza healthcheck, come `appliance-librenms` o il `da-librenms` installato da qui, `docker
  inspect` esce con errore e la scheda lo dava per inesistente o fermo anche acceso. Ora la
  salute si chiede solo se c'è. Trovato verificando la v0.3.290 sulla VM del pilota, dove la
  scheda continuava a dire «Istanza esterna».

## [Non rilasciato] — 2026-10-15 · topologia: elenco aggiornato tornando sulla pagina

### Correzioni

- **Tornando sulla Topologia da un'altra scheda o finestra, elenco e mappa si rileggono subito.**
  La pagina rileggeva i dati all'apertura, dopo le proprie modifiche e ogni 30 secondi: se si
  cambiava l'inventario in un'altra scheda (cancellare un doppione, rinominare un apparato) e poi
  si tornava sulla scheda della mappa rimasta aperta, l'elenco a sinistra e la mappa restavano
  quelli di prima fino al giro successivo (misurato: 26 secondi; con la scheda in secondo piano
  Chrome rallenta anche quel giro), e veniva da ricaricare la pagina a mano. Ora la pagina si
  rilegge appena torna visibile o la finestra torna a fuoco, con una lettura sola anche quando i
  due segnali arrivano insieme. Le modifiche fatte dalla mappa stessa e il ritorno con i link del
  menu già si vedevano subito: verificato una per una.

## [Non rilasciato] — 2026-10-15 · firewall NetBird sul prerouting

### Correzioni

- **Il segnale verso DA-Link legge l'appliance a cliente singolo.** Deploy-Appliance crea
  sempre il cliente «DEFAULT», e il codice di DA-Link (es. 70175) lì non c'è: sul pilota il
  segnale partiva senza moduli, salute né numeri (`cliente: non_trovato`). Ora, se il codice
  non c'è e l'istanza ha un solo cliente «DEFAULT», si legge da lui e il segnale lo dichiara
  (`cliente: appliance`). Con più clienti vale ancora solo il codice esatto (rischio 8).
- **Il firewall dell'interfaccia NetBird ora filtra davvero.** Sul pilota (PX-NAS, 15/10)
  NetBird, collegandosi, ha messo «accetta tutto da wt0» in cima alla nostra catena
  sull'input, e il filtro per porta (22, 443, 6443) non contava più: restava solo la
  policy NetBird. La catena ora sta sul prerouting, dove NetBird non inserisce niente e
  uno scarto è definitivo (provato riavviando NetBird e bussando dal Mac: 22/443/6443
  aperte, 7443/8443/3000/5432 chiuse dal nostro filtro). Il segnale dichiara le porte
  del filtro solo se la catena sta lì; altrimenti ripiega sulle porte in ascolto, per
  non dare a DA-Link (R5) un dato falso.

## [0.3.286] — 2026-10-15 · versione SNMP per apparato

Versione SNMP per apparato e firmware degli airFiber Ubiquiti (ADR 0016), approvati da Riccardo il 15/10.

### Aggiunte

- **Ogni apparato ricorda in che versione SNMP risponde (v1 o v2c).** La discovery prova prima la
  v2c, come prima, e sugli host accesi che tacciono riprova in v1; la versione che risponde finisce
  sull'apparato collegato e nel registro del giro («risponde in v1 (v2c muta) → salvata su …»).
  Perché: gli AP Ubiquiti di DTS (172.16.3.4-7) rispondono **solo** in v1 e in v2c vanno in timeout,
  quindi la discovery non li vedeva. La passata sugli IP che non rispondono al ping resta solo v2c:
  la v1 lì raddoppierebbe il tempo su centinaia di indirizzi vuoti.
- **Scelta a mano nel modulo dell'apparato**: «Automatica (rilevata: v1)», «v1, fissata a mano»,
  «v2c, fissata a mano». Una versione fissata la discovery non la tocca (e lo dice nel registro se
  vede altro); la scheda mostra la versione accanto all'accesso SNMP. Perché: se la discovery
  sbaglia, ci dev'essere un modo di correggerla.
- **Il test di una credenziale SNMP prova v2c e poi v1 e dice quale ha risposto** (anche
  `/api/test-snmp`). Perché: prima provava solo la v1, per caso, e non diceva niente.
- **Firmware degli airFiber Ubiquiti nella lettura dati** (`1.3.6.1.4.1.41112.1.3.2.1.40.1`, es.
  «v4.1.0»), con «airFiber» come modello quando nient'altro lo dice: il MIB airFiber non espone il
  nome del prodotto (letto tutto il ramo 41112 su un AP di DTS, sola lettura).

### Modifiche

- **Un solo punto apre le sessioni SNMP a community** (`src/lib/protocols/snmp-sessione.ts`), sempre
  con la versione esplicita. In net-snmp `createSession` senza `version` parla **v1** e `version: 1`
  vuol dire **v2c**: la discovery forzava v2c, mentre lettura dati, client switch/router, sonda
  interfacce e test credenziali parlavano v1 per caso. **Un apparato non ancora rilevato si comporta
  esattamente come prima**: ogni punto dichiara la versione che usava. Una prova fallisce se nasce un
  `createSession(` fuori dal modulo.

## [Non rilasciato] — 2026-10-15 · mappa: ritocchi e VM, SSH degli hypervisor

Ramo `fix/mappa-ritocchi-vm`, non ancora su `dev`.

### Correzioni

- **Un riquadro spostato resta dove lo si lascia.** I ritocchi si applicavano in ordine di nome
  interno (dove «120» viene prima di «78»): quando un antenato ritoccato veniva «dopo», il suo
  spostamento si sommava una seconda volta al discendente, che al rilascio saltava altrove. Ora si
  applicano dagli antenati ai discendenti, nei due orientamenti.
- **Trascinare un apparato si porta dietro il suo ramo, anche i pezzi già ritoccati.** Le posizioni
  ritoccate sono assolute: spostando un padre dopo aver sistemato un suo discendente, il discendente
  restava fermo e il ramo si spezzava. Ora lo spostamento del padre salva, nello stesso colpo, anche
  le posizioni dei discendenti già ritoccati spostate dello stesso tanto (spec §4/§11.2).
- **Le VM restano sotto il loro nodo del cluster anche quando una lettura è a metà.** Se la lettura di
  un nodo non riportava l'host di un altro nodo, le VM di quest'ultimo finivano all'apparato che aveva
  letto, e con loro il cavo «dalle VM». Ora si usa l'abbinamento dello stesso nome di nodo trovato
  nelle altre letture; se è ambiguo, come prima. Vale solo per le letture di cluster: un hypervisor
  autonomo ha un nodo solo, e il nome di fabbrica («pve») si ripete su macchine diverse.
- **Le schede di rete «vive» degli hypervisor Proxmox ora si leggono.** La lettura via SSH usava la
  porta dell'API (443/8006) e veniva rifiutata, quindi le schede vive non arrivavano mai. Ora usa la
  porta della credenziale SSH legata all'apparato, altrimenti 22.

## [Non rilasciato] — 2026-10-15 · topologia, tappa T1

Mappa topologia, tappa T1 «collegamenti come la rete reale» (ADR 0015, spec §13): pronta il 15/10,
non ancora rilasciata (aspetta la conferma di Riccardo).

### Correzioni

- **Core 1 del cliente A torna sotto il router, sul cavo a 10G.** Il 14/10 la mappa lo appendeva a
  uno switch di accesso. Due cause: una linea univa porte prese da prove diverse (la porta di core 1
  dal controller, quella del router dalla prima riga del router in ordine, che non era il cavo), e
  «Ignora» su quella linea toglieva la coppia intera, cioè anche il cavo vero. Ora una linea prende le
  due porte **da una prova sola**.
- **I vicini del router col protocollo vero e i nomi interi.** Il lettore di `/ip neighbor` (lo stesso
  comando di prima: nessun comando nuovo sui router) legge `discovered-by` e i valori con gli spazi.
  Prima ogni riga era «MNDP» e «Port 47» diventava «Port»: il modello non poteva distinguere un cavo da
  un annuncio arrivato attraverso uno switch. A schermo queste righe si chiamano «annuncio di rete
  (MNDP o CDP)».
- **Una porta che sente due o più apparati non dà cavi** (regola del segmento): in mezzo c'è qualcosa
  che ripete gli annunci. Chi resta senza collegamenti va in «Da sistemare», «nessun collegamento»,
  invece di restare appeso a quella porta. Sul cliente A il router di riserva va sotto uno switch di accesso
  (porta 16), non più sulla porta della WAN di core 1; sull'hub i tre switch di
  laboratorio dietro la porta 5 dello switch PoE escono dall'albero.
- **Il ripiego del router parte solo dalle porte riconosciute come fisiche**: un nome scelto dal
  cliente (bridge, VLAN, VRRP) non dà cavi.
- La velocità di una porta si trova per chiave (indice o nome) anche quando il nome cambia forma: i due
  cavi fra core 2 e gli switch di accesso del cliente A ora dicono «10G» (prima velocità non nota).

### Modifiche

- **«Ignora questo cavo…» vale per un cavo, non per la coppia.** Il dialogo dice quale cavo sparisce e
  che gli altri fra i due oggetti restano. Una correzione di prima che non corrisponde a nessun cavo
  visto compare in «Collegamenti ignorati» con «non corrisponde a nessun cavo visto: non toglie
  niente», «Togli la correzione» e «Scegli il cavo da ignorare…»; una senza porte toglie solo un cavo
  senza porte. Perché: l'«Ignora» per coppia del 14/10 aveva fatto sparire il cavo vero. Quella
  correzione resta orfana finché Riccardo non la toglie: nessuno script la converte.
- **«Altri cavi visti fra questi due oggetti»** nei dettagli di una linea: fino a T3 una linea unisce
  due oggetti, e gli altri cavi fra loro si leggono qui. Serve a scegliere quale cavo ignorare.
- **Pareggi dell'albero per verso e velocità, non per id**; la testa proposta, a pari oggetti
  raggiunti, è il router che fa da gateway a più reti. Perché: con l'id decideva il caso.
- **Regole scritte per ogni rete**, provate su cinque famiglie di reti-campione inventate (solo
  MikroTik, solo UniFi, altre marche via SNMP, con hypervisor, mista) e misurate sulle due reti vere:
  un nome scelto dal cliente non è una porta fisica; gli apparati di una porta si contano per apparato
  (un MikroTik ha un MAC per interfaccia); fra una VM e il suo hypervisor nessun collegamento, e i MAC
  propri di un apparato non sono client né VM; la testa proposta dalle reti di cui fa da gateway; un
  nome doppio con una velocità sola dà la velocità. Sull'hub la linea verso il router di frontiera passa
  dai cavi veri e non da una VLAN, e gli hypervisor vanno sotto l'aggregazione a 10G (uno stava sotto
  una sua VM); sul cliente A nessuna di queste regole cambia qualcosa.
- **Le linee di ridondanza escono dal lato del riquadro più vicino**, a schermo e in stampa; le linee
  fra padre e figli restano a tronco. Perché: uscivano da un lato fisso e facevano il giro sopra la
  mappa. Su una linea molto corta la parola si mette accanto, fuori dai riquadri.
- **L'elenco a sinistra si chiude** («◂ Elenco» / «Elenco ▸»), così la mappa prende tutta la
  larghezza; la scelta resta nel browser.
- Il calcolo della mappa costa di più: sul cliente A circa 18-19 ms sul Mac invece di 14 (tetto 20).

### Aggiunte

- `scripts/misura-cavi.ts`: misura sulla copia di un DB (scenari, chi cambia padre, conteggi, tempo del
  modello; `--adesso` per giudicare «non visto» all'ora del «prima», `--senza-regola` per spegnere una
  regola alla volta). Perché: il rilascio si decide sui numeri della copia, prima.
- `scripts/ripristina-vicini-router.ts`: lo script di «Tornare indietro» (prova a vuoto di base, copia
  delle righe, `--applica`). Perché: il codice di prima, con le righe nuove del router fra router dai due
  lati, cambia un padre; lo script riporta quelle righe a «mndp», il valore che il codice di prima
  conosce. È una scrittura sul DB del cliente: si usa solo se si torna indietro, con la conferma di
  Riccardo.

## [Non rilasciato] — 2026-10-15

Tappa C1 del passaggio a NetBird con **DA-Link** (ramo `netbird-c1`, non ancora su `dev`).
Piano: `docs/superpowers/plans/2026-10-15-tappa-c1-netbird.md`. Tutto nasce spento:
senza `/etc/dalink/oggetto.env` (lo scrive il comando d'installazione di DA-Link)
l'istanza non chiama nessuno.

### Aggiunte

- **Segnale di vita verso DA-Link, ogni 5 minuti.** Versione, moduli accesi, salute
  (solo il verdetto, e solo dei moduli accesi più il sistema), porte aperte
  sull'interfaccia NetBird lette dal firewall vivo, e il livello scelto. I numeri
  dell'inventario (dispositivi, reti, ultima scansione) escono solo se l'istanza lo
  consente, e a «solo stato» non si leggono nemmeno. Perché: Domarc deve sapere se
  l'istanza è viva senza vedere i dati del cliente, e la scelta vale all'origine.
  Il segnale dice anche se il **proxy Zabbix** della macchina gira (`zbx`: ok / fermo /
  non letto; niente voce se non è installato). Perché: il proxy non è un modulo del
  registro, e senza questa voce la colonna «Zabbix» del CRM non avrebbe mai un dato vero.
- **Pagina «Cosa esce da questa istanza»** (voce «Cosa esce» del menu Sistema, solo
  amministratori). Dice tutto ciò che esce verso Domarc, fa scegliere il livello (ogni
  cambio resta nel registro con chi e quando), mostra il prossimo segnale così com'è e,
  quando il livello si abbassa, dice «in attesa di conferma» finché DA-Link non conferma
  di aver cancellato i numeri. Perché: la privacy la decide il cliente, e la deve vedere.
- **Livello al `/setup`**, facoltativo e senza scelta preselezionata; la rotta accetta
  `livello_uscita` per Deploy-Appliance. Perché: si chiede al cliente all'installazione.
- **Firewall dell'interfaccia NetBird** (`scripts/dalink/firewall-wt0.sh`, servizio
  `dalink-firewall`): su `wt0` solo 22 e 443, più 6443 con l'edge, eventualmente solo dai
  centrali dichiarati; Wazuh mai. Restringe soltanto, non apre niente che UFW chiude.
  Perché: la policy NetBird è la prima barriera, questa è la seconda.
- **Preparazione all'ingresso in NetBird** (`scripts/dalink/prepara-netbird.sh`,
  `install.sh --netbird --edge=si|no`): client NetBird dal repository firmato, la VPN precedente
  con `--netfilter-mode=off`, firewall; la chiave d'ingresso solo da stdin. Prova a vuoto
  di default.

### Correzioni

- **Apparati che parlano solo SNMP v1: la lettura dei dati ora riesce.** In v1 una
  richiesta di più valori è tutto o niente: se l'apparato non ne ha anche uno solo
  (tipicamente il numero di serie, che gli apparati vecchi non espongono) rifiuta
  l'intera richiesta e non si salvava nemmeno il nome. Ora, a quel rifiuto, i valori
  si chiedono uno per uno e si tengono quelli che ci sono. Perché: a DTS gli access
  point Ubiquiti 172.16.3.4–6 rispondono solo in v1 e non avevano mai salvato
  nome, modello o descrizione. Un timeout resta un timeout, non diventa «nessun dato».
- **Il test credenziali SNMP di un apparato non manda più in errore il processo.**
  Quando l'apparato non rispondeva, la sessione veniva chiusa due volte (dal timer e
  dalla risposta) e la seconda chiusura sollevava un'eccezione fuori dalla richiesta:
  a DTS tre volte il 15/10.

## [0.3.281] — 2026-10-14

Mappa verticale e stampa (ADR 0012, spec §12): rilasciata il 14/10 alle 14:25 ora italiana,
sul cliente A e sull'hub.

### Aggiunte

- **Mappa «Verticale», predefinita.** L'albero va da sinistra a destra: un livello per
  colonna, i fratelli uno sotto l'altro, si legge dall'alto in basso come un elenco.
  Interruttore «Verticale | Orizzontale» nella barra; lo cambia un amministratore e vale
  per tutti quelli che guardano quella mappa. Perché: la mappa automatica del cliente A
  era una striscia larga più di 13.000 px, e «Adatta» la portava a uno zoom illeggibile.
  In verticale «Adatta» riempie la larghezza e la rotellina scorre (Ctrl o il pizzico per
  lo zoom).
- **Stampa della mappa** («Stampa» nella barra, si apre in una scheda nuova). Foglio A3 o
  A4, scala 100 % o 80 %, «con le VM». Il primo foglio ha nome, data e ora, legenda, la
  mappa intera rimpicciolita con la griglia dei fogli e l'elenco dei cavi di ridondanza;
  gli altri sono pezzi della mappa che si sovrappongono di 15 mm, numerati, con le frecce
  ai vicini, e un riquadro tagliato dal bordo compare intero nel foglio accanto. Perché:
  la mappa va consegnata al cliente su carta o in PDF. Il PDF si fa dal browser, con
  margini e scala lasciati su «Predefiniti».
- **Ridondanze a richiesta.** Si disegna solo il collegamento principale; il riquadro dice
  «⇄ N», un clic mostra le sue ridondanze, «Mostra ridondanze» le mostra tutte. Perché: con
  due switch centrali quasi ogni apparato ha due cavi, e le linee di riserva coprivano la
  mappa. In stampa stanno nell'elenco «Cavi di ridondanza».
- **Hypervisor trovati dalle VM sulla porta** (fonte «dalle VM»). Una porta di switch da
  cui escono solo VM accese di uno stesso hypervisor è il suo cavo. Perché: sui cavi 10G
  degli hypervisor non passa il loro MAC di gestione ma passano le VM; prima i server del
  cluster finivano sotto lo switch di accesso, sulla porta 1G.
- **Nome dal Proxmox sulla mappa**, con «DNS: nome di prima» sotto, quando il nome DNS di
  un hypervisor è diverso da quello del nodo Proxmox. Solo da una scansione degli ultimi
  30 giorni. Perché: un nome vecchio rimasto nel DNS non diceva quale server fosse.
  L'inventario non si rinomina.
- Script `scripts/misura-orientamento.ts`: misura sulla copia di un DB quanto è grande la
  mappa nei due orientamenti e quanti fogli servono, prima di rilasciare.

### Modifiche

- **Il collegamento principale di un hypervisor è il più veloce**, poi quello con più VM;
  «★ Rendi principale» vince sempre. Così il 10G verso il centrale è il principale e il 1G
  di gestione una ridondanza.
- **Un ritocco a mano vale nell'orientamento in cui è fatto.** I ritocchi di prima sono
  orizzontali: in verticale restano da parte e ricompaiono passando a «Orizzontale». Una
  pagina della mappa aperta prima del rilascio va ricaricata: senza, lo spostamento di un
  oggetto non si salva (la richiesta non dice l'orientamento e viene rifiutata, invece di
  finire nel disegno sbagliato) e «Riordina» toglierebbe i ritocchi di tutti e due.
- «Riordina» toglie solo i ritocchi dell'orientamento a schermo.
- Pagina della mappa e stampa usano lo stesso calcolo: la carta è identica allo schermo.

### Correzioni

- **«Ignora il collegamento…» non toglieva le linee nate dalla tabella MAC** (e dal ripiego
  del router): la scelta si salvava e compariva fra gli ignorati, ma la linea restava sulla
  mappa. Ora vale per tutte le fonti, anche per «dalle VM».
- **La parola «ridondanza» finiva sopra i riquadri**: ora si sposta lungo la linea nel primo
  punto libero.

## [Non rilasciato] — 2026-10-14

Fase 2b della mappa (ADR 0010): rilasciata in due passi, v0.3.279 (la correzione dei
router) e v0.3.280 (tutto il resto).

### Aggiunte

- **Trascinare gli oggetti sulla mappa e tasto destro.** Si trascina un oggetto
  dall'elenco per aggiungerlo alla mappa passo passo (senza una mappa scelta, il primo
  trascinamento chiede il nome e la crea); il tasto destro su un oggetto o su una linea
  porta le azioni (collega, aggiungi i collegati, nascondi, promuovi ad apparato, rendi
  principale, ignora). Prima c'era un pulsante «Inserisci» che spariva senza spiegare
  perché. La barra dei dettagli si chiude, così la mappa prende tutto lo spazio.
- **Collegamenti a mano con porte e tipo.** «Collega a…» chiede porta di partenza e di
  arrivo (fra quelle note o scritte a mano), il tipo (cavo, fibra, wireless) e una nota.
  Un collegamento a mano è «✓ confermato» se i dati lo vedono e «? solo a mano» se no, e
  la linea lo dice in parole: chi lo ha disegnato deve poter sapere se il sistema gli dà ragione.
- **Collegamento principale.** Quando un oggetto ha più strade verso l'albero, decide il
  sistema (confermati e recenti, poi la fonte più affidabile); «★ Rendi principale»
  decide Riccardo e vince sempre. Le altre strade sono «ridondanza» e si disegnano a parte,
  accese all'apertura.
- **Stile delle linee.** Spessore = velocità (10G, 2,5G, 1G, 100M), forma = tipo e stato
  (ondulata per il wireless, tratteggiata «non visto da N g», puntinata per il solo a
  mano), «⚡ N W» per il PoE. Mai il solo colore: Riccardo è daltonico.
- **Hypervisor con le VM dentro.** Un riquadro dice «N VM, M accese ▸» e si espande con le
  VM (accesa/spenta, IP); le VM si riconoscono dal MAC, dal nome o dall'IP che dichiarano e
  non contano più come client della porta dello switch né come «Da sistemare» (sul cliente A,
  23 MAC di VM tolti dai client).
- **Job «lettura hypervisor» (`hypervisor_sync`)** una volta al giorno, spento di default, e
  «Aggiorna VM» dal tasto destro: legge le schede vive via SSH (MAC vero, stato, velocità,
  membri del bond), così le schede si trovano da sole sugli switch.
- **Tipo di uplink UniFi (cavo o wireless)** salvato sull'apparato: serve a distinguere un AP
  in mesh. Prima si buttava via.
- **Elenco «Collegamenti ignorati»** in «Dati della mappa», con «Ripristina»: «Ignora» prima
  non si poteva annullare dall'interfaccia.
- Script di misura `scripts/misura-fase2b.ts` per vedere l'effetto sulla copia di un DB prima
  di rilasciare.

### Modifiche

- **Un router aggiunge solo ciò che gli è collegato direttamente** (v0.3.279). Un MAC visto
  solo dal router, sul bridge o su una VLAN, non crea più nessun collegamento, e un vicino
  LLDP/CDP/MNDP del router vale solo se è visto su una porta fisica ed è l'unico lì, o se
  l'altro lato lo conferma. Il router sente gli annunci di tutto il suo segmento, anche
  quelli dietro uno switch: prima tre host Proxmox risultavano attaccati al router.
- **Il router legge le sue porte fisiche** (bridge host e tipo delle interfacce) e propone ciò
  che c'è su una porta di bordo come ripiego. Le righe MAC del router venivano dall'ARP, che
  riporta l'interfaccia di livello 3 (bridge, VLAN, VRRP) e mai la porta del cavo: i router
  mostravano pochi collegati e i due piccoli nessuno. L'ARP non scrive più le porte; le righe
  vecchie invecchiano e si potano a 30 giorni.
- **Conferma dai due lati solo per LLDP/CDP, non per MNDP.** MNDP attraversa gli switch e
  confermava un collegamento falso fra due router (tolto sul cliente A).
- **Le VM spente si leggono.** Senza, con il job acceso una VM spenta spariva dalla mappa.
- **Una VM letta da più apparati è una sola**, con l'id dell'apparato con l'id più basso: sul
  cliente A due apparati scansionano lo stesso cluster e le VM comparivano doppie.
- **Un server con la scansione Proxmox è un hypervisor**, non solo chi ha il fornitore giusto.
- **Gli apparati senza collegamenti vanno in «Da sistemare»**, non diventano radici staccate
  dell'albero (v0.3.279).

### Correzioni

- **Un collegamento a mano verso una VM non censita si salvava e non compariva mai.** Ora si
  rifiuta in parole e il menu non lo propone.
- **Togliere un collegamento a mano toglie anche il suo «principale»**, nella stessa
  transazione: restava una scelta orfana.
- **Il menu del tasto destro faceva cadere la pagina**; corretto, con 13 px come minimo.
- **Il MAC delle schede nella scheda dell'apparato Proxmox era l'indirizzo IP** (la
  colonna prendeva il campo sbagliato).
- **I MAC letti dalle scansioni Proxmox si validano**: le scansioni vecchie avevano un IP in
  `mac_address`, e un IP a 12 cifre sembrava un MAC.
- **Il log della scansione Proxmox non riporta più nomi di nodi né indirizzi**: il job ora gira
  da solo ogni giorno.
- **Un nome MikroTik come `ether1-vlan20` non è più una porta fisica**; `ether1-2.5` (porta
  da 2,5G rinominata) lo è.
- La casella del job `hypervisor_sync` si disabilita per chi non è amministratore, col motivo.

## [Non rilasciato] — 2026-10-13

### Aggiunte

- **Mappa della rete in due modi (Topologia, ADR 0009).** «Tutto automatico» disegna
  l'albero di tutta la rete partendo dalla testa; «passo passo» è una mappa che si
  costruisce un oggetto alla volta, partendo da qualunque apparato, e si salva. Prima
  esisteva solo il disegno automatico, inservibile sulle reti grandi e per chi voleva
  mostrare solo una parte. Gli apparati senza collegamenti stanno in «Da sistemare»;
  i client attaccati a switch e AP si contano e si elencano nel pannello.
- **Tabella dei MAC per porta** (`mac_port_entries`): dice a quale porta è attaccato
  ogni MAC, con prima e ultima volta visto e la fonte. Serve a mettere i PC sotto lo
  switch giusto invece di indovinare.
- **Lettura dei client UniFi**: un job per controller, spento di default, che gira solo
  fra le 7:00 e le 19:59 ora di Roma, così non pesa di notte. Lo storico delle letture
  tiene 50 giri per tipo.

- **Pagina «Dati della mappa» (Topologia), testa e subnet nelle Ubicazioni, sede
  sull'apparato, uplink UniFi salvato (ADR 0008).** La nuova mappa ha bisogno di
  sapere dove sta ogni apparato e quali reti fanno capo a una sede: prima non era
  scritto da nessuna parte e la mappa lo tirava a indovinare. Ora una persona lo
  conferma una volta, e la pagina mostra cosa manca. L'uplink che la lettura UniFi
  già conosceva (a chi è attaccato ogni apparato) non si butta più.

- **Controller di rete: più controller per cliente, in una pagina propria
  (Rete → Controller di rete, ADR 0007).** Prima c'era un solo controller UniFi,
  configurato nelle impostazioni globali dell'hub da una card in Impostazioni →
  Moduli: non bastava per la rete Domarc (una console UniFi OS e un Cloud Key)
  né per i clienti con più impianti, e sull'hub non si sapeva di quale cliente
  fosse. Ora ogni controller è una riga nel database del cliente, con stato,
  ultima lettura, apparati, porte e vicini letti, pianificazione (spenta di
  default) e lo storico delle ultime letture (le ultime 50, potate dall'app).
  «Prova» si fa prima di salvare; «Sincronizza ora» chiede conferma perché
  scrive. Omada si vede nel modulo ma non si può ancora scegliere: si accende
  dopo la misura su un controller vero.
- **Console UniFi OS (UDM, UDM Pro/Beast, Cloud Key Gen2+) lette con la chiave
  API** creata in Network → Impostazioni → Control Plane → Integrazioni. Stessa
  lettura in sola lettura del self-hosted (apparati, porte, vicini LLDP); la
  chiave parte solo dopo la verifica del certificato.

### Modifiche

- **La tabella dei MAC per porta non si cancella più a ogni lettura; invecchia e si pota
  a 30 giorni.** «Dove è attaccato» deve sopravvivere a un PC spento. La lettura UniFi
  non cancella la VLAN scritta da SNMP.
- **Un oggetto con più indirizzi è un nodo solo.** Riccardo vedeva lo stesso router tre
  volte (indirizzo reale e due virtuali). L'identità è il MAC vero o il nome annunciato;
  mai il MAC virtuale né il seriale dell'host (inaffidabile), e i nomi di fabbrica, corti
  o solo numerici non fondono nulla.
- **Una mappa salvata segue gli oggetti promossi o fusi**, così non perde nodi quando un
  host diventa apparato.
- **Un apparato con stato «sconosciuto» prende quello dei suoi host**: senza questo, la
  gran parte degli apparati non interrogati sarebbe un punto interrogativo.
- **La vecchia mappa e la libreria dagre sono tolte**: la pagina nuova le sostituisce e
  due mappe darebbero due verità diverse.

- **I collegamenti fra apparati non si cancellano più a ogni lettura.** La specifica
  della mappa chiede «non visto da N giorni» al posto di linee che spariscono, e due
  fonti sullo stesso apparato (per esempio SNMP e UniFi) si cancellavano a vicenda.
  Ora la riga si aggiorna, invecchia e dopo 90 giorni si toglie. Le pagine di oggi
  (scheda «Neighbors» dell'apparato, mappa `/topology`, attribuzione) continuano a
  vedere solo l'ultima lettura di ogni apparato per fonte, come prima: erano state
  scritte per quella, e mostrerebbero come presenti vicini spariti da settimane.
  Solo il modello nuovo della mappa legge anche i vicini non visti.

- **La configurazione UniFi esistente passa da sola nella tabella dei
  controller**, al primo accesso dopo l'aggiornamento: una volta per cliente,
  con la password copiata cifrata com'è e il certificato già fissato. Solo
  dove l'hub ha un cliente attivo (cliente A sì; con più clienti non si indovina di
  chi sia, e lo si scrive nel log). Le impostazioni vecchie restano nell'hub,
  non più lette, per poter tornare indietro. Misurato sulla copia del database
  del cliente A: un controller creato, nessuna tabella esistente cambiata.
- **«Stato moduli» non fa più login sui controller**: legge l'esito
  dell'ultima lettura di ciascuno. Prima ogni apertura della dashboard (ogni
  cinque minuti) era un accesso nel registro del controller del cliente.
  Conseguenza visibile: dopo l'aggiornamento il controller risulta «mai letto»
  finché non si lancia una lettura.
- La card «Controller UniFi» delle Impostazioni e le rotte
  `/api/integrations/unifi/*` sono tolte; `/api/integrations/unifi` risponde
  410 con l'indirizzo nuovo. Un job `unifi_sync` senza controller (nato prima)
  fallisce col motivo invece di indovinare quale controller leggere.

### Correzioni

- **I MAC virtuali (VRRP/HSRP) non fondono più un host con un router**, né entrano
  nell'indice per MAC: due apparati diversi che condividevano un MAC virtuale diventavano uno.
- **Lo stato «online» di LibreNMS era letto come giù sulla mappa**: ora è letto come attivo.
- **Un errore nella scrittura dei MAC per porta non salta più vicini e routing** dello
  stesso apparato (punto 12 dell'ADR 0008).
- **Lo storico dei controller non perde più i giri degli apparati**: quelli dei client
  hanno il loro tetto, altrimenti i giri orari li cancellavano.
- **Il trasferimento fra hub porta anche le mappe** e riduce i doppi di `mac_port_entries`.

- **I vicini si abbinano anche per MAC, nel modello nuovo della mappa** (la pagina
  «Dati della mappa»). Prima il MAC del vicino veniva letto e poi ignorato: un
  vicino senza nome o con nome diverso restava non abbinato, e il collegamento non
  compariva fra gli apparati. La mappa di oggi (`/topology`) non usa ancora il
  modello nuovo: lì l'abbinamento resta per nome e IP finché non arriva la fase 2.

- Dockerfile e `hub-install.sh`: aggiunti `openssl`, `net-tools` e `krb5-user`,
  mancanti per la lettura ARP, i certificati e Kerberos. Erano su un ramo mai
  confluito in `dev` (`claude/project-thread-7swirj`), cancellato nella
  pulizia dei rami del 13/10.

### Modifiche

- **Un job di scansione dura quanto il suo giro (INV-1, T3-17).** I job
  «ping sweep», «scansione veloce», SNMP e nmap tornavano appena il giro era
  partito: la scansione continuava in background, «Ultima esecuzione» segnava
  la partenza, il tick successivo poteva farne partire un'altra sulla stessa
  rete mentre la prima scriveva ancora (21 accavallamenti nella storia di
  un'installazione), e un giro fallito risultava riuscito. Ora il job resta in
  esecuzione fino alla fine vera del giro; se il giro fallisce (anche nei rami
  che si chiudevano in errore senza segnalarlo) il job fallisce e finisce nel
  conteggio dei fallimenti dello scheduler. Un job su tutte le reti le
  scansiona una dopo l'altra invece che tutte insieme; una rete in errore non
  ferma le altre, ma fa fallire il job. Il giro si aspetta al massimo quanto la
  soglia d'allarme (100 minuti, `scan_lock_alarm_minutes`): un giro che non si
  chiude entro quel tempo fa scrivere la riga d'allarme e fallire il job, la
  rete resta occupata finché il giro non finisce davvero, e un job su tutte le
  reti passa alle successive invece di restare fermo su quella. Una scansione
  senza tenant aperto non parte più. **Cosa cambia sulle installazioni del canale `dev`:** «Ultima
  esecuzione» vuol dire fine del giro; un giro più lungo dell'intervallo fa
  saltare i tick nel frattempo (voluto); un job i cui giri falliscono non
  aggiorna più «Ultima esecuzione», quindi il controllo di salute lo vede
  fermo e gli errori prima muti fanno scattare l'allarme dei fallimenti in
  serie (voluto). «Esegui ora» su un job di scansione risponde subito
  («Scansione avviata») invece di tenere aperta la richiesta per tutto il giro.
  Prova: `scansione-attesa.test.ts`.
- **Un giro alla volta per rete (INV-1, T3-18).** Sulla stessa rete dello
  stesso tenant potevano girare due scansioni insieme: dallo scheduler, da
  «Esegui ora», dai pulsanti della pagina rete e dall'aggiornamento automatico
  della pagina, che ne lancia una ogni due minuti senza guardare se la
  precedente è finita. Due giri insieme scrivono sugli stessi host, e quello
  partito prima può spegnere host visti dal secondo. Ora una scansione su una
  rete già in scansione non parte. **Cosa cambia sulle installazioni del canale
  `dev`:** il pulsante dice «Scansione non avviata: su questa rete è già in
  corso …, partita alle …» invece di avviarne un'altra; «Esegui ora» lo dice
  allo stesso modo. Un job dello scheduler che trova la rete occupata aspetta
  che il giro in corso si chiuda e poi parte, così non perde l'intervallo: gli
  intervalli da un'ora in su partono tutti al minuto 0, e due job sulla stessa
  rete partirebbero sempre insieme. Il secondo parte quindi con il ritardo di un
  giro. Se la rete resta occupata oltre la soglia d'allarme il job salta il
  giro, non aggiorna «Ultima esecuzione» e non conta né come riuscito né come
  fallito (il controllo di salute lo vede fermo, ed è voluto: vuol dire un giro
  appeso). Un job su tutte le reti fa prima le reti libere e poi aspetta quelle
  occupate. La rete si libera solo quando il giro è chiuso davvero, anche se
  fallisce: un giro che dura più di 100 minuti fa scrivere una riga d'allarme
  nel registro (una per giro, dal job che lo aspettava o da chi prova a
  ripartire) ma non libera la rete. La soglia si cambia per tenant con
  l'impostazione `scan_lock_alarm_minutes`. Il controllo vale per la rete
  intera, anche per le azioni su pochi host selezionati (WinRM, SSH,
  validazione credenziali, nmap, SNMP): mentre gira una scansione sulla rete
  rispondono che è occupata. Restano fuori le letture ARP e DHCP, che non sono
  giri di scansione. Prova: `network-scan-lock.test.ts`.
- **Un giro vecchio non spegne un host visto dopo la sua partenza (INV-1,
  INV-2, T3-20).** A fine giro le scansioni ping, veloce, discovery e naabu
  mandavano offline ogni indirizzo scansionato che non aveva risposto, senza
  guardare lo stato né quando l'host era stato visto l'ultima volta: un host
  visto vivo durante il giro (dal controllo degli host noti, che gira ogni 15
  minuti, o da un'altra scansione) veniva spento da un giro partito prima, e
  gli host già offline si vedevano riscrivere la data di modifica a ogni giro
  (su una copia del database di un'installazione: 207 righe a ogni giro sulla
  sola rete che ha un job di scansione acceso, 676 sommando tutte le reti). Ora passano offline
  solo gli host non ancora offline e non visti dopo l'inizio del giro;
  l'inizio si prende dall'orologio del database, nella stessa forma della
  data «ultimo visto». Il conteggio delle righe da cambiare e la scrittura
  usano lo stesso filtro, che servirà alla soglia di sicurezza sugli
  spegnimenti in massa. Una scansione che non ha nessun indirizzo da decidere
  non tocca niente (prima valeva come «tutta la rete»). **Cosa cambia sulle
  installazioni del canale `dev`:** lo stato degli host già offline non si
  riscrive più a ogni giro; la loro data di modifica invece avanza ancora,
  perché a fine giro l'aggiornamento delle assegnazioni IP la riscrive su tutti
  gli host della rete, cambiati o no (misurato con la prova dei giri
  sovrapposti, T3-22: tutte le righe della rete a ogni giro, prima e dopo):
  si sistema a parte. La pulizia degli host vecchi guarda «ultimo visto», non
  questa data, e non cambia. Un host visto vivo mentre un giro
  era in corso resta online fino al giro successivo che non lo vede; il
  registro del giro dice quanti host sono passati offline. Nessuna bonifica:
  gli host eventualmente spenti per errore tornano online al primo giro che li
  vede. Prova: `mark-hosts-offline.test.ts`.

### Aggiunte

- **Le scelte sulle scansioni scritte in un ADR (INV-1, INV-2, T3-23).** Le
  correzioni dei giri di scansione (T3-17…T3-22) si reggono su tre scelte che
  dal codice non si capiscono: il lucchetto «un giro per rete» vive in memoria
  e vale solo finché scheduler e applicazione sono un processo solo; la soglia
  sugli spegnimenti in massa conferma per intersezione, così non resta mai
  bloccata; «Ultima esecuzione» di un job di scansione vuol dire fine del giro.
  Stanno in `docs/adr/0006-una-scansione-per-rete-e-soglia-offline.md`, con
  ciò che diventa difficile dopo (uno scheduler in un processo a parte, più
  scrittori sulla stessa rete). Corretti anche i commenti della scansione
  veloce: dicevano che non manda offline gli host che non rispondono, ma lo fa
  (e lo faceva già), come la discovery completa; se debba farlo è una
  decisione ancora aperta e intanto il codice resta com'è. Nessun cambio
  di comportamento.

- **Prova dei giri sovrapposti su una copia del database (INV-1, INV-2,
  T3-22).** Le correzioni sulle scansioni (un giro alla volta per rete, un
  giro vecchio che non spegne host visti dopo, la soglia sugli spegnimenti in
  massa) erano provate su dati finti; mancava la prova sul dato vero. Lo script
  `scripts/prova-giri-sovrapposti.ts` copia il database di un tenant in una
  cartella temporanea e ci fa girare la scansione vera con un esecutore finto
  (niente esce sulla rete): un giro lento, un secondo giro sulla stessa rete
  mentre il primo è fermo, host visti vivi da altri nel frattempo, poi un giro
  in cui non risponde nessuno. Stampa solo conteggi e rifiuta di partire se un
  percorso esce dalla cartella temporanea. Su una copia del database di
  un'installazione, rete con 155 host di cui 25 online: col codice di prima il
  secondo giro partiva, il primo spegneva 5 host visti dopo la sua partenza e
  il giro senza risposte spegneva tutti i 20 rimasti; con le correzioni il
  secondo giro è rifiutato, nessun host visto dopo viene spento e il giro senza
  risposte non scrive lo stato di nessun host (soglia in `applica`). Nessun
  cambio di comportamento. Prova: `giri-sovrapposti.test.ts` (stessa sequenza
  su un tenant di prova).
- **Soglia di sicurezza sugli spegnimenti in massa, con conferma al giro dopo
  (INV-2, T3-21).** Un giro che non vedeva nessuno (un ping che non esce, un
  apparato in mezzo che filtra, un esecutore remoto che risponde male)
  mandava offline in un colpo tutti gli host della rete. Un calo così è più
  spesso un guasto della scansione che della rete. Ora, se un giro spegnerebbe
  più della metà degli host non offline fra gli indirizzi scansionati, e
  almeno 5, la soglia scatta. In modo `applica` il giro non spegne nessuno e
  lo dice nel registro del giro e nella storia delle scansioni («soglia
  superata, N non marcati»); il giro dopo manda offline solo gli host che
  erano candidati in tutti e due i giri, così un calo vero arriva con un giro
  di ritardo e la guardia non resta bloccata. Ogni giro decide solo per gli
  host che ha scansionato: un giro su pochi host selezionati, o con indirizzi
  esclusi perché il ping non ha potuto girare, non cancella la conferma in
  attesa per il resto della rete. Un calo sotto soglia si applica subito come
  prima. I candidati in attesa di conferma si conservano nel
  database del tenant, quindi un riavvio per aggiornamento non azzera la
  conferma. Impostazioni per tenant: `offline_guard_mode` (`registra` o
  `applica`), `offline_guard_pct` (50), `offline_guard_min` (5). **Cosa
  cambia sulle installazioni del canale `dev`:** niente sullo stato degli
  host, perché il modo predefinito è `registra`: si spegne come prima e, quando
  la soglia sarebbe scattata, si scrive «qui avrei bloccato N» nel registro
  del giro, nella storia delle scansioni e una riga `[SogliaOffline]` nel
  journal. Il passaggio ad `applica` è un'impostazione per tenant e si fa
  contando quelle righe. Rigiocando la storia di un'installazione (2.172 giri
  in 147 giorni) la soglia sarebbe scattata 11 volte, e tutte le volte il calo
  c'era ancora al giro dopo. Prova: `offline-guard.test.ts`.

## [Non rilasciato] — 2026-10-12

### Correzioni

- **Alert sicurezza: «finestra» e «sistema» filtrano anche l'elenco.** Prima
  cambiavano solo i grafici e l'elenco restava quello di sempre. Ora l'elenco
  mostra gli eventi visti nel periodo scelto (di default le ultime 24 ore) e del
  sistema scelto; l'intestazione dice il periodo e, se ce ne sono di più vecchi,
  quanti eventi aperti ci sono in tutto, così un evento vecchio non preso in
  carico non sparisce senza dirlo.
- **Richieste superate annullate.** In Inventario, Tabella ARP, Analytics, Sorgenti
  DHCP, Subnet e nella ricerca in alto una risposta lenta poteva arrivare dopo
  quella giusta e sostituirla. Ora ogni richiesta nuova annulla la precedente. La
  ricerca dei lease DHCP aspetta che si finisca di scrivere e torna a pagina 1
  (prima restava sulla pagina aperta, spesso vuota).
- **Discovery.** Due subnet con lo stesso nome si fondevano nel filtro: ora sono
  distinte. Il filtro vulnerabilità riporta a pagina 1. A modulo LibreNMS spento
  la pagina non fa più una richiesta a LibreNMS per ogni rete a ogni caricamento.
- **Export CSV senza formule.** Un valore che comincia con `=`, `+`, `-` o `@`
  (un hostname, un banner) Excel lo apriva come formula: ora gli si antepone un
  apostrofo, che Excel non mostra. Vale per tutti gli export che usano la funzione
  comune, compresi Discovery e software dell'host.
- **Dispositivi: i chip delle classificazioni contano i risultati filtrati** e ci
  sono tutti (prima solo i primi 12, con i numeri dell'insieme intero). Un errore
  di caricamento non si presenta più come «nessun dispositivo».
- **Impostazioni dell'hub senza segreti per chi non è admin (SEC-5, seconda
  strada).** Chiusa la configurazione delle integrazioni, la lettura generale
  delle impostazioni restituiva ancora a ogni utente con accesso tutta la
  tabella dell'hub, dove stanno anche password e token delle integrazioni e
  della posta: di solito cifrati, ma non sulle installazioni nate prima della
  cifratura. Ora chi non è admin la riceve senza le chiavi dei segreti
  (riconosciute dal nome; nel dubbio si nascondono), con il solo conteggio di
  quelle tolte; l'admin la riceve come prima. Il censimento delle guardie la
  dichiara lettura «mascherata» e la verifica dal di fuori la prova col
  viewer. **Cambia sulle installazioni del canale `dev`** solo per chi non è
  admin, e nessuna pagina aperta ai viewer legge quelle chiavi. Prova:
  `impostazioni-viewer.test.ts`.
- **Scritture verso la dashboard Wazuh dal proxy solo per gli admin (SEC-6).**
  Il proxy della dashboard Wazuh accettava ogni metodo da chiunque avesse una
  sessione, viewer compresi: le letture restavano a tutti, ma anche le
  scritture, a differenza di ogni altra scrittura di `/api`. Ora le letture
  (GET, HEAD, OPTIONS) restano a chi ha una sessione e le scritture chiedono
  l'admin. Era l'ultimo debito del censimento delle guardie, che adesso è vuoto
  e resta tale (una prova lo tiene vuoto). **Cambia sulle installazioni del
  canale `dev`** solo in teoria: nessuna pagina di DA-IPAM usa questo proxy (i
  collegamenti vanno all'indirizzo diretto della dashboard).
- **MeshCentral comanda solo se il modulo è attivo (SEC-18).** «Disinstalla»
  spegneva il modulo ma lasciava salvati i parametri di collegamento (per non
  perderli a un clic) e, di default, nodi e storico: comandi remoti, sessioni
  di controllo remoto, associazioni nodo-host, sincronizzazione e
  installazione degli agenti guardavano solo se i parametri c'erano, e quindi
  continuavano a funzionare a modulo spento. Ora ognuna di queste azioni
  controlla prima che il modulo sia attivo e, se non lo è, risponde «Modulo
  MeshCentral disattivato» senza contattare il server MeshCentral; il job di
  sincronizzazione resta in elenco ma non gira (e non conta come guasto),
  l'icona Mesh sparisce dall'elenco degli host e la conferma di
  disinstallazione lo dice. Configurazione e dati restano: reinstallando il
  modulo tutto torna come prima. **Cambia sulle installazioni del canale
  `dev`** solo per chi ha il modulo spento con la configurazione salvata:
  al cliente A il modulo non è configurato, sull'hub (letture del 12/10) risulta
  attivo su due clienti; resta da confermare che nessun cliente dell'hub abbia
  la configurazione col modulo spento. Prova: `disinstallato.test.ts`.
- **Installazioni di LibreNMS e Graylog con segreti propri, mai nel registro
  (SEC-13).** Fino a oggi ogni installazione gestita usava gli stessi segreti
  interni, scritti nel sorgente (che è pubblico), e il registro
  dell'installazione, visibile dalla pagina, riportava la password admin.
  Ora ogni installazione nuova genera i propri segreti, li salva cifrati
  nell'hub e li passa ai container per ambiente invece che fra gli argomenti
  dei comandi; il registro dice solo che sono stati salvati. Se la richiesta
  d'installazione non indica una password admin, se ne genera una invece di
  usare un valore predefinito: la si legge nella card dell'integrazione (solo
  admin). **Cambia all'avvio sulle installazioni del canale `dev`**: per le
  installazioni già presenti l'hub legge i segreti dall'ambiente dei container
  (sola lettura) e ne salva una copia cifrata, così i comandi di manutenzione
  continuano a funzionare; i container non vengono toccati. La sostituzione
  dei segreti delle installazioni esistenti è un passo a parte, non fatto qui.
  Prove: `install-segreti.test.ts`, `install-segreti-invariante.test.ts`.
- **Accesso automatico a LibreNMS solo per gli admin (SEC-6, parte utenti in
  sola lettura).** L'accesso automatico entra in LibreNMS con l'utenza admin
  salvata nell'hub, ma bastava essere collegati a DA-IPAM per usarlo: anche un
  utente in sola lettura si trovava dentro LibreNMS da amministratore. Ora lo
  usa solo chi è admin; gli altri arrivano alla pagina di login di LibreNMS
  (dal Launchpad, dalla dashboard e dal proxy) ed entrano con un'utenza
  LibreNMS loro; ad accesso automatico spento il proxy passa la richiesta
  com'è, così quel login funziona anche da lì. Limite: in un browser condiviso
  in cui un admin ha usato l'accesso automatico, la sua sessione di LibreNMS
  resta nel browser finché LibreNMS non la fa scadere. **Cambia subito sulle installazioni del canale `dev`** (deroga
  a «nasce spento», decisa nel piano): chi era viewer e apriva LibreNMS senza
  login ora vede il login; secondo la lettura del 12/10 sull'hub c'è un utente
  viewer, al cliente A nessuno. Per l'admin non cambia niente, tranne la voce
  LibreNMS del vault delle credenziali, che ora tiene l'indirizzo diretto
  dell'interfaccia (la scelta dell'accesso automatico si fa quando si apre il
  link, in base al ruolo: anche «Apri» nella scheda della credenziale porta
  l'admin dentro con l'accesso automatico); le voci salvate in passato si correggono alla
  prossima sincronizzazione del vault. Prova: `librenms-accesso.test.ts`.
- **Configurazione delle integrazioni senza segreti per chi non è admin
  (SEC-5, SEC-13).** La lettura della configurazione di LibreNMS, Graylog e Loki
  era aperta a ogni utente con accesso, anche in sola lettura, e restituiva i
  campi segreti così come erano salvati; UniFi li nascondeva già, le altre no.
  Ora chi non è admin riceve quei campi vuoti e un'indicazione «impostato»,
  così la scheda in Impostazioni → Moduli mostra lo stesso stato senza il
  valore; per l'admin non cambia niente (e quindi il salvataggio della scheda
  non può sovrascrivere un segreto con un campo vuoto). L'avanzamento di
  un'installazione ora si legge solo da admin, come l'installazione stessa. La
  prova `politica.test.ts` controlla la maschera e che la rotta ci passi prima
  di rispondere; il censimento delle guardie toglie i due debiti.

### Aggiunte

- **Registro dei ripieghi del database** (tappa 3, NUC-1 fase A). Ogni accesso al
  database senza contesto tenant, su un'installazione con hub, si conta: il
  ripiego su DEFAULT, quello su `ipam.db` e il file di un tenant che l'hub non
  conosce. Il registro è in `data/logs/ripieghi/` (un file JSONL al giorno, 30
  giorni, una riga per chiamante e ora, lo stack una volta sola). `/api/health`
  dà solo il numero; `/api/modules/health` dice chi e da dove solo al
  superadmin, perché il dettaglio riguarda tutti i tenant del processo. Il
  chiamante si riconosce anche quando il codice gira dal build di Next (file
  minificati, dove il nome del file non dice niente): la firma è la catena dei
  primi punti di chiamata con riga e colonna. Il file di un tenant sconosciuto
  si conta a ogni apertura, anche se esisteva già prima del registro.
  Perché: il 02/09 un contesto perso ha mandato dati di un tenant in DEFAULT senza
  un allarme; prima di trasformare questi ripieghi in errori bisogna sapere, con
  una settimana di dati che sopravvive agli aggiornamenti, chi li usa ancora.

- **Misura del database di un tenant, in sola lettura** (tappa 3, strumento per
  DB-1, DB-2, DB-3). `npx tsx scripts/misura-db-tenant.ts <file.db>` stampa righe
  e spazio per tabella, righe al giorno dello storico MAC-IP, coppie già viste,
  MAC con più IP, forme dei MAC e delle date per colonna, righe oltre 30/90/180
  giorni e ultima scansione per rete e tipo (`--json` per la forma macchina,
  `--senza-spazio` per saltare il calcolo dello spazio sui file grandi).
  Perché: gli interventi della tappa 3 sul database (chiave dei MAC, storico,
  retention) vanno misurati prima e dopo sullo stesso file, sempre allo stesso
  modo. Il file si apre in sola lettura e l'output contiene solo numeri e nomi di
  colonna, mai MAC, IP o nomi del cliente: si può incollare in un documento.
- **Banco di prova delle scansioni** (tappa 3, T3-16): il vero giro di scoperta della rete ora si può far girare in una prova con un esecutore finto, mentre una guardia fa fallire la prova se qualcosa prova a uscire davvero sulla rete. *Perché*: le correzioni delle scansioni che si accavallano e degli host vivi segnati spenti (INV-1, INV-2) vanno provate sul codice vero, e fin qui l'unico modo era mandare pacchetti veri. In produzione non cambia niente: la porta per le prove è vuota. Il doppio sa anche rallentare, trattenere fino a un segnale della prova o fallire, così due giri accavallati si possono mettere nell'ordine voluto; e la guardia copre anche le richieste DNS dirette e i processi lanciati in modo sincrono. Di contorno, i timer che puliscono l'avanzamento di una scansione finita non tengono più vivo il processo per cinque minuti.
- **Censimento delle guardie di tutte le rotte API (prova nel cancello).** Prima
  una prova copriva solo un elenco di rotte scelte a mano, e lo script di audit
  leggeva i sorgenti con espressioni regolari: nei due proxy delle integrazioni
  non vedeva nessun metodo (14 gestori fuori dal conto). Ora un rilevatore unico
  (`src/lib/permessi/`) legge l'albero sintattico e la prova
  `rotte-censite.test.ts` controlla tutti i 452 gestori: ognuno deve avere la
  guardia attesa (lettura → accesso, scrittura → admin, lettura sensibile →
  admin), oppure un'eccezione col motivo scritto, oppure un debito col codice
  del difetto che lo chiude. Una rotta nuova non dichiarata fa fallire il
  cancello; un debito sanato pure, finché non lo si toglie dall'elenco; e le
  rotte aperte senza accesso devono essere esattamente quelle ammesse da
  `auth.config.ts`. Le letture delle credenziali aperte ai viewer hanno una prova
  loro (`letture-mascherate.test.ts`): ogni colonna cifrata va mascherata,
  anche una aggiunta domani. `scripts/audit-api-auth.ts` usa lo stesso
  rilevatore e scrive la matrice nel percorso che gli si passa. Nessun
  comportamento cambia: sono solo prove.
- **Verifica dei permessi dal di fuori, in locale
  (`scripts/verifica-permessi.sh`).** Il censimento legge il codice; uno strato
  che sta prima del gestore, o una rotta che fa qualcosa prima della guardia,
  lì non si vede. La verifica chiede all'applicazione accesa in locale, come
  farebbe un browser: crea un utente in sola lettura di prova (password
  generata sul posto, mai stampata), fa solo letture senza sessione e da viewer
  sulle rotte che il censimento indica, controlla che i rifiuti siano rifiuti e
  che le configurazioni delle integrazioni arrivino senza segreti, poi toglie
  l'utente. Rifiuta un indirizzo che non sia locale: un'utenza di prova su un
  server vero sarebbe una scrittura in produzione. Il giudizio sulle risposte
  ha una prova sua (`verifica-esterna.test.ts`) che fa fallire le risposte del
  codice di prima. `docs/auth-matrix.md` è rigenerata dal censimento (452
  gestori, nessun debito, nessuna rotta scoperta) e torna a valere.

- **Controller UniFi come fonte di dati (spento finché non lo si accende).** Al
  cliente A il controller UniFi gestisce 74 apparati, ma per DA-IPAM erano solo host:
  nessuno fra i dispositivi di rete, nessuna porta, nessun vicino LLDP, e la
  mappa della topologia mostrava quasi solo i tre MikroTik. Ora DA-IPAM legge il
  controller in sola lettura e scrive nel tenant gli switch e gli access point,
  le loro porte e i collegamenti fra apparati. Si configura in Impostazioni →
  Moduli → «Controller UniFi» (indirizzo, site, utente in sola lettura,
  password), si prova con «Prova connessione» e si lancia con «Sincronizza ora».
  Per ora funziona solo il controller installato su un server (self-hosted):
  UDM e cloud rispondono «non ancora supportato». Le scelte sono nell'ADR 0005.
  - **Nasce spento**: modalità «Disattivata» e nessuna sincronizzazione
    automatica. Gli apparati nuovi entrano disabilitati, così il poll ARP non
    li interroga via SNMP.
  - **Il certificato del controller si fissa al primo collegamento riuscito.**
    Se cambia, la sincronizzazione si ferma e la card mostra le due impronte:
    la nuova si accetta solo a mano. La password non parte mai verso un
    certificato che non è quello fissato. Cambiando l'indirizzo del
    controller la password salvata si cancella e va riscritta: altrimenti
    un errore di battitura (o chi non la conosce) la farebbe arrivare al
    primo host che risponde. La prova di connessione è un POST, così un
    link aperto con la sessione attiva non la fa partire.
  - **Una risposta vuota non cancella niente.** Se il controller non riporta
    porte o vicini per un apparato che nel database ne ha, si tengono i dati
    di prima e lo si segnala. Lo stesso per un apparato spento o scollegato:
    il controller ne dà solo le porte senza stato, quindi porte e vicini
    restano quelli dell'ultima sincronizzazione e la card lo elenca a parte.
  - **Nessun doppione e nessuna scelta sovrascritta.** Un apparato già censito
    si ritrova per seriale, MAC o IP, e se ne aggiornano solo i dati di fatto
    (modello, firmware, seriale), non nome, credenziali e abilitazione. Un IP
    occupato da un altro apparato (MAC diverso, altro produttore o altro
    seriale) si salta e lo si dice. Se un AP cambia IP e uno nuovo prende il
    suo, il nuovo non sovrascrive più quello censito, qualunque sia l'ordine
    in cui il controller li elenca. Gli apparati non ancora adottati non
    entrano.
  - **Compare in «Stato moduli»**, con una sonda che non fissa mai il
    certificato da sola e non interroga il controller più di una volta ogni
    cinque minuti. Il controllo del disco dell'appliance, ogni 30 minuti, non
    lo interroga affatto: la verifica di un solo modulo fa partire solo la
    sua sonda.
  - Il job `unifi_sync` esiste nello scheduler (migrazione v8 di
    `scheduled_jobs`) ma nessuno lo crea da solo. I tipi di job ora stanno in
    un solo elenco, condiviso da schema e migrazione; una prova confronta la
    tabella aggiornata con quella di un tenant nuovo, vincoli e indici
    compresi, perché il resto del DDL della v8 è ancora scritto a mano.

### Correzioni

- **Liste che non dicono di essere troncate.** Inventario, Scansioni e Alert
  sicurezza caricano al massimo 200 righe, ma non lo dicevano: chi cercava un
  asset o un evento oltre la duecentesima riga concludeva che non esistesse. Ora
  compare «Sono mostrati i primi 200…» (o «le più vecchie non sono mostrate»)
  quando ce ne sono altre. In Inventario il filtro «Solo con gap» lavorava sulle
  sole 200 righe caricate: con il filtro attivo se ne caricano fino a 1000, il
  massimo che il server concede. Un errore di caricamento in Inventario e negli
  Alert sicurezza ora si vede, con «Riprova», invece di sembrare una lista vuota.
- **Ricerca host nella cronologia Patch.** La ricerca per hostname o IP filtrava
  solo le 50 righe della pagina aperta: un host presente nelle pagine successive
  risultava assente. Ora la ricerca la fa il server su tutta la cronologia, e i
  campi host e CVE aspettano che si finisca di scrivere invece di interrogare il
  server a ogni tasto.
- **Ricerche di Active Directory.** Computer, utenti, gruppi e DHCP interrogavano
  il server a ogni tasto, e una risposta lenta poteva arrivare dopo quella giusta
  e sostituirla. Ora la ricerca parte 300 ms dopo l'ultimo tasto e le richieste
  superate si annullano. Accanto a «Attivi (90gg)», che è acceso di default, si
  legge quanti ne mostra sul totale («40 di 500»): prima la linguetta diceva 500
  e la tabella ne mostrava 40 senza spiegare perché.
- **Pulizia dei riferimenti orfani su ogni tenant** (tappa 3, NUC-2 gruppo 0).
  La pulizia dei collegamenti rimasti a reti, host e apparati cancellati (tabelle
  dello storico MAC-IP e dei lease DHCP) partiva una volta sola per processo: su
  un hub con più tenant toccava il primo database e mai gli altri. Ora gira una
  volta per ciascun database. Cambia il comportamento sull'hub: alla prima
  interrogazione di un apparato, ogni tenant azzera i propri riferimenti orfani.
  Insieme, quattro funzioni dati (pulizia, intervallo dei job, andamento degli
  stati, ultimi cambi di stato) esistono ora in una sola copia, quella per
  tenant; la vecchia facciata le riesporta. Un test tiene il numero esatto delle
  funzioni ancora definite nella facciata (anche quelle scritte come costanti) e
  impedisce che una funzione spostata vi ricompaia, anche non esportata. Un
  banco di prova confronta la copia per tenant con la vecchia copia della
  facciata, conservata nel test, sugli stessi dati; il banco rifiuta un
  confronto di una funzione con se stessa, che passerebbe sempre. Perché: le
  due copie si erano separate, e una correzione fatta in una non arrivava
  all'altra.

- **Un tenant il cui database non si apre è un errore** (NUC-1). Prima il facade
  ripiegava in silenzio su DEFAULT: le scritture finivano nel database sbagliato.
  `/api/health` verifica il database sull'hub invece che passare dal facade, che
  senza contesto è proprio un ripiego.
- **Un ping che non può girare non spegne più gli host** (tappa 3, T3-19, INV-2): il ping ora ha tre esiti, «vivo», «nessuna risposta» e «sconosciuto». Quando il comando di ping non può partire o esce con un errore suo (e non per mancanza di risposta), l'indirizzo resta com'era invece di essere segnato spento; se nessun indirizzo ha avuto un esito vero, il giro finisce «fallito» senza toccare gli host. *Perché*: prima ogni errore del ping valeva «host spento», quindi un problema della macchina che scansiona poteva spegnere in un colpo tutta una rete. Il codice di uscita si legge secondo la piattaforma (Linux e macOS lo usano in modo diverso), e un ping fermato da fuori (non per il suo tempo massimo) conta come sconosciuto. Vale in tre punti: la scoperta della rete, il controllo periodico degli host noti (che con un esito sconosciuto non scrive né lo stato né lo storico) e l'agente remoto, che ora riporta anche lui l'esito sconosciuto. Un agente remoto non ancora aggiornato continua a rispondere come prima, cioè a segnare spento ciò che non ha potuto provare, finché non riceve la nuova versione.

- **Ordinamenti giusti nelle liste paginate.** Nelle liste DHCP e Subnet gli IP e
  i CIDR si ordinavano come testo («10.0.0.10» prima di «10.0.0.2»); la colonna
  «Ultimo visto» del DHCP ordinava in realtà per «Ultimo sync»; a valori uguali
  le righe potevano ripetersi o saltare fra una pagina e l'altra. Ora IP e CIDR
  vanno in ordine numerico, ogni colonna cliccabile è ammessa dal server (una
  prova lo controlla) e a parità di valore l'ordine è stabile. Nella pagina
  Dispositivi l'ordinamento per IP non si confonde più con un nome host.
- **I filtri valgono su tutta la lista, non sulla sola pagina.** «Solo recenti»
  del DHCP e, in Patch, la ricerca e la soglia di gravità filtravano soltanto le
  righe già caricate: si cercava un host e «non c'era», ma stava a pagina 2, e i
  totali restavano quelli non filtrati. Ora li applica il server.
- **L'amministratore del cliente gestisce gli utenti del proprio cliente (UI-18).**
  Su un'appliance installata per un solo cliente, l'amministratore creato dal
  setup apriva Impostazioni → Utenti e leggeva «Nessun utente trovato»: le rotte
  degli utenti erano riservate al super amministratore e il loro rifiuto si
  presentava come lista vuota. Ora l'amministratore vede, crea, modifica,
  reimposta la password ed elimina gli utenti dei clienti che amministra, e solo
  quelli: non tocca un super amministratore, non assegna quel ruolo, non elimina
  sé stesso e non si toglie il ruolo di amministratore, così l'installazione non
  resta mai senza. La propria password la cambia da «Cambia password» nel menu
  utente, che chiede quella attuale: da Utenti no, altrimenti una sessione
  rubata diventerebbe una password nuova che dura oltre la sessione. Nella
  pagina il ruolo «Super amministratore» non gli viene proposto e il cliente è
  fisso sul suo; un errore del server si mostra come errore. Il solo-lettura non
  gestisce utenti e non vede più la scheda Utenti (prima l'avrebbe vista come un
  errore da riprovare). Un super amministratore declassato smette subito di
  gestire utenti, senza aspettare che la sessione scada; per il resto resta
  com'era. Lo username dell'utenza di servizio Domarc («domarc») non si può più
  dare a un utente locale, che nei log sembrerebbe il supporto. Le regole stanno
  in un punto solo (`src/lib/users/`), provate su tutte le combinazioni e su
  ogni rotta.
- **Le conferme di disinstallazione e rimozione dicono cosa si perde (MOD-19).**
  Sotto «Elimina anche i dati storici» c'era scritto che la richiesta veniva
  accettata «ma non droppa», mentre la disinstallazione cancellava davvero le
  tabelle del modulo; «Rimuovi» dello Scanner-Edge prometteva che i findings
  restavano in archivio, e invece se ne vanno a cascata con lo storico delle
  scansioni. Ora la conferma di Patch Management, Inventory Agent e MeshCentral
  dice cosa resta senza la casella e cosa si cancella con la casella (con
  l'elenco delle tabelle), e il messaggio finale dice se i dati sono stati
  cancellati davvero; «Rimuovi» dello Scanner-Edge dice quanti findings si
  cancellano; le conferme dei container di LibreNMS, Graylog e Loki e quella di
  Network Services dicono che cosa non torna. Il comportamento sui dati non
  cambia (è la tappa 7): cambiano solo i testi, e due prove eseguono la
  cancellazione vera e la confrontano con ciò che la conferma promette.
  Network Services, sulle appliance dove il bridge viene dalle variabili
  d'ambiente `NET_SERVICES_API_URL` e `NET_SERVICES_API_TOKEN` (le scrive
  `appliance-integrate-fix.sh`), dopo la disinstallazione resta attivo con lo
  stesso bridge: la conferma ora lo dice, e se il bridge viene solo da lì il
  pulsante «Disinstalla» lascia il posto a una nota che spiega come spegnerlo.
  Anche l'import del JSON dello Scanner-Edge (Impostazioni → Moduli →
  «Importa configurazione modulo») sostituisce lo scanner cancellando a
  cascata findings e storico delle scansioni, e lo faceva senza dire niente:
  ora, se c'è uno storico, prima di scrivere chiede conferma dicendo quanti
  findings e quante scansioni si cancellano e che la sincronizzazione
  riscarica solo ciò che l'edge conserva ancora. Il connect di
  Deploy-Appliance, che usa la stessa rotta, non cambia.
- **Le righe «Stato moduli» della dashboard portano al modulo (UI-20).**
  Aprivano sempre la configurazione, anche per un modulo attivo con la sua
  pagina, e un modulo mai installato diceva «Mai eseguita», che si legge come
  «c'è ma non ha ancora girato». Ora un modulo attivo apre la sua pagina in
  DA-IPAM anche quando la sonda è in errore (i findings e i nodi in cache si
  leggono lo stesso), o il Launchpad se ha un'interfaccia esterna e non è in
  errore; uno non installato, da configurare o spento apre la sua scheda in
  Impostazioni → Moduli, e al posto dell'ora dice «Modulo non attivo», «da
  configurare» o «disattivato». Un modulo non installato non conta più fra
  quelli «in errore»: MeshCentral disinstallato tiene i parametri di
  collegamento e la sua sonda poteva accendere il badge rosso.
- **I filtri mostrano l'etichetta della voce scelta, non il suo codice.** Dopo
  una scelta, i menu a tendina dei filtri mostravano il valore tecnico: «all»
  invece di «Tutti gli stati», «unacked» invece di «Non gestiti», il numero della
  rete invece del suo nome. La libreria dei componenti (base-ui) mostra
  l'etichetta solo se riceve l'elenco delle voci, e nessuna pagina glielo
  passava. Ora il componente comune `Select` lo ricava da solo dalle voci che
  contiene: la correzione vale per tutti i menu senza toccarli uno per uno.
- **Gli orari sono quelli di Roma, non indietro di una o due ore.** Il database
  scrive le date in UTC senza indicare il fuso (`2026-10-12 08:00:00`) e le
  pagine le leggevano come ora locale: ogni orario mostrato era indietro di
  un'ora d'inverno e di due d'estate, e su Safari compariva «Invalid Date». Una
  sola funzione, `parseDbDate` (`src/lib/db-date.ts`), legge quelle date come UTC
  ed è usata in tutte le pagine; la dashboard, preparata sul server (che in
  produzione è in UTC), indica in più il fuso di Roma.
- **Dispositivi: lo stato è la raggiungibilità vera.** La colonna «Stato» e il
  filtro Online/Offline guardavano se il dispositivo era *abilitato in
  anagrafica*: un router spento ma abilitato risultava «Online». Ora lo stato
  viene dall'host scansionato con lo stesso IP (con «stale» se l'ultima risposta
  è vecchia), e un dispositivo che nessuna scansione ha mai visto è
  «Sconosciuto», con una voce apposta nel filtro.
- **Un errore non si presenta più come «nessun dato».** Scansioni, IP esclusi,
  Anomalie e Tabella ARP, se il server rispondeva con un errore (sessione
  scaduta, errore interno, server irraggiungibile), mostravano una lista vuota
  («Nessuna scansione eseguita») oppure lasciavano a schermo i dati vecchi senza
  dire niente. Ora compare «Impossibile caricare …» con il motivo e il pulsante
  «Riprova». Due pezzi riusabili per le altre pagine: `fetchJson`
  (`src/lib/fetch-json.ts`) e il riquadro `LoadError`.
- **Grafico «Stato host nel tempo»: niente più denti di sega.** Il grafico
  contava, ora per ora, solo gli host controllati dentro quell'ora e metteva
  tutti gli altri fra gli «Sconosciuti». Dove il controllo degli host gira ogni
  3 ore (cliente A) la curva saliva all'ora del controllo e crollava nelle due ore
  dopo, con la salute al 3%, anche se nessun host cambiava stato. Ora ogni host
  conserva il suo ultimo stato per 24 ore (oltre torna «sconosciuto»), la serie
  ha un punto per ogni ora anche senza controlli, e la salute si calcola sugli
  host di stato noto (`src/lib/status-over-time.ts`).
- **L'aggiornamento automatico delle appliance non si blocca più su WinRM e
  riavvia il servizio giusto.** Sul cliente A da giugno ogni aggiornamento si fermava:
  l'ambiente Python per WinRM era stato creato senza `pip` e lo script, trovando
  `python3`, non lo ricreava; dopo il `git pull` si fermava tutto e la build
  nuova non partiva mai. Ora un ambiente senza `pip` si ricrea, un guasto di
  WinRM (funzione facoltativa) è solo un avviso, e il riavvio cerca il servizio
  attivo (`da-invent` o `da-ipam`) invece del solo `da-invent`.
- **Il controllo finale dell'aggiornamento non segnala più un falso errore.**
  Partiva un secondo dopo il riavvio, quando l'app non ascoltava ancora, e
  falliva sempre con un avviso che rimandava a WinRM. Ora aspetta fino a 60
  secondi che l'app risponda.
- **L'aggiornamento automatico non riavvia per i commit di sola
  documentazione.** Un commit che cambia solo `docs/` o file `.md` aggiorna i
  file senza build né riavvio: prima ogni nota pubblicata riavviava l'appliance del cliente A e
  interrompeva il controllo degli host in corso.
- **«Aggiorna» e «Riavvia» dall'interfaccia non lasciano più l'app spenta, e
  «Aggiorna ora» di Impostazioni funziona.** Il riavvio cercava solo il servizio
  `da-invent`; sulle appliance installate con Deploy-Appliance, come cliente A, si
  chiama `da-ipam`, e il pulsante ripiegava sul rilancio da sé (un processo
  staccato e un'uscita senza errore), che sotto systemd chiude tutto: l'app
  restava spenta finché qualcuno non la riavviava a mano (successo due volte il
  12/10). Ora, sotto systemd, si riavvia l'unità in cui gira il processo, letta
  da `/proc/self/cgroup` qualunque nome abbia, con `systemctl --no-block
  restart`, e si lascia che sia systemd a fermare il processo e a farlo
  ripartire. Il processo esce con errore, e con `Restart=on-failure` riparte
  comunque, in tre casi: se risulta sotto systemd (variabile `INVOCATION_ID`)
  ma non si capisce quale unità; se systemd rifiuta la richiesta (per esempio
  per i permessi) o non risponde entro 15 secondi, e il motivo va nel log; se
  systemd l'accetta ma dopo 90 secondi il processo è ancora vivo. Sotto systemd
  non esce mai senza errore e non si rilancia mai da sé: il rilancio resta solo
  fuori da systemd, in sviluppo, dopo PM2 se c'è. Non si sceglie più il primo
  servizio attivo fra `da-invent` e `da-ipam`: con `systemctl` lento (macchina
  sotto carico) o un nome diverso risultava «nessun servizio» e si tornava al
  rilancio da sé, e con tutti e due attivi si poteva riavviare quello sbagliato
  (`src/lib/app-service.ts`).
  Dopo un «Aggiorna» riuscito il riavvio lo programma il server, un secondo
  dopo aver risposto, sulla stessa strada di «Riavvia»: prima lo chiedeva il
  browser alla risposta, e con una build più lunga dell'attesa di nginx (300 s)
  o con la scheda chiusa la build nuova restava su disco col processo vecchio.
  L'interfaccia non chiede un secondo riavvio, mostra i passi eseguiti e
  l'esito, e se la risposta si perde spiega che il server finisce da solo.
  «Aggiorna ora» in Impostazioni → Aggiornamenti mandava l'azione nel corpo
  della richiesta, che la rotta non leggeva, e riceveva «Azione non
  supportata»: ora l'azione si legge dall'indirizzo o dal corpo.
  I comandi da copiare dell'aggiornamento manuale riavviano il servizio attivo
  fra `da-invent` e `da-ipam` (prima solo `systemctl restart da-invent`, che sul
  cliente A falliva) e, se nessuno dei due è attivo, lo scrivono; il messaggio dello
  scheduler che chiede di riavviare il processo nomina tutti e due.
- **Un job non parte più due volte nello stesso processo.** Quando una pagina
  salvava la configurazione dei job (job, AD, Wazuh, MeshCentral, Scanner-Edge,
  import moduli), lo scheduler veniva ricaricato da una seconda copia del suo
  modulo, che non vedeva i cron già attivi: non li fermava e ne aggiungeva
  altri. Sul cliente A, il 12/10 alle 15:04, il controllo degli host è partito due
  volte insieme. Ora l'elenco dei cron è unico per processo.
- **Tabella ARP: si vede quando la lista è troncata.** Mostra al massimo 500
  righe; arrivata al limite, ora lo dice e invita a restringere con i filtri,
  invece di tagliare in silenzio.
- **VA Scan: i profili assessment sono quelli dell'edge (EDG-1).** Il pannello
  della subnet offriva quattro profili scritti nel codice, ma l'edge conosce solo
  quelli del suo catalogo: due dei quattro non li ha mai avuti. L'id si salvava
  senza errori e l'assessment falliva dopo la scansione, sull'edge, con «Profilo
  sconosciuto», senza che DA-IPAM lo mostrasse. Ora l'elenco si legge dall'edge
  (`GET /api/v1/profiles`) con la sua etichetta; se l'edge non risponde la pagina
  lo dice e non offre una lista inventata. Prima di avviare una scansione o di
  salvare una pianificazione DA-IPAM controlla che l'edge abbia il profilo, e se
  non c'è risponde con l'errore e l'elenco dei profili disponibili. Un profilo
  salvato che l'edge non ha più si vede sul pulsante «VA Scan» e nel pannello.
  Acceso senza profilo non ripiega più su «validation-plus»: chiede di sceglierlo.
  Il profilo nuovo si salva in DA-IPAM solo dopo che l'edge l'ha accettato: prima
  si scriveva subito, e se l'edge rifiutava la richiesta (integrazione IPAM spenta,
  token senza permessi, timeout) l'avviso spariva mentre l'edge teneva il profilo
  vecchio. L'avviso c'è solo a pagina aperta: le reti che nessuno apre non lo
  mostrano ancora.

## [Non rilasciato] — 2026-09-07

### Aggiunte

- **L'utenza si crea su dichiarazione di DA-Auth, non da sola.** Chi arriva da
  `entra.domarc.it` e non ha un'utenza qui entra **solo** se un amministratore
  l'ha dichiarato su DA-INVENT: allora l'utenza si crea, col ruolo e i clienti
  che la tabella di traduzione associa al suo. Senza dichiarazione, rifiuto
  come prima. Non è auto-provisioning: non si inventa niente, si esegue una
  decisione presa e firmata.
  La traduzione (`RUOLO_DOMARC_A_LOCALE` in `src/lib/daauth.ts`) è scritta in
  chiaro e sta **qui**, perché è questa applicazione a sapere cosa significano
  i propri ruoli e cos'è un cliente: `admin` → `superadmin` (vede tutti);
  `standard` → `admin` su Domarc (`70791` e `70791a`, che sono la sede e
  l'infrastruttura a OVH dello stesso cliente) — è il livello del tecnico;
  `readonly` → `viewer` sugli stessi. Non è un accesso regalato a chi lavora in
  Domarc: **senza dichiarazione non entra nessuno**, e la traduzione vale solo
  per chi un amministratore ha messo esplicitamente su questa applicazione. Un
  ruolo che non c'è (o che è stato tolto dal parco) non si traduce.
  ⚠️ I clienti si dichiarano **per codice** e un codice che non esiste viene
  saltato con un avviso: non diventa «tutti». Il ruolo e i clienti di chi ha
  già un'utenza non si toccano.

- ⚠️ **È un'OPZIONE, e nasce spenta.** DA-INVENT è installato anche presso i
  clienti, su appliance che non hanno — e non devono avere — un servizio di
  autenticazione Domarc da contattare. Il freno è la variabile `DAAUTH_URL`:
  **senza, la funzione non esiste**, il bottone non compare e l'installazione
  si comporta esattamente come prima. Non c'è un valore predefinito, di
  proposito. Si accende solo sugli impianti Domarc mettendo l'indirizzo del
  servizio in `.env.local` (o nel compose) e riavviando.
- **Si entra con l'account Domarc.** Un bottone «Accedi con l'account Domarc»
  sulla pagina di accesso: si viene riconosciuti da `entra.domarc.it` — con
  Microsoft e MFA, con le credenziali di dominio o col PIN — e si entra senza
  digitare niente qui. Chi ha già una sessione Domarc aperta da un'altra
  applicazione non rifà nulla. **Non serve una registrazione Entra per
  DA-INVENT**: quella ce l'ha DA-Auth, che in più conosce i nostri utenti, sa
  dire il ruolo per singola applicazione e tiene il registro degli ingressi,
  compresi quelli falliti.
- **Username e password restano**, e non per inerzia: sono la riserva. Se
  `entra.domarc.it` non risponde si entra come prima — la funzione che lo
  interroga restituisce «non lo so» invece di sollevare, ed è provato. Il
  backoff sui tentativi falliti non è stato toccato.
- ⚠️ **Chi arriva da DA-Auth deve avere un'utenza DA-INVENT**: nessun
  auto-provisioning. Una riga creata al volo non avrebbe tenant (inutile) o li
  avrebbe sbagliati (dannoso). E **ruolo e tenant restano quelli della riga
  locale**, non quelli che dice DA-Auth: i due sistemi parlano vocabolari
  diversi (qui c'è `superadmin` e l'accesso per tenant, là no), e tradurli in
  silenzio darebbe a qualcuno più permessi di quelli che ha oggi.

- **I CPE dei servizi arrivano fino al database.** `parseNmapXml` leggeva solo
  gli attributi `product`/`version` di `<service>` e scartava i figli `<cpe>`:
  misurato su 664 porte reali, 194 avevano la versione e **zero** un CPE. Senza
  CPE il match con l'NVD non e' possibile — `cpe:/a:openbsd:openssh:9.6p1` si
  confronta con i cpeMatch, la stringa "OpenSSH 9.6p1 Ubuntu 3ubuntu13.15" no.
  `NmapPort` ora porta anche `product`, `product_version` e `cpes`; la stringa
  unita `version` resta identica, perche' la leggono UI, classificatore e
  fingerprint. Primo passo del match CVE da feed locali (NVD + EPSS + KEV),
  scelti al posto dell'API vulners.com per non far uscire l'inventario software
  dei clienti verso terzi.
- **Intensita' `-sV` configurabile** via `DA_INVENT_NMAP_VERSION_INTENSITY`
  (0-9). **Default invariato a 0**: alzarla costa tempo di scansione su ogni
  host di ogni cliente, e si decide misurando su rete vera, non a sensazione.
- Test-invariante `src/lib/scanner/__tests__/nmap-cpe.test.ts`: la perdita dei
  CPE era silenziosa — nessun test falliva, il campo semplicemente non c'era.

## [Unreleased] — branch `feature/remote-agents`

Aggiunge l'architettura **hub + agenti remoti via VPN precedente**: l'hub IPAM
orchestra agenti Python installati presso i clienti, mantenendo invariato
il flusso per i tenant gestiti localmente.

### Added

#### Hub (Next.js)

- **Tabella `tenant_agents`** (`db-hub-schema.ts`): supporta **N agenti per
  tenant** (sedi diverse dello stesso cliente). Colonne: id, tenant_id FK,
  label, hostname, port, token_hash, token_encrypted, version, last_seen_at,
  subnet_match (riservato a routing per-subnet futuro), timestamps.
  Migrazione idempotente in `initializeHubDb()`: per ogni tenant con
  `agent_hostname` non-null, crea una riga in `tenant_agents` etichettata
  "Sede principale".
- **Pagina `/agents`** (`src/app/(dashboard)/agents/page.tsx`): overview
  cross-tenant di tutti gli agenti. Colonne: cliente, label/sede,
  hostname:porta, versione, ultimo heartbeat, stato live (online/error_code),
  azioni (Test, Configura, Elimina). Pulsanti "Ricarica", "Testa tutti".
- **Wizard "Nuovo agente"** (dialog 2-step + token):
  - Step 1: scelta cliente esistente (dropdown) o creazione cliente nuovo
    inline (codice + ragione sociale).
  - Step 2: configurazione agente (label/sede, hostname nella VPN precedente, porta,
    subnet_match opzionale). Imposta automaticamente `agent_mode='remote'`.
  - Step 3: mostra token plaintext (una sola volta) + campo opzionale
    chiave d'ingresso della VPN precedente + comando di install one-liner pre-popolato.
- **`Executor` abstraction** (`src/lib/executor/`):
  - `Executor` interface (`index.ts`): primitive ping/nmap/dns/macVendor.
  - `LocalExecutor` (`local.ts`): delega ai moduli `src/lib/scanner/*`.
  - `RemoteExecutor` (`remote.ts`): client HTTP verso agent via VPN precedente,
    timeout per metodo, error envelope strutturato (`RemoteExecutorError`).
  - `getExecutor(tenantCode)`: legge `tenants.agent_mode` e pesca il primo
    agente da `tenant_agents` per i tenant remote.
- **`discoverNetwork`/`runDiscovery` instradano via executor** del tenant:
  shadowing trasparente di `pingSweep`/`nmapDiscoverHosts`/`nmapPortScan` —
  zero modifiche ai call site interni. Skip del check `isNmapAvailable` locale
  quando l'executor è remoto (l'hub si fida dell'agent).
- **Bottone "Testa connessione"** in `/tenants/[id]/agent` con badge
  esito (online + latency / error_code).
- **API tenant-agents** (per-agent CRUD):
  - `GET/POST /api/tenant-agents` (lista cross-tenant o filtrata; create).
  - `GET/PUT/DELETE /api/tenant-agents/[id]` (singolo).
  - `POST /api/tenant-agents/[id]/token` (genera, sovrascrive precedente).
  - `POST /api/tenant-agents/[id]/token/import` (importa token plaintext esistente).
  - `POST /api/tenant-agents/[id]/test` (call `/whoami` su agent).
- **API back-compat** `/api/tenants/[id]/agent*`: continuano a funzionare
  puntando al primo agent del tenant; le scritture creano l'agent se assente.
- **API `GET /api/agents`**: lista one-row-per-agent cross-tenant.
- **Endpoint pubblico `/agent-install.sh`**: serve lo script con
  `Content-Type: text/x-shellscript`, esente da auth middleware
  (consumabile via `curl|bash` da macchine senza sessione).
- **`scripts/hub-install.sh`** idempotente: apt-installs (nmap, snmpwalk,
  fping, arping, Kerberos, build-essential), `setcap` su nmap, crea venv
  pywinrm in `/root/.da-invent-venv`. Da usare dopo migrazioni LXC→VM.
- **Sidebar**: voce "Agenti remoti" (solo superadmin) con icona `ServerCog`.
- **Validazione hostname nella VPN precedente** lato API (`PUT /agent`): regex
  nome breve del suo DNS o FQDN, niente schemi `http://` o path.
- **Frontend `Tenant` interface** allineata: campi `agent_*` opzionali nel
  tipo della pagina `/tenants`.

#### Agent (Python / FastAPI)

- **v0.2.0** — riscrittura completa Phase 3:
  - Multi-token auth con `DA_INVENT_AGENT_TOKENS` (lista JSON di
    `{label, token_hash, scopes}`). Drop totale di `DA_INVENT_AGENT_TOKEN_HASH`.
  - **Scope enforcement**: `exec:network`, `exec:device`, `admin:update` o
    wildcard `*`. Dependency `require_scope(...)` per endpoint.
  - **Endpoint nuovi**:
    - `GET /whoami` — info token autenticato.
    - `POST /exec/snmp-walk` — wrapper `snmpwalk -Oqn`, v1/v2c/v3.
    - `POST /exec/arp-poll` — OID `1.3.6.1.2.1.4.22.1.2`, parser MAC
      robusto a 3 formati (colon, hex-string, RouterOS CHR quoted) +
      filtro MAC vuoti/zero.
    - `POST /exec/snmp-routes` — ipAddrTable + ipCidrRouteTable in
      parallelo, filtri `/32`, `/0`, link-local, multicast, loopback,
      dedup per CIDR.
    - `POST /exec/ssh-exec` — asyncssh con password o key, trunc stdout
      1 MiB / stderr 256 KiB.
    - `POST /exec/winrm-exec` — subprocess `winrm_bridge.py` (copia
      dell'hub), Kerberos auto-fallback NTLM→CredSSP→Basic.
  - **Error contract uniforme**: `{error: {code, message, retriable, details?}}`
    con codes: `tool_missing`, `auth_invalid`, `scope_denied`, `invalid_input`,
    `target_unreachable`, `timeout`, `parse_error`, `internal`.
  - **`/healthz` esteso**: `tools` (nmap, snmpwalk, ping, ssh), `network`
    (stato e IP della VPN precedente), cache 60s.
  - **OpenAPI export**: `agent/scripts/dump_openapi.py` +
    `check_openapi_fresh.sh` + pre-commit hook locale.
- **v0.2.1** — fix bug asyncssh: rimosso kwarg invalido `client_keys_load_path`,
  sostituito con `client_keys=[]` per disabilitare pickup automatico delle
  chiavi locali.
- **v0.2.2** — **UDP port scan** attivo (in v0.2.0/v0.2.1 era stubbato).
  Seconda fase nmap `-sU` con porte default (53,67,68,69,123,137,138,161,
  162,500,514,520,1900,4500,5060,5353) override-abili. Merge TCP+UDP senza
  duplicati su (port, protocol).
- **v0.2.3** — UDP scan funzionante in produzione:
  - `nmap.py` antepone `sudo -n /usr/bin/nmap` per il path UDP
    (nmap 7.94 su Ubuntu 24.04 hard-checka euid==0).
  - Systemd unit aggiornato: omesso `NoNewPrivileges` (per sudo +
    file caps), omesso `CapabilityBoundingSet` (impediva CAP_SETUID a
    sudo), omesso `MemoryDenyWriteExecute` (interferiva con runtime
    Python), aggiunto `AF_PACKET` a `RestrictAddressFamilies` (per
    libpcap).
  - Installer scrive `/etc/sudoers.d/da-invent-agent` con NOPASSWD
    limitato a `/usr/bin/nmap`, validato con `visudo -cf`.
- **v0.2.4** — installer one-liner ora gestisce la VPN precedente:
  - `install.sh` installa la VPN precedente (script ufficiale del fornitore)
    se mancante.
  - ingresso nella VPN precedente con la sua chiave, se fornita (fully automated)
    o interattivo (stampa URL da aprire nel browser).
  - Variabile opzionale per il nome del nodo.

### Changed

- `getExecutor(tenantCode)` ora pesca il primo agent dal nuovo
  `tenant_agents` invece che dai campi `tenants.agent_*` (rimangono per
  back-compat ma deprecati).
- Endpoint `GET /api/agents` ritorna un row per agente (era un row per
  tenant in modalità remote).
- UI `/agents`: dropdown stati e azioni rifatti per multi-agent.

### Fixed

- **Reset password hash** corrotto da shell interpolation del `$` bcrypt
  attraverso doppio SSH. Procedura ora usa `ssh -J` + script via scp con
  parameter binding (vedi memo `feedback_no_shell_concat_hashes.md`).
- **Build hub su VM 533** mancava `nmap`, `snmpwalk`, `fping`, `arping`,
  Kerberos, venv pywinrm. `scripts/hub-install.sh` chiude il gap.
- **Rate limiter login** in-memory si pulisce al restart del servizio.

### Security

- Token plaintext mai persistiti né loggati: solo bcrypt hash + ciphertext
  AES-GCM (chiave da `ENCRYPTION_KEY`).
- Agent: redact di community SNMP, password SSH/WinRM nei subprocess args
  loggati (`SecretStr` pydantic).
- Origin check CGNAT (100.64.0.0/10) **prima** della verifica token
  sull'agent.
- Sudo NOPASSWD limitato esclusivamente a `/usr/bin/nmap` per l'agent user.

### Deploy notes

- Hub: dopo `git pull`, eseguire `bash scripts/hub-install.sh` su host nuovi
  o migrati per garantire le dipendenze di sistema.
- Agent: il flusso d'installazione completo è ora un singolo `curl|bash`
  generato dalla UI hub (pagina `/agents` → "Nuovo agente" → step 3).
- Migrazione dati: tenant esistenti con `agent_hostname` configurato
  vengono migrati automaticamente in `tenant_agents` al primo restart del
  hub (idempotente, no perdita).

### Note architetturali

- L'**aggiunta di un agente richiede un cliente esistente** (1 agente
  appartiene sempre a un tenant). Il wizard può crearne uno inline.
- Il **routing subnet→agent** è schematizzato (campo `subnet_match`) ma
  non ancora valutato: oggi il primo agente del tenant gestisce tutte le
  scansioni. Phase 7 introdurrà il dispatch per CIDR.

---

## Storico versioni (commit log)

| Tag/Versione | Commit | Note |
|---|---|---|
| `agent-v0.2.4` | `7501732` | installer gestisce la VPN precedente |
| (hub) | `43d5380` | aggiunto `scripts/hub-install.sh` |
| (hub v0.2.421) | `a9cb244` | skip isNmapAvailable locale per remote |
| `agent-v0.2.3` | `9ec4130` | UDP scan attivo + sudo fallback |
| (hub v0.2.420) | `103a952` | RemoteExecutor + scan flow wiring |
| `agent-v0.2.2` | `4e28670` | UDP scan implementato |
| (hub v0.2.419) | `543970c` | overview /agents + test endpoint |
| `agent-v0.2.1` | `01f7bb3` | fix asyncssh kwarg |
| `agent-v0.2.0` | `638b13b` | Phase 3 endpoints + multi-token |
| (hub v0.2.418) | `a660d6c` | Phase 2 agent skeleton |
| (hub v0.2.417) | `4c07873` | Phase 1 schema + Executor abstraction |

---

# 📘 Handoff — onboarding per la prossima istanza Claude

Sezione operativa per chi raccoglie lo sviluppo da qui in poi. Non sostituisce
[CLAUDE.md](CLAUDE.md) (regole stack/anti-regressione invarianti), ma copre
contesto di sessione, decisioni del branch `feature/remote-agents` e gotchas.

## 1. Contesto progetto in due paragrafi

**DA-INVENT** (alias DA-IPAM) è un IPAM multi-tenant Next.js 16 + better-sqlite3
con architettura **hub + spoke**: un DB SQLite per tenant (`data/tenants/<code>.db`)
e un hub condiviso (`data/hub.db`). Da Phase 1 il sistema supporta anche
**agenti Python remoti** installati presso i clienti, raggiunti via VPN precedente,
che eseguono le primitive di rete (ping/nmap/SNMP/SSH/WinRM) dentro la rete
del cliente. L'hub orchestrazione resta uguale; l'`Executor` decide a runtime
se eseguire localmente o tramite agent.

Stato produzione (2026-05-12): hub su **VM 533** (Proxmox PX-04, IP interno
`192.168.4.8`, accessibile da chi sta sulla 192.168.4.0/24 o via jump host
`root@192.168.40.4`). Un agent live su `bridge-domarc-ovh` (IP nella VPN precedente
`100.89.234.89`) servente il tenant `70791a` (DOMARC-OVH).

## 2. Architettura agenti remoti — modello mentale

```
┌────────────────┐                         ┌─────────────────────┐
│   DA-INVENT    │   HTTPS via VPN precedente   │  da-invent-agent    │
│  hub (Next.js) │ ──────────────────────▶ │  (Python/FastAPI)   │
│   VM 533       │   Bearer token          │   N istanze per     │
│                │                         │   tenant possibili  │
└───────┬────────┘                         └──────────┬──────────┘
        │                                             │
        ▼                                             ▼
    hub.db                                      rete del cliente
  (orchestrazione)                            (scan, SNMP, SSH...)
```

- **1 tenant** può avere **N agenti** (es. sedi diverse). Tabella
  `tenant_agents` 1:N su `tenants`.
- Selezione agent: oggi `getExecutor()` usa il **primo** agent. Routing
  per-subnet via campo `subnet_match` è schematizzato ma **non** dispatched.
- Token: ogni agent ha 1 token plaintext, salvato hub-side come hash bcrypt
  (verifica) + ciphertext AES-GCM (per re-trasmetterlo all'agent al test).
  Il plaintext non è mai persistito. L'agent ha la sua copia (hash bcrypt
  in `/etc/da-invent-agent/config.yml`).

## 3. File map — dove vivono le cose

### Hub Next.js

```
src/lib/executor/             ← astrazione (introdotta in questo branch)
  ├── types.ts                ← interfacce I/O (PingResult, NmapResult, …)
  ├── index.ts                ← Executor interface + getExecutor(tenantCode)
  ├── local.ts                ← LocalExecutor (wrap src/lib/scanner/*)
  └── remote.ts               ← RemoteExecutor (HTTP → agent via VPN precedente)

src/lib/db-hub-schema.ts      ← include `tenants` (con agent_* deprecati)
                                e `tenant_agents` (autorità)
src/lib/db-hub.ts             ← include CRUD su tenant_agents + back-compat
                                tenant.agent_* helpers
src/lib/scanner/discovery.ts  ← runDiscovery() shadowa pingSweep/nmap*
                                con executor del tenant (function-local consts)

src/app/api/tenant-agents/                ← API canoniche (multi-agent)
  ├── route.ts                            ← GET list + POST create
  ├── [id]/route.ts                       ← GET/PUT/DELETE
  ├── [id]/token/route.ts                 ← POST genera nuovo
  ├── [id]/token/import/route.ts          ← POST importa esistente
  └── [id]/test/route.ts                  ← POST test connessione

src/app/api/tenants/[id]/agent/           ← API back-compat (puntano al primo agent)
src/app/api/agents/route.ts               ← lista cross-tenant per UI overview
src/app/agent-install.sh/route.ts         ← serve agent/scripts/install.sh
                                            con Content-Type shellscript
                                            (esente da auth, vedi auth.config.ts)

src/app/(dashboard)/agents/page.tsx       ← UI overview + Wizard 3-step
src/app/(dashboard)/tenants/[id]/agent/page.tsx ← UI per-tenant (back-compat)
src/components/shared/sidebar.tsx         ← link "Agenti remoti" (solo superadmin)

scripts/hub-install.sh                    ← bootstrap deps di sistema hub
```

### Agent Python

```
agent/
├── pyproject.toml              ← Python 3.11+, FastAPI, asyncssh, pywinrm[kerberos]
├── da_invent_agent/
│   ├── __version__.py          ← single source of truth versione agent
│   ├── main.py                 ← FastAPI app + lifespan + error handlers
│   ├── config.py               ← pydantic-settings, sorgenti env + YAML
│   ├── auth.py                 ← bearer token + origin CGNAT + require_scope()
│   ├── scopes.py               ← Scope enum (exec:network|device, admin:update)
│   ├── errors.py               ← AgentException + error envelope uniforme
│   ├── system_probe.py         ← _which() + probe della VPN precedente, cache 60s
│   ├── models.py               ← pydantic models speculari a executor/types.ts
│   └── exec/
│       ├── ping.py             ← subprocess ping (cross-platform)
│       ├── nmap.py             ← TCP -sT + UDP -sU via sudo, parser XML
│       ├── dns.py              ← socket.getaddrinfo + getnameinfo
│       ├── snmp.py             ← subprocess snmpwalk -Oqn + parsers (walk, routes)
│       ├── arp.py              ← parser MAC 3 formati (colon, hex-string, RouterOS CHR)
│       ├── ssh.py              ← asyncssh wrapper, trunc stdout/stderr
│       ├── winrm.py            ← subprocess winrm_bridge.py, classify_error
│       └── winrm_bridge.py     ← copia di src/lib/devices/winrm-bridge.py (hardenato)
├── scripts/
│   ├── install.sh              ← installer one-liner (apt, VPN precedente, venv, systemd)
│   ├── da-invent-agent.service ← systemd unit (no NoNewPrivileges per sudo+caps)
│   ├── dump_openapi.py         ← rigenera openapi.json
│   └── check_openapi_fresh.sh  ← pre-commit drift check
├── tests/                      ← 56 test pytest (parser ARP/routes + auth + endpoints)
└── openapi.json                ← snapshot OpenAPI 3.1 schema (commitato)
```

## 4. Comandi essenziali

```bash
# Dev hub locale
npm run dev:server                # custom server con scheduler cron
npm run lint && npx tsc --noEmit && npm run build  # verifica completa
npm run version:release           # bump patch + commit "release: vX.Y.Z"
git push origin <branch>          # produzione fa git pull

# Dev agent locale
cd agent
.venv/bin/pytest                  # 56/56 attesi (Python 3.11+, testato 3.14)
.venv/bin/python scripts/dump_openapi.py
./scripts/check_openapi_fresh.sh

# Pre-commit hook locale (installato manualmente, vedi sotto)
ls .git/hooks/pre-commit          # check_openapi_fresh.sh chiamato se tocchi agent/

# Deploy hub su VM 533 (jump via Proxmox)
ssh root@192.168.40.4 'cd /tmp/da-invent-deploy && git fetch && git reset --hard origin/feature/remote-agents && \
  rsync -az --delete --exclude=/data/ --exclude=/.env.local --exclude=/.next/ --exclude=/node_modules/ \
    /tmp/da-invent-deploy/ root@192.168.4.8:/opt/da-invent/'
ssh -J root@192.168.40.4 root@192.168.4.8 'cd /opt/da-invent && npm run build && systemctl restart da-invent'

# Deploy agent su un host nuovo (cliente)
# 1. genera token dalla UI hub → wizard /agents
# 2. copia il one-liner dal step 3 del wizard, esegui come root sull'host
```

## 5. Accesso operativo

| Risorsa | Come |
|---|---|
| Web app hub | `https://192.168.4.8` (login: admin / **DaInvent2026** — cambia al primo uso) |
| SSH hub VM 533 | `ssh -J root@192.168.40.4 root@192.168.4.8` (chiave già autorizzata su entrambi) |
| Proxmox host | `ssh root@192.168.40.4` (chiave già autorizzata) |
| Agent OVH | `ssh root@100.89.234.89` (direct via VPN precedente, chiave autorizzata) |
| Agent OVH (config) | `/etc/da-invent-agent/config.yml`, service `systemctl status da-invent-agent` |
| Visibilità nella VPN precedente | hub `100.124.2.70` (da-invent), agent `100.89.234.89` (bridge-domarc-ovh) |

## 6. Lezioni dure imparate (memorie persistenti)

Tutte in `~/.claude/projects/-Users-riccardo-Progetti-DA-IPAM/memory/`:

- **`feedback_no_shell_concat_hashes.md`**: mai passare hash bcrypt via shell
  concatenation attraverso doppio SSH. I `$` di `$2b$10$...` vengono
  interpolati dalla shell remota → hash troncato a 2 char → admin lockout.
  Usare `ssh -J` + script file via scp con parameter binding.
- **`feedback_verify_system_deps_on_deploy.md`**: il check `/api/health`
  ritorna OK anche se mancano `nmap`/`snmpwalk` di sistema. Sempre eseguire
  `scripts/hub-install.sh` dopo migrazione/clone host.
- **`feedback_bundle_tool_calls.md`**: bundle tool call invece di N parallele
  (ognuna genera prompt di permesso).
- **`feedback_prod_debug_no_confirm.md`**: per debug **non distruttivo** su
  Proxmox/PCT/VM (SSH, sqlite read-only, pct exec, restart servizio, push
  file fixato) procedere senza chiedere. Per **distruttivo** (DROP, modifiche
  env, distruzione container, push su `main`, credenziali in chiaro) chiedere.
- **`project_remote_agents.md`**: decisioni architetturali approvate.

## 7. Gotchas tecniche scoperte in questa sessione

### VPN precedente + agent
- Agent **DEVE** girare con CGNAT origin check (100.64.0.0/10): il middleware
  rifiuta richieste da fuori la rete della VPN precedente.
- **Nome breve del DNS della VPN precedente** e FQDN entrambi accettati. La validazione
  hostname hub-side usa regex permissiva: niente schemi `http://`, niente path.
- Ingresso interattivo nella VPN precedente: stampa URL, lo script aspetta. Con
  la sua chiave (reusable) → fully automated.

### nmap + capabilities (Ubuntu 24.04)
- **nmap 7.94 hard-checka `euid==0`** per `-sU`/`-sS` ANCHE con
  `CAP_NET_RAW` ambient + setcap +eip. La soluzione operativa è
  `sudo -n /usr/bin/nmap` con sudoers fragment NOPASSWD limitato. Vedi
  `agent/da_invent_agent/exec/nmap.py:_nmap_cmd()`.
- `NoNewPrivileges=true` nel systemd unit blocca sudo (non può ottenere
  CAP_SETUID). Lasciato OFF per l'agent. Mitigation: agent gira come utente
  non-root `da-invent-agent`.
- `CapabilityBoundingSet` deve essere **omesso** (non limita): se lo
  restringi a `CAP_NET_RAW` ecc., sudo non può elevare.
- `RestrictAddressFamilies` deve includere `AF_PACKET` (libpcap UDP scan).

### asyncssh
- NON passare `client_keys_load_path` (kwarg inventato — bug pre-v0.2.1).
- Per **disabilitare il pickup automatico** delle chiavi locali, passare
  `client_keys=[]` esplicito. L'autenticazione deve venire solo da `auth.*`
  del payload.

### NextAuth tenant switching
- I tenant nel JWT sono **iniettati al login** in `auth.ts:authorize()`.
  Non si aggiornano per JWT refresh. Se aggiungi un tenant mentre l'utente
  è loggato, **fagli fare logout+login** per vederlo.
- Variabile `NEXTAUTH_URL` su VM 533 può finire a `https://0.0.0.0` —
  comporta redirect post-login strani ma non blocca l'auth. Da fixare via
  `.env.local`.

### Rate limit login
- In-memory `Map` con sliding window 15 min. **Restart del servizio** è
  l'unico modo per ripulirlo. Nessuna UI/CLI di reset.

### Hub deploy (cosa NON ti aspetti)
- VM 533 (migrata da LXC 333) NON aveva di base: `nmap`, `snmpwalk`,
  `fping`, `arping`, Kerberos packages, venv `/root/.da-invent-venv`.
  Eseguire `bash scripts/hub-install.sh` dopo ogni migrazione.
- `/opt/da-invent` su VM **NON è git repo** — deploy via rsync da
  `/tmp/da-invent-deploy` su Proxmox host.

## 8. Phase residue e backlog

| Phase | Cosa | Note |
|---|---|---|
| **6** | Heartbeat + observability persistenti | Tabella `agent_heartbeats` su hub.db, agente fa POST a hub `/api/agents/heartbeat` ogni 60s. Per ora abbiamo solo on-demand test. |
| **7** | Routing **subnet → agent** | Quando un tenant ha N agent con subnet diverse, decidere quale chiamare in base al target IP. Campo `subnet_match` (CSV CIDR) già nello schema. `getExecutor()` accetta optional targetIp param. |
| **7+** | TLS end-to-end | Oggi HTTP plain via VPN precedente (WireGuard cifra). Per compliance: il servizio HTTPS della VPN precedente con cert LetsEncrypt OR self-signed con TOFU pinning hub-side. |
| **8** | Auto-update agent dall'hub | Endpoint agent `/admin/update` (token-protetto, scope `admin:update`) scarica tarball + verifica SHA256 + atomic swap + systemctl restart. Tabella `agent_releases` hub-side. |
| **9** | UI tenant per-tenant agents | Oggi `/tenants/[id]/agent` mostra solo il primo agent (back-compat). Trasformare in `/tenants/[id]/agents` con lista multi-agent. |
| **dep** | Rimuovere campi `tenants.agent_*` | Sono deprecati dalla migrazione. Lasciati per back-compat di route esistenti. Dopo 1-2 release di stabilità si possono droppare. |

## 9. Pull request e merge

- PR aperta: <https://github.com/grandir66/DA-IPAM/pull/2> — `feature/remote-agents` → `main`.
- **Non è ancora mergeata.** Riepilogo PR descrive il breaking change agent
  (drop `DA_INVENT_AGENT_TOKEN_HASH`). Hub NON ha breaking change.
- Quando si merge: verificare che lo script `npm run version:release` non
  rimbalzi su file mai versionati (`.claude/scheduled_tasks.lock` deve restare
  in `.gitignore`).

## 10. Pre-commit hook locale (non versionato)

`.git/hooks/pre-commit` installato manualmente per evitare drift
`openapi.json` quando si toccano endpoint agent. Contenuto:

```sh
#!/bin/sh
if git diff --cached --name-only | grep -qE '^agent/(da_invent_agent/|scripts/dump_openapi\.py)'; then
  agent/scripts/check_openapi_fresh.sh || {
    echo 'OpenAPI drift: rigenera con `python agent/scripts/dump_openapi.py`'
    exit 1
  }
fi
```

Quando si condividerà il branch con altri sviluppatori: creare
`agent/scripts/install-hooks.sh` versionato che fa il symlink (vedi memo
sessione 2026-05-11).

## 11. Pattern di codice da non rompere

In aggiunta a quanto in [CLAUDE.md](CLAUDE.md):

- **`getExecutor(tenantCode)` può throware `ExecutorNotConfiguredError`**
  per tenant remote non configurati. Chi lo chiama dentro un cron job
  deve **catchare** e degradare con grace (es. log + skip iteration),
  vedi pattern in `src/lib/scanner/discovery.ts:_exec`.
- **`safeDecrypt()`** se cerchi di leggere `agent_token_encrypted` (e in
  generale qualunque ciphertext): tornare null/error gracefully se la
  ENCRYPTION_KEY è cambiata.
- **Le route agent token** ritornano il plaintext **solo in response**, mai
  in DB. La response NON deve essere loggata.
- **Pydantic SecretStr** lato agent: usare per password/community/token —
  fa redact su repr() e log automatici.
- **Errori dall'agent**: hanno **error envelope uniforme** `{error: {code,
  message, retriable, details?}}`. `RemoteExecutor` lo traduce in
  `RemoteExecutorError` typed. I call site possono ispezionare `.retriable`.
- **OpenAPI freshness**: ogni modifica a endpoint/model in `agent/da_invent_agent/`
  o `agent/scripts/dump_openapi.py` richiede rigenerazione di `agent/openapi.json`.
  Il pre-commit lo blocca; CI lo bloccherà se aggiunto.

## 12. Variabili d'ambiente critiche

### Hub (.env.local su VM 533)

- `ENCRYPTION_KEY` — **non perdere**: senza, tutti i token encrypted
  diventano inutilizzabili (test connection ritorna `decrypt_failed`).
- `AUTH_SECRET` — NextAuth JWT signing key.
- `DOMARC_USERNAME` / `DOMARC_PASSWORD` — utente di servizio
  (incondizionato, vede tutti i tenant).

### Agent (/etc/da-invent-agent/config.yml su host cliente)

```yaml
tenant_code: "70791a"        # MUST match hub tenants.codice_cliente
hub_url: "https://192.168.4.8"
port: 8443
host: "0.0.0.0"               # bind, l'origin check filtra a CGNAT
dev_mode: false
log_level: "INFO"
tokens:
  - label: "hub-prod"
    token_hash: "$2b$12$..."  # bcrypt — generato in-process, mai shell concat
    scopes:
      - "exec:network"
      - "exec:device"
      - "admin:update"
```

`DA_INVENT_AGENT_*` env vars overridano YAML (per testing). Vedi
`agent/.env.example`.

## 13. Debug rapido — playbook

- **"Le scansioni non trovano porte"** → verificare in ordine:
  1. `tenants.agent_mode` del tenant è `'remote'`?
  2. `tenant_agents` ha una riga per il tenant con token configurato?
  3. Sull'host hub: `which nmap`. Se manca: `bash scripts/hub-install.sh`.
  4. Sull'host agent: `systemctl status da-invent-agent`. Log:
     `journalctl -u da-invent-agent -n 50`.
  5. Test diretto: `curl http://<agent-ip>:8443/whoami -H "Authorization: Bearer <token>"` dalla VM hub.
- **"Login non funziona"** →
  1. `[Auth] Rate limit raggiunto` nei log: `systemctl restart da-invent`.
  2. Hash corrotto: verificare con node `bcrypt.compareSync` (mai shell
     interpolation del `$`).
  3. JWT obsoleto (tenant nuovo non visibile): logout + login.
- **"Test connessione mostra `decrypt_failed`"** → ENCRYPTION_KEY è cambiata.
  Rigenera il token dall'UI (sovrascriverà il nuovo ciphertext).
- **"UDP scan non trova porte"** → controlla `/etc/sudoers.d/da-invent-agent`
  esiste e nmap ha `setcap cap_net_raw,cap_net_admin=eip`.

