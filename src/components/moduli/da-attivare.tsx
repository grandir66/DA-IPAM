import Link from "@/components/link";
import { ACCENSIONE_MODULI } from "@/lib/cliente/casa";
import { mailInformazioni, type ProdottoDaAttivare } from "@/lib/modules/da-attivare";

/**
 * Pagina del modulo da attivare (tavola 2026-12-05, oggetti 2 e 3). Solo lettura: niente dati del cliente, l'anteprima
 * è grigia e dice che i numeri sono d'esempio. Il pulsante apre una mail al supporto Domarc.
 */
export function ModuloDaAttivare({ prodotto: p, cliente }: { prodotto: ProdottoDaAttivare; cliente: string | null }) {
  return (
    <div className="mx-auto max-w-5xl space-y-5 rounded-xl border bg-card p-6">
      <div>
        <h1 className="flex flex-wrap items-center gap-3 text-2xl font-semibold">
          {p.nome}
          <span className="rounded-md border border-foreground px-2 py-0.5 text-[13px] font-medium">Modulo da attivare</span>
        </h1>
        <p className="mt-1 text-muted-foreground">{p.cosa}</p>
      </div>
      <div className="relative rounded-lg border p-4" aria-label="Anteprima con numeri d'esempio">
        <div className="grid grid-cols-2 gap-3 opacity-50 grayscale md:grid-cols-4" aria-hidden="true">
          {p.esempio.map((e) => (
            <div key={e.etichetta} className="rounded-lg border p-3">
              <div className="text-[13px] text-muted-foreground">{e.etichetta}</div>
              <div className="text-2xl font-semibold tabular-nums">{e.numero}</div>
              <div className="text-[13px] text-muted-foreground">{e.sotto}</div>
            </div>
          ))}
          <div className="col-span-2 h-24 md:col-span-4" style={{ background: "repeating-linear-gradient(90deg,#c8cfd5 0 14px,transparent 14px 18px)" }} />
        </div>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="rounded-md border-2 border-foreground bg-card px-3 py-1 text-sm font-semibold">Esempio: dati non del cliente</span>
        </div>
      </div>
      <div className="grid gap-3 md:grid-cols-2">
        <div className="rounded-r-lg border-l-4 border-[#00A7E7] bg-muted/50 px-3 py-2.5"><b>Cosa vedresti</b><br />{p.vedresti}</div>
        <div className="rounded-r-lg border-l-4 border-[#00A7E7] bg-muted/50 px-3 py-2.5"><b>Cosa serve</b><br />{p.serve}</div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <a href={mailInformazioni(p, cliente)} className="rounded-md bg-[#0D2537] px-4 py-2 text-sm font-semibold text-white hover:opacity-90">Chiedi informazioni a Domarc</a>
        <Link href={ACCENSIONE_MODULI} className="rounded-md border px-4 py-2 text-sm hover:bg-muted">Il servizio è già attivo? Impostazioni › Moduli</Link>
      </div>
    </div>
  );
}
