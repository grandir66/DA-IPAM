# VA: una scansione definita non si perde (proposta, da approvare)

> Stato: **proposta**, nessun codice. Riccardo, 03/12/2026: «se si verifica un blocco deve essere chiaramente
> indicato cosa è successo... non si possono perdere scansioni così a caso», «dobbiamo rivedere completamente la
> cosa», «se viene definita una scansione va fatta, in particolare se non è la prima; al primo giro è anche
> possibile bloccare e decidere, dopo devono essere gestite; un attaccante potrebbe usare il sistema per
> nascondere le vulnerabilità».
> Tocca due repo: IPAM (qui) e l'Edge (`DA-Vul-can/infra/scanner-edge`). Checklist in `TASKS.md`.

## 1. Cosa succede oggi (letto dal codice il 03/12)

- **La sentinella dell'Edge** (`services/sentinella.py`) durante una scansione fa il ping agli impianti della
  rete (PLC, HMI, OT). Se un impianto stabile tace per 3 controlli di fila (3 minuti) ferma la scansione e scrive
  la rete in `reti_bloccate`. Da lì **ogni scansione di quella rete è rifiutata finché una persona non la
  sblocca**, pianificate comprese.
- È nata il 05-06/11 dopo un fermo di produzione vero: allora la regola era «un falso allarme costa uno sblocco,
  il contrario costa una produzione ferma». Dal 06/11 però gli impianti non vengono più toccati da nessun motore
  senza un consenso (`services/protetti.py`): oggi la sentinella blocca quasi sempre per un impianto **che la
  scansione non stava toccando**.
- **Il blocco non avvisa nessuno.** Si vede solo aprendo «Nuova scansione» su quella rete (e, dal 03/12, nel
  riquadro in cima al Rapporto). La pianificata successiva fallisce in silenzio; il Rapporto continua a mostrare
  i rilievi vecchi come se fossero di oggi.
- **Una pianificata che non parte per niente non lascia traccia**: nessuna riga, nessun errore (visto su un
  impianto: una rete mensile senza alcun giro nel giorno previsto, causa non accertata).
- **Chi cambia una pianificazione o sblocca una rete** è scritto solo in parte (lo sblocco sì, il cambio di
  cadenza no).
- **Le esclusioni si sommano senza scadenza**: apparati lenti, «fuori standard», protetti. Un apparato escluso
  non compare da nessuna parte come «non scansionato».

**Perché è un problema di sicurezza, non solo di comodità**: basta far tacere un impianto per tre minuti
(spegnerlo, filtrare il ping) mentre gira una scansione per fermare il VA di tutta la rete a tempo indeterminato,
senza che nessuno riceva un avviso. Allo stesso modo un apparato che risponde lentamente di proposito finisce fra
gli esclusi e le sue vulnerabilità non si vedono più.

## 2. Le regole proposte

1. **Primo giro di una rete: resta com'è.** Finché una rete non ha una scansione finita bene, la sentinella
   ferma e blocca, e una persona decide. È il momento in cui non si sa ancora come reagiscono gli apparati.
2. **Dal secondo giro una rete non si blocca più.** Se un impianto tace:
   - *impianto non toccato dalla scansione* (il caso normale): la scansione **continua**; il fatto si scrive e
     parte un avviso;
   - *impianto scansionato con consenso*: si smette di toccare **gli impianti** (cade il consenso, com'è oggi),
     il resto della rete si finisce. Tecnicamente: il giro si chiude tenendo i rilievi degli apparati finiti e
     riparte da solo sugli altri.
3. **Gli impianti restano intoccabili senza consenso.** Questa proposta non allarga niente verso gli impianti.
4. **Ogni giro previsto ha un esito scritto**, uno fra: *fatta* · *parziale* (con l'elenco degli apparati non
   scansionati e il motivo di ciascuno) · *non partita* (col motivo). Mai nessuna riga.
5. **IPAM controlla da sé che i giri previsti ci siano**, senza fidarsi dell'Edge: conosce la cadenza di ogni
   rete, e se dopo la data prevista più una tolleranza non ha visto una scansione buona la rete è **scaduta**.
   Così si vede anche un Edge fermo, spento o manomesso.
6. **Una pianificata fallita si ritenta da sola** (proposta: dopo 1 ora, poi il giorno dopo, tre volte), poi
   resta «non partita» con l'avviso.
7. **Un'esclusione non è per sempre.** Un apparato escluso (lento, fuori standard, muto) si riprova al giro dopo;
   se resta escluso due giri di fila diventa «non si riesce a scansionare» con un avviso: può essere voluto.
8. **Copertura dichiarata.** Rapporto e PDF dicono «scansionati X apparati su Y» e l'elenco di chi manca. I
   rilievi di un apparato non riscansionato restano, con la data, segnati come vecchi: non spariscono e non
   sembrano nuovi.
9. **Chi e quando.** Blocco, sblocco, cambio di cadenza, sospensione di una pianificata, esclusione a mano:
   autore, data e valore di prima nel registro.

## 3. Cosa si vede

- **Rapporto**: il riquadro in cima (già fatto) con, in più, le reti *scadute* e il pulsante «Sblocca» lì,
  senza passare da «Nuova scansione». Per ogni rete: ultima scansione buona, quanti giorni fa, prossima prevista.
- **Pianificate e ultime**: una riga per ogni giro previsto, anche quelli non partiti, con l'esito in parole.
- **Scheda dell'apparato**: «non scansionato dal …, motivo …».
- **Avvisi**: rete bloccata · rete scaduta · pianificata non partita dopo i tentativi · apparato che non si
  riesce a scansionare · impianto muto durante una scansione.

## 4. Tappe

| Tappa | Dove | Cosa | Livello |
| --- | --- | --- | --- |
| 1 | IPAM | reti scadute calcolate da IPAM, righe per i giri non visti, copertura nel Rapporto, sblocco dal Rapporto, avvisi | base |
| 2 | IPAM + Edge | registro di chi cambia cadenze, sospensioni, esclusioni | base |
| 3 | Edge | sentinella: blocco solo al primo giro, poi continua; ritentativi delle pianificate; esito sempre scritto | **completo** (tocca la protezione degli impianti) |
| 4 | Edge + IPAM | esclusioni che scadono, «non si riesce a scansionare» | leggero |

La tappa 1 non cambia niente sull'Edge e non tocca nessun apparato: da sola basta a non perdere più una
scansione senza saperlo. La tappa 3 è l'unica che cambia il comportamento verso le reti dei clienti.

## 5. Da decidere (Riccardo)

1. Dal secondo giro, un impianto **non toccato** che tace: la scansione continua con un avviso?
2. Un impianto **scansionato con consenso** che tace: si fermano solo gli impianti e il resto si finisce?
3. Tolleranza prima di «scaduta»: 2 giorni per le cadenze giornaliere e settimanali, 7 per le mensili?
4. Gli avvisi: solo dentro IPAM, o anche fuori (posta, DA-Link)?
5. Si parte dalla tappa 1?
