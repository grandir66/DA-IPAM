# Suricata nella sonda e valori riservati — piano di esecuzione

> Si esegue con la skill `subagent-driven-development` oppure in linea
> (una sessione che esegue i task in ordine). Le caselle `- [ ]` tengono il conto.

**Obiettivo:** Suricata 8 dentro il profilo di serie del collector di traffico, con avvisi e regole gestiti da IPAM; e
la registrazione cifrata dei valori riservati che passano in chiaro, mostrati solo con una richiesta motivata e tracciata.
**Architettura:** Suricata gira nella VM collector accanto a Zeek e scrive solo avvisi e anomalie; un adattatore li
porta nell'archivio e IPAM li legge col cursore, come tutto il resto. IPAM scrive sul collector per la prima volta, con
un secondo gettone, solo per regole e chiave dei riservati. I valori riservati li legge `collector-ascolto` dalla
memoria e li cifra subito con la chiave pubblica del cliente: l'appliance non li sa rileggere, solo IPAM li decifra.
**Spec:** `docs/superpowers/specs/2026-12-08-appliance-suricata.md` (§6, §7 bis, §7 ter).
**Livello di controllo:** **completo** per i passi S7, S8, S9 (zona rossa: credenziali e dati personali) e per S3
(prima scrittura sul collector); **leggero** per gli altri. Deciso da Riccardo l'08/12 («Sì, approvato»).
**Stato:** in corso · **Ultimo aggiornamento:** 2026-12-09 19:00

## Vincoli globali

- Decisioni di Riccardo dell'08/12 («Sì a tutte», due volte): Suricata profilo del collector, solo ascolto, Debian 13
  col pacchetto, IPAM scrive le regole con un secondo gettone, sole fonti gratuite, l'appliance scarica le regole da
  sola. Valori riservati: per tutta la sonda, spenti di serie e accesi cliente per cliente, anche le password delle
  persone, **30 giorni**.
- **Suricata 8.0.8** da `trixie-backports`, versione fissata in `installa.sh`. Su Debian 12 Suricata non si installa:
  `installa.sh` lo dice e prosegue con Zeek solo.
- Collector: **sola libreria standard di Python**. Per cifrare si chiama `openssl` (già nel sistema), col valore
  passato **solo allo stdin**.
- Un valore riservato **non tocca mai un disco in chiaro**: né registri di Zeek, né `eve.json`, né archivio, né log.
  `sonda.zeek` e i suoi filtri **non cambiano**; Suricata scrive solo i tipi senza valori.
- Il collector non conosce IPAM e non lo chiama mai; non trasmette sulla rete ascoltata. Azioni `reject` e `drop`
  riscritte in `alert`; regole Lua spente.
- Gettone dopo il controllo dell'impronta, senza ripieghi; cursore e righe nella stessa transazione; un errore non
  sposta il cursore; lo stesso evento da due collector si prende al massimo, mai sommato.
- Valori riservati e richieste: solo amministratori (`requireAdmin`), mai nei log (`console.*`), mai negli export
  (`/api/report/esporta` compreso), mai verso un modello, risposte `no-store`.
- Migrazioni solo additive. Nessun nome di cliente, indirizzo di cliente o regola scaricata nel repo (è pubblico).
- Le prove esistenti non si modificano per farle passare. `tests/test_non_fuga.py` resta verde com'è.
- Interfaccia: tavola grafica a Riccardo, oggetto per oggetto, **prima** di scriverla. Schermo di riferimento 1920.
- Pubblicazione solo su `dev`; mai `main`. Sui collector dell'ufficio e sull'hub `192.168.4.8` snapshot prima
  (`qm snapshot <vmid> pre-suricata-<AAAAMMGG>`); mai la VM 423 né `192.168.4.42`.

## Passi

| ID | Stato | Passo | Agente | Dipende da | Fatto quando | Verifica |
|---|---|---|---|---|---|---|
| S0 | [x] | Chiudere la prova: lettura delle 24 ore, Zeek su Debian 13, Suricata e Zeek insieme | orchestratore | — | i numeri sono nella spec §7 bis; VM 117 e seconda copia tolte | `qm status 117` → non esiste; tabella nella spec |
| S1 | [x] | Suricata nell'installatore e nel profilo avanzato | implementer | S0 | su una Debian 13 pulita parte, su una Debian 12 lo salta dicendolo | `bash tests/prova-installa.sh` sul banco |
| S2 | [x] | Adattatore EVE, tabella `avviso`, `/v1/avvisi` | implementer | S1 | gli avvisi della cattura di prova escono dall'API, aggregati | `python3 -m unittest tests.test_eve_adattatore tests.test_api` |
| S3 | [x] | Gettone di scrittura, regole: `/v1/regole/*`, `/v1/firme` | implementer + reviewer | S2 | un documento sbagliato lascia le regole di prima e lo dice | `python3 -m unittest tests.test_regole`; prova vista rossa |
| S4 | [x] | IPAM legge gli avvisi | implementer | S2 | avvisi nel database del cliente, sonde note escluse | `npx vitest run src/lib/traffico/__tests__/avvisi.test.ts` |
| S5 | [x] | IPAM gestisce le regole | implementer | S3, S4 | «applicata» compare solo dopo la rilettura dello stato | `npx vitest run src/lib/traffico/__tests__/regole.test.ts` |
| S6 | [x] | Pagine «Avvisi di rete» e «Regole» | implementer | S4, S5, tavola approvata | le due pagine rese a 1920 | una schermata per pagina |
| S7 | [x] | Collector: cattura e cifratura dei valori riservati · **zona rossa** | implementer + tester + reviewer | S3 | i valori di prova non sono in chiaro in nessun file della VM | `python3 -m unittest tests.test_riservati tests.test_non_fuga`; prova vista rossa |
| S8 | [x] | IPAM: interruttore, archivio, «Mostra» con richiesta tracciata · **zona rossa** | implementer + tester + reviewer | S7 | senza motivo o senza riga di richiesta il valore non esce | `npx vitest run src/lib/traffico/__tests__/riservati.test.ts`; prova vista rossa |
| S9 | [x] | Interfaccia dei riservati, testo per il cliente, regole scritte aggiornate · **zona rossa** | implementer | S8, tavola approvata | pannello reso; `CONTEXT.md` e README dicono la regola nuova | una schermata; `rg` sulle righe vecchie |
| S10 | [~] | Sui collector dell'ufficio e sull'hub di prova | orchestratore | S6, S9 | un giorno intero senza errori di lettura, perdite sotto l'1% | `/v1/stato` dei collector; pagina su `192.168.4.8` |

Si possono dare a due agenti insieme, perché non toccano gli stessi file: **S4 con S3**, e **S8 con S6** (S8 tocca
solo i file `riservati*`). Tutti gli altri in fila. Solo l'orchestratore scrive questo piano, `TASKS.md` e `CONTEXT.md`.

## Casi da non dimenticare

1. **La VM collector riparte mentre IPAM manda le regole**: il documento è scritto a metà. → S3: si scrive su un
   file temporaneo e si rinomina; all'avvio vale l'ultimo insieme provato.
2. **Riservati accesi, poi spenti**: i valori già presi devono sparire dall'appliance e da IPAM, il registro delle
   richieste no. → S7 (`DELETE /v1/riservati/chiave` svuota la tabella) e S8.
3. **Un valore più lungo di quanto la chiave sa cifrare** (oltre 300 byte): non si tronca. Si scrive il fatto con
   `troppo_lungo: true` e nessun valore. → S7.
