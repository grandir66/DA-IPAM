---
percorso: /patch-management/cve
titolo: Aggiornamenti, per CVE — le vulnerabilità dei programmi Windows, una per riga
versione: 0.9.1440
aggiornata: 2026-12-01
---

## A cosa serve

Elenca le **CVE** dei computer Windows di cui DA-IPAM ha l'elenco dei programmi, una per riga, con la gravità, quanti
computer tocca e se esiste un aggiornamento. Serve a ragionare per vulnerabilità invece che per computer: si apre una
CVE e si aggiornano insieme tutti i computer che la portano.

Si arriva dalla scheda **Per CVE** in cima ad **Applicativi › Aggiornamenti**; le altre schede sono
[Per computer](pagine/patch-management.md), [Per programma](pagine/patch-management-software.md) e
[Operazioni fatte](pagine/patch-management-history.md). Le parti che si ripetono in tutte le pagine sono nelle
[parti comuni dell'interfaccia](../INTERFACCIA.md).

## La riga dei comandi

- Quante CVE ci sono nella pagina caricata.
- `icona:search` **Cerca la CVE o il titolo…**: filtra la pagina caricata per codice o per testo del titolo.
- **Tutte le gravità**: una gravità sola, Critica, Alta, Media o Bassa.
- **Solo con un aggiornamento**: lascia solo le CVE che hanno un pacchetto Chocolatey che le chiude.
- `tasto:refresh` **Aggiorna**: ricarica l'elenco.

## La tabella

| Colonna | Che cosa dice |
|---|---|
| **CVSS** | Il punteggio da 0 a 10; più alto è peggio. |
| **Gravità** | Critica (fondo scuro), Alta (fondo giallo), Media, Bassa. |
| **CVE** | Il codice; un clic apre il [dettaglio della CVE](pagine/patch-management-cve-cveid.md). Anche il **Titolo** porta lì (passa il mouse per leggerlo intero). |
| **Computer** | Quanti computer la portano. |
| **Aggiornamento** | **✓ c'è** se un pacchetto la chiude, **— non trovato** se manca. |

L'elenco parte dalle più gravi. **Precedente** e **Successiva** sfogliano le pagine. Le azioni si fanno nel dettaglio
della CVE.

## Come si fa

- **Partire dalle più pericolose**: lascia l'ordine di serie, le più gravi stanno in cima.
- **Vedere cosa si può chiudere subito**: spunta **Solo con un aggiornamento**.
- **Controllare una CVE di cui parla un bollettino**: scegli la gravità, scrivi il codice in **Cerca**, apri la riga.
- **Aggiornare tutti i computer colpiti da una CVE**: apri la CVE e lancia l'aggiornamento da lì.
- **Le CVE senza aggiornamento sono tante**: in [Per computer](pagine/patch-management.md), `tasto:sparkles`
  **Ricalcola le CVE**.

## Da dove arrivano i dati

Dalle vulnerabilità rilevate da Wazuh e dallo Scanner-Edge sui computer Windows, incrociate con i programmi installati.
Valgono per il giorno in cui l'elenco dei programmi è stato letto: lo dice la colonna **Elenco programmi letto** di
[Per computer](pagine/patch-management.md).

## Se la pagina è vuota

**Nessuna CVE trovata**: serve almeno un computer con l'elenco dei programmi e una vulnerabilità rilevata da Wazuh o
dallo Scanner-Edge. Con filtri accesi, toglili.
