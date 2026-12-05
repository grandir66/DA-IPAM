import { readFile, readdir } from "fs/promises";
import { sep } from "path";
import Link from "@/components/link";
import { notFound, redirect } from "next/navigation";
import { Card, CardContent } from "@/components/ui/card";
import { MarkdownViewer } from "@/components/manual/markdown-viewer";
import { cn } from "@/lib/utils";
import { BookOpen, FileText, FileCode, FolderOpen } from "lucide-react";
import { unisci, risolvi } from "@/lib/percorsi";
import { leggiGuida } from "@/lib/manuale/formato";

/** Cartelle dentro docs/ accettate. Tutto il resto è ignorato (sicurezza).
 *  modules/interni + modules/esterni: documentazione per-modulo (docs/modules),
 *  prima presente su disco ma non visibile in /manual. */
const ALLOWED_DIRS = ["", "adr", "playbooks", "modules/interni", "modules/esterni", "manuale", "manuale/pagine", "archivio"] as const;

/** Documento di default mostrato all'accesso a /manual senza ?doc=. */
const DEFAULT_DOC = "manuale";

interface DocEntry {
  slug: string;          // es. "manuale-utente" o "playbooks__dr"
  filePath: string;      // path assoluto sul filesystem
  category: "Il prodotto" | "Pagine" | "Manuali tecnici" | "Moduli" | "Architettura (ADR)" | "Playbook" | "Archivio";
  title: string;         // primo H1 del file, o filename pulito
  filename: string;      // basename per UI
  relPath: string;       // path relativo a docs/ (per il link GitHub, anche annidato)
}

/** Trova tutti i .md ammessi in docs/ e sottocartelle whitelisted, restituendo
 *  metadati utili al sidebar di navigazione. */
