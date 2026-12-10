---
percorso: /esva/domini
titolo: Mail Security — i domini del cliente e le loro protezioni
versione: 0.9.1447
aggiornata: 2026-12-09
---

## A cosa serve

Una riga per dominio del cliente: a chi viene consegnata la posta, se la RBL è accesa, l'opzione antispoofing del dominio, quante caselle,
indirizzi e alias, e i messaggi degli ultimi 31 giorni. «Non è sull'ESVA» vuol dire che il dominio è legato al cliente
ma l'ESVA non lo gestisce più.

## Da dove arrivano i dati

IPAM non parla con l'ESVA. I dati li raccoglie **DA-Link** ogni 30 minuti per tutti i clienti, e a ogni installazione
di IPAM dà solo i domini legati al suo cliente. IPAM li rilegge ogni ora.

La testata dice da quanto sono i dati. Se DA-Link non risponde restano gli ultimi letti, con l'avviso ▲ e l'ora.

Se la pagina dice «Sull'ESVA non c'è un dominio legato a questo cliente», il dominio va legato al cliente in DA-Link.

Le altre pagine della voce e come si accende il modulo: [Mail Security](esva.md).
