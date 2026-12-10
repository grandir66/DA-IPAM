---
percorso: /traffico/riservati
titolo: Valori riservati — password e comunità SNMP che passano in chiaro, tenute cifrate
versione: 0.9.1532
aggiornata: 2026-12-10
---

## A cosa serve

Alcuni protocolli vecchi mandano le password **in chiaro** sulla rete: FTP, posta (POP3, IMAP, SMTP), HTTP Basic, LDAP
semplice, e le comunità di SNMP v1 e v2c. Le sonde se ne accorgono già e dicono *che* è successo (in
[Traffico](traffico.md), scheda **Accessi**). Questa pagina serve a un'altra cosa: **tenere anche il valore**, cifrato, per
30 giorni, così un amministratore può controllare che cosa passava davvero, per esempio per cambiare una password
rimasta in giro.

Si arriva dal menu **Traffico › Valori riservati**. La voce e la pagina sono **solo per gli amministratori**: chi non lo
è vede «Riservata agli amministratori».

## Nasce spento

Di serie **nessun valore viene letto né tenuto**. La funzione si accende da questa pagina, per decisione del cliente (che deve
anche informare chi lavora in rete).

- **Accendi**: chiede il motivo (almeno 10 lettere vere). Da quel momento le sonde salvano cifrati i valori visti in
  chiaro e li tengono **30 giorni**.
- **Spegni e cancella tutto**: chiede il motivo, poi cancella i valori da IPAM e dalle sonde e butta la chiave. Il
  registro delle richieste resta.

In cima alla pagina una riga dice se è **Acceso**, **Spento**, **Da completare** (qualche sonda non ha ancora la
chiave) o **In spegnimento** (qualche sonda non ha ancora confermato), da quando e da chi.

## Cosa c'è nella pagina

1. **Sonde**: per ognuna lo stato, **cosa manca** (per esempio «Manca il gettone di scrittura» o «Sonda da aggiornare»),
   quanti valori non si sono potuti cifrare e quanti sono stati scartati.
2. **Valori visti in chiaro sulla rete** (solo da acceso): protocollo, da chi, verso chi, porta, quante volte, prima e
   ultima volta, e **Stesso su** («solo qui» oppure «N coppie» quando lo stesso valore è passato fra più coppie di
   indirizzi). Il segno **di serie** indica un valore banale (per esempio `public`). **Il valore non è nell'elenco.**
3. **Registro delle richieste**: ogni accensione, spegnimento e «Mostra», con chi, quando, esito e motivo. Non si
   modifica e non si cancella.

## Come funziona «Mostra»

1. Premi **Mostra** sulla riga. Si apre una finestra che chiede **perché** ti serve. Ogni richiesta resta nel registro
   col tuo nome, e c'è un limite (10 ogni 10 minuti per persona): la finestra dice quante ne hai già fatte.
2. Premi **Mostra il valore**. Compaiono utente e valore, ma il valore è **coperto**: si vede solo **tenendo premuto** il
   pulsante «Tieni premuto per vedere».
3. **Copia** mette il valore negli appunti.
4. La finestra si chiude **da sola dopo 60 secondi** (c'è il conto alla rovescia) e il valore sparisce dallo schermo.

Se la riga non ha il pulsante c'è il motivo scritto: **chiave vecchia** (il valore è stato cifrato con una chiave che
non c'è più) o **troppo lungo** (non è stato conservato).

## Limiti da sapere

- **La chiave privata sta sull'hub, accanto al database.** Chi apre un backup dell'installazione o legge il disco
  dell'hub può decifrare i valori **senza lasciare nessuna riga nel registro**. I backup vanno custoditi di conseguenza.
- **Spegnere non cancella le copie nei backup già fatti.** Cancella i valori da IPAM e dalle sonde, non dai backup
  che esistevano prima.
- **Dopo un reset dell'installazione del cliente** le sonde restano accese con una chiave di cui nessuno ha più la
  parte privata: continuano a cifrare valori che nessuno potrà leggere, finché non si ricollegano e si spengono.
- **Chi ha il disco di una sonda non legge i valori**, ma può verificare se una password è in un elenco che prova
  lui (la sonda tiene un'impronta per riconoscere lo stesso valore).
- **«Copia» mette il valore negli appunti del computer**, dove resta finché qualcosa non lo sostituisce.
- **Una sonda senza gettone di scrittura, o non aggiornata, resta spenta.** La pagina lo dice in «Cosa manca».

## Se è vuota

- **Spento**: è normale, non c'è niente da vedere. Il registro è comunque sempre visibile.
- **Acceso ma nessun valore**: le sonde registrano solo ciò che passa in chiaro; in una rete pulita l'elenco resta vuoto.
  Guarda lo stato delle sonde: una sonda **Da accendere** non sta ancora registrando.