async function listDocs(): Promise<DocEntry[]> {
  const docsRoot = risolvi(process.cwd(), "docs");
  const entries: DocEntry[] = [];

  for (const dir of ALLOWED_DIRS) {
    const dirPath = dir ? unisci(docsRoot, dir) : docsRoot;
    let files: string[];
    try {
      files = await readdir(dirPath);
    } catch {
      continue;
    }
    for (const f of files) {
      if (!f.toLowerCase().endsWith(".md")) continue;
      if (f.toUpperCase() === "README.md" && !dir) continue; // README di docs/ non utile
      // README.md dell'indice moduli: escluso, l'elenco lo ricostruisce la UI.
      if (f.toUpperCase() === "README.md") continue;
      const filePath = unisci(dirPath, f);
      const base = f.replace(/\.md$/i, "");
      // Slug senza slash (i dir annidati come "modules/interni" userebbero "/").
      // Manuale per pagina (26/11): l'indice è «manuale», ogni guida «pagina__<nome>» (lo usa il pulsante «?»).
      // Dal 26/11 sera anche INTERFACCIA.md, le parti comuni dell'interfaccia (Riccardo: «serve un modulo per le parti comuni»).
      if (dir === "manuale" && !["INDICE", "INTERFACCIA"].includes(base.toUpperCase())) continue;
      const slug = dir === "manuale" ? (base.toUpperCase() === "INDICE" ? "manuale" : `manuale__${base}`.toLowerCase())
        : dir === "manuale/pagine" ? `pagina__${base}`.toLowerCase()
        : (dir ? `${dir.replace(/\//g, "-")}__${base}` : base).toLowerCase();
      const category: DocEntry["category"] =
        dir === "manuale" ? "Il prodotto" :
        dir === "manuale/pagine" ? "Pagine" :
        dir === "archivio" ? "Archivio" :
        dir === "adr" ? "Architettura (ADR)" :
        dir === "playbooks" ? "Playbook" :
        dir.startsWith("modules") ? "Moduli" :
        "Manuali tecnici";

      // Estrae il primo H1 come titolo
      let title = base.replace(/[-_]/g, " ");
      try {
        const content = await readFile(filePath, "utf-8");
        const guida = dir === "manuale/pagine" ? leggiGuida(base, content) : null;
        if (dir === "manuale/pagine" && !guida) continue; // senza intestazione non è una guida
        const h1 = content.match(/^#\s+(.+)$/m);
        if (guida) title = guida.titolo;
        else if (h1) title = h1[1].trim();
      } catch { /* ignore */ }

      entries.push({ slug, filePath, category, title, filename: f, relPath: dir ? `${dir}/${f}` : f });
    }
  }

  // Ordine: Manuali (specifico), Moduli (alfabetico), ADR (per numero), Playbook.
  const manualPriority: Record<string, number> = {
    "stati-host-e-discovery": 1,
    "manuale-sviluppatore": 9,
  };
  return entries.sort((a, b) => {
    const catOrder = (c: DocEntry["category"]) => CATEGORIE.indexOf(c);
    const co = catOrder(a.category) - catOrder(b.category);
    if (co !== 0) return co;
    // Nel «prodotto» l'indice viene prima, poi le parti comuni.
    if (a.category === "Il prodotto") return (a.slug === "manuale" ? 0 : 1) - (b.slug === "manuale" ? 0 : 1);
    if (a.category === "Manuali tecnici") {
      return (manualPriority[a.slug] ?? 99) - (manualPriority[b.slug] ?? 99);
    }
    return a.title.localeCompare(b.title, "it");
  });
}

const CATEGORIE: readonly DocEntry["category"][] = ["Il prodotto", "Pagine", "Manuali tecnici", "Moduli", "Architettura (ADR)", "Playbook", "Archivio"];

/** Una guida per pagina si mostra col suo titolo e la versione, senza l'intestazione fra le righe `---`. */
function testoDaMostrare(entry: DocEntry, content: string): string {
  if (entry.category !== "Pagine") return content;
  const g = leggiGuida(entry.slug, content);
  if (!g) return content;
  const quando = [g.versione && `v${g.versione}`, g.aggiornata].filter(Boolean).join(" · ");
  return `# ${g.titolo}\n\n${quando ? `*Aggiornata alla ${quando} · pagina ${g.percorsi.join(", ")}*\n\n` : ""}${g.testo}`;
}

/** Sicuro: traduce uno slug (es. "playbooks__dr") in un path verificato dentro docs/.
 *  Ritorna null se lo slug tenta traversal o referenzia file non in whitelist. */
async function resolveSlugToContent(slug: string): Promise<{ content: string; entry: DocEntry } | null> {
  const entries = await listDocs();
  const entry = entries.find((e) => e.slug === slug);
  if (!entry) return null;

  // Defense in depth: ricontrolla che il filePath risolto sia dentro docs/
  const docsRoot = risolvi(process.cwd(), "docs") + sep;
  const resolved = risolvi(entry.filePath);
  if (!resolved.startsWith(docsRoot)) return null;

  try {
    const content = await readFile(resolved, "utf-8");
    return { content, entry };
  } catch {
    return null;
  }
}

export default async function ManualPage({
  searchParams,
}: {
  searchParams: Promise<{ doc?: string }>;
}) {
  const sp = await searchParams;
  const slug = (sp.doc ?? DEFAULT_DOC).toLowerCase();

  // Redirect dolce al default se senza param
  if (!sp.doc) redirect(`/manual?doc=${DEFAULT_DOC}`);

  const entries = await listDocs();
  const data = await resolveSlugToContent(slug);
  if (!data) notFound();

  // Raggruppa entries per categoria per il sidebar
  const grouped = entries.reduce<Record<string, DocEntry[]>>((acc, e) => {
    (acc[e.category] ??= []).push(e);
    return acc;
  }, {});

  return (
    <div className="flex gap-6 min-h-[calc(100vh-4rem)]">
      {/* Sidebar nav documenti */}
      <aside className="w-64 shrink-0 hidden lg:block">
        <Card className="sticky top-4">
          <CardContent className="p-3 space-y-4">
            <div className="flex items-center gap-2 px-2 pb-2 border-b">
              <BookOpen className="h-4 w-4 text-primary" />
              <h2 className="font-semibold text-sm">Documentazione</h2>
            </div>
            {CATEGORIE.map((cat) => {
              const items = grouped[cat] ?? [];
              if (items.length === 0) return null;
              const Icon = cat === "Il prodotto" ? BookOpen : cat === "Manuali tecnici" || cat === "Pagine" ? FileText : cat === "Architettura (ADR)" ? FileCode : FolderOpen;
              return (
                <div key={cat}>
                  <div className="flex items-center gap-1.5 px-2 mb-1 text-[13px] uppercase tracking-wider text-muted-foreground font-semibold">
                    <Icon className="h-3 w-3" />
                    {cat}
                  </div>
                  <ul className="space-y-0.5">
                    {items.map((e) => (
                      <li key={e.slug}>
                        <Link
                          href={`/manual?doc=${e.slug}`}
                          className={cn(
                            "block px-2 py-1.5 rounded text-[13px] leading-tight hover:bg-muted",
                            e.slug === slug
                              ? "bg-primary/10 text-primary font-medium"
                              : "text-foreground/80"
                          )}
                        >
                          {e.title}
                        </Link>
                      </li>
                    ))}
                  </ul>
                </div>
              );
            })}
          </CardContent>
        </Card>
      </aside>

      {/* Content area */}
      <main className="flex-1 min-w-0">
        <Card>
          <CardContent className="p-6 lg:p-8">
            <div className="mb-4 pb-3 border-b text-[13px] text-muted-foreground flex items-center justify-between flex-wrap gap-2">
              <span className="flex items-center gap-1.5">
                <FileText className="h-3.5 w-3.5" />
                <span className="font-mono">{data.entry.category} / {data.entry.relPath}</span>
              </span>
              <a
                href={`https://github.com/grandir66/DA-IPAM/blob/main/docs/${data.entry.relPath}`}
                target="_blank"
                rel="noopener noreferrer"
                className="hover:text-primary"
              >
                Vedi su GitHub ↗
              </a>
            </div>
            <MarkdownViewer content={testoDaMostrare(data.entry, data.content)} currentSlug={slug} />
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
