"use client";

/**
 * Riquadro «Asset» della scheda apparato (08/12/2026, tavola «Apparati, asset e NIS2»: era «Asset NIS2», solo un
 * collegamento). I dati di gestione si scrivono qui, sull'asset: ubicazione, acquisto e fornitore, garanzia e supporto,
 * centro di costo. Persona (testata) e seriale (riquadro identità) hanno già il loro posto: una cosa si dice una volta.
 */
import { useEffect, useState } from "react";
import Link from "@/components/link";
import { toast } from "sonner";
import { PackagePlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { InventoryAsset } from "@/types";
import { Riquadro } from "./riquadro";

type Campo = "data_acquisto" | "fornitore" | "fine_garanzia" | "fine_supporto" | "centro_di_costo";
const CAMPI: ReadonlyArray<{ k: Campo; label: string; tipo: "date" | "text" }> = [
  { k: "data_acquisto", label: "Acquisto", tipo: "date" },
  { k: "fornitore", label: "Fornitore", tipo: "text" },
  { k: "fine_garanzia", label: "Fine garanzia", tipo: "date" },
  { k: "fine_supporto", label: "Fine supporto", tipo: "date" },
  { k: "centro_di_costo", label: "Centro di costo", tipo: "text" },
];
const NESSUNA = "__nessuna__";

export function RiquadroAsset({ asset, isAdmin, creaAsset, ricarica, cosa }: {
  asset: InventoryAsset | null;
  isAdmin: boolean;
  creaAsset: () => Promise<void> | void;
  ricarica: () => Promise<void> | void;
  /** «host» o «apparato», per la frase senza asset. */
  cosa: string;
}) {
  const [valori, setValori] = useState<Record<Campo, string>>(() => da(asset));
  const [ubicazioni, setUbicazioni] = useState<Array<{ id: number; name: string }> | null>(null);
  useEffect(() => { setValori(da(asset)); }, [asset]);
  useEffect(() => {
    if (!isAdmin || !asset) return;
    void fetch("/api/locations", { cache: "no-store" })
      .then(async (r) => (r.ok ? setUbicazioni((await r.json()) as Array<{ id: number; name: string }>) : setUbicazioni([])))
      .catch(() => setUbicazioni([]));
  }, [isAdmin, asset]);

  if (!asset) {
    return (
      <Riquadro titolo="Asset">
        <p className="mb-3 text-sm text-muted-foreground">Questo {cosa} non ha ancora un asset.</p>
        {isAdmin && (
          <Button type="button" variant="outline" onClick={() => void creaAsset()}>
            <PackagePlus className="mr-2 h-4 w-4" />
            Crea asset
          </Button>
        )}
      </Riquadro>
    );
  }

  async function salva(patch: Record<string, unknown>) {
    const r = await fetch(`/api/inventory/${asset!.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    if (!r.ok) {
      const e = (await r.json().catch(() => ({}))) as { error?: string };
      toast.error(`Errore: ${e.error ?? "salvataggio non riuscito"}`);
      return;
    }
    toast.success("Salvato", { duration: 1500 });
    await ricarica();
  }

  return (
    <Riquadro titolo="Asset" azione={<span className="font-mono text-[13px]">{asset.asset_tag ?? `#${asset.id}`}</span>}>
      <div className="grid grid-cols-2 gap-3">
        <div className="col-span-2 space-y-1">
          <Label className="text-[13px] font-semibold text-muted-foreground">Ubicazione</Label>
          {isAdmin && ubicazioni ? (
            <Select value={asset.location_id ? String(asset.location_id) : NESSUNA}
              onValueChange={(v) => void salva({ location_id: v === NESSUNA ? null : Number(v) })}
              items={[{ value: NESSUNA, label: "nessuna" }, ...ubicazioni.map((u) => ({ value: String(u.id), label: u.name }))]}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value={NESSUNA}>nessuna</SelectItem>
                {ubicazioni.map((u) => <SelectItem key={u.id} value={String(u.id)}>{u.name}</SelectItem>)}
              </SelectContent>
            </Select>
          ) : (
            <p className="text-sm">{asset.location_id ? `#${asset.location_id}` : "nessuna"}</p>
          )}
        </div>
        {CAMPI.map((c) => (
          <div key={c.k} className="space-y-1">
            <Label htmlFor={`asset-${c.k}`} className="text-[13px] font-semibold text-muted-foreground">{c.label}</Label>
            <Input id={`asset-${c.k}`} type={c.tipo} value={valori[c.k]} disabled={!isAdmin} className="text-sm"
              onChange={(e) => setValori((p) => ({ ...p, [c.k]: e.target.value }))}
              onBlur={() => { if (valori[c.k] !== ((asset[c.k] as string | null) ?? "")) void salva({ [c.k]: valori[c.k] || null }); }} />
          </div>
        ))}
      </div>
      <div className="mt-3">
        <Button variant="link" size="sm" nativeButton={false} render={<Link href={`/inventory/${asset.id}`} />}>
          Apri l&apos;asset completo ›
        </Button>
      </div>
    </Riquadro>
  );
}

function da(a: InventoryAsset | null): Record<Campo, string> {
  return {
    data_acquisto: (a?.data_acquisto ?? "").slice(0, 10),
    fornitore: a?.fornitore ?? "",
    fine_garanzia: (a?.fine_garanzia ?? "").slice(0, 10),
    fine_supporto: (a?.fine_supporto ?? "").slice(0, 10),
    centro_di_costo: a?.centro_di_costo ?? "",
  };
}
