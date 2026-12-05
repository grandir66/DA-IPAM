"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Pannello } from "@/components/shared/console";
import { CANDIDATI_NUMERI, ID_NUMERI, NUMERI_MAX, type IdNumero } from "@/lib/vetrina/schermo";

/** I cinque numeri grandi dello schermo in ufficio (oggetto 2 della tavola del 05/12/2026), da sinistra a destra. */
export function ScegliNumeri({ iniziali }: { iniziali: IdNumero[] }) {
  const router = useRouter();
  const [scelti, setScelti] = useState<Array<IdNumero | "">>(() => Array.from({ length: NUMERI_MAX }, (_, i) => iniziali[i] ?? ""));
  const [stato, setStato] = useState<"fermo" | "salvo" | "salvato">("fermo");
  const [errore, setErrore] = useState<string | null>(null);

  async function salva() {
    setStato("salvo");
    setErrore(null);
    try {
      const res = await fetch("/api/vista-cliente/vetrina/numeri", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ numeri: scelti.filter(Boolean) }),
      });
      const dati = (await res.json().catch(() => null)) as { error?: string } | null;
      if (!res.ok) {
        setErrore(dati?.error ?? "Numeri non salvati");
        setStato("fermo");
        return;
      }
      setStato("salvato");
      router.refresh();
    } catch {
      setErrore("Numeri non salvati: il server non risponde");
      setStato("fermo");
    }
  }

  return (
    <Pannello titolo="Cinque numeri grandi" sottotitolo="Da sinistra a destra. Un numero che oggi non si sa (modulo spento) non compare e gli altri si allargano.">
      <div className="flex flex-wrap items-end gap-3">
        {scelti.map((id, i) => (
          <label key={i} className="flex flex-col gap-1 text-[13px] text-muted-foreground">
            {i + 1}°
            <select
              className="h-9 rounded-md border border-border bg-background px-2 text-sm text-foreground"
              value={id}
              onChange={(e) => {
                const v = e.target.value as IdNumero | "";
                setScelti((s) => s.map((x, j) => (j === i ? v : x)));
                setStato("fermo");
              }}
            >
              <option value="">— nessuno —</option>
              {ID_NUMERI.map((k) => (
                <option key={k} value={k} disabled={k !== id && scelti.includes(k)}>
                  {CANDIDATI_NUMERI[k].etichetta}
                </option>
              ))}
            </select>
          </label>
        ))}
        <Button type="button" disabled={stato === "salvo" || scelti.every((x) => !x)} onClick={() => void salva()}>
          {stato === "salvato" ? "Salvati" : "Salva i numeri"}
        </Button>
      </div>
      {errore && <p role="alert" className="mt-2 text-sm font-semibold">{errore}</p>}
    </Pannello>
  );
}
