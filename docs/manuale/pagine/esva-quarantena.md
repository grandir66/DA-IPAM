---
percorso: /esva/quarantena
titolo: Mail Security — cosa è stato trattenuto in quarantena
versione: 0.9.1447
aggiornata: 2026-12-09
---

## A cosa serve

Per ogni dominio, quanti messaggi l'ESVA ha trattenuto negli ultimi 31 giorni e da quali mittenti arrivano più
spesso. Se un messaggio è stato poi rilasciato, qui resta contato: l'ESVA non lo fa sapere.

## Da dove arrivano i dati

IPAM non parla con l'ESVA. I dati li raccoglie **DA-Link** ogni 30 minuti per tutti i clienti, e a ogni installazione
di IPAM dà solo i domini legati al suo cliente. IPAM li rilegge ogni ora.

La testata dice da quanto sono i dati. Se DA-Link non risponde restano gli ultimi letti, con l'avviso ▲ e l'ora.

Se la pagina dice «Sull'ESVA non c'è un dominio legato a questo cliente», il dominio va legato al cliente in DA-Link.

Le altre pagine della voce e come si accende il modulo: [Mail Security](esva.md).
