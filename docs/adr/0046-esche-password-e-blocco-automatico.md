# 0046 — Esche: password provate conservate cifrate, blocco automatico

- Stato: accettato
- Data: 2026-12-09
- Decide: Riccardo
- Supera in parte: [0041](0041-protezione-filtro-sul-prerouting-chiusura-a-mano.md), punto 7 («mai una password») e la regola «il blocco lo decide una persona»

## Contesto

Il 09/12 un indirizzo della rete con 28.959 contatti alle esche in un giorno risultava «sotto soglia»: lo stato guardava
solo gli ultimi dieci minuti, gli avvisi erano spenti, le soglie non si vedevano. Riccardo: le soglie si regolano dalla
pagina; «oltre un certo numero di tentativi quell'indirizzo IP viene automaticamente bannato … solo manualmente potrò
mettere quel device in una whitelist»; «i tentativi di accesso alle relative password devono essere memorizzati nel
sistema per vedere chi prova a entrare e con che sistema, utente e password».

## Decisione

1. **Soglie nelle impostazioni dell'hub** (`protezione_soglie`), regolate dalla pagina: avviso e blocco per strada,
   finestra, accensione degli avvisi.
2. **Blocco automatico, spento di serie.** Usa il blocco che c'era (`inet daipam_blocco`: scarta tutto ciò che arriva
   dall'indirizzo, non solo le esche). Chi è bloccato da solo sta anche in `protezione_blocco_auto`, e il giro dei
   tentativi lo rimette dopo un riavvio o alla scadenza dei 7 giorni di nftables, finché una persona non lo sblocca.
   Mai bloccati da soli: ciò che rifiutava già il blocco a mano, più gli indirizzi da cui qualcuno è entrato in DA-IPAM
   negli ultimi 30 giorni. Al più 20 blocchi per giro.
3. **Password provate sulle esche di OpenCanary, spento di serie.** OpenCanary gira senza privilegi e non ha la chiave
   dell'installazione: lascia la password in un file suo (`attesa/`, dentro la cartella di stato che fuori legge solo
   root) e ne scrive il nome nell'evento; il giro dei tentativi, entro due minuti, la cifra con `crypto.ts` in
   `audit/credenziali-esche-*.jsonl` (0600) e cancella il file, sempre. In chiaro la vede solo un amministratore con
   «Mostra le password», e l'apertura va nel registro della protezione. Scadenza 30 giorni, regolabile.
   Mai dal login vero di DA-IPAM né dall'SSH vero; mai col servizio nostro delle esche (resta solo l'impronta).

## Conseguenze

- Fra le password conservate può esserci quella vera di una persona che ha sbagliato macchina: per questo cifratura,
  solo amministratori, scadenza e traccia di chi le apre.
- Per al più due minuti una password provata sta in chiaro in un file leggibile solo da root e dal servizio delle esche.
- Chi perde `ENCRYPTION_KEY` perde anche queste password (non si decifrano più): accettato.

## Cosa diventa difficile in futuro

- Un blocco automatico sbagliato chiude a un indirizzo tutta la macchina: i fidati vanno scritti prima di accenderlo
  (scanner, monitoraggio). Il blocco di una rete intera resta impossibile.
- Portare gli stessi dati al DA-IPAM centrale (ADR 0035) vorrà una decisione sua: le password non devono uscire
  dall'installazione senza che lo si scelga.
