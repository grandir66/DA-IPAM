/** Esposizione di tutti gli apparati che hanno copie della configurazione (01/12/2026). Lato server: tocca il database. */
import { getNetworkDevices } from "@/lib/db-tenant";
import { elencoVersioni, testoVersione } from "@/lib/config-versioni/db";
import { marcaConfigurazione } from "@/lib/config-versioni/normalizza";
import { calcolaEsposizione } from "./index";
import { raccogli, type ApparatoEsposto, type QuadroEsposizione } from "./raccogli";

export function quadroEsposizione(): QuadroEsposizione {
  const apparati: ApparatoEsposto[] = [];
  for (const d of getNetworkDevices()) {
    const marca = marcaConfigurazione(d.vendor);
    if (!marca) continue;
    const ultima = elencoVersioni(d.id)[0];
    const t = ultima ? testoVersione(d.id, ultima.id) : null;
    apparati.push({
      id: d.id, nome: d.name || d.host, hostId: d.host_id ?? null, marca,
      copiaDel: t?.versione.letta_il ?? null,
      esposizione: t ? calcolaEsposizione(marca, t.testo) : null,
    });
  }
  return raccogli(apparati);
}