4. **La chiave del cliente cambia** (IPAM reinstallato): i valori cifrati con la vecchia non si leggono più. «Mostra»
   deve dirlo («cifrato con una chiave che non c'è più») e la richiesta resta scritta con esito `fallita`. → S8.
5. **L'hub di IPAM fa scattare le firme** coi suoi controlli (3.749 avvisi gravi in 10 minuti nella prova): senza le
   sonde note la pagina è piena di noi stessi. → S4.

6. **La ricarica a caldo delle regole fa impazzire le anomalie di flusso** (vista una volta il 09/12 dopo 27 ore
   di ascolto: da ~850 a ~100.000 al minuto, 8 MB di registro al minuto; un riavvio le ha fermate). → S3: dopo
   un cambio di regole si **riavvia** `suricata-collector` invece di ricaricarlo; S2: le anomalie si contano e
   non si scrivono una per una, e il freno sul disco vale anche per `eve.json`.
---

### [x] Task S0 — Chiudere la prova

Verifica: `qm status 117` su DA-PX-03 → «Configuration file … 117.conf does not exist»; `tc filter show dev tap114i1 egress` → vuoto (09/12 17:15). Zeek 9.0.2 c'è per Debian 13; insieme a Suricata: 7% di una vCPU, 1 GB, perdite 0 e 0,19%.

**Cosa fare** (macchine: nodo `root@192.168.40.3`, VM di prova `root@192.168.4.197`):

1. Dopo le 12:17 del 09/12 (ora italiana) leggere sulla 117 `/root/faseB/carico.log` e `/var/log/suricata-b/eve.json`:
   pacchetti visti e persi (ultimo evento `stats`), CPU nell'ora di punta (differenza di `cpu_s` fra due righe a
   5 minuti, divisa per 300), RAM massima, megabyte al giorno, avvisi per firma (prime 30), anomalie di flusso.
2. Sulla stessa 117: installare Zeek LTS 9.0.1 come fa `collector-traffico/installa.sh` e vedere se il repository
   c'è per Debian 13. Se c'è, far girare Zeek e Suricata insieme sulla copia per un'ora, con la VM portata a
   2 vCPU e 4 GB (`qm set 117 --cores 2`), e leggere CPU, RAM e perdite di tutti e due.
3. Scrivere i numeri nella spec §7 bis e correggere la tabella §4.2.
4. Togliere: sul nodo `/root/suricata-prova-copia.sh togli`, poi `qm stop 117 && qm destroy 117`.

**Se Zeek non c'è per Debian 13**: fermarsi e portare a Riccardo le due strade (Suricata in Docker su Debian 12,
oppure Zeek compilato). Il resto del piano non parte.

**Verifica:** `ssh root@192.168.40.3 'qm status 117; tc filter show dev tap114i1 egress'` → VM assente, nessun filtro.
**Commit:** `Prova di Suricata: numeri delle 24 ore e chiusura` (solo spec e `TASKS.md`).

### [x] Task S1 — Suricata nell'installatore

Verifica (09/12, VM di banco 117 su DA-PX-03, Debian 13 pulita, 2 vCPU, 4 GB): `bash installa.sh --profilo avanzato ens19` → esce 0; `systemctl is-active zeek-collector collector-traffico collector-ascolto suricata-collector suricata-regole.timer` → tutti `active`; regole 64.395 accese, 0 `drop`/`reject`, 0 «SURICATA …»; «Engine started» nel registro. **Non provato**: l'installatore su Debian 12 e su un collector già installato; il freno sul disco con Suricata; la presa di comando (`/run/suricata` è vuota: `suricatasc` non risponde, da sistemare in S3 se serve `ruleset-stats`).

**File:** modifica `collector-traffico/installa.sh`; crea `collector-traffico/suricata/sonda.yaml`,
`collector-traffico/suricata/disable.conf`, `collector-traffico/suricata/modify.conf`,
`collector-traffico/suricata-collector.service`, `collector-traffico/suricata-regole.service`,
`collector-traffico/suricata-regole.timer`; modifica `collector-traffico/zeek-freno.service` (o lo script che chiama).

**Cosa fare:**

- `installa.sh`: variabile `SURICATA_VERSIONE=1:8.0.8-1~bpo13+2` accanto a `ZEEK_VERSIONE`. **Prima di tutto (difetto del 09/12)**: `ZEEK_VERSIONE=9.0.2-0` e `ZEEK_REPO` scelto da `VERSION_ID` (`Debian_12` o `Debian_13`); il repository tiene solo l'ultima versione, quindi se la versione chiesta non c'è l'installatore si ferma dicendo quale c'è, non con l'errore di apt. Nel ramo
  `PROFILO=avanzato`: se `VERSION_ID` di `/etc/os-release` è `13` e ci sono almeno 2 vCPU e 3800 MB, aggiunge
  `trixie-backports`, installa `suricata=$SURICATA_VERSIONE` e `suricata-update`, `apt-mark hold suricata`, spegne il
  servizio del pacchetto (`systemctl disable --now suricata`) e scrive `SURICATA=1` in `collector.env`. Altrimenti
  scrive `SURICATA=0` e stampa il motivo («Suricata vuole Debian 13» oppure «servono 2 vCPU e 4 GB»). `SURICATA=0`
  già presente in `collector.env` non si tocca: chi l'ha spento a mano resta spento.
- `suricata/sonda.yaml`, passato con `--include`: `af-packet` sulla scheda in copia (`cluster-id: 98`,
  `cluster_flow`, `tpacket-v3: yes`), `run-as` utente `suricata`, `default-log-dir: /var/lib/collector-traffico/suricata`,
  `security.lua.allow-rules: false`, `stats.interval: 60`, e una sola uscita `eve-log` coi tipi: `alert` (con
  `payload: no`, `payload-printable: no`, `packet: no`, `metadata.app-layer: false`, `metadata.flow: false`,
  `metadata.rule.metadata: true`, `metadata.rule.raw: false`), `anomaly`, `stats`. Nient'altro. È la configurazione
  provata sulla 117 (`/etc/suricata/prova-b.yaml`) meno `tls`, `quic`, `ssh`, `dhcp`.
- `suricata/disable.conf`, di serie: `group:decoder-events.rules`, `group:stream-events.rules`,
  `group:app-layer-events.rules`, `group:http-events.rules`, `group:tls-events.rules`, `group:smtp-events.rules`,
  `group:dns-events.rules` (sono i 361.797 avvisi su 362.129 della fase A: restano come anomalie, non come avvisi). In più i tre avvisi STUN `2016149`, `2016150`, `2033078` (26 mila in 11 ore nella fase B, traffico normale di VPN). Nella prova del 09/12 la riga usata è stata `re:msg:"SURICATA ` più `2071656` (relay Tailscale): 404 regole spente, avvisi da ~700 a ~4 al minuto.
- `suricata/modify.conf`: `re:. ^(drop|reject) alert` (ogni regola che blocca diventa un avviso).
- `suricata-collector.service`: `ExecCondition` su `SURICATA=1`, `ExecStart=/usr/bin/suricata -c /etc/suricata/suricata.yaml
  --include /etc/collector-traffico/suricata/sonda.yaml --af-packet=${SCHEDA}`, `Restart=on-failure`.
- `suricata-regole.timer`: una volta al giorno a un minuto casuale; il servizio fa `suricata-update --no-reload
  --disable-conf … --modify-conf …`, poi `suricata -T`, e solo se passa `suricatasc -c ruleset-reload-nonblocking`.
  Fonti accese all'installazione: `et/open`, `sslbl/ssl-fp-blacklist`, `sslbl/ja3-fingerprints`.
- Freno sul disco: lo stesso controllo di Zeek ferma anche `suricata-collector` sopra il 70% e lo fa ripartire sotto il 50%.

