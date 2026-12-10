---
percorso: /traffico
titolo: Traffico — chi parla con chi sulla rete, e cosa esce dall'abitudine
versione: 0.9.1532
aggiornata: 2026-12-10
---

## A cosa serve

Mostra il **traffico vero** della rete: chi parla con chi, con chi parlano gli host fuori dalla rete, le connessioni
che non funzionano e le **anomalie**, cioè quello che esce dall'abitudine o passa in chiaro. Non manda niente sulla
rete: ascolta. I dati arrivano dai **collector** per due strade, che si possono usare insieme:

- ▣ **Copia del traffico**: lo switch manda al collector una copia di quello che passa (mirror). Vede tutto, anche
  il contenuto (nomi DNS, protocolli in chiaro, accessi).
- ⇄ **Flussi dagli apparati**: un router, un firewall o uno switch racconta al collector il traffico che instrada
  (NetFlow, IPFIX, sFlow). Niente contenuto: chi, verso chi, porta, quanto, da quale interfaccia. Serve dove una
  copia non si può avere.

Si arriva da **Network › Traffico**. Tabelle, ricerca e pagine dell'elenco funzionano come
altrove: vedi le [parti comuni dell'interfaccia](../INTERFACCIA.md). Le immagini del manuale nascondono i servizi.

## In cima: collector, apprendimento e schede

![La riga dei collector, l'apprendimento e le schede](/manuale/traffico/schede.png)

- La riga **Collector** dice quanti collector sono accesi, con quale motore («tutti con Zeek» o «sonda leggera»),
  l'ultimo contatto (il più vecchio, se sono più d'uno) e la copertura peggiore. Sotto, con ▲, i problemi di un
  collector: spento, fermo per il disco pieno, ultimo errore, dati persi in un giorno.
- La fascia **In apprendimento** elenca le reti che hanno meno di 14 giorni di storia e fino a quando: in quel
  periodo DA-IPAM impara chi parla con chi, e collegamenti e porte nuove non vengono segnalati. Il resto sì. Lo
  stesso vale per 14 giorni da quando un collector comincia a ricevere i flussi da un apparato.
- Senza nessun collector compare **Nessun collector registrato**; un amministratore ha **Aggiungi una sonda**.

Le schede (si apre sulla prima); la riga sotto la fila dice a cosa serve quella scelta:

1. **Chi parla con chi**: il traffico sulla rete intera, fra reti, per host, per coppia.
2. **Verso l'esterno**: con chi fuori parlano gli host, per nome, paese e fornitore.
3. **Cosa non va**: chi bussa a vuoto, i servizi che non rispondono, i servizi lenti.
4. **Anomalie**: col segno ▲ e il numero delle nuove da guardare.
5. **Reti viste**: indirizzi interni che parlano fuori dalle subnet censite; il numero dice quante sono ancora senza
   nome.

In **Chi parla con chi**, **Verso l'esterno**, **Anomalie** e nei tre elenchi di **Cosa non va** c'è `tasto:download`
**Esporta**: PDF o CSV di quello che stai guardando, col periodo e i filtri scelti ([Esporta](../INTERFACCIA.md#esporta)).

Un **amministratore** vede in più **Accessi** (solo se accesi: chi accede a cosa, coi nomi utente) e **Collector e
controlli** (le macchine che ascoltano e i controlli accesi, rete per rete).

## Chi parla con chi {#insieme}

Mostra chi parla con chi: fra reti, per host e per coppia di indirizzi.

In cima quattro riquadri: **Host che parlano** (indirizzi interni visti nel periodo), **Coppie** (chi ha aperto un
collegamento verso chi), **Volume** (byte, pacchetti e connessioni), **Verso l'esterno** (la parte del volume da o
verso fuori). Sotto, **Andamento, ultime 24 ore**: il volume ora per ora, in pieno quello fra host interni e a righe
quello da o verso fuori. Una colonna fuori scala è tagliata e porta scritto il suo valore.

**Tipi di traffico**: che cosa è passato, non solo quanto. Una barra divide il volume per tipo (Web, File e
condivisioni, Controllo remoto, Backup e copie, Posta, Voce, video e telecamere, Database, Nomi e rete, Impianti, Gestione e
monitoraggio…); sotto, un tassello per tipo col nome e il volume. **Un clic su un tipo filtra** reti, host e coppie
qui sotto; **+ N tipi** mostra i più piccoli. Il tipo è una stima da protocollo e porta: un servizio su una porta
insolita finisce in **Altro e non riconosciuto**, che resta sempre in vista. Il video delle telecamere viaggia su porte
casuali: si riconosce dalla rete, se in DA-IPAM la subnet ha nel nome «videosorveglianza», «telecamere», «TVCC»,
«CCTV», «NVR» o «camera». Nelle interfacce degli apparati conta solo la porta. Ogni tipo ha colore e trama (piena, a
righe, a punti) e il nome accanto: non si distingue col solo colore.

![I comandi di Chi parla con chi](/manuale/traffico/comandi.png)

1. Periodo: **Ultima ora**, **Oggi**, **7 giorni**, **30 giorni**.
2. Modo di guardare: **Fra reti** (una riga per verso: la rete di chi apre il collegamento e quella di chi risponde),
   **Per host** (quanti ne contatta, da quanti è contattato, cosa offre), **Per coppia** (una riga per collegamento e
   servizio, i più pesanti in alto).
3. **Tutte le reti**: limita a una rete; ci sono anche **Fuori dalla rete**, **A tutti (diffusione)**, **Rete non
   censita** e le **Reti con nome, non censite** di **Reti viste**.
4. **Raccolto da**: tutto, o una fonte sola. Sotto ▣ **Copia del traffico** ci sono **Ogni collector** e i singoli
   collector; sotto ⇄ **Flussi dagli apparati** ci sono **Ogni apparato** e i singoli apparati, col collector che li
   riceve («via …»).
5. **Host, indirizzo o porta** con **Cerca**; **Togli la ricerca** la azzera.

Sotto, `icona:chevrons-left` `icona:chevron-left` `icona:chevron-right` `icona:chevrons-right` sfogliano le pagine.

![L'elenco Fra reti](/manuale/traffico/fra-reti.png)

Colonne di **Fra reti**: **Da**, **Verso**, **Host**, **Coppie**, **Volume**, **Pacchetti**, **Connessioni**,
**Tipi di traffico** (la barra dei tipi di quella riga), **Il più grosso** (il tipo che pesa di più), **Dettaglio**. Colonne di **Per host**: **Ne contatta**, **Lo contattano**, **Volume aperto
da lui**, **Volume verso di lui**, **Esterni** (indirizzi esterni diversi contattati), **Servizi che offre**. Fra le
reti compaiono anche **Fuori dalla rete**, **A tutti (diffusione)** e **Rete non censita**. Colonne di **Per
coppia**: **Chi**, **Verso chi**, **Servizio**, **Tipo**, **Volume**, **Pacchetti**, **Connessioni**, **Raccolto da**
(▣ e il nome del collector per la copia, ⇄ e il nome dell'apparato per i flussi: una coppia vista da più fonti le
mostra tutte), **Ultima volta**.

**Fuori dalla rete, con le destinazioni vere.** Nelle coppie, sotto «fuori dalla rete» c'è quante destinazioni ci
sono dietro e la più grossa (per esempio «12 destinazioni · login.microsoftonline.com ▸»); un clic apre in fondo il
riquadro **Destinazioni**: per quell'host e quel servizio, ogni destinazione con nome, indirizzo, paese, fornitore,
volume e ultima volta. In **Fra reti**, sulle righe con **Fuori dalla rete**, **Destinazioni** apre lo stesso elenco
per tutta la rete. Un amministratore ha **Dai un nome** (o **Cambia nome**): una rete nota (un fornitore, una sede,
un servizio cloud) da lì in poi compare col suo nome in tutte le schede. **✕ Chiudi** toglie il riquadro. Se sotto
«fuori dalla rete» c'è scritto «destinazioni non mandate dal collector», quel collector non le manda ancora (prima
della 0.5.0 arrivavano solo dalla copia del traffico, non dai flussi di router e firewall). Il collector tiene le 50
destinazioni più pesanti per host: il resto è detto in fondo al riquadro.

### Come si usa

1. Scegli il periodo e il modo di guardare: reti, host o coppie.
2. Da una riga fra reti, **Vedi le coppie** apre i singoli indirizzi; **Torna alle reti** risale.
   **Destinazioni** (sulle righe verso fuori) mostra con chi fuori parla quella rete.
3. Su un host, **Andamento** disegna il suo volume nelle ultime 24 ore; **Torna a tutta la rete** chiude.

Con molti dati la pagina avvisa che i numeri sono calcolati sulle coppie più pesanti.

### Da dove arrivano i dati

La copia del traffico che lo switch manda ai collector e i flussi che gli apparati mandano ai collector. DA-IPAM li
legge ogni 5 minuti. Con i flussi, una connessione vista da due apparati (per esempio router e firewall) si conta una
volta sola e porta tutti e due in **Raccolto da**.

### Se è vuota

Serve un collector acceso: si controlla in **Collector e controlli**. Con un periodo più lungo possono comparire
dati più vecchi.

## Verso l'esterno {#esterno}

Dice con chi, fuori dalla rete, parlano gli host: nome, paese e fornitore (la rete che ospita quell'indirizzo).

Riquadri: **Destinazioni**, **Paesi**, **Fornitori**. Periodo: **Oggi**, **7 giorni**, **30 giorni**. Modi di
raggruppare: **Per destinazione**, **Per paese**, **Per fornitore**, **Per host** (con quante destinazioni parla
ogni host interno). Ricerca: **Nome, indirizzo, paese, fornitore**.

Colonne principali: **Destinazione**, **Paese**, **Fornitore**, **Host interni**, **Volume**, **Servizi
principali**, **Ultima volta**. Una destinazione col nome dato a mano lo mostra; **Dai un nome** (o **Cambia nome**)
la rende riconoscibile.

**Archivio dei paesi**: senza archivio le destinazioni si vedono lo stesso, ma senza paese e fornitore. **Scarica
l'archivio** scarica il file intero e la ricerca si fa sull'appliance: nessun indirizzo esce dall'installazione.
Quando ce n'è uno più recente compare **Scarica quello nuovo**.

Chi è in sola lettura vede destinazioni, paesi e fornitori; la colonna **Nome** con **Dai un nome** e il pulsante
**Scarica l'archivio** li ha solo un amministratore.

**Con che indirizzo si esce** e **Pubblicazioni usate davvero**: compaiono solo se un apparato manda i flussi con
le traduzioni degli indirizzi (NAT), oggi lo Stormshield. Il periodo è quello della scheda; **Ultima ora** vale «oggi»,
perché le traduzioni si tengono per giorno.

- **Con che indirizzo si esce**: per ogni **Indirizzo pubblico d'uscita**, quante **Macchine interne** escono da lì,
  il **Volume** e la **Quota**. Un clic sulla riga apre le macchine.
- **Pubblicazioni usate davvero**: chi da internet è arrivato a un server interno. Colonne: **Da fuori si chiama**
  (indirizzo pubblico e porta), **Arriva a** (server interno e porta), **Tipo**, **Connessioni**, **Volume**, **In
  Esposizione**, **Ultima volta**. In **In Esposizione**: ✓ **Dichiarata** se in **Sicurezza › Esposizione** c'è una
  pubblicazione su quella porta (letta dalla copia della configurazione); ▲ **Non trovata nelle regole lette**, su
  fondo giallo, se no: è da guardare. **Apri Esposizione** porta là. Il confronto è per porta e protocollo.

**Liste di DA-GEO**: se l'istanza è collegata a DA-GEO, le destinazioni si confrontano con le sue liste di indirizzi
compromessi e di paesi ad alto rischio. Compaiono la colonna **Segnate** e i conteggi **Destinazioni compromesse** e
**Le taglierebbe il geoblocking**. L'amministratore collega DA-GEO con **Collega DA-GEO** (si conferma il numero
della richiesta dentro DA-GEO, oppure **Codice a mano**); poi **Gestisci** mostra le liste (**Lista**, **Cosa
contiene**, **Voci**, **Generata**, **Scaricata**, **Stato**), **Scarica adesso**, **Ricollega** e **Scollega**. Le
liste si scaricano intere e si aggiornano da sole ogni mattina.

### Come si usa

1. Raggruppa e cerca per nome, indirizzo, paese o fornitore.
2. Con **Dai un nome** una destinazione conosciuta diventa riconoscibile.

### Da dove arrivano i dati

I collector, con l'archivio di paesi e fornitori scaricato sull'appliance. Le traduzioni degli indirizzi arrivano
dai flussi degli apparati che le mandano.

### Se è vuota

Se mancano paesi e fornitori premi **Scarica l'archivio**. Se manca tutto, i collector non mandano ancora questo dato:
vanno aggiornati.

## Cosa non va {#nonva}

Raccoglie le connessioni che non funzionano. Periodo: **Oggi**, **7 giorni**, **30 giorni**. Sono indizi presi dalla
copia del traffico, non misure esatte; le scansioni di DA-IPAM non sono contate.

- **Chi bussa a vuoto**: host che aprono connessioni senza risposta o rifiutate, i peggiori in alto. Colonne:
  **Host**, **Destinazioni diverse**, **Tentativi**, **Senza risposta**, **Rifiutati**, **Ultima volta**.
- **Servizi che non rispondono**: servizi di casa che rifiutano o lasciano senza risposta chi li cerca. Colonne:
  **Server**, **Porta**, **Stato**, **Client**, **Senza risposta**, **Rifiutati**, **Riusciti**, **Ultima volta**.
- **Servizi lenti**: servizi di casa che ci mettono più di 200 ms ad accettare una connessione (almeno 5 aperture).
  Colonne: **Server**, **Porta**, **Aperture**, **Tempo tipico**, **Minimo**, **Ultima volta**.

### Come si usa

1. **Chi bussa a vuoto**: un host in cima cerca qualcosa che non c'è più, o sta esplorando la rete.
2. **Servizi che non rispondono**: guarda se sono spenti o chiusi da una regola.
3. **Servizi lenti**: un servizio sempre lento è da controllare.

### Cosa vogliono dire i segni

- ✕ **Mai risposto**.
- ◐ **A volte**: risponde ogni tanto.

### Da dove arrivano i dati

I collector. Sono indizi, non misure esatte.

### Se è vuota

Se la pagina dice **I collector non mandano ancora questo dato**, il collector va aggiornato.

## Anomalie {#anomalie}

Mette in fila quello che esce dall'abitudine o passa in chiaro, dal più grave e recente.

In cima tre riquadri: **Gravità alta** (nuove, da guardare per prime), **Gravità media**, **Gravità bassa**. Filtri
dell'elenco:

- Stato: **Nuove**, **Viste**, **Normali**, **Tutte**.
- Gravità: **Ogni gravità**, ▲ **alta**, △ **media**, ○ **bassa**.
- **Ogni tipo** o un tipo solo, per esempio **Collegamento nuovo**, **Porta nuova**, **Molti contatti**, **Telnet
  in chiaro**, **FTP in chiaro**, **Posta in chiaro**, **Web in chiaro**, **LDAP in chiaro**, **SNMP vecchio**, **SMB
  1**, **TLS vecchio**, **NTLM 1**, **IP doppio**, **MAC cambiato**, **Paese nuovo**, **Indirizzo compromesso**,
  **Password SSH provate**, **Iniezione SQL**, **VLAN sbagliata**.

![I filtri delle anomalie](/manuale/traffico/anomalie.png)

Colonne: **Gravità**, **Cosa è successo** (una frase e il tipo), **Chi**, **Verso chi**, **Porta**, **Prima volta**,
**Ultima volta**, **Volte**, **Stato** (solo con **Tutte**) e **Azioni**.

### Come si usa

1. Guarda prima le **Nuove** di gravità alta.
2. **Vista**: l'hai controllata, resta in elenco fra le viste.
3. Se quel traffico è voluto, **È normale**: insegna l'abitudine e quella coppia non verrà più segnalata.

Le due azioni le usa solo un amministratore: chi è in sola lettura vede i pulsanti grigi («Serve un amministratore»).

### Da dove arrivano i dati

I collector, letti ogni 5 minuti. Nei primi 14 giorni di una rete si impara: collegamenti e porte nuove non vengono
segnalati, il resto sì.

### Se è vuota

**Nessuna anomalia nuova** o **Niente con questi filtri**: prova **Tutte**. Senza collector non arriva niente.

## Reti viste {#reti}

Trova gli indirizzi interni che parlano ma non stanno in nessuna subnet censita. Periodo: **7 giorni** o **30
giorni**. Colonne: la rete, **Host visti**, **Parla con**, **Prima volta**, **Ultima volta** e le azioni.

Un amministratore ha **Dai un nome** (o **Cambia nome**), che apre una finestra con la rete (si può allargare o restringere, da una sede intera
a un indirizzo solo), il nome e una **Nota (facoltativa)**. Il nome non crea una subnet: niente scansioni, niente host
creati. **Togli il nome** la riporta a «Rete non censita».

### Come si usa

1. **Dai un nome** alle reti che riconosci.
2. Con un nome, **Vedi le coppie** apre **Chi parla con chi** filtrato su quella rete.

### Da dove arrivano i dati

I collector, nel periodo scelto.

### Se è vuota

**Nessuna rete fuori dal censimento**: tutti gli indirizzi interni visti stanno in una subnet censita. È il caso
giusto.

## Come si fa

- **Vedere quanto traffico va da una rete all'altra**: **Chi parla con chi**, periodo **7 giorni**, **Fra reti**; da una
  riga **Vedi le coppie** apre i singoli indirizzi.
- **Trovare chi consuma la banda verso Internet**: **Chi parla con chi** › **Per host**, oppure **Verso l'esterno** ›
  **Per host**.
- **Sapere dove si collega un PC**: scrivi il suo indirizzo in **Host, indirizzo o porta**, **Cerca**, poi **Verso
  l'esterno** per i paesi e i fornitori.
- **Guardare le anomalie del mattino**: **Anomalie**, **Nuove**, ▲ **alta**; un amministratore segna **Vista** quelle
  controllate ed **È normale** il traffico voluto.
- **Trovare un servizio spento**: **Cosa non va** › **Servizi che non rispondono**: ✕ **Mai risposto** vuol dire spento
  o chiuso da una regola.
- **Far mandare i flussi da un MikroTik**: **Collector e controlli** › **Collega un apparato**, scegli apparato e
  collector, **Copia** i comandi sul router e sul collector.
- **Capire dove va il traffico «fuori dalla rete»**: **Chi parla con chi** › **Per coppia**, clic su «N destinazioni»
  sotto «fuori dalla rete»; una rete nota si segna con **Dai un nome**.
- **Vedere solo quello che racconta il firewall**: **Chi parla con chi**, **Raccolto da** › il nome del firewall.
- **Sapere chi da internet arriva ai server**: **Verso l'esterno** › **Pubblicazioni usate davvero**; ▲ **Non trovata
  nelle regole lette** è da guardare.
- **Dare un nome a una rete che non è in DA-IPAM**: **Reti viste**, **Dai un nome** (amministratore); da lì in poi
  compare col suo nome in tutte le schede.

## Accessi {#accessi}

Mostra chi si è presentato con quale **nome utente**, da dove e verso quale server. Solo amministratori. Sono dati
personali: la funzione è **spenta di serie**, visibile solo agli amministratori, e i dati si tengono 90 giorni.

Periodo: **7 giorni**, **30 giorni**, **90 giorni**. Ricerca: **Utente, dominio, indirizzo**. Colonne: **Utente**,
**Dominio**, da dove, **Verso**, **Protocollo**, **Riusciti**, **Falliti**, **Prima volta**, **Ultima volta**.

### Come si usa

1. Cerca un utente, un dominio o un indirizzo.
2. Guarda **Falliti**: molti tentativi falliti sono da chiarire.

### Da dove arrivano i dati

I collector leggono il nome utente di Kerberos, SMB e LDAP, mai le password.

### Se è vuota

**Accessi spenti**: si accendono in **Collector e controlli**, e il collector va configurato per gli accessi.

## Collector e controlli {#collector}

Gestisce le macchine che ascoltano il traffico e i controlli sul contenuto, rete per rete. Solo amministratori.

**Sonde** (i collector): l'elenco, con **Nome**, **Sede**, **Indirizzo**, **Ultimo contatto**, **Copertura** (quanta
parte del traffico è riuscito a leggere), **Motore**, **Flussi dagli apparati** (✓ **Accesi** col protocollo e quanti
apparati mandano, oppure ● **Spenti**), **Ultimo errore**, **Acceso** e **Azioni** (**Togli**).

**Aggiungi una sonda** apre il modulo. Scegli dove si installa: su un **nodo Proxmox** (il comando crea la VM e mette
la copia del traffico) o su una **Debian già pronta** (chiede solo la scheda in copia). Scrivi nome, indirizzo con
maschera e gateway; sono facoltativi le VLAN da non copiare e gli apparati che manderanno i flussi. **Genera il
comando** mostra un comando solo: **Copia il comando** e incollalo da root sul nodo o sulla Debian. Il codice dentro
il comando vale un'ora e si usa una volta; **Annulla il codice** lo spegne subito. Il comando si vede solo quando si
genera: se ricarichi la pagina senza averlo copiato, annulla il codice e generane uno nuovo.

Sotto il comando c'è l'avanzamento in cinque passi, riletto ogni 5 secondi: ✓ **fatto**, ▲ **in corso**, ✕ **fermo
qui** con l'errore scritto, – **da fare**. Nell'elenco la sonda compare subito come **in installazione**; quando si
è registrata da sola diventa una riga normale e la prima lettura parte entro 5 minuti. Niente gettoni o impronte da
copiare a mano.

**Registra a mano**, in fondo, resta per una sonda già installata: nome, indirizzo, gettone e impronta del
certificato, che stampa la sua installazione; **Prova e registra** verifica il collegamento e lo salva.

![Gli apparati che mandano i flussi](/manuale/traffico/apparati.png)

**Apparati che mandano i flussi**: router, firewall e switch che raccontano il traffico a un collector. Colonne:

- **Stato**: ✓ **Manda**; ▲ **Tace** (nessun flusso da più di 15 minuti da un apparato che prima mandava); ✕ **Non in
  inventario** (l'indirizzo non risale a nessun apparato di DA-IPAM: né quello di registrazione né quelli delle sue
  interfacce lette).
- **Apparato** (nome, marca e tipo; «sconosciuto» se non è in inventario), **Indirizzo** da cui manda, **Collector**
  che riceve, **Protocollo** (IPFIX, NetFlow v5/v9, sFlow), **Campionamento** (**No**, oppure «1 su N»: allora i byte
  sono una **stima**), **Ultimo flusso**, **7 giorni** (volume), **Avvisi dal** (la data in cui finisce
  l'apprendimento di quella fonte, poi **Attivi**).
- **Azioni**: **Comandi ▸** per un MikroTik in inventario; **Aggiungi agli apparati** per uno non in inventario.

**Un clic sulla riga** apre **Interfacce di …**: da quale interfaccia entra e da quale esce il traffico (**Entra da**,
**Esce da**, **Byte**, **Quota**, **Tipi di traffico**, **Pacchetti**, **Flussi**), con periodo **Oggi**, **7
giorni**, **30 giorni**. Il nome dell'interfaccia viene dalle porte già lette dell'apparato; dove manca resta il
numero. Il traffico che l'apparato commuta in hardware non compare.

![Il pannello dei comandi per un MikroTik](/manuale/traffico/comandi-flussi.png)

**Collega un apparato** (o **Comandi ▸** su una riga) apre **Far mandare i flussi a un collector**: si sceglie
**Apparato** (i MikroTik in inventario) e **Collector**. A sinistra lo stato letto dall'ultima copia della
configurazione: **Traffic Flow oggi** (● **Spento**, ▲ **Acceso verso altri**, ✓ **Manda già a questo collector**, ▲
**Manda, ma a blocchi**, ▲ **Destinazione disattivata**), **Manda già a**, **Durata massima di un flusso**, **Letto
dalla copia del**. A destra i comandi pronti, ognuno con **Copia**: **1. Sul router** e **2. Sul collector** (le righe
da aggiungere al file del collector, poi si rilancia l'installazione). **Comandi per togliere** fa il contrario.
**DA-IPAM non scrive niente sull'apparato**: i comandi li dai tu. Per gli altri apparati (Stormshield, switch con
sFlow) la destinazione si imposta dalla loro interfaccia, verso la porta UDP **2055** (IPFIX, NetFlow) o **6343**
(sFlow) del collector. **Chiudi i comandi** chiude il pannello.

Se il collector sta sulla stessa appliance di DA-IPAM, gli apparati che gli mandano i flussi vanno ammessi anche in
**Protezione › Chi può collegarsi**, gruppo **Ricezione dati**: là un riquadro **Da fare** li propone
con **Ammetti in Ricezione dati**.

**Controlli sul contenuto**: i controlli che guardano dentro il traffico (protocolli in chiaro, versioni vecchie e
simili), accesi di serie. Si spengono per una rete dove quel traffico è voluto. Del contenuto si salva il fatto, mai
il valore. Qui si accendono anche gli **Accessi con nome utente**.

### Come si usa

1. **Aggiungi una sonda**, copia il comando e incollalo sul nodo: la sonda si installa e si registra da sola.
2. Guarda **Ultimo contatto**, **Copertura** e **Ultimo errore**: dicono se sta ascoltando bene.
3. Per un router o un firewall: **Collega un apparato**, copia i comandi, poi guarda che in **Apparati che mandano i
   flussi** compaia ✓ **Manda** (entro 10-15 minuti). ✕ **Non in inventario**: aggiungilo agli apparati.
4. Spegni un controllo solo per le reti dove quel traffico è voluto.

### Da dove arrivano i dati

DA-IPAM legge i collector ogni 5 minuti.

### Se è vuota

**Nessuna sonda**: **Aggiungi una sonda** dà il comando da incollare su un nodo Proxmox o su una Debian che riceve la
copia del traffico dallo switch.
