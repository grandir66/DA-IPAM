# ADR 0044 — Cassette dell'archivio: una chiave per cassetta, una coppia di chiavi per persona, una busta per membro

- Stato: accettato (Riccardo, 30/11/2026: «Sì, come consigli», poi «Sì, parti»)
- Piano: [`docs/superpowers/plans/2026-11-25-sicurezza-accessi-honeypot.md`](../superpowers/plans/2026-11-25-sicurezza-accessi-honeypot.md) §14
- Estende: [ADR 0043](0043-archivio-degli-utenti-serrature-personali.md)

## Contesto

Riccardo, 30/11: «volevo sapere se è possibile gestire le password per utente e condividere quelle che si decide di
condividere con uno o più utenti». Con l'ADR 0043 l'archivio era un file solo: chi aveva l'accesso vedeva tutto.

## Decisione

- **Una cassetta = un file KDBX con la sua chiave.** La Comune è il file di prima (`utenti.kdbx`, stessa chiave); la
  personale (`cassette/p-<id>.kdbx`) nasce da sola; le condivise (`cassette/c-<casuale>.kdbx`) le crea chi ha l'accesso
  e ne diventa responsabile.
- **Una coppia di chiavi age (X25519) per persona**: la pubblica in `chiavi-pubbliche.json`, la privata dentro la
  serratura dell'ADR 0043 (`contenuto: "identita"`). Una password sola apre tutto.
- **Una busta per membro e cassetta** (`buste.json`): la chiave della cassetta cifrata verso la pubblica del membro,
  col livello (lettura, scrittura). Per aggiungere un membro basta la sua pubblica: non deve essere presente.
- **Il codice dell'amministratore dell'archivio ha una coppia anche lui** ed è destinatario di ogni cassetta,
  personali comprese (scelta 1 di Riccardo): ridà l'accesso reincartando le cassette per la coppia nuova.
- **Togliere un membro rifà la chiave** della cassetta (file risalvato, buste rifatte per chi resta).
- **Lettura e scrittura le decide il server**, che è l'unico a scrivere i file; l'appartenenza è crittografica.
- **Condividere = spostare** la voce in un'altra cassetta: una voce sola.
- **Passaggio senza fermi**: il formato di prima si converte alla prima apertura di ciascuno e al primo uso del codice.
- **Copie in formato 2**: tutte le cassette, le buste e le chiavi pubbliche; «Scarica una copia» porta le cassette
  che chi scarica vede, un gruppo per cassetta.

## Alternative scartate

- Un file solo con i permessi nella pagina: chi apre il file vede tutto, un errore della pagina basta a mostrarlo.
- Chiavi derivate dalla password di ciascuno per ogni cassetta: per aggiungere un membro servirebbe la sua password.
- KeeWeb intero: apre l'archivio nel browser, mentre qui le chiavi stanno sul server con serrature e registro.

## Cosa diventa difficile in futuro

- Chi ha il codice dell'amministratore può leggere anche le cassette personali: va detto a chi usa l'archivio.
- Rifare la chiave scrive il file e poi le buste: un guasto proprio in mezzo lascia la cassetta chiusa per tutti
  tranne che per la copia cifrata, da cui si ripristina.
- Ogni cassetta è un file da aprire a ogni elenco: con decine di cassette l'apertura rallenta.
- Spostare una voce fra cassette perde il suo storico (sta dentro il file).
- Chi non ha mai aperto l'archivio dopo le cassette non ha una coppia di chiavi: non si può aggiungere a una cassetta
  finché non apre una volta.
