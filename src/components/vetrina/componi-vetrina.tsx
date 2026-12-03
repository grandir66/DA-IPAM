import { GrigliaCasa, type ContenutoRiquadro } from "@/components/cliente/griglia-casa";
import { NumeriVetrina } from "@/components/vetrina/riquadri-vetrina";
import { PannelloVetrina } from "@/components/vetrina/pannello-vetrina";
import { riquadriSpenti, type VoceDisposizione } from "@/lib/cliente/casa";
import { nelCliente, type ContestoCliente } from "@/lib/cliente/contesto";
import { moduliAccesi } from "@/lib/dashboard/moduli";
import { LIBRERIA_VETRINA, leggiDisposizioneVetrina, leggiStatoVetrina, type StatoVetrina } from "@/lib/vetrina/chiave";
import { anteprimaVetrina } from "@/lib/vetrina/pagina";
import type { RiquadroVetrina } from "@/lib/vetrina/riquadri";

/**
 * «Componi» della dashboard senza accesso (tappa 3, 3.6; solo amministratori): il pannello con interruttore e chiave,
 * poi la stessa griglia di «Componi» con la libreria ristretta ai riquadri fatti di soli numeri. L'anteprima mostra
 * i riquadri come li vedrà chi apre l'indirizzo.
 */
export async function ComponiVetrina({ c }: { c: ContestoCliente }) {
  let stato: StatoVetrina = { accesa: false, haChiave: false, apertaIl: null };
  let disposizione: VoceDisposizione[] = [];
  try {
    stato = nelCliente(c, (db) => leggiStatoVetrina(db));
    disposizione = nelCliente(c, (db) => leggiDisposizioneVetrina(db));
  } catch (e) {
    console.error("[vetrina] stato non leggibile:", e instanceof Error ? e.message : "errore");
  }
  let anteprima: RiquadroVetrina[] = [];
  try {
    anteprima = await anteprimaVetrina(c.tenantCode);
  } catch (e) {
    console.error("[vetrina] anteprima:", e instanceof Error ? e.message : "errore");
  }
  const perId = new Map(anteprima.map((r) => [r.id, r]));
  const contenuti: ContenutoRiquadro[] = LIBRERIA_VETRINA.map((r) => {
    const a = perId.get(r.id);
    return { id: r.id, titolo: r.titolo, azioni: null, contenuto: a ? <NumeriVetrina r={a} /> : null };
  });
  return (
    <div className="space-y-4">
      <PannelloVetrina iniziale={stato} />
      <GrigliaCasa
        key="vetrina"
        perChi="per chi la apre senza accesso"
        iniziale={disposizione}
        riquadri={contenuti}
        libreria={LIBRERIA_VETRINA}
        spenti={riquadriSpenti(moduliAccesi({ ...c, amministratore: false }), LIBRERIA_VETRINA)}
        predefinita={[]}
        modifica
        endpoint="/api/vista-cliente/vetrina/disposizione"
        uscita="/"
      />
    </div>
  );
}
