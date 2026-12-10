# Valori riservati: cosa registra la sonda, da leggere prima di accendere

Questo testo è per chi decide se accendere la funzione «Valori riservati». **Non è un parere legale**: serve a sapere
con precisione che cosa succede, così da poter valutare con il proprio consulente e informare le persone interessate.

## Cosa si registra

Alcuni protocolli vecchi mandano nome utente e password **in chiaro** sulla rete: FTP, posta (POP3, IMAP, SMTP senza
cifratura), HTTP con autenticazione di base, LDAP semplice, e le «comunità» di SNMP versione 1 e 2c. La sonda li vede
passare. Di serie registra solo **il fatto** (quale macchina, verso quale, con quale protocollo), mai il valore.

Accendendo la funzione, la sonda registra **anche il valore**: nome utente e password, o la comunità. Niente altro del
contenuto: non la posta, non i file, non le pagine. Ciò che viaggia cifrato non viene letto.

## Dove e come

- Il valore viene **cifrato sulla sonda nel momento in cui è visto**, con una chiave creata per la vostra installazione.
  La sonda può solo cifrare: non è in grado di rileggere ciò che ha salvato.
- La parte della chiave che serve a leggere sta **solo sul sistema centrale** della vostra installazione.
- I valori si tengono **30 giorni**, poi si cancellano da soli.

## Chi può vederli, e che traccia resta

- Solo gli **amministratori** del sistema vedono l'elenco, e l'elenco **non contiene i valori**.
- Per vedere un valore l'amministratore deve **scrivere il motivo**. La richiesta resta in un **registro** con nome, data
  e ora, motivo ed esito. Il registro non si può modificare né cancellare, nemmeno spegnendo la funzione.
- C'è un limite al numero di richieste che una persona può fare in poco tempo.

## Limiti che è giusto conoscere

- Chi ha accesso fisico o amministrativo al sistema centrale, o a una sua **copia di backup**, ha tutto il necessario per
  leggere i valori senza passare dal registro. I backup vanno custoditi come si custodiscono le password.
- **Spegnere** la funzione cancella i valori dal sistema e dalle sonde, non dalle copie di backup fatte prima.
- Le password registrate possono essere di **persone**: dipendenti, collaboratori, fornitori che si collegano alla rete.

## Cosa spetta a voi

- **La decisione di accendere** è vostra, e si può revocare in ogni momento con «Spegni e cancella tutto».
- **Informare le persone** che usano la rete, nei modi previsti dalle vostre regole interne e dalla legge, spetta a voi.
- Lo scopo per cui ha senso accenderla è uno: **trovare le password che viaggiano in chiaro per eliminarle**, cambiando
  la password e passando a un protocollo cifrato. Non è uno strumento per controllare le persone.
