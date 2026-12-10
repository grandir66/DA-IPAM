---
percorso: /networks
titolo: Subnet — le reti che DA-IPAM tiene d'occhio
versione: 0.9.1532
aggiornata: 2026-12-08
---

## A cosa serve

Sono le **reti (subnet)** dell'istanza. DA-IPAM scansiona solo le reti che stanno qui: per far vedere una rete nuova
la si aggiunge da questa pagina. La pagina ha due viste: **Mappa**, un blocco per rete con una casella per ogni
indirizzo, ed **Elenco**, la tabella con la selezione e le azioni su più reti. Si arriva da **Network › Subnet** nel
menu.

Menu, tabelle e selezione funzionano come in tutte le pagine: vedi le [parti comuni dell'interfaccia](../INTERFACCIA.md).
Qui sotto c'è quello che Subnet ha di suo.

## La barra in cima

![La barra di Subnet](/manuale/networks/barra.png)

Una riga sola, da sinistra a destra:

1. **Mappa** e **Elenco**: le due viste. Quella scelta resta la stessa alla prossima apertura.
2. I numeri dell'istanza: reti, host, online, offline, sconosciuti.
3. `icona:search` la ricerca. Nella Mappa filtra mentre scrivi per nome, CIDR, VLAN, posizione o **indirizzo IP**
   (anche solo l'inizio: `192.168.4.`); nell'Elenco cerca per nome, CIDR e posizione al tasto Invio. `icona:x` la
   cancella.
4. Solo nella Mappa: **Ordina** (nome, VLAN, CIDR, più host, più offline, ultima scansione) e **Solo con offline**,
   che lascia le reti con almeno un host che non risponde.
5. **Da confermare** col numero, in giallo: apre le [reti viste, da confermare](#proposte). C'è solo se ce ne sono.
6. `tasto:plus` **Aggiungi Rete**: apre la finestra [Nuova Rete](#nuova-rete).

Nella stessa riga, `tasto:download` **Esporta** scarica l'elenco delle reti in PDF o CSV. Solo amministratori
([Esporta](../INTERFACCIA.md#esporta)).

## La vista Mappa {#mappa}

![I blocchi delle reti nella Mappa](/manuale/networks/mappa.png)

Ogni rete è un blocco; a schermo largo stanno due per riga. Sopra i blocchi c'è la legenda delle caselle.

1. In testa: il **nome** (un clic apre la [pagina della subnet](pagine/networks-id.md)), la VLAN, il CIDR, il gateway
   col suo stato, quanti host sono online, offline e sconosciuti, il totale e da quanto è passata l'ultima scansione.
2. Sotto, la griglia: **una casella = un indirizzo**, 64 caselle per riga. Una rete /24 ha quattro righe; una rete più
   piccola ha solo le caselle che esistono.
   Passando sopra una casella si legge l'indirizzo, il nome e lo stato. Un clic su una casella occupata apre la
   scheda dell'host; una casella libera non fa niente.
3. `tasto:scan` **Scansiona** cerca subito gli host di quella rete.
4. Il pulsante **⋯** ha **Apri e modifica**, **Assegna credenziali**, **Esporta CSV host** ed **Elimina la rete**.

![Il menu ⋯ di una rete](/manuale/networks/menu-rete.png)

**Scansiona** e **⋯** sono azioni da **amministratore**: chi è in sola lettura non le vede.

**Reti più grandi di /24.** Il blocco prende tutta la riga e mostra una griglia per ogni zona /24 che ha almeno un
host, col suo indirizzo e i suoi conteggi; un clic sull'indirizzo della zona apre la pagina della subnet con i soli
host di quella zona. Le zone senza host non si disegnano: in fondo al blocco c'è scritto quante
sono, e **Mostra le zone vuote** le elenca come intervalli di indirizzi. Oltre 32 zone con host le altre si vedono
nella pagina della subnet.

## La vista Elenco {#elenco}

![La tabella delle reti](/manuale/networks/tabella.png)

1. La casella nell'intestazione seleziona tutte le reti; quella su ogni riga, la riga sola (vedi
   [Più reti insieme](#selezione)).
2. **Occupazione**: una barra lunga quanto la rete rispetto alla più grande dell'elenco, divisa in online, offline e
   sconosciuti.
3. **Host**: quanti indirizzi conosce DA-IPAM in quella rete. **Online** e **Offline**: quanti rispondono e quanti no,
   all'ultimo giro.
4. **Ultima Scansione**: data e ora dell'ultimo giro su quella rete, oppure «Mai».
5. `icona:trash` elimina la rete **con tutti i suoi host**, dopo una conferma.

Ogni intestazione con `icona:arrow-up-down` ordina con un clic. Un clic sulla riga apre la pagina della subnet. Se le
reti sono più di 25, le pagine si cambiano dalla barra in cima.

Il cestino si vede anche in sola lettura, ma eliminare una rete spetta a un **amministratore**.

## Più reti insieme {#selezione}

![La barra della selezione](/manuale/networks/selezione.png)

Nella vista **Elenco** spunta le caselle a sinistra: sopra la barra in cima compare la barra con quante reti sono scelte e quante non hanno un
router (quelle vengono ignorate).

1. `tasto:key` **Assegna credenziali**: dà le stesse credenziali SSH o SNMP ai router e agli switch di tutte le reti
   scelte; si scelgono nella finestra e si conferma con **Applica**.
2. `tasto:scan` **Scansiona dispositivi**: rilegge subito i router e gli switch delle reti scelte.
3. `tasto:download` **Esporta CSV host**: scarica gli host delle reti scelte. Lo scarica solo un amministratore: per
   gli altri è spento.

`icona:x` toglie la selezione. Assegnare credenziali e scansionare cambiano dati: li esegue un **amministratore**.

## La finestra Nuova Rete {#nuova-rete}

![La finestra Nuova Rete](/manuale/networks/nuova-rete.png)

- **Rete (IP/Subnet)**: l'indirizzo della rete con la maschera, per esempio `10.20.21.0/24`. È obbligatorio insieme al
  nome.
- **Nome**: come la si vuole chiamare (per esempio «LAN Ufficio»).
- **Gateway**: l'indirizzo del router della rete.
- **Descrizione**, **VLAN ID**, **Posizione** (la sede): servono a riconoscerla.
- **Server DNS**: il DNS da usare per tradurre nomi e indirizzi di questa rete. Vuoto vuol dire quello di sistema.
- **Community SNMP (default)**: la community da provare sugli apparati di questa rete quando il profilo non ne indica
  una.
- **Router ARP (default)**: il router da cui leggere la tabella ARP della rete, cioè chi ha quale indirizzo.
  **Aggiungi router** apre **Nuovo router (ARP)** per registrarne uno al volo: nome, indirizzo IP, vendor, protocollo e
  credenziali.
- **Credenziali subnet**: le credenziali da provare sugli host di questa rete, in ordine di priorità. **Importa**, **Da
  archivio** e `tasto:plus` **Nuova** ne aggiungono; `icona:arrow-up` `icona:arrow-down` cambiano l'ordine,
  `icona:trash` toglie la credenziale dalla rete (non dall'archivio). Quelle che si agganciano da sole sono già
  proposte.

**Crea Rete** la salva. Al primo giro della scansione la rete si riempie.

## Le reti viste, da confermare {#proposte}

Sono le reti che DA-IPAM ha sentito passare (dalla sonda trunk o dai collector) ma che non sono ancora fra le subnet.
Il pulsante giallo **Da confermare** in cima alla pagina ne dice il numero e apre la lista: per ogni rete l'indirizzo,
la VLAN, il gateway e quanti indirizzi sono stati visti; **Porta … in DA-IPAM** la aggiunge con i suoi host. Le reti con
un indirizzo solo stanno in fondo, chiuse: di solito sono schede configurate male, non reti vere. **Chiudi ▴** o un
altro clic sul pulsante richiude.

![Le reti viste, da confermare](/manuale/networks/proposte.png)

## Come si fa

- **Aggiungere una rete**: `tasto:plus` **Aggiungi Rete**, scrivi indirizzo e nome, scegli il router ARP, **Crea
  Rete**.
- **Portare dentro le reti che DA-IPAM ha già sentito**: **Da confermare** in cima alla pagina, poi **Porta … in
  DA-IPAM** per quelle vere.
- **Dare la community SNMP a tutti gli switch di più reti**: nella vista **Elenco** spunta le reti, `tasto:key` **Assegna credenziali**,
  scegli la credenziale SNMP, **Applica**.
- **Vedere quale rete ha più host spenti**: nella Mappa **Ordina** › **Più offline**; nell'Elenco ordina per **Offline**.
- **Trovare un indirizzo libero in una rete**: nella Mappa cerca le caselle vuote e passa sopra per leggere l'indirizzo.
- **Sapere in che rete sta un indirizzo**: scrivilo nella ricerca della Mappa.
- **Togliere una rete dismessa**: **⋯** › **Elimina la rete** sul suo blocco, oppure `icona:trash` sulla sua riga
  nell'Elenco, e conferma: spariscono anche i suoi host.

## Cosa vogliono dire i segni

- Caselle della Mappa e tratti della barra: **pieno scuro** = online, **a righe** = offline, **grigio pieno** =
  sconosciuto (l'host è noto ma non ha mai risposto), **giallo col bordo scuro** = gateway, **vuoto** = indirizzo
  libero. La legenda sta sopra i blocchi e sotto la tabella.
- Numero **verde** in «Online», **rosso** in «Offline». Le colonne hanno anche il nome, non serve il colore.
- **▲ indirizzi pubblici** fra le reti proposte: la rete non è privata, controlla che sia davvero da scansionare.

## Da dove arrivano i dati

Le reti le aggiunge una persona o si confermano dalle proposte. I conteggi vengono dalle scansioni; gli orari dei giri
stanno in [Schedulazioni](pagine/settings-schedulazioni.md).

## Se la pagina è vuota

«Nessuna rete configurata»: premi **Aggiungi Rete** per la prima. «Nessuna rete trovata» nella Mappa: cancella la
ricerca o togli **Solo con offline**.