**Interfacce (per S2):** `eve.json` in `/var/lib/collector-traffico/suricata/`; `SURICATA` in `collector.env`.
**Verifica:** su una Debian 13 pulita del banco (PX-NAS) `bash installa.sh --profilo avanzato` → `systemctl is-active
suricata-collector` dice `active`, `grep -cE '^(drop|reject)' /var/lib/suricata/rules/suricata.rules` dice `0`; su
`collector-banco` (Debian 12) lo stesso comando stampa «Suricata vuole Debian 13» e Zeek resta attivo.
**Commit:** `Collector: Suricata 8.0.8 nel profilo avanzato (Debian 13)`.

### [x] Task S2 — Adattatore EVE e `/v1/avvisi`

Verifica (09/12): `python3 -m unittest discover -s tests` → 159 verdi. Sulla VM di banco 117 con la copia del traffico vero, tre finestre: `/v1/avvisi` → 82 righe aggregate (gravità 2 e 3), `/v1/stato` → `suricata: "attivo"`, 3,2 milioni di pacchetti visti, persi lo 0,46%, `eve_scartati: 0`; i file `eve-<ora>.json` vengono letti e cancellati a ogni giro. Memoria: Suricata 649 MB, Zeek 187 MB, collector 42 MB. **Scostamento**: niente rinomina e SIGHUP (il collector non può mandare segnali a Suricata): Suricata ruota da solo ogni 5 minuti con l'ora nel nome del file. **Visto**: con le regole «SURICATA …» spente le anomalie di flusso `stream.*` non compaiono più fra gli eventi, restano solo quelle di protocollo.

**File:** crea `collector-traffico/collector/eve_adattatore.py`, `collector-traffico/tests/test_eve_adattatore.py`,
`collector-traffico/tests/dati/eve/eve-banco.json` (una cattura di prova letta con la configurazione di S1, senza dati
di clienti); modifica `collector/archivio.py`, `collector/api.py`, `collector/__main__.py`, `collector/__init__.py`
(`VERSIONE = "0.6.0"`), `tests/test_api.py` (solo casi in più).

**Interfacce prodotte:**

```python
# archivio.py
CREATE TABLE IF NOT EXISTS avviso (
  seq INTEGER PRIMARY KEY AUTOINCREMENT, inizio TEXT NOT NULL, durata_s INTEGER NOT NULL,
  sid INTEGER NOT NULL, gid INTEGER NOT NULL, rev INTEGER NOT NULL, gravita INTEGER NOT NULL,
  client TEXT NOT NULL, server TEXT NOT NULL, proto INTEGER NOT NULL, porta INTEGER NOT NULL,
  verso TEXT NOT NULL, app_proto TEXT NOT NULL DEFAULT '', volte INTEGER NOT NULL);
def scrivi_avvisi(db, inizio: str, righe: list[dict]) -> None
def leggi_avvisi(db, dopo: int, limite: int) -> tuple[list[dict], int, bool, bool]
# eve_adattatore.py
CAMPI_AMMESSI: frozenset[str]          # l'elenco chiuso dei campi che si copiano
def piega(righe_eve, inizio: str) -> tuple[list[dict], dict]   # (avvisi aggregati, contatori)
def gira(db, cartella: str) -> None    # legge eve.json a righe, scrive, ruota; chiamato a ogni finestra
```

**Cosa fare:** `gira` rinomina `eve.json` in `eve.<ora>.json`, manda `SIGHUP` a Suricata (che così riapre
il file), legge il file rinominato **riga per riga** e lo cancella. `piega`
aggrega per `(sid, client, server, proto, porta)` nella finestra di 5 minuti con `volte`; client è chi apre (dal
campo `direction` e da `src`/`dest`). Copia **solo** i campi di `CAMPI_AMMESSI`. Il testo della firma non sta nella
riga (lo dà `/v1/firme`, S3). Gli eventi `anomaly` si contano per nome e vanno in `stato` (`anomalie_flusso`), non
si elencano. Dall'ultimo `stats`: `capture.kernel_packets` e `capture.kernel_drops` in `stato`
(`suricata_visti`, `suricata_persi`). Una riga che non è JSON va in `scartati/` e alza `eve_scartati`. Tetto: 5.000
righe per finestra, oltre si tengono le più gravi e `finestra_tagliata` lo dice. `api.py`: `"/v1/avvisi":
archivio.leggi_avvisi` in `LETTURE`; in `/v1/stato` i campi `suricata` (`"attivo"`, `"spento"`, `"assente"`),
`versione_suricata`, `suricata_visti`, `suricata_persi`, `eve_scartati`. Potatura a 7 giorni come le altre tabelle. **Difetto del 09/12 (PX-04 fermo, 6 GB in `scartati/`)**: `scartati/` si sfoltisce (al massimo 200 MB, i più vecchi via) e conta nel freno del disco.

**Verifica:** `cd collector-traffico && python3 -m unittest tests.test_eve_adattatore tests.test_api` → verdi. Le
prove coprono: aggregazione, campo fuori elenco non copiato, riga rotta scartata e contata, tetto.
**Commit:** `Collector: avvisi di Suricata nell'archivio e in /v1/avvisi`.

### [x] Task S3 — Gettone di scrittura e regole (livello completo)

