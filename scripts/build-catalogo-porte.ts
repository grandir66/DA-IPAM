/**
 * Costruisce `data/catalogo-porte.json.gz`: le porte di ogni modello di apparato di rete,
 * ridotte dalla `devicetype-library` di NetBox (CC0-1.0). L'artefatto va nel repo e a
 * runtime si legge soltanto: l'appliance non scarica niente (stessa regola di
 * `scripts/build-attribution-kb.ts`).
 *
 * Si tengono solo i modelli con almeno `MIN_PORTE` porte di rete fisiche (rame o gabbia
 * ottica) non di sola gestione: restano switch, router e firewall, escono server,
 * access point, PDU e patch panel. Di ogni modello: produttore, modello, part number,
 * slug, altezza in U e, per ogni porta di rete, nome, tipo, classe PoE erogata, gestione.
 *
 * Uso:
 *   tsx scripts/build-catalogo-porte.ts --src <clone di devicetype-library>
 *   tsx scripts/build-catalogo-porte.ts              # clona da sé il commit fissato (serve git e la rete)
 *   tsx scripts/build-catalogo-porte.ts --src <dir> --unifi <public.json> --out <file.json.gz>
 *
 * Sigle UniFi: uno switch UniFi via SNMP dichiara la sigla interna (`US48PRO`), non il nome di
 * catalogo (`USW-Pro-48-PoE`). La corrispondenza si ricava dal catalogo pubblico Ubiquiti
 * (`URL_UNIFI`, o un file con `--unifi`) e finisce in `alias` dentro l'artefatto, solo per gli SKU
 * che esistono nel catalogo delle porte.
 *
 * Per aggiornare il catalogo: cambiare `COMMIT`, rilanciare, committare l'artefatto e
 * aggiornare `data/NOTICE-catalogo-porte.md`.
 */
import fs from "fs";
import os from "os";
import path from "path";
import zlib from "zlib";
import { execFileSync } from "child_process";
import { fileURLToPath } from "url";
import YAML from "yaml";
import { ePortaDiRete, normalizza, type ArtefattoCatalogo } from "../src/lib/catalogo-porte/tipi";

const URL_LIBRERIA = "https://github.com/netbox-community/devicetype-library";
const COMMIT = "7ecc3f75c7d9350b2c4ac654a440c9d13f38febb";
const LICENZA = "CC0-1.0";
/** Catalogo pubblico Ubiquiti: per ogni prodotto lo SKU e le sigle interne (`shortnames`) che l'apparato dichiara via SNMP. */
const URL_UNIFI = "https://static.ui.com/fingerprint/ui/public.json";
const MIN_PORTE = 4;

function argomento(nome: string): string | null {
  const i = process.argv.indexOf(nome);
  return i >= 0 && process.argv[i + 1] ? process.argv[i + 1] : null;
}

function clona(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "devicetype-library-"));
  const git = (...a: string[]) => execFileSync("git", ["-C", dir, ...a], { stdio: "inherit" });
  execFileSync("git", ["init", "-q", dir], { stdio: "inherit" });
  git("remote", "add", "origin", `${URL_LIBRERIA}.git`);
  git("sparse-checkout", "set", "device-types");
  git("fetch", "-q", "--depth", "1", "--filter=blob:none", "origin", COMMIT);
  git("checkout", "-q", "FETCH_HEAD");
  return dir;
}

function commitDi(dir: string): { commit: string; data: string } {
  const out = execFileSync("git", ["-C", dir, "log", "-1", "--format=%H %cs"], { encoding: "utf8" }).trim();
  const [commit, data] = out.split(" ");
  return { commit, data };
}

interface InterfacciaYaml { name?: unknown; type?: unknown; poe_mode?: unknown; poe_type?: unknown; mgmt_only?: unknown }
interface ModelloYaml { manufacturer?: unknown; model?: unknown; part_number?: unknown; slug?: unknown; u_height?: unknown; interfaces?: InterfacciaYaml[] }

interface ProdottoUnifi { sku?: unknown; shortnames?: unknown }

