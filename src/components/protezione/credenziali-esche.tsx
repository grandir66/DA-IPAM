"use client";

/**
 * «Credenziali provate sulle esche»: chi, con che servizio e programma, con quale nome e password (Riccardo,
 * 09/12/2026; tavola del 09/12, oggetto 6). Le password arrivano dal server solo dopo «Mostra le password»: la rotta
 * scrive nel registro della protezione chi le ha aperte.
 */
import { useState } from "react";
import { toast } from "sonner";
import { TempoRelativo } from "@/components/shared/console";
import { Button } from "@/components/ui/button";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

export interface RigaCredenziale {
  il: string;
  indirizzo: string | null;
  chi: string | null;
  esca: string;
  cliente: string | null;
  utente: string | null;
  /** Lunghezza della password; `null` = l'esca non l'ha vista. */
  lunga: number | null;
  haPassword: boolean;
}

export function CredenzialiEsche({ righe }: { righe: RigaCredenziale[] }) {
  const [password, setPassword] = useState<Array<string | null> | null>(null);
  const [inCorso, setInCorso] = useState(false);
  const mostra = async () => {
    setInCorso(true);
    try {
      const r = await fetch("/api/protezione/credenziali", { method: "POST" });
      const d = await r.json().catch(() => ({}));
      if (r.ok && Array.isArray(d.password)) setPassword(d.password as Array<string | null>);
      else toast.error(String(d.error ?? "Password non lette"));
    } catch {
      toast.error("L'appliance non risponde da qui.");
    } finally {
      setInCorso(false);
    }
  };
  return (
    <>
      <div className="flex items-center justify-end gap-2 border-b px-3.5 py-2">
        <span className="text-[13px] text-muted-foreground">{password ? "Password in chiaro: l'apertura è nel registro della protezione." : "Le password sono nascoste."}</span>
        {password ? <Button size="sm" variant="outline" onClick={() => setPassword(null)}>Nascondi</Button> : <Button size="sm" variant="outline" disabled={inCorso || !righe.some((r) => r.haPassword)} onClick={() => void mostra()}>Mostra le password</Button>}
      </div>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Quando</TableHead>
            <TableHead>Indirizzo</TableHead>
            <TableHead>Chi è</TableHead>
            <TableHead>Esca</TableHead>
            <TableHead>Programma</TableHead>
            <TableHead>Nome</TableHead>
            <TableHead>Password</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {righe.map((r, i) => (
            <TableRow key={`${r.il}|${r.indirizzo ?? ""}|${i}`}>
              <TableCell><TempoRelativo data={r.il} /></TableCell>
              <TableCell className="font-mono font-semibold">{r.indirizzo ?? "non noto"}</TableCell>
              <TableCell>{r.chi ?? <span className="text-muted-foreground">sconosciuto</span>}</TableCell>
              <TableCell>{r.esca}</TableCell>
              <TableCell className="max-w-[360px] truncate font-mono text-[13px]" title={r.cliente ?? undefined}>{r.cliente ?? "—"}</TableCell>
              <TableCell className="font-mono">{r.utente ?? "—"}</TableCell>
              <TableCell className="font-mono">
                {!r.haPassword ? <span className="font-sans text-[13px] text-muted-foreground">{r.lunga !== null ? `non conservata (${r.lunga})` : "—"}</span>
                  : password ? (password[i] ?? <span className="font-sans text-[13px] text-muted-foreground">non si decifra</span>)
                  : `${"•".repeat(Math.min(r.lunga ?? 8, 16))}${r.lunga !== null ? ` (${r.lunga})` : ""}`}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </>
  );
}
