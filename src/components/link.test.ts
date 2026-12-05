/**
 * Nessun file importa `Link` direttamente da "next/link": si passa da `@/components/link`, che spegne il
 * caricamento anticipato. Incidente del 05/12/2026: la pagina Reti faceva costruire al server 473 pagine in
 * anticipo e ci metteva 9 s; la Dashboard 6-8 s.
 */
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

function file(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? file(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

test("Link si importa solo da @/components/link", () => {
  const fuori = file("src").filter(
    (p) => !p.endsWith(join("components", "link.tsx")) && /from ["']next\/link["']/.test(readFileSync(p, "utf8")),
  );
  assert.deepEqual(fuori, []);
});
