"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { IScannerControls } from "@zxing/browser";
import { Camera, CameraOff, Send } from "lucide-react";
import { sendScanAction } from "@/app/actions/scanning";
import { barcodeSchema } from "@/lib/validation";
import { pairingSchema } from "@/lib/scanning";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

function subscribeHash(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

export function MobileBarcodeScanner() {
  const fragment = useSyncExternalStore(subscribeHash, () => window.location.hash, () => "");
  const [id, token] = fragment.slice(1).split(".");
  const parsedPairing = pairingSchema.safeParse({ id, token });
  const pairing = parsedPairing.success ? parsedPairing.data : null;
  const [barcode, setBarcode] = useState("");
  const [error, setError] = useState<string>();
  const [scanning, setScanning] = useState(false);
  const [busy, setBusy] = useState(false);
  const [sent, setSent] = useState(false);
  const video = useRef<HTMLVideoElement>(null);
  const controls = useRef<IScannerControls | null>(null);
  const generation = useRef(0);
  const requestId = useRef<string | null>(null);
  const stop = useCallback(() => {
    generation.current++;
    controls.current?.stop();
    controls.current = null;
    const stream = video.current?.srcObject;
    if (typeof MediaStream !== "undefined" && stream instanceof MediaStream) stream.getTracks().forEach((track) => track.stop());
    if (video.current) video.current.srcObject = null;
  }, []);

  useEffect(() => {
    const onVisibility = () => { if (document.hidden) { stop(); setScanning(false); } };
    document.addEventListener("visibilitychange", onVisibility);
    return () => { document.removeEventListener("visibilitychange", onVisibility); stop(); };
  }, [stop]);

  async function startCamera() {
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia) {
      setError("Fotocamera non disponibile: apri il sito in HTTPS e consenti l'accesso alla fotocamera. Puoi inserire il codice a mano.");
      return;
    }
    stop();
    const attempt = generation.current;
    setError(undefined);
    setScanning(true);
    try {
      const [{ BrowserMultiFormatReader }, { BarcodeFormat, DecodeHintType }] = await Promise.all([
        import("@zxing/browser"), import("@zxing/library"),
      ]);
      if (attempt !== generation.current || !video.current) return;
      const hints = new Map([[DecodeHintType.POSSIBLE_FORMATS, [
        BarcodeFormat.EAN_13, BarcodeFormat.EAN_8, BarcodeFormat.UPC_A,
        BarcodeFormat.UPC_E, BarcodeFormat.CODE_128, BarcodeFormat.CODE_39, BarcodeFormat.ITF,
      ]]]);
      const reader = new BrowserMultiFormatReader(hints);
      const camera = await reader.decodeFromConstraints(
        { video: { facingMode: { ideal: "environment" } }, audio: false },
        video.current,
        (result) => {
          if (!result || attempt !== generation.current) return;
          const parsed = barcodeSchema.safeParse(result.getText());
          if (!parsed.success) { setError(parsed.error.issues[0]?.message); return; }
          setBarcode(parsed.data);
          requestId.current = null;
          setSent(false);
          stop();
          setScanning(false);
        },
      );
      if (attempt !== generation.current) camera.stop();
      else controls.current = camera;
    } catch {
      if (attempt === generation.current) {
        stop();
        setScanning(false);
        setError("Impossibile aprire la fotocamera. Controlla permessi, HTTPS e disponibilità del dispositivo, oppure inserisci il barcode a mano.");
      }
    }
  }

  async function send() {
    if (!pairing) return;
    const parsed = barcodeSchema.safeParse(barcode);
    if (!parsed.success) { setError(parsed.error.issues[0]?.message); return; }
    stop();
    setScanning(false);
    setBusy(true);
    setError(undefined);
    requestId.current ??= crypto.randomUUID();
    try {
      const result = await sendScanAction({ ...pairing, barcode: parsed.data, requestId: requestId.current });
      if (!result.ok) { setError(result.message); return; }
      setSent(true);
    } catch { setError("Invio non riuscito. Riprova: la stessa richiesta non verrà duplicata."); }
    finally { setBusy(false); }
  }

  return <div className="space-y-5">
    {!pairing && <p role="alert" className="text-sm text-destructive">Collegamento non valido. Apri il QR generato nella pagina Articoli del computer.</p>}
    <div className="overflow-hidden rounded-lg border bg-muted">
      <video ref={video} className={scanning ? "aspect-video w-full object-cover" : "hidden"} playsInline muted aria-label="Anteprima fotocamera barcode" />
      {!scanning && <div className="flex h-40 items-center justify-center text-sm text-muted-foreground">Fotocamera spenta</div>}
    </div>
    <div className="flex gap-2">
      <Button className="flex-1" variant="outline" disabled={!pairing || busy || scanning || sent} onClick={() => void startCamera()}><Camera className="size-4" />Avvia fotocamera</Button>
      {scanning && <Button variant="outline" aria-label="Ferma fotocamera" onClick={() => { stop(); setScanning(false); }}><CameraOff className="size-4" /></Button>}
    </div>
    <form className="space-y-4" onSubmit={(event) => { event.preventDefault(); void send(); }}>
      <div className="space-y-2"><Label htmlFor="phone-barcode">Codice a barre</Label>
        <Input id="phone-barcode" autoComplete="off" autoCapitalize="off" maxLength={64} value={barcode} disabled={busy || sent} onChange={(event) => { setBarcode(event.target.value); requestId.current = null; }} placeholder="Scansiona o inserisci il codice" />
      </div>
      <Button className="w-full" type="submit" disabled={!pairing || !barcode.trim() || busy || sent}><Send className="size-4" />{busy ? "Invio..." : "Invia al computer"}</Button>
    </form>
    {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
    {sent && <div role="status" className="space-y-3 rounded-lg border bg-secondary p-4">
      <p className="text-sm">Codice inviato. Conferma l&apos;operazione sul computer.</p>
      <Button variant="outline" className="w-full" onClick={() => { setBarcode(""); setSent(false); requestId.current = null; }}>Nuova scansione</Button>
    </div>}
    <p className="text-xs text-muted-foreground">Supportati EAN-13, EAN-8, UPC, Code 128, Code 39 e ITF. Per un nuovo codice inserisci e salva i dati sul computer: alle scansioni successive l&apos;articolo è riconosciuto automaticamente. Ogni scansione richiede conferma; tieni aperta la pagina Articoli sul computer. Nessuna immagine viene inviata al server.</p>
  </div>;
}
