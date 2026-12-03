/** Comandi che leggono la configurazione, per marca (30/11/2026). Modulo puro: lo provano le prove. */
import type { MarcaConfigurazione } from "./normalizza";

/**
 * Script Stormshield. La shell di `admin` su NS-BSD è csh: la sintassi sh (`2>/dev/null`, `{ …; }`) dà «Ambiguous output
 * redirect» (visto il 30/11 su SNS EVA2). Lo script gira quindi dentro `/bin/sh -c '…'`: niente apici singoli dentro
 * (chiuderebbero la stringa per csh) e niente «!» (storia di csh), da cui `-not` al posto di `!` in find.
 */
export const SCRIPT_STORMSHIELD = [
  'cd /usr/Firewall/ConfigFiles 2>/dev/null || { echo "DA-IPAM: ConfigFiles non trovata" >&2; exit 3; };',
  'find . -type f -size -1024k -not -name "*.pem" -not -name "*.key" -not -name "*.p12" -not -name "*.pfx" -not -name "*.der" -not -name "*.crt" -not -name "*.cer"',
  // Copie di riserva del firewall (`network.orig`, `network.g2.5`) e pagine HTML di blocco del filtro web: rumore nel
  // confronto, non configurazione (viste il 30/11 su SNS EVA2). `slotinfo` di BlockPage resta.
  '-not -name "*.orig" -not -name "*.g[0-9]*" -not -path "./URLFiltering/BlockPage/[0-9]*" 2>/dev/null',
  '| LC_ALL=C sort | while IFS= read -r f; do if grep -Iq . "$f" 2>/dev/null; then printf "### %s\\n" "$f"; cat "$f"; printf "\\n"; fi; done',
].join(" ");

export const COMANDO: Record<MarcaConfigurazione, string> = {
  mikrotik: "/export",
  stormshield: `/bin/sh -c '${SCRIPT_STORMSHIELD}'`,
};
