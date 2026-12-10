---
percorso: /esposizione
titolo: Esposizione verso internet — cosa aprono router e firewall
versione: 0.9.1532
aggiornata: 2026-12-09
---

## A cosa serve

Mostra, per tutta l'installazione, cosa i router e i firewall **MikroTik** e **Stormshield** aprono verso internet:
porte pubblicate, servizi raggiungibili da fuori. Non serve aprire la scheda di ogni apparato.

È riservata agli **amministratori** e non tocca gli apparati: legge le ultime copie della configurazione che IPAM ha
già salvato. Una copia nuova si prende dalla scheda dell'apparato, tab **Configurazione**, o con le copie automatiche.

## Cosa si vede {#voci}

- **Apparati letti**: i router e firewall con almeno una copia della configurazione. Un clic su un apparato filtra le
  voci.
- **Cosa è aperto**: una riga per ogni cosa aperta. Se più apparati hanno la stessa voce, la riga li elenca tutti.

![I filtri di «Cosa è aperto»](/manuale/esposizione/filtri.png)

- **Voto**: ▲ **pericolo**, ● **attenzione**, ✓ **ok**, col motivo nella colonna **Perché**.
- **Filtri**: **Tutte**, **Pubblicazioni**, **Gestione**, **VPN**, **Altro** e la casella **solo pericolo e
  attenzione**, spuntata di serie.
- **Uso delle pubblicazioni**: quando un firewall manda i flussi, sotto la porta si legge **▶ usata: N connessioni in
  7 giorni** oppure **○ mai vista in 7 giorni** (lo stesso dato di Traffico › Verso internet). Se nessun firewall lo
  racconta, o la lettura non riesce, sotto la porta non c'è niente e il resto della pagina c'è lo stesso.

Un apparato senza copie è elencato a parte (**Senza copia della configurazione**): si legge dalla sua scheda, tab
**Configurazione**. La pagina è letta dalla configurazione e non provata da fuori: una porta pubblicata può essere
chiusa da un'altra regola.
