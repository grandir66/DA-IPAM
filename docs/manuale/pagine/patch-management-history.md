---
percorso: /patch-management/history
titolo: Aggiornamenti, operazioni fatte — tutto quello che è stato lanciato sui computer
versione: 0.9.1440
aggiornata: 2026-12-01
---

## A cosa serve

È il **registro delle operazioni** lanciate sui computer: verifiche di Chocolatey, preparazioni, aggiornamenti,
disinstallazioni, a mano o da sole di notte. Non si modifica e non si cancella. Serve a sapere cosa è stato fatto, su
quale computer, da chi e com'è andata, e a leggere cosa ha risposto il computer quando un'operazione è fallita.

Si arriva dalla scheda **Operazioni fatte** (prima «Storico») in cima ad **Applicativi › Aggiornamenti**, o da
**Guarda ▸** nel riquadro «Operazioni degli ultimi 7 giorni» di [Per computer](pagine/patch-management.md): in quel
caso si apre già filtrata sulle fallite della settimana. Le parti che si ripetono in tutte le pagine sono nelle
[parti comuni dell'interfaccia](../INTERFACCIA.md).

## I filtri

- `icona:search` **Computer (nome o IP)**: filtra per computer.
- **CVE**: filtra per codice della vulnerabilità.
- **Esito**: Tutti, In coda, In corso, Riuscita, Fallita, Serve un riavvio, Annullata.
- **Operazione**: Tutte, Verifica di Chocolatey, Preparazione del computer, Aggiornamento, Installazione,
  Disinstallazione, Ritorno alla versione di prima.
- **Dal**: la data da cui partire.
- **Solo le mie**: lascia solo le operazioni lanciate da te.
- **Togli i filtri**: compare con un filtro acceso, li toglie tutti.
- A destra, quante operazioni ci sono nella pagina caricata e `tasto:refresh` **Aggiorna**.

## La tabella

| Colonna | Che cosa dice |
|---|---|
| **Quando** | Da quanto tempo, e sotto la data esatta. |
| **Computer** | Il nome e l'indirizzo. |
| **Operazione** | **Verifica di Chocolatey** (guarda se c'è e cosa ha da aggiornare), **Preparazione del computer** (installa Chocolatey), **Aggiornamento**, **Installazione**, **Disinstallazione**, **Ritorno alla versione di prima**. |
| **Programma o CVE** | Il pacchetto, con la versione di prima e quella di dopo, e la CVE per cui è stata lanciata, se c'è. |
| **Esito** | **✓ Riuscita**, **▲ Fallita** (con il codice restituito dal computer), In coda, In corso, **▲ Serve un riavvio**, Annullata. |
| **Durata** | Quanto è durata. |

**Precedente** e **Successiva** sfogliano le pagine. È un registro da leggere: non ha azioni.

## Il dettaglio di un'operazione

Un clic su una riga apre la finestra con il computer in cima e poi **Esito**, **Operazione**, **Avviata**,
**Conclusa**, **Durata**, **Utente** («Automatico» se è partita da sola), **Programma**, **Riavvio necessario**,
**Messaggio d'errore** (se è fallita, spesso con il suggerimento per risolvere) e **Cosa ha risposto il computer**, il
registro completo. **Chiudi** o `icona:x` chiudono la finestra.

## Come si fa

- **Vedere cosa non è andato stanotte**: **Esito** › Fallita, **Dal** › la data di ieri.
- **Capire perché un'operazione è fallita**: apri la riga, leggi **Messaggio d'errore** e **Cosa ha risposto il
  computer**.
- **Sapere quali computer vanno riavviati**: **Esito** › Serve un riavvio.
- **Ricostruire tutto quello che è stato fatto su un PC**: scrivi il nome in **Computer**.
- **Controllare il lavoro fatto per una CVE**: scrivi il codice nel filtro **CVE**.

## Da dove arrivano i dati

Ogni operazione lanciata dalle pagine degli Aggiornamenti, a mano o programmata, viene scritta qui con ciò che ha
risposto il computer.

## Se la pagina è vuota

**Nessuna operazione fatta finora**, oppure i filtri sono troppo stretti: premi **Togli i filtri**.
