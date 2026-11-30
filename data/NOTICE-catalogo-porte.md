# NOTICE — catalogo delle porte (`catalogo-porte.json.gz`)

Questo artefatto raccoglie, per ogni modello di apparato di rete, l'elenco delle porte
(nome, tipo, classe PoE, sola gestione) e l'altezza in unità rack. Lo legge il pannello
frontale della scheda dello switch, **offline**: l'appliance non scarica niente a runtime.
Lo genera `scripts/build-catalogo-porte.ts`.

## Fonti

### 1. NetBox `devicetype-library`

- **URL:** https://github.com/netbox-community/devicetype-library
- **Licenza:** CC0-1.0 (pubblico dominio)
- **Commit:** `7ecc3f75c7d9350b2c4ac654a440c9d13f38febb` del 2026-11-30
- **Contenuto tenuto:** produttore, modello, part number, slug, altezza in U e porte di rete
  dei soli modelli con almeno 4 porte di rete fisiche (3.953 modelli su 17.027). Niente immagini.

### 2. Catalogo pubblico Ubiquiti

- **URL:** https://static.ui.com/fingerprint/ui/public.json
- **Contenuto tenuto:** solo la corrispondenza fra la sigla interna che l'apparato dichiara via
  SNMP (`US48PRO`) e lo SKU (`USW-Pro-48-PoE`), per gli SKU presenti nel catalogo delle porte
  (625 sigle). Sono dati di fatto sui prodotti; nient'altro di quel file è ridistribuito.

## Cosa NON c'è

La disposizione fisica delle porte sul pannello (file, ordine, gruppi) non è in queste fonti:
la decide `src/lib/catalogo-porte/disponi.ts`.

## Aggiornare

Cambiare `COMMIT` nello script, rilanciarlo, committare l'artefatto e aggiornare questo file.