Verifica (09/12): `python3 -m unittest discover -s tests` → 219 verdi; prova vista rossa (tolto il controllo dell'esito di `suricata -T` → la prova «niente cambia» fallisce; rimesso → verde). Sulla VM di banco 117 col Suricata vero: gettone di lettura su `PUT` → 401; regola `drop` e `re:` → 422 col motivo; documento buono → applicato in ~45 s col riavvio (`caricate: 64396, fallite: 0`); insieme che non passa `suricata -T` → regole di prima, nessun riavvio, errore nello stato (capitato davvero: il file incluso cancellava `EXTERNAL_NET`); collegamento simbolico a `/etc/shadow` e FIFO al posto di `richiesta.json` → rifiutati, permessi di `/etc/shadow` invariati; stessa versione rimandata → 409. Una revisione: 1 bloccante (root scriveva lo stato in una cartella del collector) e 7 altri rilievi, tutti corretti (commit `abcf3c18`).
**Scostamenti**: chi riceve (utente `collector`) e chi applica (root, unità `.path`) sono separati; lo stato sta in `/var/lib/collector-regole/` (di root); `re:` dal documento è sempre rifiutato; dopo l'applicazione si riavvia. **Diverso dal piano, deciso da Riccardo il 09/12 («Sì, può»)**: una voce in `accese` riaccende una regola spenta dal `disable.conf` di serie (provato con lo STUN `2016149`); la riga che trasforma `drop`/`reject` in `alert` invece non si scavalca (0 regole che bloccano dopo ogni applicazione). **Non provato**: SIGTERM vero a metà applicazione; cambio di fonti con ripristino; il riavvio della macchina con una richiesta in sospeso. **Fuori da questo lavoro**: il server dell'API non ha tempi massimi sui socket (c'era già).

**File:** crea `collector-traffico/collector/regole.py`, `collector-traffico/tests/test_regole.py`; modifica
`collector/api.py`, `collector/archivio.py`, `installa.sh`, `README.md` (sezione «API»).

**Interfacce prodotte:**

```
GETTONE_SCRITTURA in collector.env (generato da installa.sh, 32 byte in esadecimale, stampato una volta sola)
PUT  /v1/regole/scelte    Authorization: Bearer <GETTONE_SCRITTURA>
     corpo: {"versione": <intero>, "home_net": ["192.0.2.0/24"], "fonti": ["et/open", ...],
             "spente": ["2019401", "group:emerging-info.rules"], "accese": [...],
             "soglie": [{"sid": 2002087, "tipo": "limit", "per": "by_src", "volte": 1, "secondi": 3600}],
             "soppressioni": [{"sid": 2003614, "per": "by_src", "ip": "192.0.2.10"}],
             "nostre": ["alert tcp ... (msg:\"...\"; sid:1000001; rev:1;)"]}
     risposta: 202 {"versione": n, "stato": "in_applicazione"}
GET  /v1/regole/stato     (gettone di lettura) → {"versione_chiesta", "versione_applicata", "applicata_il",
     "caricate", "fallite", "errore", "ultimo_scaricamento", "in_applicazione": bool}
GET  /v1/firme?dopo=&limite=   (gettone di lettura) → righe {seq, sid, rev, testo, categoria, gravita, fonte, accesa}
```

**Cosa fare:**

- `api.py`: `do_PUT` e `do_DELETE`. Le rotte di scrittura accettano **solo** il gettone di scrittura (confronto con
  `hmac.compare_digest`); senza `GETTONE_SCRITTURA` in `collector.env` rispondono 404 come se non esistessero. Il
  gettone di lettura su una rotta di scrittura dà 401. Corpo massimo 1 MB.
- `regole.py`: `valida(documento) -> list[str]` (errori; elenco vuoto = buono). Rifiuta: `home_net` vuoto o non
  CIDR; `fonti` fuori da un elenco chiuso (`et/open`, `sslbl/ssl-fp-blacklist`, `sslbl/ja3-fingerprints`,
  `oisf/trafficid`, `stamus/lateral`, `ptrules/open`); una riga di `spente` che spegne tutto (`re:.`, `re:.*`);
  `nostre` con azione diversa da `alert`, con `lua:`/`luajit:`, con `sid` sotto 1.000.000, o più di 200 regole; ogni
  testo con un a capo o un carattere di controllo.
- `applica(documento)`: scrive i quattro file in una cartella temporanea, poi `suricata-update` con quei file,
  poi `suricata -T`. **Se passa**: rinomina la cartella al posto di quella viva, **riavvia** `suricata-collector` (non la ricarica a caldo: caso 6),
  aspetta `ruleset-stats`, scrive `versione_applicata`. **Se non passa**: la cartella viva non si tocca, `errore`
  porta le prime 500 lettere dell'uscita di `suricata -T`, `versione_applicata` resta quella di prima. Un'applicazione
  alla volta: un secondo `PUT` mentre gira risponde 409.
- `/v1/firme`: dopo ogni applicazione riuscita si rilegge `suricata.rules` e si aggiorna la tabella `firma`
  (una riga cambia `seq` solo se cambiano `rev`, `accesa` o il testo).

**Verifica (vista rossa obbligatoria):** `python3 -m unittest tests.test_regole`. Casi: gettone di lettura su `PUT`
→ 401; senza `GETTONE_SCRITTURA` → 404; documento con una regola `drop` → rifiutato; documento valido ma che fa
fallire `suricata -T` (doppio di prova) → regole di prima intatte ed `errore` pieno. La prova dell'ultima va vista
fallire togliendo il controllo dell'esito di `suricata -T`, e il fatto si scrive nel Registro.
**Revisione:** una, del ramo, su `api.py` e `regole.py` (esecuzione di comandi con testo che viene da fuori: nessuna
stringa del documento deve arrivare a una shell; solo liste di argomenti).
**Commit:** `Collector: regole di Suricata da remoto, col gettone di scrittura`.

### [x] Task S4 — IPAM legge gli avvisi

Verifica (09/12, commit `e474f529`): `node --import tsx --test "src/lib/traffico/__tests__/*.test.ts"` → 98 verdi (6 nuove); `tsc --noEmit` → 0 errori. Il progetto non usa vitest: le prove sono `node --test`. Le sonde note accettavano già indirizzi qualsiasi (`/api/traffico/sonde`): nessuna impostazione nuova. Il gruppo (`avviso`/`informativa`) si calcola in `gruppoAvviso`. **Non provato**: la lettura da un collector vero e le firme con righe vere.

**File:** crea `src/lib/traffico/avvisi.ts`, `src/lib/traffico/__tests__/avvisi.test.ts`,
`src/app/api/traffico/avvisi/route.ts`; modifica `src/lib/traffico/schema.ts`, `src/lib/traffico/lettura.ts`
(solo l'aggiunta della pagina `/v1/avvisi` e `/v1/firme`), `src/lib/traffico/frasi.ts`.

**Interfacce prodotte:**

```sql
CREATE TABLE IF NOT EXISTS traffico_avvisi (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sid INTEGER NOT NULL, gid INTEGER NOT NULL, gravita INTEGER NOT NULL,
  client TEXT NOT NULL, server TEXT NOT NULL, proto INTEGER NOT NULL, porta INTEGER NOT NULL, verso TEXT NOT NULL,
  app_proto TEXT NOT NULL DEFAULT '', prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
  volte INTEGER NOT NULL, stato TEXT NOT NULL DEFAULT 'nuovo', UNIQUE (sid, gid, client, server, proto, porta));
CREATE TABLE IF NOT EXISTS traffico_firme (
  sid INTEGER PRIMARY KEY, rev INTEGER NOT NULL, testo TEXT NOT NULL, categoria TEXT NOT NULL,
  gravita INTEGER NOT NULL, fonte TEXT NOT NULL, accesa INTEGER NOT NULL, aggiornata TEXT NOT NULL);
ALTER TABLE traffico_collector ADD COLUMN cursore_avvisi INTEGER NOT NULL DEFAULT 0;
ALTER TABLE traffico_collector ADD COLUMN cursore_firme INTEGER NOT NULL DEFAULT 0;
```
```ts
export function avvisoValido(r: AvvisoCollector): boolean
export function registraAvvisi(d: Database, collectorId: number, righe: AvvisoCollector[]): void
export function elencoAvvisi(d: Database, o: { giorni: number; gravita?: number; cerca?: string; pagina?: number }): ElencoAvvisi
export function segnaAvviso(d: Database, id: number, stato: "visto" | "falso_positivo" | "chiuso"): boolean
```

**Cosa fare:** `registraAvvisi` scarta le righe non valide (IP, intervalli, `verso` in un elenco), **scarta gli
avvisi il cui client è una sonda nota** (`sonde.ts`) o un indirizzo di IPAM stesso (nella fase B l'hub e da-radard, `192.168.4.45`, facevano da soli un terzo degli avvisi: le sonde note devono poter contenere anche macchine che non sono IPAM), e per la stessa chiave prende il
**massimo** di `volte` fra collector nella stessa finestra, poi somma fra finestre. La lettura sta nello stesso giro
di `sincronizzaTraffico`, stessa transazione di cursore e righe. Un collector senza Suricata (`/v1/stato.suricata`
diverso da `attivo`) non si interroga su `/v1/avvisi`. Rotta `GET /api/traffico/avvisi` con `requireAuth`, `PUT`
per lo stato con `requireAdmin`. Sfoltimento a 90 giorni.

**Verifica:** `npx vitest run src/lib/traffico/__tests__/avvisi.test.ts` → verde: sonda nota esclusa, massimo fra
due collector, riga non valida scartata, errore a metà pagina che non sposta il cursore.
**Commit:** `Traffico: avvisi di rete letti dal collector`.

### [x] Task S5 — IPAM gestisce le regole

Verifica (09/12, commit `9430dce2`): `node --import tsx --test "src/lib/traffico/__tests__/*.test.ts"` → 108 verdi (10 nuove); `tsc --noEmit` → 0 errori. Gettone di scrittura cifrato come quello di lettura, mai restituito. L'invio non parte mai da solo. **Non provato**: l'invio a un collector vero (solo collector finti); le rotte chiamate davvero. **Mancante**: il registro delle azioni (nelle rotte del traffico non ce n'è uno).

**File:** crea `src/lib/traffico/regole.ts`, `src/lib/traffico/__tests__/regole.test.ts`,
`src/app/api/traffico/regole/route.ts`; modifica `src/lib/traffico/collector-client.ts` (aggiunge `collectorPut`
e `collectorDelete`, stessa apertura con l'impronta), `src/lib/traffico/schema.ts`, `src/lib/traffico/lettura.ts`
(`gettone_scrittura_enc` in `traffico_collector`, cifrato con `encrypt` di `@/lib/crypto`).

**Interfacce prodotte:**

```ts
export async function collectorPut<T>(c: CollectorAccesso, percorso: string, corpo: unknown): Promise<T>
export async function collectorDelete<T>(c: CollectorAccesso, percorso: string): Promise<T>
export function documentoRegole(d: Database): DocumentoRegole           // dalle scelte salvate + HOME_NET dalle reti di IPAM
export async function mandaRegole(collectorId: number): Promise<{ stato: "in_applicazione" | "errore"; errore?: string }>
export async function rileggiStatoRegole(collectorId: number): Promise<StatoRegole>
```
Tabelle `traffico_regole_scelte` (id, tipo `spegni|accendi|soglia|soppressione|nostra`, selettore, valore, nota,
autore, creata) e `traffico_regole_stato` (collector_id, versione_chiesta, versione_applicata, applicata_il,
caricate, fallite, errore).

**Cosa fare:** ogni cambio di una scelta alza la versione e chiama `mandaRegole` per ogni collector con Suricata;
il giro dei 5 minuti chiama `rileggiStatoRegole`. La rotta risponde «in applicazione» finché `versione_applicata`
non è quella chiesta (la ricarica dura circa 16 secondi: misura della fase A). `HOME_NET` sono le reti censite in
IPAM; se non ce n'è nessuna non si manda niente e lo si dice. Ogni cambio scrive autore e ora nella riga della scelta.
`requireAdmin` su tutto ciò che scrive.

**Verifica:** `npx vitest run src/lib/traffico/__tests__/regole.test.ts` → verde: documento generato dalle scelte,
`HOME_NET` vuoto non manda, impronta diversa non manda il gettone (prova che c'è già per `collectorGet`, ripetuta per
`collectorPut`), stato «applicata» solo dopo la rilettura.
**Commit:** `Traffico: regole di Suricata gestite da IPAM`.

### [x] Task S6 — Pagine «Avvisi di rete» e «Regole»

Verifica (09/12, commit `774fdfb5`): tavola approvata da Riccardo; `tsc` 0 errori, 108 prove verdi; una schermata a 1920 per pagina sull'hub di prova, con la VM di banco 117 registrata come sonda «Banco Suricata (prova)» (182 avvisi veri letti, 63 da guardare, 119 informative; firme lette a pagine, 40.000 su ~64.800 al primo giro). **Mancante**: riquadro nella scheda dell'host e riga del collector (fuori dalla tavola); i clic che scrivono non provati sull'hub. **Difetti visti**, in `TASKS.md`.

**Prima del codice:** tavola grafica resa (non testo), oggetto per oggetto, a Riccardo. Riccardo è daltonico: la
gravità si distingue per forma e luminanza, non per tinta. Il task parte quando la tavola è approvata.
**File:** crea `src/app/(dashboard)/traffico/avvisi/page.tsx`, `src/app/(dashboard)/traffico/regole/page.tsx` e i
loro componenti; modifica il menu (due voci sotto Network: una pagina con un dato suo sta nel menu, criterio del
01/12), `src/components/scheda/traffico-host.tsx` (riquadro «Avvisi di rete» dell'host), la riga del collector
(profilo, versione di Suricata, regole caricate e fallite, pacchetti persi).
**Cosa mostrano:** quello elencato nella spec §6.5, punti 1, 2, 3, 4 (le fonti stanno dentro «Regole») e 5.
Da ogni riga di avviso: «Spegni questa regola», «Solo una volta all'ora», «Mai per questo host», che scrivono una
scelta di S5. «Esporta» come nelle altre liste (gli avvisi non sono riservati).
**Verifica:** una schermata a 1920 per pagina, coi dati dell'ufficio sull'hub di prova.
**Commit:** `Traffico: pagine Avvisi di rete e Regole`.

### [x] Task S7 — Collector: valori riservati (zona rossa, livello completo)

Verifica (09-10/12, commit `82ce752c` e `0cf8dd77`): `python3 -m unittest discover -s tests` → 254 verdi. **Prova vista rossa**: con `cifra` che restituisce il valore com'è la non-fuga fallisce (valore nel `-wal`); rimessa → verde. Una revisione: nessuna fuga; 1 bloccante (la rotta della chiave non era collegata in `__main__`: sempre 404) e 5 rilievi, tutti corretti. Sulla VM di banco 117 (Debian 13, collector 0.8.0): gettone di lettura su `PUT`/`DELETE` → 401; chiave privata → 422; chiave buona → acceso; cattura di prova rimandata sulla scheda in ascolto → righe di tutti e cinque i tipi, i due valori inventati decifrati con la chiave privata di prova; nessun valore in chiaro (testo, base64, esadecimale) sotto `/var/lib/collector-traffico`, `/var/log`, `/tmp` né nel registro di sistema; `DELETE` → 0 righe e nessun testo cifrato rimasto su disco; stessa versione dopo `DELETE` → 409.
**Scostamenti**: `versione_chiave` nelle righe e nella chiave unica; limiti PRIMA di cifrare (5 cifrature al secondo, 50 valori al giorno per coppia, 2.000 righe al giorno); la versione della chiave non si riusa mai, nemmeno dopo `DELETE` (IPAM deve proporla sempre crescente); il nome utente resta in memoria al più ~35 s in attesa della password. **Fatto da sapere**: la VM di banco riceve la copia del traffico vero dell'ufficio, quindi nei ~50 secondi di accensione ha cifrato anche valori veri (26 righe); cancellati col `DELETE`, chiave privata di prova tolta. **Non provato**: carico; traffico vero protocollo per protocollo (comandi spezzati, IMAP coi letterali).

**File:** crea `collector-traffico/collector/riservati.py`, `collector-traffico/tests/test_riservati.py`,
`collector-traffico/tests/dati/riservati-banco.pcap` (cattura del banco con valori inventati: gli stessi di
`test_non_fuga.py`, `Prova-Segreto-7731` e `comunita-di-prova-7731`); modifica `collector/controlli.py`,
`collector/ascolto.py`, `collector/profili.py`, `collector/archivio.py`, `collector/api.py`.

**Come funziona:**

- **Chi legge il valore**: sempre `collector-ascolto`, in tutti e due i profili, perché lo ha in memoria e non
  scrive registri. Zeek e Suricata continuano a non scriverlo. In `profili.py` un elenco nuovo
  `RISERVATI = ("chiaro_ftp", "chiaro_posta", "chiaro_http_basic", "chiaro_ldap", "snmp_vecchio")` e
  `ascolto_legge_valore(tipo) -> bool`: nel profilo avanzato `ascolto` apre quei protocolli **solo** per il valore,
  senza scrivere il fatto (che resta a Zeek: un controllo esce da una fonte sola).
- **Cosa si prende**: FTP (`USER` e `PASS`), POP3 (`USER`/`PASS`), IMAP (`LOGIN`), SMTP (`AUTH PLAIN` e `AUTH LOGIN`),
  HTTP `Authorization: Basic`, LDAP bind semplice (nome e password), SNMP v1/v2c (comunità). **Fuori**: Telnet
  (un tasto per pacchetto), moduli web (`pass=` nel corpo), hash NTLM e biglietti Kerberos (non sono valori in chiaro).
- **Acceso solo se c'è la chiave**: `PUT /v1/riservati/chiave` (gettone di scrittura) con
  `{"versione": n, "chiave_pubblica": "<PEM RSA 3072>", "sale": "<64 esadecimali>"}`. Senza chiave `riservati.py`
  non legge niente (spento di serie, chiuso se manca). `DELETE /v1/riservati/chiave` toglie chiave e sale e
  **svuota la tabella** nella stessa transazione.
- **Cifratura**: `cifra(valore: bytes) -> str` lancia `["openssl", "pkeyutl", "-encrypt", "-pubin", "-inkey", <file>,
  "-pkeyopt", "rsa_padding_mode:oaep", "-pkeyopt", "rsa_oaep_md:sha256"]` col valore **allo stdin** e restituisce il
  risultato in base64. Si cifra il JSON `{"u": utente, "v": valore}`. Oltre 300 byte: niente valore,
  `troppo_lungo = 1`. L'appliance ha solo la chiave pubblica: **non può rileggere** ciò che ha scritto.
- **Impronta**: `hmac.new(sale, valore, "sha256").hexdigest()[:32]`. Serve a IPAM per dire «lo stesso valore su N
  host» senza leggerlo. `noto = 1` se il valore è in un elenco corto di valori di serie (`public`, `private`,
  `admin`, `password`, vuoto): lì si può dire qual è senza rivelare niente di segreto.
- **Tabella**:
  ```sql
  CREATE TABLE IF NOT EXISTS riservato (
    seq INTEGER PRIMARY KEY AUTOINCREMENT, giorno TEXT NOT NULL, visto TEXT NOT NULL, tipo TEXT NOT NULL,
    client TEXT NOT NULL, server TEXT NOT NULL, porta INTEGER NOT NULL, impronta TEXT NOT NULL,
    noto INTEGER NOT NULL, troppo_lungo INTEGER NOT NULL, cifrato TEXT NOT NULL, volte INTEGER NOT NULL,
    UNIQUE (giorno, tipo, client, server, porta, impronta));
  ```
  Stesso valore fra gli stessi due host nello stesso giorno: una riga, `volte` che sale e `seq` nuovo.
- **API**: `GET /v1/riservati?dopo=&limite=` (gettone di lettura; vuota senza chiave). In `/v1/stato`:
  `riservati: {"acceso": bool, "versione": n}`. Mai la chiave, mai il sale.
- Regole dure, come `accessi.py`: mai un valore nei log o negli errori; un valore con caratteri non stampabili si
  scarta intero; tetto di 2.000 righe per giorno; potatura a 7 giorni (IPAM li ha già letti).

**Verifica (vista rossa obbligatoria):**

- `tests/test_riservati.py`: (1) senza chiave, dalla cattura non esce nessuna riga; (2) con una chiave di prova
  generata nella prova stessa, le righe ci sono e **decifrate con la chiave privata di prova** danno i valori
  inventati; (3) **non-fuga**: i valori inventati, anche in base64, non compaiono in chiaro in nessun file della
  cartella di lavoro (archivio compreso); (4) `DELETE` svuota; (5) valore lungo → `troppo_lungo`.
- La (3) va **vista fallire**: si esegue una volta con `cifra` sostituita da una funzione che restituisce il
  valore com'è, deve diventare rossa; poi si rimette. Il fatto si scrive nel Registro.
- `python3 -m unittest tests.test_non_fuga tests.test_profili` → verdi **senza modifiche** a quelle prove (salvo
  l'elenco `RISERVATI` aggiunto a `test_profili.py` come caso in più).

**Revisione:** una, del ramo, su `riservati.py`, `api.py` e sulle chiamate a `openssl`.
**Commit:** `Collector: valori riservati cifrati con la chiave del cliente (spenti di serie)`.

### [x] Task S8 — IPAM: interruttore, archivio, «Mostra» (zona rossa, livello completo)

Verifica (10/12, commit `f084fdc5`, `1b73c8cd`, `4f1d73d9`): prove del traffico e del reset 153 verdi più la prova dell'orologio; `tsc` 0 errori. **Prova vista rossa**: restituzione del valore spostata prima della scrittura del registro → «registro che non si scrive → il valore non esce» rossa; rimessa → verde, file identico. Una revisione: niente sul requisito «nessun valore senza riga di registro»; 7 rilievi corretti. **Dall'hub di prova con la sonda di banco** (copia del traffico vero fermata prima, rimessa dopo): motivo corto → 400 su accensione e su «Mostra»; accensione → sonda di banco accesa, le sei dell'ufficio «da accendere» (non hanno il gettone di scrittura: restano spente); cattura inventata → 7 righe dei cinque tipi lette dall'hub; elenco senza `cifrato` e senza valori; «Mostra» → i due valori inventati, due righe `mostra/riuscita` nel registro; registro senza valori; spegnimento → 0 righe, sonda spenta, registro intatto; nessun valore né chiave privata in chiaro nei dati e nel registro di sistema dell'hub.
**Scostamenti**: chiave privata e sale in una tabella loro (`traffico_riservati_chiavi`), non nelle impostazioni; **niente cambio di chiave automatico** (era nel primo commit, tolto dopo la revisione: una sonda poteva provocarlo a ripetizione); la sonda non decide versioni né date (`versioneAmmessa`, `letta_il`, tetto di 20.000 righe per sonda); **la versione della chiave nasce dall'orologio** (minuti dal 2026-01-01): sul banco una sonda già usata con un numero più alto rifiutava per sempre un IPAM ripartito da 1; il reset del cliente tiene il registro. **Limiti noti, da scrivere nel manuale (S9)**: il backup dell'installazione contiene database e chiave dell'installazione, quindi chi lo apre decifra senza riga di registro; spegnere non cancella le copie nei backup già fatti; dopo un reset del cliente le sonde restano accese con una chiave di cui nessuno ha più la privata (cifrano a vuoto) finché non si ricollegano e si spengono. **Non provato**: spegnimento durante un giro di lettura su macchine vere; due sonde accese insieme.

**File:** crea `src/lib/traffico/riservati.ts`, `src/lib/traffico/__tests__/riservati.test.ts`,
`src/app/api/traffico/riservati/route.ts`, `src/app/api/traffico/riservati/[id]/mostra/route.ts`,
`src/app/api/traffico/riservati/richieste/route.ts`; modifica `src/lib/traffico/schema.ts`,
`src/lib/traffico/lettura.ts` (lettura di `/v1/riservati` solo a interruttore acceso, come `/v1/accessi`).

**Interfacce prodotte:**

```sql
CREATE TABLE IF NOT EXISTS traffico_riservati (
  id INTEGER PRIMARY KEY AUTOINCREMENT, tipo TEXT NOT NULL, client TEXT NOT NULL, server TEXT NOT NULL,
  porta INTEGER NOT NULL, impronta TEXT NOT NULL, noto INTEGER NOT NULL, troppo_lungo INTEGER NOT NULL,
  cifrato TEXT NOT NULL, versione_chiave INTEGER NOT NULL, collector_id INTEGER NOT NULL,
  volte INTEGER NOT NULL, prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
  UNIQUE (tipo, client, server, porta, impronta, collector_id));
CREATE TABLE IF NOT EXISTS traffico_riservati_richieste (
  id INTEGER PRIMARY KEY AUTOINCREMENT, quando TEXT NOT NULL, azione TEXT NOT NULL,   -- mostra | accensione | spegnimento
  utente_id INTEGER NOT NULL, utente_nome TEXT NOT NULL, motivo TEXT NOT NULL, esito TEXT NOT NULL,  -- riuscita | fallita
  tipo TEXT NOT NULL DEFAULT '', client TEXT NOT NULL DEFAULT '', server TEXT NOT NULL DEFAULT '',
  porta INTEGER NOT NULL DEFAULT 0, impronta TEXT NOT NULL DEFAULT '');
CREATE TRIGGER IF NOT EXISTS traffico_riservati_richieste_no_update BEFORE UPDATE ON traffico_riservati_richieste
  BEGIN SELECT RAISE(ABORT, 'registro delle richieste: non si modifica'); END;
CREATE TRIGGER IF NOT EXISTS traffico_riservati_richieste_no_delete BEFORE DELETE ON traffico_riservati_richieste
  BEGIN SELECT RAISE(ABORT, 'registro delle richieste: non si cancella'); END;
```
```ts
export const GIORNI_RISERVATI = 30;
export function riservatiAccesi(): boolean
export async function accendiRiservati(chi: Attore, motivo: string): Promise<void>   // genera chiave e sale, li manda ai collector
export async function spegniRiservati(chi: Attore, motivo: string): Promise<void>    // DELETE sui collector, svuota traffico_riservati
export function registraRiservati(d: Database, collectorId: number, righe: RiservatoCollector[]): void
export function elencoRiservati(d: Database, o: { cerca?: string; pagina?: number }): ElencoRiservati  // MAI `cifrato`
export function mostraRiservato(d: Database, id: number, chi: Attore, motivo: string): { utente: string; valore: string }
export function elencoRichieste(d: Database, pagina?: number): Richiesta[]
```

**Cosa fare:**

- **Accensione**: `crypto.generateKeyPairSync("rsa", { modulusLength: 3072 })`; la chiave privata in PEM si salva
  cifrata con `encrypt` di `@/lib/crypto` nell'impostazione del cliente `traffico_riservati_chiave_enc`, il sale
  (32 byte casuali) in `traffico_riservati_sale_enc`, la versione in `traffico_riservati_versione`. Poi
  `collectorPut(…, "/v1/riservati/chiave", …)` a ogni collector attivo col gettone di scrittura. Un collector che non
  risponde resta «da accendere» e si riprova al giro dopo; non è un errore muto: la pagina lo dice. Una riga
  `accensione` nel registro, col motivo (obbligatorio, almeno 10 lettere).
- **Spegnimento**: `collectorDelete` a tutti, `DELETE FROM traffico_riservati`, riga `spegnimento`. La chiave
  privata si butta. Il registro resta.
- **`mostraRiservato`**: in **una transazione** scrive la riga del registro e solo dopo restituisce il valore. Se la
  riga non si scrive, il valore non esce. Decifra con `crypto.privateDecrypt` (OAEP, SHA-256). Chiave di versione
  diversa o decifratura fallita: riga con esito `fallita` ed errore «cifrato con una chiave che non c'è più».
  Motivo sotto le 10 lettere: rifiutato **prima** di toccare la chiave, senza riga.
- **`elencoRiservati`**: tipo, client, server, porta, volte, prima e ultima vista, `noto`, `troppo_lungo`, e
  `stessi` = quanti altri host hanno la stessa impronta. Mai `cifrato`, mai l'impronta intera (le prime 8 lettere).
- **30 giorni**: a ogni giro `DELETE FROM traffico_riservati WHERE ultima_vista < datetime('now', '-30 days')`.
  Il fatto resta in `traffico_anomalie`, dov'è già oggi.
- **Rotte**, tutte `requireAdmin` e `NO_STORE`: `GET /api/traffico/riservati` (a interruttore spento
  `{ acceso: false }`), `PUT` `{ acceso, motivo }`, `POST …/[id]/mostra` `{ motivo }`, `GET …/richieste`. Negli
  errori solo il **tipo** dell'eccezione (come `accessi/route.ts`), mai il messaggio.
- `traffico_riservati` e `traffico_riservati_richieste` si aggiungono all'elenco delle tabelle **escluse** dagli
  export e dal trasferimento fra installazioni (`src/lib/transfer/table-registry.ts`), se quell'elenco è «per
  inclusione» non serve: lo si verifica e si scrive nel Registro quale dei due.

**Verifica (vista rossa obbligatoria):** `npx vitest run src/lib/traffico/__tests__/riservati.test.ts`. Casi:
(1) a interruttore spento non si legge `/v1/riservati`; (2) `mostraRiservato` senza motivo → errore e nessuna riga;
(3) `mostraRiservato` riuscito → una riga nel registro e il valore giusto; (4) **se l'inserimento nel registro
fallisce il valore non esce** — da vedere rossa spostando l'inserimento dopo il `return`; (5) `UPDATE` e `DELETE` sul
registro falliscono; (6) `elencoRiservati` non contiene mai `cifrato` né un valore di prova; (7) spegnimento svuota
i valori e lascia il registro; (8) righe più vecchie di 30 giorni tolte.
**Revisione:** una, del ramo, su `riservati.ts` e sulle tre rotte.
**Commit:** `Traffico: valori riservati con richiesta motivata e registro (spenti di serie)`.

### [x] Task S9 — Interfaccia dei riservati, testo per il cliente, regole scritte

Stato (10/12, commit `61f5502b`, `d598bf60`): **fatta la pagina** `/traffico/riservati` secondo la tavola approvata da Riccardo il 10/12 (8 oggetti: voce di menu per soli amministratori, stato e interruttore col motivo, sonde, elenco senza valori, «Stesso su», «Mostra» col motivo, valore coperto con «Tieni premuto», «Copia» e chiusura a 60 secondi, registro) e la guida `docs/manuale/pagine/valori-riservati.md` coi «Limiti da sapere». Verifica: `tsc` 0 errori, prove del traffico 127 verdi; una revisione sul valore nel browser (niente di bloccante, due rilievi minori corretti); sull'hub di prova a 1920 con la sonda di banco e solo traffico inventato: 7 righe, valore assente dal DOM quando è coperto, visibile solo a tasto premuto, di nuovo coperto al rilascio, 0 errori di pagina, spegnimento riuscito. **Resta per chiudere S9**: il testo per il cliente `docs/clienti/valori-riservati-informativa.md`; le guide di `/traffico/avvisi` e `/traffico/regole` (senza, `copertura.test.ts` fa fallire il cancello completo). **Decisione**: la chiave privata resta sull'hub (Riccardo, 10/12).

**Prima del codice:** tavola grafica a Riccardo (pannello, finestra «Mostra» col motivo, registro delle richieste).
**File:** crea `src/app/(dashboard)/traffico/riservati.tsx`, `docs/clienti/valori-riservati-informativa.md`;
modifica `src/app/(dashboard)/traffico/traffico-client.tsx` (il pannello, solo per amministratori, accanto ad
«Accessi»), `src/lib/traffico/frasi.ts`, `CONTEXT.md`, `collector-traffico/README.md`, i commenti in testa a
`collector/controlli.py` e `src/lib/traffico/accessi.ts` dove citano la regola vecchia, `CHANGELOG.md`.

**Cosa fare:**

- Pannello: interruttore con conferma e motivo; elenco dei valori registrati senza valore; «Mostra» apre una finestra
  che chiede il motivo, mostra utente e valore per 30 secondi e poi li toglie dallo schermo (anche dalla memoria del
  componente); scheda «Richieste» col registro. Nessun «Esporta» sull'elenco dei valori; sul registro delle
  richieste sì (non contiene valori).
- `docs/clienti/valori-riservati-informativa.md`: mezza pagina da dare al cliente prima di accendere: cosa si
  registra, dove, per quanto (30 giorni), chi può vederlo e come resta traccia; e che la decisione di accenderlo e
  l'informazione ai dipendenti sono sue. Testo generico, senza nomi (il repo è pubblico). Non è un parere legale e lo dice.
- **Regola nuova scritta dappertutto uguale**: «del contenuto si salva il fatto; il valore solo dove il cliente ha
  acceso i valori riservati, cifrato con la sua chiave, per 30 giorni, mostrato con una richiesta motivata che resta
  nel registro». In `CONTEXT.md` sostituisce la riga dell'08/12 che dice «cambierà».

**Verifica:** una schermata a 1920 del pannello acceso sull'hub di prova; `rg -n "mai il valore" CONTEXT.md
collector-traffico/README.md src/lib/traffico` → resta solo la frase nuova.
**Commit:** `Traffico: pannello dei valori riservati e regola aggiornata`.

### [~] Task S10 — Sui collector dell'ufficio e sull'hub di prova

Stato (10/12, Riccardo: «aggiornare tutte le sonde di Domarc», poi «fai anche PX-01» e «PX-OVH la raggiungi in VPN»): **tutte e sei aggiornate sul posto**, non rifatte: snapshot `pre-suricata-20261210` su ogni VM (114 su DA-PX-03, 115 su DA-PX-02, 113 su DA-PX-04, 102 su DA-PX-05, 116 su DA-PX-01, 207 su DA-PX-OVH), disco da 8 a 16 GB, memoria da 2 a 4 GB, da Debian 12 a 13, collector 0.8.0 col profilo avanzato. Gettone, certificato, archivio e cursori sono rimasti. Verifica: su ogni sonda i quattro servizi attivi, `/v1/stato` → Zeek 9.0.2, Suricata 8.0.8 `attivo`, copertura da 0,9994 a 1; sull'hub di prova tutte e sei lette senza errori, coi gettoni di scrittura passati; pagina «Avvisi di rete» con gli avvisi di tutte insieme. I valori riservati sono **spenti** ovunque.
**Trovato per strada**: l'installatore credeva Zeek già presente dopo la rimozione del pacchetto (corretto: `installa.sh` guarda lo stato vero); il primo scarico delle regole è fallito su una sonda (ripartito con `suricata-regole.service`); Suricata risulta «fermo» per i primi minuti, finché non si chiude il primo giro.
**Regole inviate il 10/12** dall'hub di prova (scelte versione 6, con le due fonti SSLBL rimesse): le sei sonde e quella di banco allineate in 40 secondi, 64.398 regole caricate, 0 fallite; lo stato si è aggiornato subito (correzione del 09/12 vista funzionare). **Resta**: il giorno di osservazione (perdite, memoria con 4 GB); togliere gli snapshot dopo qualche giorno buono. La VM di banco 117 e il suo collector sull'hub sono stati tolti il 10/12.

> **Riccardo, 09/12: «modifichiamo tutte le sonde per averne una sola con entrambi i sistemi».** Il passo vale per
> tutti i collector (VM 116, 115, 114, 113, 102 e PX-OVH), non solo per il PX-03. Sono tutti Debian 12 con 2 GB e
> 8 GB di disco. Strada proposta, al posto di rifarli nuovi: **aggiornarli sul posto** (snapshot, da Debian 12 a 13,
> `qm set --memory 4096`, `qm resize` a 16 GB, `installa.sh` di nuovo), così gettone, certificato, archivio e
> cursori di IPAM restano. Si prova prima su uno (PX-03), poi gli altri uno alla volta.


**Cosa fare** (nell'ordine; ogni macchina con lo snapshot prima, nome e nodo nel Registro):

1. `DA-COLLECTOR-PX03` (VM 114 su DA-PX-03): è Debian 12. Si **rifà nuova** su Debian 13 con lo stesso nome e la
   stessa copia (hookscript invariato), 2 vCPU e 4 GB; in IPAM si aggiorna impronta, gettone e gettone di scrittura.
   La vecchia si spegne e si toglie dopo un giorno buono.
2. Hub `192.168.4.8`: aggiornamento alla versione di `dev` con S4-S9. I riservati restano **spenti**.
3. Un giorno intero: nessun errore di lettura, perdite di Suricata sotto l'1%, pagina «Avvisi di rete» senza gli
   avvisi dell'hub stesso.
4. Solo dopo, e solo se Riccardo lo dice: gli altri collector dell'ufficio, e l'accensione dei riservati
   sull'ufficio come prima prova vera.

**Non si fa qui:** `main`, i clienti, la `.42`.
**Verifica:** `GET /v1/stato` del collector → `suricata: "attivo"`, `copertura` sopra 0,99; pagina sull'hub.
**Commit:** nessun codice; `TASKS.md`, `CONTEXT.md`, `docs/scheda-mappa.md`.

## Registro
- 2026-12-10 03:05 Task S10 → [~]. Le sei sonde di Domarc aggiornate sul posto (snapshot `pre-suricata-20261210` su ognuna, nodi DA-PX-01…05 e DA-PX-OVH); hub le legge tutte.
- 2026-12-10 03:00 Task S9 → [x]. Informativa per il cliente, guide di Avvisi e Regole (copertura del manuale 6 verdi), regola nuova in CONTEXT e README.
- 2026-12-10 02:30 Task S9 → [~]. Pagina e guida fatte e viste sull'hub di prova; mancano l'informativa per il cliente e le guide di Avvisi e Regole.
- 2026-12-10 02:00 Task S8 → [x]. Prova vista rossa sul registro; revisione fatta, 7 rilievi corretti; provato dall'hub di prova con la sonda di banco.
- 2026-12-10 00:10 Task S7 → [x]. Non-fuga vista rossa (cifra sostituita → valore nel -wal → rossa; rimessa → verde). Revisione fatta, 6 rilievi corretti. Provato sulla VM di banco.
- 2026-12-09 20:50 Task S6 → [x] (schermate a 1920 sull'hub di prova con la sonda di banco).
- 2026-12-09 19:40 Task S5 → [x] (verifica sotto il task). Tavola di S6 mostrata a Riccardo, in attesa.
- 2026-12-09 19:00 Task S3 → [x] e Task S4 → [x] (verifiche sotto i due task). Revisione di S3 fatta, rilievi corretti.
- 2026-12-09 18:05 Task S2 → [x] (159 prove verdi; avvisi veri da `/v1/avvisi` sulla VM di banco in tre finestre)
- 2026-12-09 17:50 Task S1 → [x] (installatore provato su Debian 13 pulita). Tre correzioni dalla prova: senza SSE4.2 Suricata non si installa (tipo di CPU della VM: `x86-64-v2-AES` o `host`, non `kvm64`); il pacchetto Debian non crea l'utente `suricata`; Suricata gira col gruppo `collector` per poter scrivere nella cartella dati.
- 2026-12-09 17:15 Task S0 → [x] (lettura di 27 ore in spec §7 bis; Zeek su Debian 13 verificato; 50 minuti insieme; VM 117 e seconda copia tolte)
- 2026-12-09 Scostamento: la ricarica a caldo è sostituita dal riavvio (caso 6); l'ultimo passo vale per tutti i collector (Riccardo, 09/12).

## Consuntivo
### Fatto
### Mancante
### Scostamenti dal piano
### Consigli di sviluppo
