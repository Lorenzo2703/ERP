"use client";

import { useEffect, useRef, useState } from "react";
import { QRCodeSVG } from "qrcode.react";
import { QrCode, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { closePairingAction, createPairingAction, importCatalogAction, listScansAction, removeScanAction } from "@/app/actions/scanning";
import type { CatalogProduct, Pairing, ScanItem } from "@/lib/scanning";
import { parseCatalogCsv } from "@/lib/catalog-csv";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { useInventory } from "./inventory-provider";

export function PhoneScannerPanel() {
  const { openBarcode } = useInventory();
  const [pairing, setPairing] = useState<(Pairing & { expiresAt: string; url: string }) | null>(null);
  const [scans, setScans] = useState<ScanItem[]>([]);
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [code, setCode] = useState("");
  const [catalog, setCatalog] = useState<CatalogProduct[] | null>(null);
  const upload = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!pairing) return;
    let active = true;
    let timeout: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const result = await listScansAction(pairing);
        if (!active) return;
        if (!result.ok) { setError(result.message); return; }
        setScans(result.data);
        timeout = setTimeout(poll, 2000);
      } catch {
        if (active) setError("Connessione alla coda interrotta. Chiudi la sessione e riprova.");
      }
    };
    void poll();
    return () => { active = false; clearTimeout(timeout); };
  }, [pairing]);

  async function connect() {
    setBusy(true);
    setError(undefined);
    try {
      const result = await createPairingAction();
      if (!result.ok) { setError(result.message); return; }
      const url = `${window.location.origin}/scansiona#${result.data.id}.${result.data.token}`;
      setPairing({ ...result.data, url });
      setScans([]);
    } catch { setError("Impossibile creare il collegamento. Verifica accesso e connessione."); }
    finally { setBusy(false); }
  }

  async function close() {
    if (!pairing) return;
    setBusy(true);
    try {
      const result = await closePairingAction(pairing);
      if (!result.ok) { setError(result.message); return; }
      setPairing(null);
      setScans([]);
      setError(undefined);
    } catch { setError("Chiusura non riuscita. La sessione resta valida fino alla scadenza."); }
    finally { setBusy(false); }
  }

  async function remove(id: string) {
    if (!pairing) return;
    setBusy(true);
    try {
      const result = await removeScanAction({ ...pairing, requestId: id });
      if (!result.ok) { setError(result.message); return; }
      setScans((rows) => rows.filter((row) => row.id !== id));
    } catch { setError("Rimozione non riuscita. Riprova."); }
    finally { setBusy(false); }
  }

  async function importCsv(file: File | undefined) {
    if (!file) return;
    setBusy(true);
    setCatalog(null);
    try {
      if (file.size > 200_000) throw new Error("CSV troppo grande: massimo 200 KB e 500 prodotti.");
      setCatalog(parseCatalogCsv(await file.text()));
      setError(undefined);
    } catch (issue) { setError(issue instanceof Error ? issue.message : "Importazione non riuscita."); }
    finally { setBusy(false); if (upload.current) upload.current.value = ""; }
  }

  async function confirmImport() {
    if (!catalog) return;
    setBusy(true);
    try {
      const result = await importCatalogAction(catalog);
      if (!result.ok) { setError(result.message); return; }
      setCatalog(null);
      setError(undefined);
      toast.success(`${result.data.count} ${result.data.count === 1 ? "prodotto importato" : "prodotti importati"} nel catalogo di riconoscimento. Nessuna giacenza modificata.`);
    } catch { setError("Importazione non riuscita. Controlla la connessione e riprova."); }
    finally { setBusy(false); }
  }

  return <section className="space-y-4" aria-label="Collegamento scanner telefono">
    <div className="flex flex-wrap gap-2">
      {!pairing && <Button variant="outline" onClick={connect} disabled={busy}><QrCode className="size-4" />Collega telefono</Button>}
      <Button variant="outline" onClick={() => upload.current?.click()} disabled={busy}><Upload className="size-4" />Importa catalogo CSV</Button>
      <input ref={upload} type="file" accept=".csv,text/csv" className="sr-only" aria-label="File catalogo fornitori" onChange={(event) => void importCsv(event.target.files?.[0])} />
    </div>
    {catalog && <div className="space-y-3 rounded-lg border p-4 text-sm">
      <p>{catalog.length === 1 ? "1 prodotto valido pronto" : `${catalog.length} prodotti validi pronti`} per l&apos;importazione. Gli stessi barcode verranno aggiornati solo nel catalogo di riconoscimento; nessun articolo o movimento sarà creato.</p>
      <p className="truncate text-xs text-muted-foreground">Primo prodotto: {catalog[0].barcode} — {catalog[0].nome}</p>
      <div className="flex flex-wrap gap-2"><Button disabled={busy} onClick={confirmImport}>Importa {catalog.length} {catalog.length === 1 ? "prodotto" : "prodotti"}</Button><Button disabled={busy} variant="outline" onClick={() => setCatalog(null)}>Annulla importazione</Button></div>
    </div>}
    <details className="text-xs text-muted-foreground">
      <summary className="cursor-pointer">Come funziona il riconoscimento prodotti agricoli?</summary>
      <div className="mt-2 max-w-2xl space-y-2 leading-relaxed">
        <p>Prima cerchiamo il barcode tra i tuoi articoli, poi nel catalogo CSV del fornitore. Se sconosciuto, completa e salva i dati a mano: il codice resta associato all&apos;articolo e la volta successiva lo riconosciamo automaticamente. Il barcode da solo non contiene nome, prezzo o autorizzazioni.</p>
        <p>CSV UTF-8, massimo 500 righe, intestazioni: <code>barcode,nome,categoria,unitaMisura</code>. Unità: pz, kg, lt, conf. Conserva gli zeri iniziali dei barcode. Reimportare aggiorna il catalogo di riconoscimento, non il magazzino.</p>
        <p>Fonti di consultazione: <a className="underline" href="https://www.salute.gov.it/new/it/banche-dati/banca-dati-dei-prodotti-fitosanitari/" target="_blank" rel="noreferrer">Fitosanitari — Ministero della Salute</a> e <a className="underline" href="https://www.sian.it/vismiko/jsp/indexConsultazione.do" target="_blank" rel="noreferrer">Registro fertilizzanti SIAN</a>. Non sono collegati automaticamente ai barcode.</p>
      </div>
    </details>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {pairing && <Card className="shadow-none"><CardContent className="space-y-5 p-5">
      <div className="flex items-start justify-between gap-4">
        <div><h2 className="font-semibold">Sessione scanner pronta</h2><p className="mt-1 text-xs text-muted-foreground">Scansiona il QR con la fotocamera del telefono: non serve effettuare il login. Il link consente solo di inviare codici; non condividerlo.</p></div>
        <Button size="sm" variant="outline" onClick={close} disabled={busy}>Chiudi sessione</Button>
      </div>
      <div className="flex flex-wrap items-start gap-6">
        <div className="rounded-lg bg-white p-3"><QRCodeSVG value={pairing.url} size={160} bgColor="#ffffff" fgColor="#18181b" title="QR per collegare lo scanner del telefono" /></div>
        <div className="max-w-lg space-y-3 text-sm text-muted-foreground">
          <p>Scade alle {new Intl.DateTimeFormat("it-IT", { hour: "2-digit", minute: "2-digit", timeZone: "Europe/Rome" }).format(new Date(pairing.expiresAt))} (30 minuti). Mantieni aperta questa pagina e gestisci le scansioni prima della scadenza.</p>
          <p>Serve lo stesso sito HTTPS raggiungibile da PC e telefono. L&apos;indirizzo localhost/127.0.0.1 del computer non funziona sul telefono.</p>
          <p>Ogni scansione entra nella coda qui sotto: <strong>non crea articoli e non modifica giacenze automaticamente</strong>.</p>
          <a className="inline-block text-foreground underline" href={pairing.url} target="_blank" rel="noreferrer">Apri pagina telefono</a>
        </div>
      </div>
      <form className="flex flex-wrap items-end gap-2" onSubmit={(event) => { event.preventDefault(); void openBarcode(code); }}>
        <div className="min-w-48 flex-1 space-y-2"><Label htmlFor="desktop-barcode">Barcode manuale / lettore USB</Label><Input id="desktop-barcode" value={code} onChange={(event) => setCode(event.target.value)} maxLength={64} /></div>
        <Button variant="outline" type="submit" disabled={!code.trim() || busy}>Cerca codice</Button>
      </form>
      <div className="space-y-3">
        <h3 className="text-sm font-medium">Scansioni ricevute ({scans.length})</h3>
        {!scans.length && <p className="text-sm text-muted-foreground">In attesa di scansioni dal telefono...</p>}
        {scans.map((scan) => <div key={scan.id} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3" data-scan-id={scan.id}>
          <code className="break-all text-sm">{scan.barcode}</code>
          <div className="flex gap-2"><Button size="sm" onClick={() => void openBarcode(scan.barcode)}>Usa codice</Button>
            <Button size="icon-sm" variant="ghost" aria-label={`Rimuovi scansione ${scan.barcode}`} disabled={busy} onClick={() => void remove(scan.id)}><X className="size-4" /></Button>
          </div>
        </div>)}
        <p className="text-xs text-muted-foreground">«Usa codice» apre un carico per un articolo esistente o un modulo di creazione. Rimuovi la scansione dalla coda solo dopo averla gestita; rimuoverla non annulla movimenti già salvati.</p>
      </div>
    </CardContent></Card>}
  </section>;
}