async function leggiUnifi(): Promise<ProdottoUnifi[]> {
  const file = argomento("--unifi");
  const testo = file ? fs.readFileSync(file, "utf8") : await (await fetch(URL_UNIFI)).text();
  const j = JSON.parse(testo) as { devices?: ProdottoUnifi[] } | ProdottoUnifi[];
  return Array.isArray(j) ? j : (j.devices ?? []);
}

async function main(): Promise<void> {
  const src = argomento("--src") ?? clona();
  const qui = path.dirname(fileURLToPath(import.meta.url));
  const out = argomento("--out") ?? path.join(qui, "..", "data", "catalogo-porte.json.gz");
  const radice = path.join(src, "device-types");
  if (!fs.existsSync(radice)) throw new Error(`manca ${radice}: --src deve essere un clone di devicetype-library`);
  const { commit, data } = commitDi(src);

  const tipi: string[] = [];
  const poe: string[] = [];
  const indice = (lista: string[], v: string): number => {
    const i = lista.indexOf(v);
    if (i >= 0) return i;
    lista.push(v);
    return lista.length - 1;
  };

  const modelli: ArtefattoCatalogo["modelli"] = [];
  let letti = 0;
  let illeggibili = 0;
  for (const produttore of fs.readdirSync(radice).sort()) {
    const dir = path.join(radice, produttore);
    if (!fs.statSync(dir).isDirectory()) continue;
    for (const file of fs.readdirSync(dir).sort()) {
      if (!/\.ya?ml$/.test(file)) continue;
      letti++;
      let y: ModelloYaml;
      try {
        y = YAML.parse(fs.readFileSync(path.join(dir, file), "utf8")) as ModelloYaml;
      } catch {
        illeggibili++;
        continue;
      }
      if (!y || typeof y.model !== "string" || typeof y.slug !== "string") continue;
      const porte: ArtefattoCatalogo["modelli"][number][5] = [];
      let dati = 0;
      for (const p of y.interfaces ?? []) {
        if (typeof p?.name !== "string" || typeof p.type !== "string" || !ePortaDiRete(p.type)) continue;
        const gestione = p.mgmt_only === true;
        if (!gestione) dati++;
        const eroga = p.poe_mode === "pse" && typeof p.poe_type === "string";
        porte.push([p.name, indice(tipi, p.type), eroga ? indice(poe, p.poe_type as string) : -1, gestione ? 1 : 0]);
      }
      if (dati < MIN_PORTE) continue;
      modelli.push([
        typeof y.manufacturer === "string" ? y.manufacturer : produttore,
        y.model,
        y.part_number == null || y.part_number === "" ? null : String(y.part_number),
        y.slug,
        typeof y.u_height === "number" ? y.u_height : null,
        porte,
      ]);
    }
  }

  const perChiave = new Map<string, number>();
  modelli.forEach((m, i) => {
    if (m[0] !== "Ubiquiti") return;
    for (const k of [m[2], m[1]]) if (k && !perChiave.has(normalizza(k))) perChiave.set(normalizza(k), i);
  });
  const alias: Record<string, number> = {};
  for (const p of await leggiUnifi()) {
    if (typeof p.sku !== "string") continue;
    const i = perChiave.get(normalizza(p.sku));
    if (i === undefined) continue;
    for (const s of Array.isArray(p.shortnames) ? p.shortnames : []) {
      const k = normalizza(String(s));
      if (k && !perChiave.has(k) && alias[k] === undefined) alias[k] = i;
    }
  }

  const artefatto: ArtefattoCatalogo = { v: 1, fonte: { url: URL_LIBRERIA, commit, data, licenza: LICENZA }, tipi, poe, alias, modelli };
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(artefatto)), { level: 9 });
  fs.writeFileSync(out, gz);
  if (commit !== COMMIT) console.warn(`ATTENZIONE: la sorgente è al commit ${commit}, lo script fissa ${COMMIT}`);
  console.log(`letti ${letti} file (${illeggibili} illeggibili), tenuti ${modelli.length} modelli, ${tipi.length} tipi di porta, ${Object.keys(alias).length} sigle UniFi`);
  console.log(`scritto ${out}: ${(gz.length / 1024).toFixed(0)} kB`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
