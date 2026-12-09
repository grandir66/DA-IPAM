---
percorso: /esva/fermati
titolo: Mail Security — i messaggi fermati, uno per uno
versione: 0.9.1447
aggiornata: 2026-12-09
---

## A cosa serve

L'elenco dei messaggi fermati negli ultimi 31 giorni, dal più recente. Di ogni messaggio si vedono ora, tipo,
mittente, dominio del cliente, verso ed esito dato dall'ESVA. Oggetto e testo non ci sono.

- Il campo di ricerca cerca nel mittente, nel dominio e nell'esito.
- I due menu filtrano per tipo e per dominio.
- **Tasto destro** su una cella: «Mostra solo questo valore» o «Copia il valore».
- **Scarica in CSV** scarica l'elenco coi filtri in uso.

«In uscita» vuol dire che il mittente è un indirizzo del cliente: l'ESVA non dice il verso, IPAM lo ricava dal dominio.

## Da dove arrivano i dati

IPAM non parla con l'ESVA. I dati li raccoglie **DA-Link** ogni 30 minuti per tutti i clienti, e a ogni installazione
di IPAM dà solo i domini legati al suo cliente. IPAM li rilegge ogni ora.

La testata dice da quanto sono i dati. Se DA-Link non risponde restano gli ultimi letti, con l'avviso ▲ e l'ora.

Se la pagina dice «Sull'ESVA non c'è un dominio legato a questo cliente», il dominio va legato al cliente in DA-Link.

Le altre pagine della voce e come si accende il modulo: [Mail Security](esva.md).
