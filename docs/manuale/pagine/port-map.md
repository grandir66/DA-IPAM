---
percorso: /port-map
titolo: Porte degli switch — cosa c'è in rete e su quale porta sta
versione: 0.9.1532
aggiornata: 2026-12-08
---

## A cosa serve

Risponde alla domanda **«dove è attaccato?»**: per ogni oggetto visto in rete dice su quale switch e su quale porta
sta, con quanta certezza, e da quali prove lo si sa. Mostra anche ogni porta degli apparati con cosa c'è sopra, e le
rotte dei router. Serve per trovare un PC sul patch panel, per capire cosa c'è dietro una porta, per accorgersi di uno
switch non gestito nascosto sotto una scrivania.

Si arriva da **Network › Porte degli switch**, nel blocco «Com'è collegata» (fino al 01/12/2026 era la scheda
«Porte» di Topologia, e la pagina si chiamava «Mappa porte»). Menu e tabelle funzionano come in tutte le pagine: vedi
le [parti comuni dell'interfaccia](../INTERFACCIA.md). La pagina è tutta in lettura.

## I tre riquadri in cima

![I riquadri in cima](/manuale/port-map/calcolo.png)

1. **Apparati con le porte lette di recente**: quanti apparati (switch, access point, router, hypervisor) hanno dato
   la tabella dei MAC entro la soglia dei giorni, sul totale. Il segno giallo ▲ dice quanti hanno **dati vecchi** (per
   esempio un apparato spento da qualche giorno) e quanti **nessun dato**. **Quali ▸** apre il primo. «più N non più
   letti» sono quelli fermi da oltre una settimana, contati a parte.
2. **In rete adesso, so la porta**: gli apparati visti di recente su una porta precisa.
3. **In rete adesso, non so la porta**: quelli visti di recente ma senza una porta, col motivo più frequente in
   parole. **Vedi ▸** li mostra da soli nella vista «Per apparato».

«In rete adesso» vuol dire visto entro la soglia dei giorni scelta in
[Dati della mappa](pagine/topology-dati.md). Chi non si vede più da allora non è contato.

Sotto i riquadri si sceglie la vista: **Per switch** (quella che si apre) o **Per apparato**.

## La vista Per switch

![La vista Per switch](/manuale/port-map/porte.png)

A sinistra l'elenco: prima **Switch e access point**, poi **Altri apparati con porte** (router, firewall,
hypervisor). In fondo, **Non più letti**: gli apparati la cui tabella non arriva da più di una settimana, di solito
perché sono stati tolti dalla rete. Non entrano nei conti in cima; se non ci sono più, si cancellano da
[Apparati](pagine/discovery.md). Accanto a ognuno, quante porte hanno qualcosa attaccato, oppure ▲ **letto il** giorno dell'ultima lettura se è vecchia, oppure ▲ **nessun dato**. Un clic sceglie
l'apparato; a destra compaiono le sue porte, in ordine.

