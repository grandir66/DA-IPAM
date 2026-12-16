import { createServer } from "http";
import { createServer as createSecureServer } from "https";
import { readFileSync } from "fs";
import next from "next";
import { ensureEnvSecrets, assertContainerSecretsConfigured } from "./src/lib/env-secrets";
import { logEncryptionKeyHealthAtBoot } from "./src/lib/encryption-key-health";
import { attachSshTerminalWs } from "./src/lib/ssh-terminal/ws-handler";
import { leggiProfilo, messaggioProfiloNonValido } from "./src/lib/profilo";
import { cifraturaCartella } from "./src/lib/profilo-cifratura";
import { resolveDataDir } from "./src/lib/data-dir";
import { controlloVolume } from "./src/lib/volume-richiesto";
import { indirizzoAscolto } from "./src/lib/ascolto";
import { avviaPrecarica, preparaChiavePrecarica } from "./src/lib/precarica-avvio";
import { dimenticaElenchi } from "./src/lib/memoria-breve";

// ── Tipo d'installazione (ADR 0037): prima dei segreti, di Next e dello scheduler.
// Assente = installazione com'è oggi; un valore sconosciuto non parte.
const tipoInstallazione = leggiProfilo();
if (!tipoInstallazione.ok) {
  console.error(`FATAL ${messaggioProfiloNonValido(tipoInstallazione.letto)}`);
  process.exit(1);
}
if (tipoInstallazione.profilo !== "installazione") {
  console.info(`[Profilo] ${tipoInstallazione.profilo}`);
}
// Sul PC del tecnico stanno i dati di più clienti: senza volume cifrato non si parte, e
// nemmeno se il controllo non sa rispondere (contenitore LUKS non aperto, comandi assenti).
// DA_INVENT_DATA_DIR deve stare nell'unità systemd, non in `.env.local`: quello lo carica
// Next dentro `next()`, dopo questo controllo, che guarderebbe un'altra cartella.
if (tipoInstallazione.profilo === "tecnico") {
  const cartellaDati = resolveDataDir();
  const cifratura = cifraturaCartella(cartellaDati);
  if (cifratura.stato !== "cifrato") {
    const perche = cifratura.stato === "in_chiaro" ? `è in chiaro: ${cifratura.come}` : `non so dire se è cifrata: ${cifratura.motivo}`;
    console.error(`FATAL installazione «tecnico»: la cartella dati ${cartellaDati} ${perche}. Aprire o creare il volume cifrato e riavviare.`);
    process.exit(1);
  }
  console.info(`[Profilo] cartella dati su volume cifrato: ${cifratura.come}`);
}

// Appliance col volume cifrato (P0-3): a volume chiuso non si parte, mai un database vuoto sul disco in chiaro.
const volume = controlloVolume(process.cwd(), resolveDataDir());
if (volume.richiesto) {
  if (!volume.ok) {
    console.error(`FATAL ${volume.messaggio}`);
    process.exit(1);
  }
  console.info(`[Volume] cartella dati su volume cifrato: ${volume.come}`);
}

// ── Segreti: container = compose .env host; systemd = .env.local (install.sh) ──
assertContainerSecretsConfigured();
ensureEnvSecrets();
logEncryptionKeyHealthAtBoot();

// ── Global error handlers — prevent silent crashes ──
process.on("uncaughtException", (err) => {
  console.error("FATAL uncaughtException — il processo continua ma potrebbe essere instabile:", err);
});
process.on("unhandledRejection", (reason) => {
  console.error("WARN unhandledRejection:", reason);
});

const dev = process.env.NODE_ENV !== "production";
const hostname = indirizzoAscolto();
const port = parseInt(process.env.PORT || "3001", 10);

// Chiave del preriscaldamento della Dashboard: nel processo prima che parta Next (05/12/2026).
preparaChiavePrecarica();
const app = next({ dev, hostname, port });

// Gli elenchi tenuti un minuto in memoria (Subnet, Apparati, Traffico) si buttano appena una richiesta che scrive
// ha risposto: chi ha modificato qualcosa rivede subito l'elenco vero (08/12/2026).
function dopoUnaScrittura(req: { method?: string; url?: string }, res: { on(evento: "finish", f: () => void): unknown }): void {
  const metodo = req.method ?? "GET";
  if (metodo === "GET" || metodo === "HEAD" || metodo === "OPTIONS") return;
  const url = req.url ?? "";
  if (!url.startsWith("/api/") || url.startsWith("/api/interno/") || url.startsWith("/api/auth/")) return;
  res.on("finish", dimenticaElenchi);
}
const handle = app.getRequestHandler();

