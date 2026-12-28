---
percorso: /protezione/esche
titolo: Esche — finti servizi per scoprire chi esplora la rete
versione: 0.9.1537
aggiornata: 2026-12-09
---

## A cosa serve

Accende sulla macchina dei **finti servizi** che non servono a nessuno. Nessuno ha un motivo buono per collegarsi a
quelle porte: chi lo fa sta cercando qualcosa che non dovrebbe, e compare in
[Chi ha provato a entrare](pagine/protezione-tentativi.md).

Si arriva da **Sicurezza › Honeypot**, scheda **Esche** (la seconda, staccata: la prima è [Chi ha provato a entrare](pagine/protezione-tentativi.md)) (le schede sono descritte in
[Stato della protezione](pagine/protezione.md)). Solo amministratori. Nessuna schermata nel manuale.

Queste esche stanno su questa appliance. Le macchine finte nelle altre reti sono gli
[honeypot distribuiti](pagine/protezione-honeypot.md).

Le scelte si fanno qui e si applicano con un pulsante solo: finché non si preme **Applica** niente cambia.

## La riga delle esche

**Esche** dice se sono spente, accese (e quante) o accese con il servizio fermo, e come sono fatte: un servizio a
parte, senza privilegi, e se le password provate si conservano (si accende in
[Chi ha provato a entrare](pagine/protezione-tentativi.md), solo con OpenCanary). A destra:

- **Fai rispondere OpenCanary / Torna al servizio di DA-IPAM**: sceglie chi fa le esche. Con OpenCanary le esche FTP,
  Telnet, SSH, MySQL, Desktop remoto e la pagina di login sono servizi finti più credibili; la condivisione Windows (SMB)
  resta al servizio di DA-IPAM. Solo con OpenCanary si accendono le altre nove: Git, Proxy web, SQL Server, Redis, VNC,
  MongoDB e, su UDP, NTP, Telefonia (SIP) e TFTP. Tornando al servizio di DA-IPAM queste si spengono. OpenCanary arriva
  da solo con l'installazione o con un aggiornamento; se manca ancora si installa quando lo scegli e premi **Applica**
  (un paio di minuti; la macchina deve poter scaricare da Internet, PyPI). Se non ci riesce, **Applica** lo dice e le esche restano com'erano;
- **Risposte lente: sì / no**: sceglie se far aspettare chi scansiona (solo col servizio di DA-IPAM); un clic cambia la scelta;
- **Applica**: rende vere le scelte. È spento finché non c'è niente da applicare.

## Il pannello «Finti servizi presentati alla rete»

| Colonna | Che cosa dice |
|---|---|
| **Esca** | Quale servizio finge di essere. |
| **Porta** | Dove risponde, e se su TCP o UDP. |
| **Chi risponde** | **OpenCanary**, **servizio di DA-IPAM**, oppure «solo con OpenCanary» se col motore scelto non si può accendere. |
| **Cosa fa** | Cosa risponde a chi si collega. |
| **Registra** | Cosa resta di chi la tocca: solo il contatto, il nome, nome e password, il programma usato. |
| **Adesso** | ● **accesa**, ○ **spenta**, oppure ▲ **da accendere** / **da spegnere** se la scelta non è ancora applicata. |
| **Contatti (24 ore)** | Quante volte qualcuno l'ha toccata. |
| (pulsante) | **Accendi** o **Spegni**: cambia la scelta, che vale dopo **Applica**. |

In fondo, quando le scelte sono cambiate, compare «▲ Le scelte sono cambiate: premi «Applica» per renderle vere».

## Come si fa

- **Accendere le esche**: **Accendi** sulle esche che vuoi, poi **Applica**.
- **Vedere chi le ha toccate**: guarda **Contatti (24 ore)**, poi [Chi ha provato a entrare](pagine/protezione-tentativi.md)
  per l'indirizzo e il nome provato.
- **Rallentare chi scansiona**: **Risposte lente: no** diventa **sì** con un clic, poi **Applica**.
- **Spegnere un'esca**: **Spegni** sulla sua riga e **Applica**.

## Cosa vogliono dire i segni

- ● accesa.
- ○ spenta.
- ▲ scelta non ancora applicata.

## Da dove arrivano i dati

Un servizio a parte, senza privilegi, che non legge i dati di DA-IPAM. Delle password provate non resta niente, a
meno che non si accenda la conservazione in [Chi ha provato a entrare](pagine/protezione-tentativi.md).

Di OpenCanary non sono collegati: HTTPS e HTTP (sono le porte di DA-IPAM), il suo SMB (vuole un Samba vero), il
rilevatore di scansioni (lo fa già il filtro degli accessi) e LLMNR.

## Se la pagina è vuota

Se **Applica** si rifiuta, la porta di quell'esca è già usata da un servizio vero su questa macchina: un'esca non
prende mai il posto di un servizio vero, e il messaggio dice quale. Se la pagina dice **Le esche non si possono
accendere da questa macchina**, DA-IPAM non gira su un'appliance che lo permette.
