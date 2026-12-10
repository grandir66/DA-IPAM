---
percorso: /traffico/avvisi
titolo: Avvisi di rete — quello che le sonde hanno riconosciuto come sospetto nel traffico
versione: 0.9.1542
aggiornata: 2026-12-10
---

## A cosa serve

Le sonde con l'analisi attiva confrontano il traffico con migliaia di **firme**: controlli che riconoscono un attacco
noto, un programma indesiderato, una configurazione rischiosa. Quando una firma scatta nasce un **avviso**. Questa pagina
li raccoglie tutti, già raggruppati: lo stesso avviso fra le stesse due macchine è **una riga sola**, con quante volte è
successo.

Si arriva dal menu **Traffico › Avvisi di rete**. IPAM legge le sonde ogni 5 minuti.

## Cosa c'è nella pagina

- **Da guardare**: gli avvisi veri, ancora aperti, ordinati per gravità e poi dal più recente.
- **Informative**: segnalazioni che descrivono il traffico (che programma è, che protocollo) e non chiedono un intervento.
- **Chiusi**: quelli già segnati come visti o come falsi positivi.

Per ogni riga: **gravità** (con forma e testo, non solo colore), **cosa è stato visto**, da chi **verso** chi, il
**protocollo**, quante **volte**, la **prima e ultima volta**. Si può cercare per host o per testo, e scegliere il periodo
(ultimi 7 o 30 giorni).

In alto compare **Pacchetti persi** quando una sonda non riesce a guardare tutto il traffico: in quel caso qualche avviso
può mancare.

## Cosa si può fare su un avviso

Aprendo una riga si vede il dettaglio (categoria, numero della firma, stato) e le azioni:

- **Visto**: l'ho guardato, lo chiudo. Se ricapita torna fra quelli da guardare.
- **Falso positivo**: non è un problema. Si chiude e resta segnato così.
- **Solo una volta all'ora**: la firma è utile ma troppo insistente; d'ora in poi al massimo un avviso all'ora.
- **Mai per questo host**: per questa macchina la firma non deve più segnalare (per esempio uno scanner nostro).
- **Spegni questa regola**: la firma non serve in questa rete, per nessuno.

Le ultime tre sono **scelte sulle regole**: si scrivono nella pagina [Regole](traffico-regole.md) e valgono dopo
**Invia alle sonde**. Se la scelta c'è già, la pagina lo dice.

## Limiti da sapere

- Un avviso dice che il traffico **somiglia** a qualcosa di noto: va verificato prima di agire. I falsi positivi sono
  normali, soprattutto con programmi di backup, di monitoraggio e scanner.
- Le sonde **guardano e basta**: non bloccano niente.
- Il traffico cifrato si riconosce da fuori (nomi, certificati, impronte), non dal contenuto.
- Le macchine che fanno controlli per mestiere (le «sonde note») non generano avvisi per le loro scansioni.

## Se è vuota

- **Nessuna sonda con l'analisi attiva**: gli avvisi arrivano solo dalle sonde che hanno l'analisi accesa.
- **Niente da guardare**: è la situazione buona. Guarda anche **Informative** e **Chiusi** per capire se la sonda sta lavorando.
