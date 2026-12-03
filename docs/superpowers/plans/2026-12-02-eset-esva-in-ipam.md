# ESET ed ESVA in IPAM: due moduli con pannello e storico per cliente — piano di esecuzione

> Si esegue in linea oppure con la skill `subagent-driven-development`. Le caselle `- [ ]` tengono il conto.

**Obiettivo:** in IPAM due moduli opzionali, «ESET» ed «ESVA», che si presentano solo se il cliente
li ha acquistati: ognuno con la sua voce di menu, le sue pagine e lo storico giorno per giorno del
cliente.
**Architettura:** Link è il raccoglitore (Riccardo, 30/11: «link è il collector»). Per ESET Link ha già
tutto (piano DA-Link `2026-11-30-eset-raccolta-completa`, sul live dal 01/12): si allarga il contratto
`/api/v1/eset/appliance` e IPAM ne tiene una copia. ESVA oggi lo raccoglie Radar da solo
(`DA-Policy/app/moduli/esva`, API Libraesva, schema Postgres `esva.*`, associazione dominio → cliente in
`esva.mapping`): «allo stesso modo» vuol dire portare quella raccolta in Link e dare a ogni IPAM i domini
del suo cliente con la stessa forma. IPAM tiene lo storico da sé: una fotografia al giorno e, per ESET,
la storia di ogni vulnerabilità.
**Spec:** tavola `docs/superpowers/tavole/2026-12-01-eset-pannello.html` (approvata da Riccardo il 02/12:
«Sì, va bene»); analisi `docs/proposte/2026-11-30-api-eset.md` (§9, §9-bis). Riccardo, 01/12: «aggiungere
un pannello specifico dentro IPAM per tutti i rilievi di ESET […] e anche registrare nel tempo per il
singolo cliente»; 02/12: «oltre ad eset vorrei portare i rilievi di esva allo stesso modo»; «sono tutti
moduli che si presentano se acquistati».
**Livello di controllo:** leggero (proposto). Tocca l'interfaccia hub ↔ appliance (zona gialla) e la
divisione dei dati per cliente (Link: zona rossa per l'API delle appliance, ADR-0007): lì la prova che i
dati di un cliente non arrivano a un altro c'è già e si allarga.
**Stato:** approvato, livello leggero (Riccardo, 02/12: «Sì, parti da E1»); in corso · **Ultimo aggiornamento:** 2026-12-02

## Decisioni prese (02/12)

- «VC» = le vulnerabilità che ESET vede sulle postazioni (lettura di Claude, non corretta da Riccardo).
- Menu come nella tavola: voce «ESET» di primo livello come VA, con Panoramica, Incidenti e rilevamenti,
  Vulnerabilità, Patch, Macchine. ESVA uguale, con le sue voci (Task V3).
- Moduli **opzionali** nel catalogo di IPAM (`src/lib/modules/registry.ts`, `offerta.ts`): `eset` ed
  `esva`, offerta `opzione`. Non acquistato = la voce non c'è; acquistato da configurare / spento / guasto =
  la voce c'è e la pagina lo dice. Come per gli altri moduli opzionali, oggi l'offerta «non blocca niente»:
  l'acquisto si accende a mano (come gli altri) finché non c'è un collegamento al CRM.
- Siti pericolosi bloccati nell'elenco «Incidenti e rilevamenti», dettaglio al clic (Riccardo, 01/12).
- Storico tenuto **per sempre** (numeri piccoli: una riga al giorno per cliente) salvo diversa indicazione.
- Il rapporto scaricabile per il cliente viene **dopo** questo piano.

## Vincoli globali

- Repo DA-IPAM pubblico: niente nomi di clienti, indirizzi o identificativi nei documenti e nelle prove.
- DA-IPAM: si lavora su `dev`, mai `main` (il rilascio alle appliance lo fa Riccardo dalla UI).
- Ogni rotta nuova di IPAM passa da `withTenantFromSession` e mette l'autenticazione per prima.
- Il cliente lo decide la chiave dell'oggetto (Link) e IPAM lo ricontrolla nella risposta: una risposta
  con un `codcli` diverso non si scrive (regola di `eset-dalink.ts`, invariata).
- Il contratto cambia versione in modo compatibile: Link manda `versione: 2` solo a chi la chiede
  (`?versione=2`); un IPAM vecchio continua a ricevere la 1. Così Link si rilascia prima delle appliance.
- La copia in IPAM si sostituisce intera in una transazione; un giro fallito lascia la copia di prima;
  lo storico non registra mai un giorno senza dati come «zero».
- Interfaccia: Riccardo è daltonico (righe del grafico diverse per spessore e tratto); una schermata a 1920
  per pagina nuova, una volta.
- Un'altra sessione sta rifacendo menu e testate di IPAM (`02-da-ipam-ui-redesign-f`): prima di toccare
  `src/components/shared/sidebar.tsx` si rilegge `origin/dev`.

## ESET

### [x] Task E1 — Link: contratto `versione 2` per le appliance

**File:** `DA-Link/dalink/eset_viste.py` (`per_appliance`), `DA-Link/dalink/api/eset_appliance.py`, prova
`DA-Link/tests/test_api_eset_appliance.py`.

Per ogni macchina del cliente, oltre a ciò che c'è: tipo, produttore, modello, stato di funzionamento e
numero di problemi, componenti, etichette, «silenziata», isolata (da `eset_gestione.isolate`); le
vulnerabilità con rischio, prima e ultima vista, `patch_uuid`; le **patch mancanti**; le **patch applicate
fallite** degli ultimi 30 giorni; l'ultima **scansione**; gli **incidenti** (v2 e v3, con MITRE) e i
**rilevamenti** degli ultimi 90 giorni (tutte le categorie, siti bloccati compresi, con indirizzo, utente,
processo: servono al dettaglio). In testa: `giri` delle raccolte nuove e, per il cliente, se ha
Vulnerability & Patch Management (almeno una scansione).

Verifica: la prova esistente sulla divisione per cliente estesa ai campi nuovi (dati di A mai a B);
`?versione=2` dà i campi nuovi, senza parametro la risposta resta identica alla 1. Peso della risposta
misurato sul live per il cliente più grande (oggi 6 MB con la 1; tetto di IPAM 96 MB).

Verifica (02/12): `pytest tests/test_api_eset_appliance.py` → 8 passate (3 nuove: la 2 porta il
pannello e solo il suo cliente, anche coi parametri; la 1 resta identica campo per campo; versione
ignota → 400); cancello completo di DA-Link 3366 passate exit 0; rilascio `9a5099c` verde dal di fuori
(snapshot `pre-eset-contratto-v2-20261202`, VM 109 su DA-PX-02). Peso misurato sul live, sola lettura,
sui tre clienti con più macchine: 25,0 / 33,2 / 32,7 MB con la 2 (12,9 / 19,0 / 7,2 MB con la 1), sotto il
tetto di 96 MB di IPAM.

Scostamenti: i rilevamenti degli ultimi 90 giorni hanno un tetto di **5.000 per cliente**
(`MAX_RILEVAMENTI_APPLIANCE`), i più recenti; due dei tre clienti lo toccano (contano anche le regole
del firewall). Le macchine ferme entrano dalla 2 con `ferma: true`. In testa ci sono anche `raccolta`
(ultimo giro di patch e gestione) e `vulnerability_patch_management`.

### [x] Task E2 — IPAM: modulo `eset` nel catalogo e copia allargata

**File:** `src/lib/modules/registry.ts`, `src/lib/modules/offerta.ts`, `src/lib/integrations/eset-dalink.ts`,
`src/lib/integrations/eset-dalink-job.ts`, prove in `src/lib/integrations/__tests__/eset-dalink.test.ts`.

Modulo `eset` (opzione) che sostituisce l'interruttore di oggi `eset.da_dalink` (che resta letto per chi
l'ha già acceso). Tabelle nuove della copia: `eset_patch`, `eset_patch_fallita`, `eset_scansione`,
`eset_incidente` (+ macchine), `eset_rilevamento`; colonne nuove su `eset_macchina` ed `eset_vuln`.
`leggiRispostaEset` accetta 1 e 2. Verifica: risposta 2 finta con la forma vera → tabelle piene; risposta
1 → come oggi; risposta di un altro cliente → rifiutata.

Verifica (02/12): prove ESET, rilievi, moduli e DA-Link di IPAM → 338 passate (4 nuove: la copia della
2 con macchina ferma senza rilievi; la 1 ancora accettata e la 3 rifiutata; la 2 di un altro cliente
non scritta; database di un'appliance di prima che prende le colonne nuove); `tsc --noEmit` ed `eslint`
puliti. Due prove esistenti aggiornate perché cambia ciò che asseriscono per decisione di Riccardo:
la versione «altra» rifiutata ora è la 3, e le opzioni del catalogo comprendono `eset`.

Scostamenti: l'interruttore `eset.da_dalink` **resta** quello che accende la lettura; il modulo `eset`
lo legge (acceso + istanza collegata a DA-Link = attivo), non lo sostituisce. Le macchine ferme si
scrivono con `ferma = 1` ma senza vulnerabilità, software e patch, ed escono dagli agganci e dal
conteggio di «Macchine ESET da abbinare»: così Findings e Software non cambiano. Il modulo apre
`/vulnerabilities` finché non c'è la pagina `/eset` (E4). Categoria nuova `endpoint` nel catalogo.

### [x] Task E3 — IPAM: storico per cliente

**File:** `src/lib/integrations/eset-storico.ts` (nuovo), chiamato alla fine di `scriviCopiaEset`; prove.

- `eset_storico_giorno(giorno PRIMARY KEY, macchine, agganciate, con_problemi, mute, vuln, vuln_alte,
  patch_mancanti, patch_sicurezza, patch_fallite, incidenti_aperti, rilevamenti, siti_bloccati, vpm)`:
  una riga al giorno, scritta al primo giro riuscito del giorno e aggiornata ai giri dopo dello stesso
  giorno. Un giorno senza giro riuscito non ha riga (il grafico mostra il buco).
- `eset_storico_vuln(macchina_uuid, cve, oggetto, comparsa_il, sparita_il)`: a ogni giro, confronto con
  la copia di prima: le nuove si aprono (con `comparsa_il` = la prima vista di ESET, se c'è), quelle sparite
  si chiudono. Da qui «+9 da lunedì, −14 chiuse» e «aperta da N giorni».

Verifica: tre giri finti su tre giorni → tre righe, una vulnerabilità aperta e una chiusa; giro fallito →
nessuna riga e nessuna chiusura.

Verifica (02/12): `tests eset-storico` → 5 passate (tre giorni con una vulnerabilità che entra e una che
esce, la «prima vista» di ESET come giorno di comparsa; due giri nello stesso giorno = una riga; giro
fallito senza riga né chiusure; macchina ferma o sparita che non chiude, vulnerabilità che torna e
riparte da oggi; giorno italiano a mezzanotte); con le prove ESET 22 passate; tsc ed eslint puliti.

Scostamenti: lo storico si aggiorna dopo gli agganci (servono al conto delle agganciate) e un suo guasto
non annulla la copia, lo scrive nel registro. Una vulnerabilità sparita si chiude solo se la sua macchina
c'è e non è ferma. «Mute» = ferma oppure non sentita da 7 giorni. I rilevamenti «del giorno» usano la
data UTC di ESET contro il giorno italiano: a cavallo della mezzanotte può spostarsene qualcuno, accettato
per un grafico giornaliero. Nome del file: `src/lib/integrations/eset-storico.ts`.

### [x] Task E4 — IPAM: voce «ESET» e le cinque pagine

**File:** `src/components/shared/sidebar.tsx` (gruppo «ESET» visibile solo col modulo attivo),
`src/app/(dashboard)/eset/{page,incidenti,vulnerabilita,patch,macchine}/…`, rotte `src/app/api/eset/…`
(oggi c'è `src/app/api/eset/route.ts`: si allarga).

Come la tavola, oggetti 1-14. Panoramica: testata, cinque riquadri, grafico (30/90/365/tutto, clic sul
giorno), le due tabelle «cosa guardare», i casi limite a parole. Le altre quattro: elenchi con filtri e
dettaglio al clic. Findings e Software tengono la fonte ESET come oggi.

Verifica: prove delle rotte (tenant, autenticazione, cliente senza modulo → voce assente e 404 ordinato);
una schermata a 1920 per pagina sull'IPAM della sonda 533.

**Fatto il 02/12/2026.** Verifica: `node --import tsx --test` su `eset-pannello.test.ts` (5 nuove: numeri dei
riquadri, cliente senza patch management → `null` e non zero, vulnerabilità per programma con la patch che le
chiude, patch raggruppate e fallite, macchine mute e host senza ESET, incidente col nome della macchina, clic sul
giorno) più le altre ESET e `offerta`: 38 passate. `tsc` ed `eslint` puliti sui file toccati. Le guardie
(`api-auth-guards`, `rotte-censite`) accettano la rotta nuova; resta rosso `POST /api/devices/dns`, di un'altra
sessione, non toccato qui. **Non verificato: la resa a 1920** — si fa in E5 sull'IPAM della sonda 533 coi dati veri
(in locale non ci sono dati ESET).

Scostamenti: una rotta sola, `GET /api/eset/pannello?vista=…`, al posto di cinque (i dati stanno in
`src/lib/integrations/eset-pannello.ts`, le parole italiane dei codici ESET in `eset-parole.ts`, i componenti in
`src/components/eset/`). La guardia del modulo è l'interruttore del cliente: spento → 404 col motivo. Il rapporto
scaricabile della testata resta per dopo, come deciso. «Host senza ESET» = host classificati postazione, portatile,
server o VM senza macchina ESET agganciata. «Entrate e chiuse» negli ultimi 7 giorni (la tavola diceva «da lunedì»).

### [x] Task E5 — Rilascio

Link: cancello, snapshot della VM 109, `deploy.sh --applica`. IPAM: `dev` → sonda 533 (`npm run build`),
modulo `eset` acceso sull'IPAM di Domarc, un giro a mano, schermate. `main` resta a Riccardo.

**Fatto il 02/12/2026.** Link: niente da pubblicare, il contratto v2 era già sul live (snapshot
`pre-eset-contratto-v2-20261202` su DA-PX-02, VM 109). IPAM: il timer `da-ipam-update` dell'IPAM 192.168.4.8 ha
portato da sé `dev` con E4 (un push su `dev` è un deploy); il modulo `eset` era già acceso sul cliente Domarc, giro
riuscito delle 11:57 UTC in versione 2 (93 macchine, 25.898 vulnerabilità, 337 patch, 430 incidenti, 5.000
rilevamenti, prima riga di storico). Le cinque pagine aperte da Chrome coi dati veri: la finestra arriva a 1268 px,
non a 1920 (limite dello schermo), quindi i riquadri stanno su due colonne invece di cinque. **Non visto a 1920.**

Difetti visti e corretti (commit `9f42ed8a`): in «Patch» il programma era l'editore (ESET con la patch di
un'applicazione manda solo quello; il nome ora si ricava dalle vulnerabilità che la patch chiude); host agganciato
con nome vuoto scritto «—»; «firewall rule», «attention required», «regular update» tradotti; «1 alti».
Fatti dei dati, non difetti: ESET segna tutte le 337 patch come aggiornamento normale (quindi «0 di sicurezza»);
132 host IPAM di tipo postazione, server o VM senza ESET; 64 delle 93 macchine sono ferme da oltre 30 giorni.

## ESVA

### [x] Task V1 — Censimento: cosa legge Radar e per quale cliente

**File:** solo lettura di `DA-Policy/app/moduli/esva/*`, `DA-Policy/migrations/028_esva.sql`, `038_esva_messaggi.sql`.

Elenco dei dati per dominio (traffico giornaliero per risultato, caselle, traffico per dominio, quarantena
con i mittenti, messaggi), del ritmo (ogni 30 minuti), dell'associazione dominio → cliente e delle chiamate
all'API Libraesva. Esito scritto in questo piano prima del Task V2.

**Esito (02/12/2026)**, dal codice di Radar (`app/moduli/esva/*`, migrazioni 028 e 038) e dal suo database
(conti in sola lettura, nessun nome qui: il repo è pubblico).

*L'appliance e l'API.* Una sola appliance Libraesva, API v2 (`/api/v2`). Accesso `POST /login`, che dà un
gettone nell'intestazione `X-ESG-Auth-Token`; poi solo letture: `GET /version`, `GET /relay` (domini),
`GET /report/<nome>?search=<id>` (ricerca salvata «All» = 9, «ultimo mese» = 7; con `all` testuale i dati
sono parziali) e `GET /message` a pagine (al più 150 per pagina, misurato; ~7.000 messaggi al giorno).
Credenziali nelle voci `esva/utente` ed `esva/password` dello store KDBX di Radar. Certificato sempre verificato.

*Il ritmo.* Timer `daradar-esva-sync` ogni 30 minuti, acceso; negli ultimi 2 giorni 96 giri, tutti riusciti.
Un giro legge tutto e solo dopo scrive; un elenco che non si legge non ferma gli altri.

*Cosa c'è, e se si divide per cliente:*

| Dato | Da dove | Per dominio? | Tenuto |
|---|---|---|---|
| Domini gestiti: relay, antispoofing, RBL | `/relay` | sì | finché ci sono (50 attivi) |
| Caselle: account, indirizzi, alias, funzionali | report `licensing_recipient_records` | sì | ultimo giro (30 domini su 50 ne hanno) |
| Traffico per dominio: messaggi, byte | report `top_recipient_domains_by_quantity`, ultimo mese | sì, ma è il **totale del mese**, non per giorno | ultimo giro |
| Traffico per giorno ed esito | report `summary` | **no**: è di tutta l'appliance | dal 20/09, 74 giorni |
| Messaggi: esito, gruppo, domini destinatari, mittente solo se in quarantena | `/message` | sì (elenco dei domini) | 8 giorni (57.393 messaggi, 14 MB) |
| Quarantena per dominio coi mittenti | ricavata dai messaggi trattenuti dei 7 giorni | sì | ultimo giro (28 domini, 4.599 messaggi) |

*Dominio → cliente.* Tabella `esva.mapping`, oggi copiata dal Manager (`esva_domain_mapping`, tutte le 47
righe hanno origine `manager`): 47 domini abilitati su 16 clienti, al più 11 domini per un cliente, Domarc 3.
Tre domini attivi non hanno cliente.

*Cosa cambia per V2-V4.*
1. **La serie giornaliera per cliente non esiste già pronta**: il traffico per giorno è di tutta l'appliance.
   Va contata da Link dai messaggi (per dominio, giorno ed esito) e tenuta lui come conto giornaliero:
   i messaggi restano solo 8 giorni. Un messaggio a due domini (2.023 su 57.393) conta per ciascuno.
2. Il traffico per dominio del report è un totale mensile: nel pannello va detto così, mai come «oggi».
3. Il mittente esiste solo per i messaggi in quarantena, e resta così: niente indirizzi delle mail pulite.
4. **Da decidere con Riccardo prima di V2: chi tiene il mapping dominio → cliente per Link.** Oggi la
   fonte è il Manager, Radar ne ha una copia e potrà diventarne il titolare (`DARADAR_ESVA_SCRITTURA`).
5. Le credenziali per Link vanno in `domarc.kdbx` su DA-Link (voci nuove solo lì), lette da Link come le altre.

**Deciso il 02/12/2026 (Riccardo: «Da Radar»)**: Link legge l'abbinamento dominio → cliente da Radar, che ne è
il titolare; il Manager resta fuori. Radar oggi non ha una via fatta per le macchine (le sue pagine stanno dietro
l'accesso delle persone): per V2 serve o una rotta di Radar con gettone per Link, o un ruolo di sola lettura
sulla sola tabella `esva.mapping` (come Radar legge il Manager con `daradar_lettura`). Scelta e credenziali
ESVA in `domarc.kdbx`: domande a Riccardo prima di scrivere V2.

**Deciso il 02/12/2026 (Riccardo)**: (a) **rotta di Radar con gettone** per Link, sola lettura del mapping
(tocca l'accesso di Radar: si fa con prova del prima/dopo, gettone nato spento, solo `GET`); (b) **utente API
ESVA nuovo, di sola lettura, apposta per Link**: lo crea Riccardo e lo mette in `domarc.kdbx` su DA-Link. Link
lo usa solo da lì; Radar tiene il suo.

### [x] Task V2 — Link raccoglie ESVA

**Stato al 02/12/2026 sera.** V2 l'ha già fatto, e portato sul live, un'altra sessione (vedi `TASKS.md` di
DA-Link, sezione del 02/12): `dalink/esva.py`, `dalink/esva_giro.py`, `/api/v1/esva/appliance`, timer
`da-link-esva`. In IPAM ci sono anche le pagine `/esva` (domini, quarantena, fermati). Due cose non
seguono ancora le decisioni prese qui: (1) l'abbinamento dominio → cliente in Link è una copia fatta una
volta da `esva.mapping` di Radar e poi tenuta a mano (`dalink esva collega`); la rotta di Radar con la chiave
`dalink` ora c'è (DA-Policy `a56a60e`), manca che Link la legga a ogni giro. (2) Link usa l'accesso ESVA
copiato dallo store di Radar (`infrastruttura/esva/api`); l'utente a parte per Link lo crea Riccardo.

**File:** `DA-Link/dalink/esva.py` (client in sola lettura), `DA-Link/dalink/esva_giro.py`, timer,
interruttore `DALINK_ESVA=1`, credenziali dal vault (`esva/utente`, `esva/password` come in Radar);
`GET /api/v1/esva/appliance` sul modello di quella ESET (chiave dell'oggetto, solo i domini del cliente,
nasce spenta); prove con la divisione per cliente.

Radar continua a leggere dall'ESVA da sé finché non passa a leggere da Link (lavoro della sessione di
Radar, una riga nel suo `TASKS.md`).

### [x] Task V3 — IPAM: modulo `esva`, copia, storico e pagine

Come E2-E4: modulo opzionale `esva`, copia dei domini del cliente, `esva_storico_giorno` (messaggi
entrati e usciti, bloccati per tipo, in quarantena), voce «ESVA» con Panoramica (riquadri e andamento),
Domini, Quarantena. **Prima la tavola**, come per ESET, approvata da Riccardo.

### [x] Task V4 — Rilascio

Come E5.

## Ordine e stima

E1 → E2 → E3 → E4 → E5; V1 subito (lettura), poi V2 → V3 (tavola prima) → V4. ESET e ESVA sono
indipendenti e possono andare in parallelo su repo e file diversi.

Stima: ESET 2-3 giorni di lavoro; ESVA 2 giorni più la tavola. Da ricalcolare dopo E1 (peso della
risposta) e V1.

## Registro
- 2026-12-03 Task V2 → [x] (verifica: abbinamento letto da Radar a ogni giro sul live, 47 domini, 0 tolti, 0 rifiutati; Radar `e046ae7`, chiave `dalink` in `domarc.kdbx`). Resta l'utente ESVA a parte per Link, lo crea Riccardo.
- 2026-12-02 Task V3, V4 → [x] (pagine ESVA sull'IPAM di Domarc v0.9.1448, viste a 1920; dettaglio nel `TASKS.md`).
- 2026-12-02 Task E3 → [x] (verifica: 5 prove nuove, 22 ESET passate, tsc ed eslint puliti). Non rilasciato.
- 2026-12-02 Task E2 → [x] (verifica: 338 prove, tsc ed eslint puliti). Non rilasciato: va sulla 533 con E5.
- 2026-12-02 Task E1 → [x] (verifica: 8 prove del contratto, cancello 3366 passate, rilascio `9a5099c` verde; peso 25-33 MB).

## Consuntivo
### Fatto
### Mancante
### Scostamenti dal piano
### Consigli di sviluppo
