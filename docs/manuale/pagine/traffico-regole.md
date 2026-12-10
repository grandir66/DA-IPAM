---
percorso: /traffico/regole
titolo: Regole — quali avvisi di rete le sonde devono segnalare
versione: 0.9.1542
aggiornata: 2026-12-10
---

## A cosa serve

Le sonde partono con le regole **di serie**: decine di migliaia di firme pubbliche, già sfoltite da noi di quelle che in
una rete d'ufficio fanno solo rumore. Questa pagina serve a adattarle a questa rete: spegnere una firma che non serve,
farla tacere per una macchina, limitarla, aggiungerne una nostra.

Si arriva dal menu **Traffico › Regole**. **Le modifiche valgono solo dopo «Invia alle sonde».**

## Cosa c'è nella pagina

1. **Sonde**: per ognuna lo **stato** (allineata, in applicazione, modificata e non ancora inviata, errore), quante regole
   ha **caricate**, quante sono **fallite** e l'**ultima applicazione**. Se una sonda rifiuta le regole nuove **tiene
   quelle di prima** e la pagina dice perché.
2. **Le nostre scelte**: tutto ciò che abbiamo cambiato rispetto alle regole di serie — firme **spente**, firme
   **riaccese**, **una volta all'ora**, **mai per un host**. Ogni scelta si può togliere.
3. **Cerca una firma**: per numero o per testo. Da qui si **spegne** o si **riaccende** una firma.
4. **Regole scritte da noi**: una regola nostra, su una riga sola. Può solo **segnalare**.
5. **Fonti e reti interne**: da quali raccolte arrivano le firme, e quali reti si considerano «di casa». Lasciando vuote
   le reti si usano quelle che IPAM conosce già.

## Come si applica una modifica

1. Fai le modifiche: la pagina segna **modificata e non ancora inviata**.
2. Premi **Invia alle sonde** e conferma.
3. Ogni sonda **prova** le regole nuove prima di usarle. Se la prova riesce le applica (ci vuole circa un minuto) e torna
   **allineata**; se fallisce **non cambia niente** e resta con le regole di prima.

## Limiti da sapere

- Le regole servono solo a **segnalare**: una regola che vorrebbe bloccare viene comunque usata come avviso.
- Una regola scritta da noi deve stare su una riga, avere un numero nell'intervallo riservato alle nostre e non può
  usare programmi esterni né salvare file.
- Mentre una sonda applica le regole si riavvia l'analisi: per qualche decina di secondi non produce avvisi.
- Riaccendere una firma che era spenta di serie di solito porta rumore: la si riaccende sapendo perché.

## Se è vuota

- **Nessuna sonda registrata**: le sonde si registrano nella pagina [Traffico](traffico.md), scheda «Collector e controlli».
- **Nessuna sonda ha l'analisi attiva**: le regole non hanno a chi arrivare finché una sonda non accende l'analisi degli avvisi.
- **Cerca una firma non trova niente**: le firme arrivano dalle sonde dopo che hanno caricato le regole.
