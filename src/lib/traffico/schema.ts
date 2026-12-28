/**
 * Traffico dal collector (20/11/2026): tabelle nel database del tenant, solo additive.
 * Nessun CHECK e nessuna chiave esterna verso `hosts`: le coppie restano per IP anche se
 * l'host viene tolto. `traffico_ore` (23/11) è la stessa coppia per ora invece che per giorno,
 * tenuta 7 giorni: serve a «Ultima ora» e all'andamento; la chiave comincia dall'ora e dalla coppia
 * perché il massimo fra collector si legge senza riordinare. Spec: docs/superpowers/specs/2026-11-20-collector-traffico-design.md
 */
import type Database from "better-sqlite3";

const pronte = new WeakSet<Database.Database>();

export function assicuraTabelleTraffico(db: Database.Database): void {
  if (pronte.has(db)) return;
  db.exec(`
    CREATE TABLE IF NOT EXISTS traffico_collector (
      id INTEGER PRIMARY KEY AUTOINCREMENT, nome TEXT NOT NULL, sede TEXT NOT NULL DEFAULT '',
      url TEXT NOT NULL, gettone_enc TEXT NOT NULL, impronta TEXT NOT NULL, attivo INTEGER NOT NULL DEFAULT 1,
      cursore_coppie INTEGER NOT NULL DEFAULT 0, cursore_fatti INTEGER NOT NULL DEFAULT 0,
      ultimo_contatto TEXT, ultimo_errore TEXT, ultimo_buco TEXT, copertura REAL, creato TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS traffico_coppie (
      giorno TEXT NOT NULL, collector_id INTEGER NOT NULL, fonte TEXT NOT NULL DEFAULT 'mirror', client TEXT NOT NULL, server TEXT NOT NULL,
      proto INTEGER NOT NULL, porta INTEGER NOT NULL, byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL,
      flussi INTEGER NOT NULL, esterni INTEGER NOT NULL DEFAULT 0, prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
      PRIMARY KEY (giorno, collector_id, fonte, client, server, proto, porta));
    CREATE TABLE IF NOT EXISTS traffico_abitudini (
      client TEXT NOT NULL, server TEXT NOT NULL, proto INTEGER NOT NULL, porta INTEGER NOT NULL,
      prima_vista TEXT NOT NULL, confermata INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (client, server, proto, porta));
    CREATE INDEX IF NOT EXISTS idx_traffico_abitudini_server ON traffico_abitudini (server);
    CREATE TABLE IF NOT EXISTS traffico_reti (network_id INTEGER PRIMARY KEY, prima_vista TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS traffico_anomalie (
      id INTEGER PRIMARY KEY AUTOINCREMENT, tipo TEXT NOT NULL, gravita INTEGER NOT NULL,
      client TEXT NOT NULL, server TEXT NOT NULL DEFAULT '', proto INTEGER NOT NULL DEFAULT 0, porta INTEGER NOT NULL DEFAULT 0,
      dettaglio TEXT NOT NULL DEFAULT '{}', prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
      conteggio INTEGER NOT NULL DEFAULT 1, stato TEXT NOT NULL DEFAULT 'nuova',
      UNIQUE (tipo, client, server, proto, porta));
    CREATE INDEX IF NOT EXISTS idx_traffico_anomalie_stato ON traffico_anomalie (stato, ultima_vista);
    CREATE TABLE IF NOT EXISTS traffico_controlli (
      network_id INTEGER NOT NULL, tipo TEXT NOT NULL, acceso INTEGER NOT NULL DEFAULT 1,
      PRIMARY KEY (network_id, tipo));
    CREATE TABLE IF NOT EXISTS traffico_nomi (
      giorno TEXT NOT NULL, client TEXT NOT NULL, tipo TEXT NOT NULL, nome TEXT NOT NULL,
      conteggio INTEGER NOT NULL, prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
      PRIMARY KEY (giorno, client, tipo, nome));
    CREATE TABLE IF NOT EXISTS traffico_connessioni (
      giorno TEXT NOT NULL, client TEXT NOT NULL DEFAULT '', server TEXT NOT NULL, porta INTEGER NOT NULL, collector_id INTEGER NOT NULL,
      tentate INTEGER NOT NULL, senza_risposta INTEGER NOT NULL, rifiutate INTEGER NOT NULL, ripetute INTEGER NOT NULL,
      riuscite INTEGER NOT NULL, ms_minimo INTEGER NOT NULL, ms_mediano INTEGER NOT NULL, prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
      PRIMARY KEY (giorno, client, server, porta, collector_id)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS traffico_esterni (
      giorno TEXT NOT NULL, ip TEXT NOT NULL, interno TEXT NOT NULL, verso TEXT NOT NULL DEFAULT 'fuori',
      proto INTEGER NOT NULL, porta INTEGER NOT NULL, collector_id INTEGER NOT NULL, fonte TEXT NOT NULL DEFAULT 'mirror',
      byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL, flussi INTEGER NOT NULL, prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
      PRIMARY KEY (giorno, ip, interno, verso, proto, porta, collector_id, fonte)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS idx_traffico_esterni_interno ON traffico_esterni (interno, giorno);
    CREATE TABLE IF NOT EXISTS traffico_nomi_ip (ip TEXT NOT NULL, tipo TEXT NOT NULL, nome TEXT NOT NULL, ultima_vista TEXT NOT NULL, PRIMARY KEY (ip, tipo)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS traffico_paesi (paese TEXT PRIMARY KEY, prima_vista TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS traffico_oggetti (
      chiave TEXT PRIMARY KEY, ambito TEXT NOT NULL DEFAULT 'interno', nome TEXT NOT NULL, nota TEXT NOT NULL DEFAULT '',
      creato_da TEXT NOT NULL DEFAULT '', creato_il TEXT NOT NULL, aggiornato_il TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS traffico_identita (
      collector_id INTEGER NOT NULL, mac TEXT NOT NULL, ip TEXT NOT NULL DEFAULT '', fonte TEXT NOT NULL,
      vlan INTEGER NOT NULL DEFAULT 0, nome TEXT NOT NULL DEFAULT '', tipo TEXT NOT NULL DEFAULT '',
      prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
      PRIMARY KEY (collector_id, mac, ip, fonte)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS idx_traffico_identita_ip ON traffico_identita (ip, fonte);
    CREATE INDEX IF NOT EXISTS idx_traffico_identita_mac ON traffico_identita (mac);
    CREATE TABLE IF NOT EXISTS traffico_ore (
      ora TEXT NOT NULL, client TEXT NOT NULL, server TEXT NOT NULL, proto INTEGER NOT NULL, porta INTEGER NOT NULL,
      collector_id INTEGER NOT NULL, fonte TEXT NOT NULL DEFAULT 'mirror',
      byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL, flussi INTEGER NOT NULL, esterni INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (ora, client, server, proto, porta, collector_id, fonte)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS idx_traffico_ore_client ON traffico_ore (client, ora);
    CREATE INDEX IF NOT EXISTS idx_traffico_ore_server ON traffico_ore (server, ora);
  `);
  // Destinazioni esterne anche dai flussi degli apparati (05/12): `fonte` entra nella chiave come per le coppie, così
  // copia e flussi dello stesso tratto non si sommano (si legge il massimo). La tabella di prima si ricostruisce una volta.
  if (!(db.prepare("PRAGMA table_info(traffico_esterni)").all() as { name: string }[]).some((c) => c.name === "fonte")) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE traffico_esterni_v2 (
          giorno TEXT NOT NULL, ip TEXT NOT NULL, interno TEXT NOT NULL, verso TEXT NOT NULL DEFAULT 'fuori',
          proto INTEGER NOT NULL, porta INTEGER NOT NULL, collector_id INTEGER NOT NULL, fonte TEXT NOT NULL DEFAULT 'mirror',
          byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL, flussi INTEGER NOT NULL, prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
          PRIMARY KEY (giorno, ip, interno, verso, proto, porta, collector_id, fonte)) WITHOUT ROWID;
        INSERT INTO traffico_esterni_v2 (giorno, ip, interno, verso, proto, porta, collector_id, fonte, byte, pacchetti, flussi, prima_vista, ultima_vista)
          SELECT giorno, ip, interno, verso, proto, porta, collector_id, 'mirror', byte, pacchetti, flussi, prima_vista, ultima_vista FROM traffico_esterni;
        DROP TABLE traffico_esterni;
        ALTER TABLE traffico_esterni_v2 RENAME TO traffico_esterni;
        CREATE INDEX IF NOT EXISTS idx_traffico_esterni_interno ON traffico_esterni (interno, giorno);
      `);
    })();
  }
  // `fonte` (mirror, netflow, sflow) fa parte della chiave: i flussi campionati di un apparato non si
  // sommano al mirror dello stesso tratto. La chiave primaria non si altera: la tabella nata senza
  // `fonte` (20/11, prima di NetFlow e sFlow) si ricostruisce una volta, con le righe che ha.
  if (!(db.prepare("PRAGMA table_info(traffico_coppie)").all() as { name: string }[]).some((c) => c.name === "fonte")) {
    db.transaction(() => {
      db.exec(`
        CREATE TABLE traffico_coppie_v2 (
          giorno TEXT NOT NULL, collector_id INTEGER NOT NULL, fonte TEXT NOT NULL DEFAULT 'mirror', client TEXT NOT NULL, server TEXT NOT NULL,
          proto INTEGER NOT NULL, porta INTEGER NOT NULL, byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL,
          flussi INTEGER NOT NULL, esterni INTEGER NOT NULL DEFAULT 0, prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
          PRIMARY KEY (giorno, collector_id, fonte, client, server, proto, porta));
        INSERT INTO traffico_coppie_v2 (giorno, collector_id, fonte, client, server, proto, porta, byte, pacchetti, flussi, esterni, prima_vista, ultima_vista)
          SELECT giorno, collector_id, 'mirror', client, server, proto, porta, byte, pacchetti, flussi, esterni, prima_vista, ultima_vista FROM traffico_coppie;
        DROP TABLE traffico_coppie;
        ALTER TABLE traffico_coppie_v2 RENAME TO traffico_coppie;
      `);
    })();
  }
  // Liste di DA-GEO (24/11): `fonte` ha al più una riga, il codice del dispositivo è cifrato.
  db.exec(`
    CREATE TABLE IF NOT EXISTS traffico_liste_fonte (
      id INTEGER PRIMARY KEY, url TEXT NOT NULL, codice_enc TEXT NOT NULL, ultimo_giro TEXT, errore TEXT);
    CREATE TABLE IF NOT EXISTS traffico_liste (
      nome TEXT PRIMARY KEY, tipo TEXT NOT NULL, titolo TEXT NOT NULL DEFAULT '', fonte TEXT NOT NULL DEFAULT '',
      voci INTEGER NOT NULL, generato TEXT NOT NULL, in_errore INTEGER NOT NULL DEFAULT 0, scaricata_il TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS traffico_liste_reti (
      lista TEXT NOT NULL, inizio INTEGER NOT NULL, fine INTEGER NOT NULL, PRIMARY KEY (lista, inizio)) WITHOUT ROWID;
    CREATE TABLE IF NOT EXISTS traffico_liste_richiesta (
      id INTEGER PRIMARY KEY, url TEXT NOT NULL, numero TEXT NOT NULL, segreto_enc TEXT NOT NULL, scade TEXT NOT NULL);
  `);
  // collegamento guidato (25/11): di che cliente è il dispositivo, come lo dice DA-GEO
  if (!(db.prepare("PRAGMA table_info(traffico_liste_fonte)").all() as { name: string }[]).some((c) => c.name === "cliente"))
    db.exec("ALTER TABLE traffico_liste_fonte ADD COLUMN cliente TEXT NOT NULL DEFAULT ''");
  db.exec(`
    -- ZONA ROSSA (tappa 7, 23/11): nomi utente degli accessi. 90 giorni, solo amministratori, mai negli export.
    CREATE TABLE IF NOT EXISTS traffico_accessi (
      giorno TEXT NOT NULL, client TEXT NOT NULL, server TEXT NOT NULL, protocollo TEXT NOT NULL, utente TEXT NOT NULL,
      dominio TEXT NOT NULL DEFAULT '', esito TEXT NOT NULL, collector_id INTEGER NOT NULL,
      volte INTEGER NOT NULL, prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
      PRIMARY KEY (giorno, client, server, protocollo, utente, dominio, esito, collector_id)) WITHOUT ROWID;
    -- Flussi dagli apparati (01/12): da quando una fonte (netflow, sflow) arriva da un collector. Serve all'apprendimento per fonte.
    CREATE TABLE IF NOT EXISTS traffico_fonti (
      collector_id INTEGER NOT NULL, fonte TEXT NOT NULL, prima_vista TEXT NOT NULL,
      PRIMARY KEY (collector_id, fonte)) WITHOUT ROWID;
    -- Gli apparati che mandano flussi a un collector, come li dichiara lui in /v1/stato.
    CREATE TABLE IF NOT EXISTS traffico_apparati (
      collector_id INTEGER NOT NULL, indirizzo TEXT NOT NULL, fonte TEXT NOT NULL,
      primo_visto TEXT NOT NULL, ultimo_visto TEXT NOT NULL, versione INTEGER NOT NULL DEFAULT 0, campionamento INTEGER NOT NULL DEFAULT 0,
      PRIMARY KEY (collector_id, indirizzo, fonte)) WITHOUT ROWID;
    -- Byte per apparato e coppia di interfacce (ifIndex), per giorno. 90 giorni come le coppie.
    CREATE TABLE IF NOT EXISTS traffico_apparati_porte (
      giorno TEXT NOT NULL, collector_id INTEGER NOT NULL, indirizzo TEXT NOT NULL, fonte TEXT NOT NULL,
      if_in INTEGER NOT NULL, if_out INTEGER NOT NULL, byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL, flussi INTEGER NOT NULL,
      PRIMARY KEY (giorno, collector_id, indirizzo, fonte, if_in, if_out)) WITHOUT ROWID;
    -- Che traffico è passato da una coppia di interfacce (01/12): il tipo si ricava alla lettura da protocollo e porta
    -- del servizio che il collector manda dalla 0.3.0. La porta non si salva: al più 13 righe per coppia e giorno.
    CREATE TABLE IF NOT EXISTS traffico_apparati_tipi (
      giorno TEXT NOT NULL, collector_id INTEGER NOT NULL, indirizzo TEXT NOT NULL, fonte TEXT NOT NULL,
      if_in INTEGER NOT NULL, if_out INTEGER NOT NULL, tipo TEXT NOT NULL, byte INTEGER NOT NULL,
      PRIMARY KEY (giorno, collector_id, indirizzo, fonte, if_in, if_out, tipo)) WITHOUT ROWID;
    -- Traduzioni NAT raccontate da un apparato (01/12, collector 0.4.0), per giorno. Verso uscita: interno → pubblico (porte a 0).
    -- Verso entrata: una pubblicazione usata davvero, pubblico:porta → interno:porta_interna.
    CREATE TABLE IF NOT EXISTS traffico_nat (
      giorno TEXT NOT NULL, collector_id INTEGER NOT NULL, apparato TEXT NOT NULL, verso TEXT NOT NULL,
      interno TEXT NOT NULL, pubblico TEXT NOT NULL, proto INTEGER NOT NULL, porta INTEGER NOT NULL, porta_interna INTEGER NOT NULL,
      byte INTEGER NOT NULL, pacchetti INTEGER NOT NULL, flussi INTEGER NOT NULL, prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
      PRIMARY KEY (giorno, collector_id, apparato, verso, interno, pubblico, proto, porta, porta_interna)) WITHOUT ROWID;
    CREATE INDEX IF NOT EXISTS idx_traffico_coppie_client ON traffico_coppie (client, giorno);
    CREATE INDEX IF NOT EXISTS idx_traffico_coppie_server ON traffico_coppie (server, giorno);
  `);
  // Colonna aggiunta dopo la prima stesura della tabella: ALTER idempotente.
  const colonne = (db.prepare("PRAGMA table_info(traffico_collector)").all() as { name: string }[]).map((c) => c.name);
  if (!colonne.includes("cursore_nomi")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_nomi INTEGER NOT NULL DEFAULT 0");
  if (!colonne.includes("cursore_identita")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_identita INTEGER NOT NULL DEFAULT 0");
  if (!colonne.includes("cursore_esterni")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_esterni INTEGER NOT NULL DEFAULT 0");
  if (!colonne.includes("cursore_nomi_ip")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_nomi_ip INTEGER NOT NULL DEFAULT 0");
  if (!colonne.includes("cursore_connessioni")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_connessioni INTEGER NOT NULL DEFAULT 0");
  if (!colonne.includes("cursore_accessi")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_accessi INTEGER NOT NULL DEFAULT 0");
  // Esche della sonda (13/12/2026): cursore di /v1/esche.
  if (!colonne.includes("cursore_esche")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_esche INTEGER NOT NULL DEFAULT 0");
  // Flussi dagli apparati (01/12): cursore di /v1/apparati e righe che il collector ha rifiutato (apparati non dichiarati).
  if (!colonne.includes("cursore_apparati")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_apparati INTEGER NOT NULL DEFAULT 0");
  if (!colonne.includes("cursore_nat")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_nat INTEGER NOT NULL DEFAULT 0");
  if (!colonne.includes("flussi_rifiutati")) db.exec("ALTER TABLE traffico_collector ADD COLUMN flussi_rifiutati INTEGER");
  // Sonda avanzata (Zeek, 23/11): chi conta su quel collector, da /v1/stato. NULL = collector di prima, che non lo dice.
  if (!colonne.includes("profilo")) db.exec("ALTER TABLE traffico_collector ADD COLUMN profilo TEXT");
  if (!colonne.includes("motore")) db.exec("ALTER TABLE traffico_collector ADD COLUMN motore TEXT");
  if (!colonne.includes("versione_motore")) db.exec("ALTER TABLE traffico_collector ADD COLUMN versione_motore TEXT");
  if (!colonne.includes("freno")) db.exec("ALTER TABLE traffico_collector ADD COLUMN freno INTEGER");
  // Sonda avanzata (Zeek, 23/11): byte del ritorno e «ha risposto». NULL = il collector non lo sa (profilo leggero), mai 0.
  for (const tabella of ["traffico_coppie", "traffico_ore"]) {
    const c = (db.prepare(`PRAGMA table_info(${tabella})`).all() as { name: string }[]).map((x) => x.name);
    if (!c.includes("byte_ritorno")) db.exec(`ALTER TABLE ${tabella} ADD COLUMN byte_ritorno INTEGER`);
    // Chi ha visto la coppia fra gli apparati che mandano flussi (01/12): indirizzi separati da virgola, NULL = nessuno o collector di prima.
    if (!c.includes("apparati")) db.exec(`ALTER TABLE ${tabella} ADD COLUMN apparati TEXT`);
    if (!c.includes("risposta")) db.exec(`ALTER TABLE ${tabella} ADD COLUMN risposta INTEGER`);
  }
  // Suricata (09/12): avvisi di rete e firme, cursori e stato del motore per collector. Tutto additivo.
  db.exec(`
    CREATE TABLE IF NOT EXISTS traffico_avvisi (
      id INTEGER PRIMARY KEY AUTOINCREMENT, sid INTEGER NOT NULL, gid INTEGER NOT NULL, gravita INTEGER NOT NULL,
      client TEXT NOT NULL, server TEXT NOT NULL, proto INTEGER NOT NULL, porta INTEGER NOT NULL, verso TEXT NOT NULL,
      app_proto TEXT NOT NULL DEFAULT '', prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
      volte INTEGER NOT NULL, stato TEXT NOT NULL DEFAULT 'nuovo', UNIQUE (sid, gid, client, server, proto, porta));
    CREATE INDEX IF NOT EXISTS idx_traffico_avvisi_vista ON traffico_avvisi (ultima_vista);
    -- Appoggio per il massimo fra collector: i volte di una finestra per collector; si tengono pochi giorni.
    CREATE TABLE IF NOT EXISTS traffico_avvisi_finestre (
      inizio TEXT NOT NULL, sid INTEGER NOT NULL, gid INTEGER NOT NULL, client TEXT NOT NULL, server TEXT NOT NULL,
      proto INTEGER NOT NULL, porta INTEGER NOT NULL, collector_id INTEGER NOT NULL, volte INTEGER NOT NULL,
      PRIMARY KEY (inizio, sid, gid, client, server, proto, porta, collector_id)) WITHOUT ROWID;
    -- Quale sonda ha visto l'avviso (10/12): resta quanto l'avviso, per il riquadro «Sonda che li ha visti».
    CREATE TABLE IF NOT EXISTS traffico_avvisi_sonde (
      sid INTEGER NOT NULL, gid INTEGER NOT NULL, client TEXT NOT NULL, server TEXT NOT NULL,
      proto INTEGER NOT NULL, porta INTEGER NOT NULL, collector_id INTEGER NOT NULL, ultima TEXT NOT NULL,
      PRIMARY KEY (sid, gid, client, server, proto, porta, collector_id)) WITHOUT ROWID;
    INSERT OR IGNORE INTO traffico_avvisi_sonde (sid, gid, client, server, proto, porta, collector_id, ultima)
      SELECT sid, gid, client, server, proto, porta, collector_id, MAX(inizio) FROM traffico_avvisi_finestre
      WHERE NOT EXISTS (SELECT 1 FROM traffico_avvisi_sonde) GROUP BY sid, gid, client, server, proto, porta, collector_id;
    CREATE TABLE IF NOT EXISTS traffico_firme (
      sid INTEGER PRIMARY KEY, rev INTEGER NOT NULL, testo TEXT NOT NULL, categoria TEXT NOT NULL,
      gravita INTEGER NOT NULL, fonte TEXT NOT NULL, accesa INTEGER NOT NULL, aggiornata TEXT NOT NULL);
  `);
  if (!colonne.includes("cursore_avvisi")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_avvisi INTEGER NOT NULL DEFAULT 0");
  if (!colonne.includes("cursore_firme")) db.exec("ALTER TABLE traffico_collector ADD COLUMN cursore_firme INTEGER NOT NULL DEFAULT 0");
  // Stato di Suricata da /v1/stato. NULL = collector di prima, senza Suricata.
  if (!colonne.includes("suricata")) db.exec("ALTER TABLE traffico_collector ADD COLUMN suricata TEXT");
  if (!colonne.includes("versione_suricata")) db.exec("ALTER TABLE traffico_collector ADD COLUMN versione_suricata TEXT");
  if (!colonne.includes("suricata_visti")) db.exec("ALTER TABLE traffico_collector ADD COLUMN suricata_visti INTEGER");
  if (!colonne.includes("suricata_persi")) db.exec("ALTER TABLE traffico_collector ADD COLUMN suricata_persi INTEGER");
  // Regole di Suricata gestite da IPAM (09/12): le scelte del cliente (un solo documento, versione che cresce a ogni
  // salvataggio) e, per collector, il gettone di scrittura (cifrato come quello di lettura) e lo stato dell'applicazione.
  db.exec(`
    CREATE TABLE IF NOT EXISTS traffico_regole_scelte (
      id INTEGER PRIMARY KEY CHECK (id = 1), documento TEXT NOT NULL, versione INTEGER NOT NULL,
      aggiornato_il TEXT NOT NULL, aggiornato_da TEXT NOT NULL);
  `);
  const nuove: [string, string][] = [
    ["gettone_scrittura_enc", "TEXT"],
    // NULL = non so; 0 = il collector ha risposto 404 (nessun gettone di scrittura suo); 1 = accetta scritture.
    ["regole_scritture", "INTEGER"],
    ["regole_versione_inviata", "INTEGER"],
    ["regole_inviata_il", "TEXT"],
    ["regole_versione_applicata", "INTEGER"],
    ["regole_applicata_il", "TEXT"],
    ["regole_caricate", "INTEGER"],
    ["regole_fallite", "INTEGER"],
    ["regole_errore", "TEXT"],
    ["regole_in_applicazione", "INTEGER NOT NULL DEFAULT 0"],
  ];
  for (const [nome, tipo] of nuove) {
    if (!colonne.includes(nome)) db.exec(`ALTER TABLE traffico_collector ADD COLUMN ${nome} ${tipo}`);
  }
  // ZONA ROSSA (10/12): valori riservati (password e comunità in chiaro, CIFRATI dal collector con la chiave pubblica di IPAM).
  // `traffico_riservati_chiavi` tiene la chiave privata (cifrata con `encrypt`) in una tabella a parte e NON in tenant_settings,
  // che viaggia intera negli export: questa tabella non è nel registro del trasferimento. `traffico_riservati_richieste` è il
  // registro: i trigger rifiutano ogni UPDATE e ogni DELETE. `errore` è un testo fisso di una lista chiusa, mai un dato.
  db.exec(`
    CREATE TABLE IF NOT EXISTS traffico_riservati (
      id INTEGER PRIMARY KEY AUTOINCREMENT, tipo TEXT NOT NULL, client TEXT NOT NULL, server TEXT NOT NULL,
      porta INTEGER NOT NULL, impronta TEXT NOT NULL, noto INTEGER NOT NULL, troppo_lungo INTEGER NOT NULL,
      cifrato TEXT NOT NULL, versione_chiave INTEGER NOT NULL, collector_id INTEGER NOT NULL,
      volte INTEGER NOT NULL, prima_vista TEXT NOT NULL, ultima_vista TEXT NOT NULL,
      -- L'ultimo giorno letto e il conteggio di quel giorno, come lo dà il collector (cumulativo): una riga riletta con più
      -- ripetizioni aggiunge la differenza, non il totale.
      giorno_ultimo TEXT NOT NULL DEFAULT '', volte_giorno INTEGER NOT NULL DEFAULT 0,
      UNIQUE (tipo, client, server, porta, impronta, versione_chiave, collector_id));
    CREATE INDEX IF NOT EXISTS idx_traffico_riservati_impronta ON traffico_riservati (impronta);
    CREATE INDEX IF NOT EXISTS idx_traffico_riservati_vista ON traffico_riservati (ultima_vista);
    CREATE TABLE IF NOT EXISTS traffico_riservati_chiavi (
      id INTEGER PRIMARY KEY CHECK (id = 1), chiave_enc TEXT NOT NULL, sale_enc TEXT NOT NULL,
      versione INTEGER NOT NULL, creata_il TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS traffico_riservati_richieste (
      id INTEGER PRIMARY KEY AUTOINCREMENT, quando TEXT NOT NULL, azione TEXT NOT NULL,
      utente_id INTEGER NOT NULL, utente_nome TEXT NOT NULL, motivo TEXT NOT NULL, esito TEXT NOT NULL,
      tipo TEXT NOT NULL DEFAULT '', client TEXT NOT NULL DEFAULT '', server TEXT NOT NULL DEFAULT '',
      porta INTEGER NOT NULL DEFAULT 0, impronta TEXT NOT NULL DEFAULT '', errore TEXT NOT NULL DEFAULT '');
    CREATE TRIGGER IF NOT EXISTS traffico_riservati_richieste_no_update BEFORE UPDATE ON traffico_riservati_richieste
      BEGIN SELECT RAISE(ABORT, 'registro delle richieste: non si modifica'); END;
    CREATE TRIGGER IF NOT EXISTS traffico_riservati_richieste_no_delete BEFORE DELETE ON traffico_riservati_richieste
      BEGIN SELECT RAISE(ABORT, 'registro delle richieste: non si cancella'); END;
  `);
  const nuoveRiservati: [string, string][] = [
    ["cursore_riservati", "INTEGER NOT NULL DEFAULT 0"],
    // Cosa riporta il collector in /v1/stato (versione della chiave, 0 = spento) e cosa ne pensa IPAM:
    // NULL | 'acceso' | 'da_accendere' | 'da_spegnere'. L'errore è un testo fisso, mai un dato.
    ["riservati_versione", "INTEGER"],
    ["riservati_stato", "TEXT"],
    ["riservati_errore", "TEXT"],
    ["riservati_falliti", "INTEGER"],
    ["riservati_scartati", "INTEGER"],
  ];
  for (const [nome, tipo] of nuoveRiservati) {
    if (!colonne.includes(nome)) db.exec(`ALTER TABLE traffico_collector ADD COLUMN ${nome} ${tipo}`);
  }
  // `letta_il`: l'ora di IPAM (mai della sonda) in cui la riga è stata letta o aggiornata; lo sfoltimento dei 30 giorni guarda questa.
  // Le righe già presenti ripartono da adesso (una volta sola, alla creazione della colonna).
  const colonneRis = (db.prepare("PRAGMA table_info(traffico_riservati)").all() as { name: string }[]).map((c) => c.name);
  if (!colonneRis.includes("letta_il")) {
    db.exec("ALTER TABLE traffico_riservati ADD COLUMN letta_il TEXT NOT NULL DEFAULT ''");
    db.exec("UPDATE traffico_riservati SET letta_il = datetime('now') WHERE letta_il = ''");
  }
  db.exec("CREATE INDEX IF NOT EXISTS idx_traffico_riservati_letta ON traffico_riservati (letta_il)");
  // Inviti per installare una sonda (10/12/2026, ADR 0047): del codice c'è solo l'hash. Date ISO scritte da `inviti.ts`.
  db.exec(`
    CREATE TABLE IF NOT EXISTS traffico_inviti (
      id INTEGER PRIMARY KEY AUTOINCREMENT, codice_hash TEXT NOT NULL UNIQUE, tipo TEXT NOT NULL, nome TEXT NOT NULL,
      indirizzo TEXT NOT NULL, gateway TEXT NOT NULL, vlan_fuori TEXT NOT NULL DEFAULT '', esportatori TEXT NOT NULL DEFAULT '',
      creato TEXT NOT NULL, scade TEXT NOT NULL, creato_da TEXT NOT NULL DEFAULT '', stato TEXT NOT NULL DEFAULT 'aperto',
      passo INTEGER NOT NULL DEFAULT 0, errore TEXT, errore_passo INTEGER, aggiornato TEXT NOT NULL, collector_id INTEGER);
  `);
  // «Ospita anche honeypot» (28/12/2026): lo script d'installazione aggiunge alla sonda la scheda per gli honeypot.
  if (!(db.prepare("PRAGMA table_info(traffico_inviti)").all() as { name: string }[]).some((c) => c.name === "esche")) {
    db.exec("ALTER TABLE traffico_inviti ADD COLUMN esche INTEGER NOT NULL DEFAULT 0");
  }
  // Honeypot distribuiti (Riccardo, 28/12/2026): IPAM è la fonte, la sonda esegue. Un indirizzo sta in un honeypot solo.
  db.exec(`
    CREATE TABLE IF NOT EXISTS honeypot_distribuiti (
      id INTEGER PRIMARY KEY AUTOINCREMENT, collector_id INTEGER NOT NULL, nome TEXT NOT NULL, vlan INTEGER,
      ip TEXT NOT NULL UNIQUE, indirizzo TEXT NOT NULL, profilo TEXT NOT NULL, servizi TEXT NOT NULL,
      acceso INTEGER NOT NULL DEFAULT 1, creato_il TEXT NOT NULL, creato_da TEXT NOT NULL DEFAULT '');
    CREATE INDEX IF NOT EXISTS idx_honeypot_collector ON honeypot_distribuiti(collector_id);
  `);
  pronte.add(db);
}
