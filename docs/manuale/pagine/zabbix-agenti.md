---
percorso: /zabbix/agenti
titolo: Agenti di DatIA Mon
versione: 0.9.1532
aggiornata: 2026-12-08
---

## A cosa serve

L'elenco degli apparati a cui **serve l'agente di Zabbix** (Windows e Linux), con lo stato dell'agente, e il comando per
installarlo. È la stessa tabella di [Apparati](pagine/zabbix-apparati.md) vista dal lato dell'agente: filtri, colonne,
tasto destro e scheda di lato funzionano allo stesso modo. Solo per amministratori.

## Le voci della pagina

- I pulsanti con i conteggi: **Tutti**, **Da installare** (l'apparato non è ancora in Zabbix), **Non manda dati**
  (è in Zabbix ma l'agente tace), **Attivo**, **Non so**.
- Le colonne di serie: **Agente**, **Apparato**, **IP**, **Sistema**, **Nome in Zabbix** (quello che l'agente deve
  dichiarare), **Stato**, **Rete · VLAN**, **Proxy**.
- **Prepara l'agente…** sui selezionati: un comando per macchina, oppure uno solo per tutte che usa il nome della
  macchina (per GPO o Intune). L'agente lo installa una persona col comando, oppure DA-IPAM da qui.
- **Aggiorna l'agente…** (col numero delle macchine): vale per chi ha un agente più vecchio del centro, segnato `▲`
  accanto alla versione. C'è anche nella scheda di lato.

## La finestra dell'agente

- La scelta fra **Una macchina alla volta**, **Tutte le Windows del dominio** e **Tutti i Linux**.
- **Con i componenti per i database**: per misurare SQL Server, PostgreSQL o MongoDB sulla macchina. Dopo si collega il
  modello del database con **Aggiungi un modello**, scrivendo lì le sue credenziali.
- **Prepara** dà il comando da lanciare a mano.
- **Installa via WinRM** / **via SSH** (nell'aggiornamento **Aggiorna via …**) lo lancia da qui: sulle Windows con una
  credenziale WinRM legata e sui Linux con una credenziale SSH legata (root, o un utente con sudo).
- Se il centro non sa a quale indirizzo l'agente deve mandare i dati (cliente senza proxy), la finestra lo chiede e lo
  tiene per le volte dopo.
- Nell'aggiornamento la configurazione resta com'è, e i componenti per i database si rimettono dove servono.

## Come si usa

1. Premi **Da installare** o **Non manda dati**.
2. Spunta le macchine e premi **Prepara l'agente…**.
3. Installa da qui, oppure premi **Prepara** e fai lanciare il comando sulla macchina; entro qualche minuto lo stato
   diventa **Attivo**.

## Da dove arrivano i dati

Dal centro Zabbix di Domarc (stato dell'agente) e dagli host di DA-IPAM (quali sono Windows o Linux).
