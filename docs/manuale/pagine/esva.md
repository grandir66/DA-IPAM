---
percorso: /esva
titolo: ESVA — la posta filtrata per i domini del cliente
versione: 0.9.1447
aggiornata: 2026-12-02
---

## A cosa serve

Mostra cosa ha fatto l'**ESVA**, il filtro della posta, per i domini di posta del cliente: quanta posta è passata,
quanta è stata fermata e perché, cosa è stato trattenuto in quarantena, e se le protezioni dei domini sono accese.

È **sola lettura**. Rilasciare un messaggio dalla quarantena, cambiare le liste di blocco o la configurazione di un
dominio si fa sull'ESVA, non qui.

La voce «ESVA» è nel menu solo se il modulo è acceso per il cliente. Ha quattro pagine: **Panoramica**, **Messaggi
fermati**, **Quarantena**, **Domini**.

## Da dove arrivano i dati {#dati}

IPAM non parla con l'ESVA. I dati li raccoglie **DA-Link** ogni 30 minuti per tutti i clienti, e a ogni installazione
di IPAM dà solo i domini legati al suo cliente. IPAM li rilegge ogni ora.

La testata dice da quanto sono i dati. Se DA-Link non risponde restano gli ultimi letti, con l'avviso ▲ e l'ora.

Se la pagina dice «Sull'ESVA non c'è un dominio legato a questo cliente», il dominio va legato al cliente in DA-Link.

## Panoramica {#panoramica}

Cinque riquadri, ognuno porta alla sua pagina:

- **Posta passata**: tutti i messaggi dei domini del cliente nel periodo scelto, in entrata e in uscita.
- **Fermati**: spam, spam grave, virus e bloccati insieme, con la percentuale sulla posta in entrata.
- **Virus**: i messaggi con un allegato infetto. Sono i soli da guardare uno per uno.
- **In quarantena**: i messaggi trattenuti negli ultimi 31 giorni.
- **Domini**: quanti sono e quante caselle hanno, con l'avviso se la RBL è spenta. L'opzione antispoofing del dominio non fa avviso: spenta non vuol dire senza protezione, l'ESVA ferma comunque i messaggi falsificati.

Sotto, l'**andamento giorno per giorno**: una colonna per giorno in tre fasce, pulite (chiare), spam (a righe) e
virus e bloccate (scure). Passando sopra una colonna si leggono i numeri.

Il periodo si sceglie in alto: 14, 30, 90 giorni, un anno, o dall'inizio. Lo storico lo tiene IPAM e parte da quando
il modulo è stato acceso: un giorno senza dati resta vuoto, non vale zero.

## Messaggi fermati {#fermati}

L'elenco dei messaggi fermati negli ultimi 31 giorni, dal più recente. Di ogni messaggio si vedono ora, tipo,
mittente, dominio del cliente, verso ed esito dato dall'ESVA. Oggetto e testo non ci sono.

- Il campo di ricerca cerca nel mittente, nel dominio e nell'esito.
- I due menu filtrano per tipo e per dominio.
- **Tasto destro** su una cella: «Mostra solo questo valore» o «Copia il valore».
- **Scarica in CSV** scarica l'elenco coi filtri in uso.

«In uscita» vuol dire che il mittente è un indirizzo del cliente: l'ESVA non dice il verso, IPAM lo ricava dal dominio.

## Quarantena {#quarantena}

Per ogni dominio, quanti messaggi l'ESVA ha trattenuto negli ultimi 31 giorni e da quali mittenti arrivano più
spesso. Se un messaggio è stato poi rilasciato, qui resta contato: l'ESVA non lo fa sapere.

## Domini {#domini}

Una riga per dominio del cliente: a chi viene consegnata la posta, se la RBL è accesa, l'opzione antispoofing del dominio, quante caselle,
indirizzi e alias, e i messaggi degli ultimi 31 giorni. «Non è sull'ESVA» vuol dire che il dominio è legato al cliente
ma l'ESVA non lo gestisce più.

## Accendere il modulo {#accendere}

Da **Impostazioni › Moduli**, alla voce ESVA, «Configura» porta alla pagina: se il modulo è spento c'è il pulsante
**Accendi il modulo ESVA** (solo per gli amministratori). L'accensione fa subito la prima lettura.
