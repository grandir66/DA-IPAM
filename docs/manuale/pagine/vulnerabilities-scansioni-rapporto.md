---
percorso: /vulnerabilities/scansioni/rapporto
titolo: VA — il rapporto delle vulnerabilità trovate
versione: 0.9.1532
aggiornata: 2026-12-09
---

## A cosa serve

È il rapporto del **VA**: mostra solo le vulnerabilità trovate dalle scansioni dell'**Edge**, con la gravità e gli
apparati che dà l'Edge. Le stesse righe stanno anche in [Findings](pagine/vulnerabilities.md), insieme a quelle
degli altri motori. Di serie si vede l'**ultima scansione di ogni rete**: ciò che una scansione più recente non ha più
trovato non compare.

Si arriva dalla voce **VA** del menu: il rapporto è la prima scheda. Le altre schede servono a
[lanciare e pianificare le scansioni](pagine/vulnerabilities-scansioni.md).

## La riga di stato

Dice se l'**Edge** è collegato, non risponde o è spento, il suo nome e quando è stata fatta l'ultima scansione, in
ora italiana.

1. `tasto:rotate-cw` **Rileggi**: rilegge il rapporto.
2. `tasto:download` **Scarica rapporto**: un file CSV con **tutte** le righe della vista e dei filtri di adesso, non
   solo la pagina aperta. Si apre con Excel.
3. **Nuova scansione**: porta alla scheda **Per tipo di apparato**.

## Le reti senza una scansione buona {#reti-da-guardare}

Se una rete è bloccata, il suo giro previsto non c'è stato o l'ultima scansione non è finita bene, sopra i numeri
compare un riquadro con ▲ **Una rete non ha una scansione buona** (o quante sono). Per quelle reti le vulnerabilità
in elenco sono quelle dell'ultima scansione riuscita. Ogni riga dice cosa è successo (✕ **Bloccata**, ✕ **Scaduta**
o ▲ **Ultima scansione** fallita, col motivo) e quando è stata l'ultima buona.

Su una rete bloccata un amministratore ha **Sblocca la rete**: la prossima scansione pianificata parte di nuovo,
oppure la si lancia subito. Negli altri casi c'è **Vai a Nuova scansione ›**. Lo storico è in
[Pianificate e ultime](pagine/vulnerabilities-scansioni.md#pianificate).

## I numeri

**Critiche**, **Alte**, **Medie** e **Basse** contano le vulnerabilità distinte per gravità. Un clic su un numero
mostra solo quelle; un secondo clic toglie il filtro. **Apparati colpiti** conta gli apparati con almeno una
vulnerabilità trovata dal VA.

## L'elenco

Tre modi di leggerlo, coi pulsanti in testa al pannello. In tutti e tre un clic sulla riga la apre e mostra cosa
contiene, senza cambiare pagina; un altro clic la richiude.

- **Per vulnerabilità**: una riga per vulnerabilità, con gravità, punteggio CVSS, codice CVE, prodotto, cosa riguarda,
  quanti apparati tocca, se esiste un exploit noto e quando è stata vista. Aperta, elenca gli apparati che ce l'hanno.
- **Per prodotto**: una riga per programma, con quante vulnerabilità ha e su quanti apparati. Aperta, elenca le sue
  vulnerabilità; ognuna si apre a sua volta sugli apparati. Per gli avvisi di pacchetto (Ubuntu, Debian) il prodotto è il pacchetto che l'avviso dice vulnerabile (nella vista per prodotto i pacchetti dello stesso programma stanno sotto un nome solo); per gli altri è ricavato dal nome del controllo di Edge:
  quando non si riconosce resta il nome intero.
- **Per apparato**: una riga per apparato, con la gravità più alta e il conto per gravità. Aperta, elenca prodotto,
  CVE e porte di ogni vulnerabilità. Il nome porta alla scheda dell'apparato; **non in inventario** vuol dire che
  l'indirizzo non corrisponde a un apparato censito.

![I filtri del rapporto](/manuale/vulnerabilities-scansioni-rapporto/filtri.png)

In testa al pannello ci sono anche i filtri: **Rete: tutte** sceglie una rete sola; **Scansione: l'ultima di ogni
rete** permette di rileggere una scansione precedente (l'elenco dice data, rete, quanti apparati e se non è finita
bene). La casella cerca per **CVE, nome o indirizzo**; **Togli i filtri** riporta tutto com'era. Un clic su
un'intestazione ordina; il tasto destro su una cella offre **Mostra solo questo valore** e **Copia il valore**. In fondo, **Apri in Findings ›** apre Findings già sul motore
**Edge (VA)**: lì ci sono il dettaglio di ogni vulnerabilità e le azioni.

## Se è vuoto

**Il VA non ha ancora trovato niente** compare finché non è stata fatta una scansione, o se l'ultima non ha trovato
vulnerabilità. **Nuova scansione ›** porta a lanciarne una.
