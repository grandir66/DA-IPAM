import Link from "@/components/link";
import { PannelloVetrina } from "@/components/vetrina/pannello-vetrina";
import { ScegliNumeri } from "@/components/vetrina/scegli-numeri";
import { SchermoUfficio } from "@/components/vetrina/schermo-ufficio";
import { nelCliente, type ContestoCliente } from "@/lib/cliente/contesto";
import { leggiNumeriVetrina, leggiStatoVetrina, type StatoVetrina } from "@/lib/vetrina/chiave";
import { schermoVetrina } from "@/lib/vetrina/fonti-schermo";
import { NUMERI_DI_SERIE, type IdNumero, type SchermoVetrina } from "@/lib/vetrina/schermo";

/**
 * «Componi» della dashboard senza accesso (solo amministratori). Dal 05/12/2026 è lo schermo in ufficio della tavola
 * approvata da Riccardo: disposizione fissa, si scelgono i cinque numeri grandi; i riquadri dei moduli spenti
 * spariscono da soli. Sotto, l'anteprima rimpicciolita; a schermo intero in `/vetrina-anteprima`.
 */
export async function ComponiVetrina({ c }: { c: ContestoCliente }) {
  let stato: StatoVetrina = { accesa: false, haChiave: false, apertaIl: null };
  let numeri: IdNumero[] = [...NUMERI_DI_SERIE];
  try {
    stato = nelCliente(c, (db) => leggiStatoVetrina(db));
    numeri = nelCliente(c, (db) => leggiNumeriVetrina(db));
  } catch (e) {
    console.error("[vetrina] stato non leggibile:", e instanceof Error ? e.message : "errore");
  }
  let schermo: SchermoVetrina | null = null;
  try {
    schermo = await schermoVetrina(c.tenantCode);
  } catch (e) {
    console.error("[vetrina] anteprima:", e instanceof Error ? e.message : "errore");
  }
  return (
    <div className="space-y-4">
      <PannelloVetrina iniziale={stato} />
      <ScegliNumeri iniziali={numeri} />
      <div className="space-y-2">
        <div className="flex flex-wrap items-baseline gap-3">
          <h2 className="text-[13px] font-bold uppercase tracking-wider text-cian-testo">Anteprima dello schermo</h2>
          <Link href="/vetrina-anteprima" target="_blank" className="text-sm font-semibold underline">
            Apri a schermo intero
          </Link>
        </div>
        {schermo ? (
          <div className="relative overflow-hidden rounded-xl border" style={{ width: 960, height: 540, maxWidth: "100%" }}>
            <div style={{ transform: "scale(0.5)", transformOrigin: "top left", width: 1920, height: 1080 }}>
              <SchermoUfficio s={schermo} anteprima />
            </div>
          </div>
        ) : (
          <p className="rounded-xl border bg-card p-4 text-sm text-muted-foreground">Anteprima non disponibile: i numeri non si leggono.</p>
        )}
      </div>
    </div>
  );
}
