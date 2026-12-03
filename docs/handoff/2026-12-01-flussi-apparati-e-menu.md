# Passaggio di consegne — flussi dagli apparati e revisione di menu e testate (01/12/2026)

Scritto a fine sessione, su richiesta di Riccardo («spostare il contesto di questa analisi in un'altra sessione»).
Sono **due lavori** nati nella stessa sessione: si possono riprendere separati. Per ognuno: cosa è fatto, cosa è
aperto, da dove ripartire. Le parole di Riccardo e il dettaglio stanno in `TASKS.md`, sezioni del 01/12.

Regole che valgono per tutti e due: ramo `dev`, mai `main`; si lavora da un worktree di `origin/dev` (l'albero
principale è condiviso con molte sessioni); `npm run version:release -- --staged-only` e `git push origin HEAD:dev`;
l'IPAM di Domarc si aggiorna da solo da `dev` ogni mezz'ora (si aspetta il **proprio commit**, non il numero di
versione). Il repo è pubblico: niente indirizzi né nomi di apparati veri nei file.

---

## A. Raccolta dei flussi dagli apparati (NetFlow, IPFIX, sFlow)

**Piano:** `docs/superpowers/plans/2026-12-01-raccolta-flussi-netflow-sflow.md` (livello leggero, approvato il 01/12).
**Tavola dell'interfaccia:** `docs/superpowers/plans/2026-12-01-flussi-apparati-tavola.html` (+ `.png`).

### Fatto e in esercizio

| Task | Cosa | Dove |
|---|---|---|
| 0 | Prova sul router di core: IPFIX decifrato, carico invariato | esito nel piano |
| 1 | Collector 0.2.0: apparato e interfacce per ogni flusso, massimo fra apparati, elenco chiuso `ESPORTATORI` (nftables + file degli ammessi + scarto), `FLUSSI=netflow,sflow`, `installa.sh --solo-flussi` | `collector-traffico/` (`collector/apparati.py`, `/v1/apparati`) |
| 2 | Provato in sede con `nfacctd` vero: un collector di Domarc riceve dal router di core | README del collector |
| 3 | IPAM: apprendimento per fonte (14 giorni senza avvisi per `netflow`/`sflow`), lettura di apparati e interfacce | `src/lib/traffico/` (`apparati.ts`, `anomalie.ts`, tabelle `traffico_fonti`, `traffico_apparati`, `traffico_apparati_porte`), `GET /api/traffico/apparati` |
| 4 | Traffic Flow dei MikroTik letto dalla copia della configurazione, comandi proposti (IPAM non scrive sull'apparato) | `traffic-flow-mikrotik.ts`, `proposta-apparato.ts`, `GET /api/traffico/apparati/proposta` |
| 6 | Interfaccia: tipi di traffico (13, da protocollo e porta, 4 colori per daltonici × 3 trame), colonne «Tipo» e «Visto da», apparati che mandano i flussi, interfacce, pannello dei comandi | `src/app/(dashboard)/traffico/` (`tipi.tsx`, `apparati-flussi.tsx`, `testata.tsx`), `src/lib/traffico/tipi-traffico.ts` |

Prove: `node --import tsx --test "src/lib/traffico/**/*.test.ts"` (85) e
`python3 -m unittest discover -s collector-traffico/tests -t collector-traffico` (131).

### Aperto

- **Task 5, Stormshield**: serve che Riccardo dica quale firewall usare e che versione ha. Dal manuale: esporta IPFIX
  (UDP o TCP, porta di serie 4739, un solo collector); da puntare alla UDP 2055. Ripiego: log «Connection» via syslog.
- **Tipi di traffico per interfaccia** (oggetto 4 della tavola): il collector per interfaccia non tiene la porta. Va
  aggiunta a `apparato_flussi` e a `/v1/apparati`, poi letta in IPAM.
- **Sicurezza accessi**: gli apparati dichiarati devono entrare nel gruppo «Ricezione dati» quando il collector «solo
  flussi» sta sull'appliance. Da concordare con chi lavora su `src/lib/protezione/`; qui non è stato toccato niente.
- **Nomi delle interfacce**: presi da `mappa_porte_fonti` (indice = ifIndex). Non verificato che sui MikroTik letti in
  SSH il numero coincida con quello dei flussi: se no, a schermo restano i numeri.
- **Mai guardato a schermo** da questa sessione (non può inserire credenziali sull'IPAM): Riccardo ha visto la testata
  vecchia e l'ha fatta rifare; il resto va guardato a 1920.
- Risposte mai arrivate: salvare gli indirizzi dopo il NAT? serve il banco col MikroTik virtuale per FastTrack, NAT e
  campionamento? c'è uno switch per provare sFlow?
- Manuale della pagina Traffico da aggiornare (tipi, apparati, testata nuova).

### Stato lasciato sulle macchine (da sapere prima di toccarle)

- Sul **router di core** Traffic Flow era già acceso prima di noi. Ora ha due destinazioni: quella verso il collector
  di prova (voluta, attiva) e una vecchia verso un'altra sede dietro VPN, che non risponde: Riccardo deve dire se va
  tolta. Sul router c'è anche il file `prima-traffic-flow-20261201`.
- **Trappola RouterOS 7.24**: una destinazione di Traffic Flow non si disattiva né si toglie «a caldo»: l'invio
  continua, e riattivarla lo raddoppia (30% di record doppi). Si ferma solo con `set enabled=no` poi `yes`.
  Lezione in `~/.claude/lezioni/RouterOS-traffic-flow.md`.
- Sul **collector di prova** (quello del nodo DA-PX-04): versione 0.2.0, `FLUSSI=netflow`, snapshot
  `pre-flussi-20261201` della sua VM ancora da togliere, più i file di lavoro in `/root`.
- Sull'**IPAM di Domarc**: una cattura di prova in `/root/flussi-prova/` da cancellare; dieci avvisi nati nella prima
  prova (5 `vlan_chiuse` forse veri, 5 `volume` falsi) lasciati dov'erano.
- **Il collector sta nella stessa sede dell'apparato**, mai dietro una VPN (Riccardo, 01/12).

---

## B. Revisione di menu e testate

Nata guardando la pagina Traffico. Riccardo: «queste intestazioni sono un casino, non le capisco io che sto
sviluppando il sistema», «è un problema generale di tutti i moduli che andranno rivisti uno alla volta insieme», e
sul menu: «avevo detto una cosa errata… nascondere le cose in un tab le rende ancora più difficili».

### Criteri decisi (o proposti e non contestati)

1. **La testata dice a parole cosa funziona e cosa no**, senza sigle né numeri da interpretare; il dettaglio sta
   nella scheda di dettaglio. Modello: `src/app/(dashboard)/traffico/testata.tsx`.
2. **Una pagina con un dato suo va nel menu**; resta scheda ciò che è un altro modo di guardare lo stesso dato o un
   passo di configurazione. (Supera la scelta del 12/11 «una voce per sezione».)
3. **Le voci si raggruppano per fonte**, cioè per chi porta il dato.
4. Si procede **una sezione alla volta, con Riccardo**: schermata di com'è, cosa non si capisce, tavola resa a 1920,
   poi codice. Se dopo la tavola prosegue senza correzioni, è un sì.

### Fatto

- **Traffico**: testata in tre riquadri («Collector in ascolto», «Dati persi negli ultimi 7 giorni», «Avvisi sospesi:
  IPAM sta ancora imparando»); l'elenco di chi è in apprendimento è una tabella in «Collector e controlli».
- **Menu Network** in tre blocchi: «Cosa c'è» (Subnet, Apparati, Classificazione, Software, Active Directory) ·
  «Com'è collegata» (Topologia) · «Cosa succede» (Cambiamenti, Porte e servizi, Traffico, Rete rilevata).
- La voce **«Rete»** di Sicurezza non c'è più: tre voci per fonte sotto Network. «Rete rilevata» (nome proposto da
  questa sessione, da confermare) tiene la sonda sul trunk: Allarmi di rete, VLAN e indirizzi, Apparati annunciati,
  Chi raggiunge cosa.
- **Apparati** senza schede: «Cambiamenti» e «Classificazione» (ex «Attribuzione») a menu, «IP esclusi» in Config.
- **«Honeypot»** al posto di «Esche e tentativi».
- File: `src/components/shared/sidebar.tsx`, `src/lib/menu/sezioni.ts` (+ prove), `src/components/shared/schede-sezione.tsx`
  (una scheda sola non si disegna), guide in `docs/manuale/pagine/`.

### Aperto

- **Prossime sezioni** con pagine nascoste nelle schede: Topologia (5: Mappa, Tavola di cablaggio, Porte, Tabella ARP,
  Dati della mappa), DatIA Mon (6), Protezione (6), Credenziali (3), Patch Management (3), DHCP (2), Honeypot (2).
  VA, Rete rilevata, Impostazioni e Config hanno schede che sono parti della stessa pagina.
- **«Quadro della rete»**: la vista coerente che Riccardo vuole alla fine, una riga per rete e una colonna per fonte.
  Bozza in `docs/superpowers/plans/2026-12-01-rete-per-fonte-tavola.html`; va disegnata a parte.
- **«Fonti»** (solo amministratore): un posto solo per scansioni, sonda sul trunk, collector, apparati che mandano i
  flussi; prenderebbe «Collector e controlli», che oggi sta dentro Traffico.
- **Un segno per fonte** accanto al dato, al posto di «▣ Copia» / «⇄ Flussi».
- **Allarmi della sonda e anomalie del traffico dentro «Alert sicurezza»**: oggi il numero degli allarmi sta sulla
  voce «Rete rilevata», sotto Network.
- **Sonda sul trunk → procedura iniziale e Subnet**: il meccanismo c'è già (lettura accesa all'installazione, passo
  «Subnet» della procedura, riquadro «Reti proposte»); manca il collegamento a vista. La pagina Subnet è stata
  ridisegnata da un'altra sessione il 01/12: coordinarsi.
- Le scritte dei tre blocchi del menu sono a 10 px (lo stile dei separatori che c'era): da ingrandire se non si leggono.
- **Dubbio non chiarito a fine sessione**: Riccardo ha scritto «controlla la UI attuale perché è già cambiata». Su
  `dev` menu e sezioni erano solo quelli di questa sessione, e l'IPAM era alla v0.9.1419 (senza ancora l'ultimo
  cambio di Apparati). Prima di proporre la prossima sezione, chiedergli una schermata di cosa vede.
- Trovato e non corretto: la prova `src/lib/manuale/__tests__/copertura.test.ts` è rossa perché `/esposizione` non
  ha la guida.
