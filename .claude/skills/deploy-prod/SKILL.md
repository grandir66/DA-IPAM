---
name: deploy-prod
description: Come arriva il codice sull'hub DA-IPAM (VM 533) — un push su dev, il timer da-ipam-update fa il resto; main è un rilascio alle appliance dei clienti
---

# Deploy sull'hub DA-IPAM (VM 533)

Riscritta il 09/12/2026: la versione di prima descriveva `da-invent` e un deploy a mano con
`git reset --hard` sul server, che non si usano più dal 25/10.

```text
Hub:        192.168.4.8, VM 533 sul nodo DA-PX-03
SSH:        ssh root@192.168.4.8   (oppure -J root@192.168.40.4 se non si arriva diretti)
Servizio:   da-ipam            (systemctl status da-ipam)
Cartella:   /opt/da-ipam       (/opt/da-invent è un collegamento qui)
Ambiente:   /opt/da-ipam/.env.local   (fuori da git; i segreti stanno in domarc.kdbx su Link)
Dati:       /opt/da-ipam/data/hub.db, /opt/da-ipam/data/tenants/<tenant>.db
Timer:      da-ipam-update.timer → scripts/auto-update.sh → scripts/update.sh --restart
```

## Come si pubblica: un push su `dev`

L'hub segue `dev`. Il timer `da-ipam-update` guarda `origin/dev` ogni 15 minuti (con l'intervallo minimo qui sotto); se il commit
è nuovo fa install, build in una cartella a parte, scambio, riavvio e controllo di
`/api/health`, e se qualcosa fallisce torna alla build di prima. **Un push su `dev` è un
deploy sull'hub**: non c'è un comando a mano da lanciare.

**Intervallo minimo** (`DA_INVENT_INTERVALLO_MIN_S`, oggi 120 minuti): dopo un aggiornamento
i commit nuovi si rimandano («rimando <commit>» nel registro di `da-ipam-update`). Un commit
di sola documentazione passa senza riavvio. Per non aspettare si fa come il pulsante
«Aggiorna ora»: `sudo -u <utente dell'app> touch /opt/da-ipam/data/aggiornamento-richiesto`
e `systemctl start --no-block da-ipam-update.service`. Lo si aspetta con la versione di
`/api/health`, non col tempo.

```bash
npm run version:release -- --staged-only
git push origin HEAD:dev
```

- Si pubblica da un worktree di `origin/dev`, mai dall'albero di lavoro condiviso.
- Sul server **non** si fa `git reset --hard` né si edita codice: una patch d'emergenza fatta
  là va in commit e push prima di chiudere.
- Per un lavoro a servizio fermo si ferma prima il timer
  (`systemctl stop da-ipam-update.timer`), altrimenti un aggiornamento arriva da solo.
- «Aggiorna ora» nell'interfaccia (o `DA_INVENT_FORZA_AGGIORNAMENTO=1`) forza un giro subito.

## `main` = rilascio alle appliance dei clienti

Le appliance dei clienti seguono `main`. Il push su `main` **si conferma con Riccardo** e si
fa solo con `scripts/rilascia-main.sh` (commit firmato, controllo coi firmatari di
`deploy/firmatari-rilasci`). `main` su GitHub è protetto.

## Verifica dopo il push

Si aspetta il **proprio commit**, non un numero di versione (altre sessioni pubblicano su
`dev` nello stesso tempo):

```bash
ssh root@192.168.4.8 "cd /opt/da-ipam && git log --oneline -5 && systemctl is-active da-ipam && curl -fsSk https://localhost/api/health"
```

Registro del servizio e dell'aggiornamento:

```bash
ssh root@192.168.4.8 "journalctl -u da-ipam -n 100 --no-pager; journalctl -u da-ipam-update -n 50 --no-pager"
```

## Migrazioni dello schema

Lo schema si applica all'avvio (`db-hub-schema.ts`, `db-tenant-schema.ts`, `applyMigrations()`
idempotente). Per un cambio che può perdere dati: snapshot della VM 533 prima
(`qm snapshot 533 pre-<attività>-<AAAAMMGG>` sul nodo), un ADR, poi il push normale.

## Quando non si usa

- Modifica di `.env.local` sull'hub: a mano, con copia `.env.local.bak-<data>` prima e riavvio.
- Ripristino del database: [docs/playbooks/DR.md](../../../docs/playbooks/DR.md).
- Rotazione di `ENCRYPTION_KEY`: [docs/playbooks/CHANGE-ENCRYPTION-KEY.md](../../../docs/playbooks/CHANGE-ENCRYPTION-KEY.md).
- Hub nuovo da zero: [docs/playbooks/DEPLOY-NEW-HUB.md](../../../docs/playbooks/DEPLOY-NEW-HUB.md).
