---
percorso: /
titolo: Dashboard — lo stato dell'istanza a riquadri
versione: 0.9.1451
aggiornata: 2026-12-02
---

## A cosa serve

È la prima pagina che si apre dopo l'accesso. Dice in una schermata **come sta la rete dell'istanza**: quanti host
rispondono, quante cose ci sono da sistemare e in quali reti, chi è sparito, chi ha sbagliato la password, quali moduli
funzionano. Non si modifica niente da qui: ogni riquadro ha in alto a destra il collegamento alla pagina che ne sa di
più (**Reti →**, **Apparati →**, **Alert →**…). Si arriva da `icona:dashboard` **Dashboard** in cima al menu.

Dal 02/12/2026 c'è **una dashboard sola**: è la pagina a riquadri che prima stava in «Vista cliente». La compone solo
l'amministratore, una per cliente; tutti gli altri la vedono uguale. L'utente col ruolo **Cliente** vede la stessa
pagina nella sua parte del programma ([La tua rete](pagine/cliente.md)), con i collegamenti alle sue pagine.

Il menu funziona come in tutte le pagine: vedi le [parti comuni dell'interfaccia](../INTERFACCIA.md).

## In testa

- I **riquadri piccoli**, uno per ogni servizio attivo (Reti, Apparati, Da sistemare, Dominio e accessi, Log di
  sicurezza, DATIA MONITORING), col numero principale e una riga. Un clic apre la pagina di gestione del servizio.
- Un **amministratore** vede in alto a destra `tasto:wand` **Configurazione guidata** e `tasto:eraser` **Pulizia
  host**, che portano alle loro carte in [Impostazioni › Sistema](pagine/settings.md), `tasto:pencil` **Componi**
  (vedi in fondo) e **Senza accesso**, che apre la gestione della
  [dashboard senza accesso](pagine/vetrina-chiave.md).

## I riquadri

- **Numeri della rete**: Health (la percentuale di host che rispondono, gli assenti da più di una settimana non la
  abbassano), Subnet, Host, Offline, Assenti, Archiviati, Monitorati. Un clic sul numero apre la pagina che lo spiega.
- **Sicurezza**: Critiche e Alte da sistemare (un software o un rilievo per host, **lo stesso conto di
  [Findings](pagine/vulnerabilities.md)**: le CVE che stanno solo su kernel Linux installati ma non avviati non
  contano), Accessi falliti 24h, Account bloccati 30g, Alert da gestire, Health AD. Grigio = il modulo che porta quel
  dato non è configurato.
- **Stato host nel tempo**: Online, Offline (a righe) e **Non controllati 24 h** (host che nessun controllo ha raggiunto nelle ultime 24 ore: non sono gli «sconosciuti» degli indicatori) nelle ultime **24h**, **7d** o **30d**.
- **Accessi falliti** nelle ultime 24 ore piene (l'ora in corso resta fuori): per ora, **per utente** e **da dove**. **Account bloccati 30g** conta gli eventi 4740 sull'indexer di Wazuh; senza indexer resta una stima, e il riquadro lo scrive.
- **Subnet**: online e offline per ogni rete; **Vedi tutte →** apre [Subnet](pagine/networks.md).
- **Cose da sistemare per rete**: una barra per rete divisa per gravità, con la legenda a tacche.
- **Transizioni recenti**, **Apparati nuovi in rete**, **Apparati importanti spenti**, **Disponibilità** degli ultimi
  30 giorni, **Sistemi operativi**, **Certificati**, **Rischio del dominio**.
- **Moduli** (solo amministratori): lo stato dei moduli e delle integrazioni.

Un riquadro che oggi non ha dati non compare.

## I riquadri dei moduli

Uno per ogni modulo acceso, con pochi numeri e **Apri →** verso la pagina del modulo. Se il modulo è spento il
riquadro non c'è, anche se era nella disposizione: riaccendendo il modulo torna dov'era.

| Riquadro | Numeri | Apri → |
|---|---|---|
| **ESET** | macchine, incidenti aperti, vulnerabilità alte («—» senza Vulnerability & Patch Management) | la Panoramica di ESET |
| **ESVA** | messaggi in 14 giorni, fermati, in quarantena | [ESVA](pagine/esva.md) |
| **Aggiornamenti** | computer seguiti, senza accesso, operazioni fallite in 7 giorni | [Aggiornamenti](pagine/patch-management.md) |
| **VA** | ultima scansione, critiche e alte trovate dallo Scanner-Edge | il rapporto del VA |
| **DHCP** | ambiti, indirizzi assegnati, prenotazioni | [DHCP](pagine/dhcp.md) |
| **DatIA Mon** | solo le anomalie: quante sono aperte e quante gravi; `✓ tutto regolare` quando non ce n'è nessuna | il cruscotto di DatIA Mon, la sua pagina dedicata |
| **Honeypot** (solo amministratori) | contatti sulle esche nelle ultime 24 ore, esche toccate, esche accese | le esche, in Sicurezza |

## Cosa richiede attenzione

La colonna a destra: le cose da guardare, dalle più gravi in giù, con il servizio da cui vengono. Scorre dentro il suo
riquadro.

## Comporre la dashboard (solo amministratori) {#componi}

`tasto:pencil` **Componi** mette la pagina in modifica per questo cliente: la disposizione salvata la vedono tutti.
Si trascina un riquadro sopra un altro per cambiargli posto; sopra ogni riquadro `tasto:arrow-left` `tasto:arrow-right`
lo spostano, `icona:move-horizontal` con `tasto:minus` `tasto:plus` ne cambia la larghezza, `icona:move-vertical` con
`tasto:minus` `tasto:plus` l'altezza, `tasto:eye-off` lo nasconde. Sotto, la **Libreria** divisa in **Rete**,
**Sicurezza** e **Moduli**: ogni riquadro dice se è già nella pagina («✓ nella pagina») o si rimette con **Aggiungi**;
quelli di un modulo spento stanno in grigio con «Modulo spento · Accendilo in Moduli».
**Salva la disposizione** la scrive, **Torna a quella predefinita** riparte da quella di serie, **Annulla** esce.

In cima, **Sto componendo:** sceglie quale si sistema: **Dashboard di tutti** (questa) o **Dashboard senza accesso**,
la pagina con i soli numeri che si apre con un indirizzo senza nome e password. Nasce spenta: come si accende e si dà a
qualcuno è nella sua guida, [Dashboard senza accesso](pagine/vetrina-chiave.md).

## Come si fa

- **Il colpo d'occhio del mattino**: se **Health** è alto e le carte della sicurezza non hanno la ✕, la rete sta bene;
  poi le prime voci di **Cosa richiede attenzione**.
- **Capire un numero rosso o giallo**: cliccalo, si apre la pagina con l'elenco che lo spiega.
- **Capire se un calo è recente**: **Stato host nel tempo**, passa a **7d** o **30d**.

## Cosa vogliono dire i segni

- **✕** rosso: guasto o critico. **▲** giallo: da guardare. Grigio: il modulo non è configurato.
- Le tacche della legenda (Critica, Alta, Media, Bassa) hanno altezze diverse: si distinguono anche senza il colore.

## Da dove arrivano i dati

Host e stati dalle scansioni delle reti; vulnerabilità e rilievi dagli stessi conti di Findings (Scanner-Edge, Wazuh,
ESET, controlli di DA-IPAM); accessi falliti, account bloccati e alert da Wazuh e dai server di dominio; Health AD dal
controllo di Active Directory. La pagina si ricalcola a ogni apertura.

## Se la pagina è vuota

Senza reti configurate i numeri sono a zero e molti riquadri non compaiono: si parte da [Subnet](pagine/networks.md).
I riquadri grigi diventano veri quando si configura il modulo che li alimenta.
