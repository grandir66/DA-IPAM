"use client";

/** Scrivere a mano un fidato (Riccardo, 09/12/2026: «solo manualmente potrò mettere quel device in una whitelist»). */
import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

export function AggiungiFidato() {
  const router = useRouter();
  const [valore, setValore] = useState("");
  const [inCorso, setInCorso] = useState(false);
  const aggiungi = async () => {
    const indirizzo = valore.trim();
    if (!indirizzo) return;
    setInCorso(true);
    try {
      const r = await fetch("/api/protezione/blocco", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ azione: "mai", indirizzo }) });
      const d = await r.json().catch(() => ({}));
      if (r.ok) {
        toast.success(String(d.messaggio ?? "Aggiunto"));
        setValore("");
      } else toast.error(String(d.error ?? d.messaggio ?? "Non aggiunto"));
      router.refresh();
    } catch {
      toast.error("L'appliance non risponde da qui.");
    } finally {
      setInCorso(false);
    }
  };
  return (
    <form className="mt-2 flex items-center gap-2" onSubmit={(e) => { e.preventDefault(); void aggiungi(); }}>
      <Input aria-label="Indirizzo o rete da non bloccare mai" placeholder="indirizzo o rete (192.168.1.10, 10.0.0.0/24)" className="h-8 font-mono" value={valore} onChange={(e) => setValore(e.target.value)} />
      <Button type="submit" size="sm" variant="outline" disabled={inCorso || !valore.trim()}>Aggiungi</Button>
    </form>
  );
}
