---
percorso: /esposizione
titolo: Esposizione verso internet — cosa aprono router e firewall
versione: 0.9.1465
aggiornata: 2026-12-03
---

## A cosa serve

Mostra, per tutta l'installazione, cosa i router e i firewall **MikroTik** e **Stormshield** aprono verso internet:
porte pubblicate, servizi raggiungibili da fuori. Non serve aprire la scheda di ogni apparato.

È riservata agli **amministratori** e non tocca gli apparati: legge le ultime copie della configurazione che IPAM ha
già salvato. «Leggi adesso» rilegge le copie.

## Cosa si vede {#voci}

- **Apparati letti**: i router e firewall con almeno una copia della configurazione. Un clic su un apparato filtra le
  voci.
- **Cosa è aperto**: una riga per ogni cosa aperta. Se più apparati hanno la stessa voce, la riga li elenca tutti.
- **Pubblicazioni**: quando il firewall manda i flussi, accanto alla voce c'è quante connessioni da internet sono
  arrivate negli ultimi 7 giorni (lo stesso dato di Traffico › Verso internet). Se la lettura dei flussi non riesce,
  la colonna resta vuota e il resto della pagina c'è lo stesso.
