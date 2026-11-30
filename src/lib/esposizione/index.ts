/** Esposizione verso internet da una copia della configurazione (01/12/2026). Modulo puro. */
import type { MarcaConfigurazione } from "@/lib/config-versioni/normalizza";
import { esposizioneMikrotik } from "./mikrotik";
import { esposizioneStormshield } from "./stormshield";
import { ordina, type Esposizione } from "./tipi";

export function calcolaEsposizione(marca: MarcaConfigurazione, testo: string): Esposizione {
  const e = marca === "mikrotik" ? esposizioneMikrotik(testo) : esposizioneStormshield(testo);
  return { ...e, voci: ordina(e.voci) };
}