In testa a **Switch e access point**, `tasto:download` **Esporta** scarica **Uso delle porte degli switch**: tutte le
porte di tutti gli switch, anche le vuote; gli apparati non più letti restano fuori. Solo amministratori ([Esporta](../INTERFACCIA.md#esporta)).

| Colonna | Che cosa dice |
|---|---|
| **Porta** | Il nome della porta; sotto, le porte membre se è un aggregato. |
| **Stato** | ✓ **su** con la velocità, ● **giù**, **vuota** (mai visto niente), «non letto» se l'apparato non lo dice. |
| **Cosa c'è attaccato** | Il nome di chi sta su quella porta (un clic apre il [dettaglio](#dettaglio)). |
| **Tipo**, **IP** | Di chi è attaccato, quando è uno solo. |
| **VLAN** | La VLAN della porta; «più VLAN» se la porta ne porta diverse. |
| **Visto** | Quando è stato visto l'ultima volta. |

Nella colonna **Cosa c'è attaccato** ci sono quattro casi particolari:

- **→ nome** «(un altro apparato: N oggetti passano di qui)»: la porta va a un altro switch o access point.
  **Apri ▸** passa alle sue porte. Chi passa di qui non è elencato: sta sulla porta dell'altro apparato.
- ▲ **N apparati sulla stessa porta**: più apparati senza un motivo noto, forse un piccolo switch non gestito.
- **Un hypervisor con le sue macchine virtuali**, oppure un telefono «e dietro» il suo PC: più apparati, ma col motivo.
- **l'ultimo visto: nome, data**: adesso sulla porta non c'è nessuno; è scritto chi c'era.

**Anche le porte vuote** fa comparire le porte su cui non si è mai visto niente. **Scheda dell'apparato ▸** apre la
scheda, dove stanno i dati tecnici delle porte (modo, VLAN con e senza tag, PoE, spanning tree) e, per un router, le
rotte.

## La vista Per apparato

![La ricerca](/manuale/port-map/filtri.png)

1. `icona:search` **Cerca**: nome, IP o MAC.
2. **Tutti i tipi**, **Tutti gli switch** e **Tutte le VLAN**: restringono a un tipo di apparato (accanto a ogni tipo,
   quanti sono), a uno switch o a una VLAN.
3. **Anche quelli di cui non so la porta** e **Anche quelli non più in rete**: spente, l'elenco ha solo chi è in rete
   adesso e ha una porta. Accanto, quanti sono.

![L'elenco degli apparati](/manuale/port-map/oggetti.png)

Ogni riga è un apparato: **Tipo** (in un riquadro; tratteggiato se non è classificato), **Apparato**, **IP**, **MAC**,
poi **Switch** e **Porta** dove sta, **VLAN** e **Visto**. L'elenco si apre ordinato per tipo, così gli apparati dello
stesso tipo stanno insieme; le intestazioni lo riordinano. Un «+N» accanto all'IP o al MAC vuol dire che ne ha altri.

Col **tasto destro** su una cella di **Tipo**, **Switch**, **Porta** o **VLAN** si filtra per quel valore, come nelle
[altre tabelle](../INTERFACCIA.md#tasto-destro): **Mostra solo questo valore**, **Nascondi questo valore**, **Copia il
valore**. Sotto ci sono **Apri il dettaglio** e **Vedi le porte di** quello switch. I filtri scelti compaiono sopra
l'elenco, ognuno con la sua `icona:x`.

- **Wi-Fi** nella colonna Porta: è collegato all'access point scritto in Switch.
- ▲ **con altri**: sulla stessa porta ci sono più apparati senza un motivo noto.
- **porta del suo hypervisor**: è una macchina virtuale, la porta è quella del nodo su cui gira.
- ● **non so**, col motivo: per esempio «è dietro uno switch che non leggo», «lo vede solo il router», «ha solo un
  indirizzo dal DHCP».

### Il dettaglio {#dettaglio}

![Il dettaglio della posizione](/manuale/port-map/dettaglio.png)

Un clic su un apparato, in tutte e due le viste, apre a destra il dettaglio: **Perché** (la spiegazione in parole),
**Confidenza**, **Dove**, **MAC**, **IP**, **Fonti** (SNMP, controller, ARP…). I pulsanti portano alla **Scheda host**,
alla **Scheda apparato**, allo switch dove sta e alla [Topologia](pagine/topology.md). Sotto:

- **Prove**: ogni porta dove è stato visto, con il tipo di porta, quanti MAC ci passano e la fonte;
- **Spostamenti**: i cambi di porta degli ultimi 90 giorni.

Si chiude con `icona:x`, con **Esc** o con un clic fuori.

## Come si fa

- **Trovare dove è attaccato un PC**: vista **Per apparato**, scrivi nome, IP o MAC e leggi **Switch** e **Porta**.
- **Sapere cosa c'è su una porta**: vista **Per switch**, scegli lo switch e guarda la riga della porta.
- **Trovare una porta libera**: vista **Per switch**, lo switch, spunta **Anche le porte vuote**.
- **Capire perché un apparato non ha la porta**: vista **Per apparato**, spunta **Anche quelli di cui non so la
  porta** e leggi il motivo accanto a ● **non so**.
- **Uno switch con ▲ nessun dato**: apri la sua scheda e controlla credenziali e ultima lettura; gli switch UniFi e
  Omada arrivano dal controller, in [Controller di rete](pagine/controllers.md).

## Da dove arrivano i dati

Dalle tabelle MAC degli switch gestiti, dal controller UniFi o Omada, dalla tabella ARP dei router per abbinare MAC e
indirizzi, dagli hypervisor per le macchine virtuali, dai vicini LLDP e CDP per riconoscere le porte che vanno a un
altro apparato. Il calcolo gira da solo; l'ora dell'ultimo è scritta accanto alle due viste.

## Se la pagina è vuota

Dopo un'installazione nuova serve un giro sugli switch: gli switch vanno resi apparati con credenziali SNMP o API, e
il controller collegato in [Controller di rete](pagine/controllers.md).