app.prepare().then(() => {
  const tlsCert = process.env.TLS_CERT;
  const tlsKey = process.env.TLS_KEY;

  if (tlsCert && tlsKey) {
    try {
      const options = {
        cert: readFileSync(tlsCert),
        key: readFileSync(tlsKey),
      };
      const httpsServer = createSecureServer(options, (req, res) => {
        dopoUnaScrittura(req, res);
        handle(req, res);
      });
      attachSshTerminalWs(httpsServer); // terminale SSH web (/ws/ssh)
      httpsServer.listen(port, hostname, () => {
        console.log(`> DA-INVENT ready on https://localhost:${port}`);
        avviaInizializzazioni();
        avviaPrecarica({ tls: true, hostname, port });
      });

      // Optional HTTP redirect
      if (process.env.TLS_REDIRECT === "true") {
        const httpPort = parseInt(process.env.HTTP_PORT || "80", 10);
        createServer((req, res) => {
          const host = req.headers.host?.replace(`:${httpPort}`, `:${port}`) || `localhost:${port}`;
          res.writeHead(301, { Location: `https://${host}${req.url}` });
          res.end();
        }).listen(httpPort, hostname, () => {
          console.log(`> HTTP redirect on port ${httpPort} → https://localhost:${port}`);
        });
      }
    } catch (err) {
      console.error("Errore caricamento certificati TLS:", err);
      console.log("Avvio in modalità HTTP...");
      startHttp();
    }
  } else {
    if (!dev) console.warn("⚠ ATTENZIONE: Server avviato in HTTP. Configura TLS_CERT e TLS_KEY per HTTPS.");
    startHttp();
  }

  function startHttp() {
    const httpServer = createServer((req, res) => {
      dopoUnaScrittura(req, res);
      handle(req, res);
    });
    attachSshTerminalWs(httpServer); // terminale SSH web (/ws/ssh)
    httpServer.listen(port, hostname, () => {
      console.log(`> DA-INVENT ready on http://${hostname}:${port} (anche http://localhost:${port})`);
      avviaInizializzazioni();
      avviaPrecarica({ tls: false, hostname, port });
    });
  }

  function avviaInizializzazioni() {
    initCron().catch((error) => {
      console.error("CRITICAL: inizializzazione dei timer fallita:", error);
    });
  }

  async function initCron() {
    // da-vault (piano 2026-10-23): sblocco del vault e cache di DA-Link (passo 6 del vault semplice, 29/10), solo con
    // un interruttore acceso (DA_VAULT_OPENBAO=1 rimasto nel file entra per essere rifiutato: OpenBao tolto il 02/11; spenti di
    // serie: l'avvio resta quello di oggi). SI ASPETTA prima di ogni altra inizializzazione (revisione del 23/10): le
    // altre (migrazione dei segreti delle installazioni, scheduler, notificatori) possono chiamare `encrypt()`, che col
    // vault locale acceso e non ancora sbloccato lancia. `avviaVault()` sblocca dal TPM in modo sincrono; se non
    // riesce, il vault resta bloccato col motivo (banner, scansioni in pausa) e il resto parte comunque.
    if (process.env.DA_VAULT_LOCALE === "1" || process.env.DA_VAULT_OPENBAO === "1" || process.env.DA_VAULT_DALINK === "1") {
      try {
        const { avviaVault } = await import("./src/lib/vault/avvio");
        avviaVault();
      } catch (error) {
        console.error("CRITICAL: avvio del vault fallito — credenziali non leggibili, scansioni in pausa:", error);
      }
    }

    // Boot migration prima dello scheduler: garantisce che ogni tenant abbia
    // known_host_check sui propri network e nessun fast_scan rischioso schedulato.
    // Vedi src/lib/cron/scheduler-defaults.ts e incident cliente A 2026-05-25.
    import("./src/lib/cron/scheduler-defaults").then(({ applySchedulerBootMigration }) => {
      try { applySchedulerBootMigration(); }
      catch (e) { console.error("WARNING: scheduler boot migration failed:", e); }
    }).catch((error) => {
      console.error("WARNING: scheduler-defaults module load failed:", error);
    });

    // Segreti delle installazioni LibreNMS/Graylog fatte prima di T3-27: se
    // manca la copia cifrata nell'hub, la legge dall'ambiente del container
    // (sola lettura) e la salva. Non blocca l'avvio.
    import("./src/lib/integrations/segreti-migrazione").then(({ migraSegretiInstallazioniAllAvvio }) =>
      migraSegretiInstallazioniAllAvvio(),
    ).catch((error) => {
      console.error("WARNING: migrazione dei segreti delle installazioni fallita:", error);
    });

    import("./src/lib/cron/scheduler").then(({ initializeScheduler }) => {
      initializeScheduler();
      console.log("> Cron scheduler initialized");
    }).catch((error) => {
      console.error("CRITICAL: Failed to initialize scheduler — cron jobs will NOT run:", error);
    });

    // Backup scheduler hub-level (separato dal scheduler per-tenant sopra).
    // Nightly snapshot di hub.db + tenant DBs. Vedi src/lib/backup/scheduler.ts.
    import("./src/lib/backup/scheduler").then(({ initializeBackupScheduler }) => {
      initializeBackupScheduler();
      console.log("> Backup scheduler initialized");
    }).catch((error) => {
      console.error("WARNING: Backup scheduler init failed (backup nightly NON attivo):", error);
    });

    // Notifica salute appliance (disco/Docker) ogni 30 min, indipendente
    // dalla UI: l'incident cliente A 2026-07-28 (disco 100%) è passato inosservato
    // proprio perché nessuno aveva la dashboard aperta.
    import("./src/lib/modules/appliance-health-notify").then(({ initializeApplianceHealthNotifier }) => {
      initializeApplianceHealthNotifier();
      console.log("> Appliance health notifier initialized");
    }).catch((error) => {
      console.error("WARNING: appliance health notifier init failed:", error);
    });

    // Allarme sulle sincronizzazioni ferme, ogni 30 min. Stesso motivo del
    // precedente, incidente diverso: il 2026-09-02 tutti i job di un tenant
    // hanno fallito per 4h40 senza che nessun canale lo dicesse.
    import("./src/lib/health/scheduler-health-notify").then(({ initializeSchedulerHealthNotifier }) => {
      initializeSchedulerHealthNotifier();
      console.log("> Scheduler health notifier initialized");
    }).catch((error) => {
      console.error("WARNING: scheduler health notifier init failed:", error);
    });

    // Chocolatey automatico sugli host Windows con credenziale WinRM (21/10/2026):
    // giro notturno alle 02:00 per chi non ce l'ha o ha un tentativo fallito.
    // Interruttore nella pagina del modulo Patch Management (acceso di default).
    import("node-cron").then(async ({ default: cron }) => {
      const { giroNotturnoChoco } = await import("./src/lib/patch/choco-automatico");
      cron.schedule("0 2 * * *", () => {
        void giroNotturnoChoco();
      });
      console.log("> Chocolatey automatico: giro notturno alle 02:00");
    }).catch((error) => {
      console.error("WARNING: giro notturno di Chocolatey non avviato:", error);
    });

    // Un asset, una riga (16/12/2026): una macchina che ha cambiato indirizzo si aggiorna, il vecchio indirizzo va in archivio.
    // Ai minuti 10 e 40, fuori dai giri rapidi del quarto d'ora. Solo dove la pulizia degli host assenti è accesa.
    import("node-cron").then(async ({ default: cron }) => {
      const { giroAssetTutti } = await import("./src/lib/hosts/asset-unico");
      cron.schedule("10,40 * * * *", () => { void giroAssetTutti(); });
      console.log("> Macchine che cambiano indirizzo: giro ai minuti 10 e 40");
    }).catch((error) => {
      console.error("WARNING: giro delle macchine che cambiano indirizzo non avviato:", error);
    });

    // Dati sugli exploit per la pagina Vulnerabilità (22/10/2026): CISA KEV, Exploit-DB ed
    // EPSS alle 06:00, e 90 s dopo l'avvio se mancano o hanno più di 26 ore. Acceso di
    // default, levetta in Opzioni (automatismo.feed_exploit).
    import("./src/lib/vuln/exploit-feed/job").then(({ avviaFeedExploit }) => {
      avviaFeedExploit();
      console.log("> Dati sugli exploit: scaricamento alle 06:00");
    }).catch((error) => {
      console.error("WARNING: scaricamento dei dati sugli exploit non avviato:", error);
    });

    // CVE potenziali dalle versioni (08/11/2026, piano daipam-cve-locali): archivio NVD alle
    // 06:30, ricalcolo dei tenant ogni ora. Spento di serie, levetta in Opzioni
    // (automatismo.cve_potenziali): finché è spento i timer girano a vuoto.
    import("./src/lib/vuln/cve-locali/job").then(({ avviaCveLocali }) => {
      avviaCveLocali();
      console.log("> CVE potenziali: archivio NVD alle 06:30 (se acceso in Opzioni)");
    }).catch((error) => {
      console.error("WARNING: CVE potenziali non avviate:", error);
    });

    // Rapporto settimanale (15/12/2026): lunedì alle 7:00, solo i clienti che l'hanno acceso in Opzioni.
    import("./src/lib/rapporto/job").then(({ avviaRapportoSettimanale }) => {
      avviaRapportoSettimanale();
      console.log("> Rapporto settimanale: lunedì alle 7:00 (se acceso in Opzioni)");
    }).catch((error) => {
      console.error("WARNING: rapporto settimanale non avviato:", error);
    });

    // Chi si collega ai PC (23/10/2026, piano assegnatari da AD): Wazuh e WinRM ogni ora al
    // minuto 17. Spento di serie, si accende per cliente in Opzioni (automatismo.accessi_pc).
    import("./src/lib/assegnatari/job").then(({ avviaGiroAccessi }) => {
      avviaGiroAccessi();
      console.log("> Accessi ai PC: giro orario (solo i clienti che l'hanno acceso)");
    }).catch((error) => {
      console.error("WARNING: giro degli accessi ai PC non avviato:", error);
    });

    // Sensore trunk (25/10/2026): lettura ogni 2 minuti, solo per i clienti con
    // «Sensore trunk» acceso in Opzioni. Prima stava in coda al giro ARP (fino a 30 min).
    import("./src/lib/trunk/job").then(({ avviaLetturaTrunk }) => {
      avviaLetturaTrunk();
      console.log("> Sensore trunk: lettura ogni 2 minuti (solo i clienti che l'hanno acceso)");
    }).catch((error) => {
      console.error("WARNING: lettura del sensore trunk non avviata:", error);
    });

    // Collector di traffico (20/11/2026): lettura ogni 5 minuti, solo per i clienti che ne hanno uno.
    import("./src/lib/traffico/job").then(({ avviaLetturaTraffico }) => {
      avviaLetturaTraffico();
      console.log("> Collector di traffico: lettura ogni 5 minuti (solo i clienti che ne hanno uno)");
    }).catch((error) => {
      console.error("WARNING: lettura dei collector di traffico non avviata:", error);
    });

    // Servizi di rete (09/11/2026, Riccardo: «il massimo automatismo»): 3 minuti dopo l'avvio e
    // poi ogni 6 ore, porte comuni sugli host senza porte e sonde senza credenziali su tutte.
    import("./src/lib/servizi-rete/job").then(({ avviaGiroServiziAutomatico }) => {
      avviaGiroServiziAutomatico();
      console.log("> Servizi di rete: giro automatico all'avvio e ogni 6 ore");
    }).catch((error) => {
      console.error("WARNING: giro automatico dei servizi di rete non avviato:", error);
    });

    // Giri lanciati a mano e interrotti dal riavvio (10/11/2026): ripartono da capo, una volta sola,
    // novanta secondi dopo l'avvio. Regole e freni in `scanner/giri-da-rilanciare.ts`.
    setTimeout(() => {
      import("./src/lib/scanner/rilancia-giri").then(({ rilanciaGiriInterrotti }) => rilanciaGiriInterrotti()).catch((error) => {
        console.error("WARNING: rilancio dei giri interrotti non riuscito:", error);
      });
    }, 90_000).unref();

    // Matrice di segmentazione (09/11/2026, Riccardo: settimanale accesa di serie).
    import("./src/lib/segmentazione/job").then(({ avviaGiroSegmentazioneAutomatico }) => {
      avviaGiroSegmentazioneAutomatico();
      console.log("> Matrice di segmentazione: giro settimanale (lunedì 03:23)");
    }).catch((error) => {
      console.error("WARNING: giro della matrice di segmentazione non avviato:", error);
    });

    // Pianificazioni «Per device» (08/11/2026, piano profili per device, Passo 6): ogni minuto si lanciano i gruppi
    // confermati delle reti arrivate all'ora fissata. Nessuna pianificazione nasce da sola: la salva un amministratore.
    import("./src/lib/vuln/proposta/pianificazione-job").then(({ avviaPianificazioniDevice }) => {
      avviaPianificazioniDevice();
      console.log("> Pianificazioni Per device: controllo ogni minuto");
    }).catch((error) => {
      console.error("WARNING: pianificazioni Per device non avviate:", error);
    });

    // Mappa porte (07/11/2026): ricalcolo ogni 30 minuti dalle tabelle già lette. Non interroga gli apparati.
    import("./src/lib/mappa-porte/job").then(({ avviaMappaPorte }) => {
      avviaMappaPorte();
      console.log("> Mappa porte: ricalcolo ogni 30 minuti");
    }).catch((error) => {
      console.error("WARNING: ricalcolo della mappa porte non avviato:", error);
    });

    // Riconoscimento degli host unknown (06/11/2026): giro notturno con -O, spento di serie, si accende per cliente in
    // Opzioni (automatismo.riconoscimento).
    import("./src/lib/scanner/profili/sconosciuti-job").then(({ avviaGiroSconosciuti }) => {
      avviaGiroSconosciuti();
      console.log("> Riconoscimento unknown: giro notturno (solo i clienti che l'hanno acceso)");
    }).catch((error) => {
      console.error("WARNING: giro del riconoscimento non avviato:", error);
    });

    // Eventi di sicurezza dai domain controller senza Wazuh (29/10/2026): registro Sicurezza
    // via WinRM ogni 5 minuti, per la pagina «Alert sicurezza». Di serie solo dove Wazuh non
    // legge già gli allarmi; si sceglie per cliente in Opzioni (automatismo.eventi_dc).
    import("./src/lib/security/eventi-dc/job").then(({ avviaLetturaEventiDc }) => {
      avviaLetturaEventiDc();
      console.log("> Eventi dei DC: lettura ogni 5 minuti (dove Wazuh non li legge)");
    }).catch((error) => {
      console.error("WARNING: lettura degli eventi dei DC non avviata:", error);
    });

    // Segnale di vita verso DA-Link (tappa C1 NetBird). Spento finché non esiste
    // /etc/dalink/oggetto.env, scritto dal comando d'installazione di DA-Link:
    // senza quel file nessun giro arriva alla rete.
    import("./src/lib/dalink/segnale-job").then(({ avviaSegnaleDalink }) => {
      avviaSegnaleDalink();
    }).catch((error) => {
      console.error("WARNING: segnale DA-Link non avviato:", error);
    });

    // Archivio degli utenti (30/11/2026): se il secondo fattore è stato tolto o rimesso dal file d'ambiente, lo scrive nel registro.
    import("./src/lib/archivio-utenti/senza-fattore").then(({ allineaSegnoSenzaFattore }) => {
      const esito = allineaSegnoSenzaFattore();
      if (esito === "acceso") console.warn("ATTENZIONE: archivio degli utenti SENZA secondo fattore (DA_ARCHIVIO_SENZA_SECONDO_FATTORE=1)");
    }).catch((error) => {
      console.error("WARNING: stato del secondo fattore dell'archivio non registrato:", error);
    });

    // Protezione (25/11/2026): raccoglie i tentativi di accesso falliti (sshd, filtro di rete) e manda gli avvisi.
    // Sola lettura sul sistema; senza notifiche configurate registra e basta.
    import("./src/lib/protezione/tentativi-job").then(({ avviaGiroTentativi }) => {
      avviaGiroTentativi();
    }).catch((error) => {
      console.error("WARNING: giro dei tentativi di accesso non avviato:", error);
    });

    // Dati ESET delle postazioni letti da DA-Link (17/11/2026): rilievi e software. Spento di serie,
    // cliente per cliente (`eset.da_dalink`); senza oggetto.env il giro non arriva alla rete.
    import("./src/lib/integrations/eset-dalink-job").then(({ avviaLetturaEset }) => {
      avviaLetturaEset();
    }).catch((error) => {
      console.error("WARNING: lettura ESET da DA-Link non avviata:", error);
    });

    // Dati dell'ESVA (filtro della posta) dei domini del cliente, letti da DA-Link (02/12/2026). Spento di serie,
    // cliente per cliente (`esva.da_dalink`); senza oggetto.env il giro non arriva alla rete.
    import("./src/lib/integrations/esva-dalink-job").then(({ avviaLetturaEsva }) => {
      avviaLetturaEsva();
    }).catch((error) => {
      console.error("WARNING: lettura ESVA da DA-Link non avviata:", error);
    });

    // Invio di AD Health e inventario all'hub DA-Vul-can (A-IPAM). Spento finché
    // /etc/dalink/oggetto.env non ha VULCAN_TOKEN: ogni tic legge il file e, senza
    // gettone, si ferma lì (niente DB, niente rete). Un secondo avvio non crea altri timer.
    import("./src/lib/vulcan/job").then(({ avviaInvioVulcan }) => {
      avviaInvioVulcan();
      console.log("> Invio a DA-Vul-can: timer avviati (spenti senza VULCAN_TOKEN)");
    }).catch((error) => {
      console.error("WARNING: invio a DA-Vul-can non avviato:", error);
    });
  }
});
