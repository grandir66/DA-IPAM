/** Le soglie nelle impostazioni dell'hub (`soglie.ts` è la parte pura). */
import { getSetting, setSetting } from "@/lib/db-hub";
import { SOGLIE_DI_SERIE, normalizzaSoglie, type Soglie } from "./soglie";

const CHIAVE = "protezione_soglie";

export function leggiSoglie(): Soglie {
  try {
    const grezzo = getSetting(CHIAVE);
    return grezzo ? normalizzaSoglie(JSON.parse(grezzo) as unknown) : SOGLIE_DI_SERIE;
  } catch {
    return SOGLIE_DI_SERIE;
  }
}

export function scriviSoglie(s: Soglie): void {
  setSetting(CHIAVE, JSON.stringify(normalizzaSoglie(s)));
}
