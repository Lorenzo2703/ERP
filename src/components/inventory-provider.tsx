"use client";

import { createContext, useContext, useState } from "react";
import { useRouter } from "next/navigation";
import { Controller, useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { archiveAction, movementAction, saveArticleAction } from "@/app/actions/inventory";
import { articoloSchema, movimentoSchema, type ArticoloInput, type MovimentoInput } from "@/lib/validation";
import { inputNumber, parseScaled, quantity } from "@/lib/numbers";
import type { Article } from "@/lib/queries";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { FieldError, notify, performAction } from "./form-feedback";
import { lookupBarcodeAction } from "@/app/actions/scanning";
import { toast } from "sonner";

type InventoryContext = {
  articles: Article[];
  openArticle: (article?: Article) => void;
  openMovement: (article?: Article, type?: "CARICO" | "SCARICO") => void;
  archive: (article: Article) => void;
  openBarcode: (barcode: string) => Promise<void>;
};
const Context = createContext<InventoryContext | null>(null);

export function useInventory() {
  const context = useContext(Context);
  if (!context) throw new Error("Provider magazzino mancante.");
  return context;
}

type Modal =
  | { type: "article"; article?: Article; draft?: Partial<ArticoloInput> }
  | { type: "movement"; article?: Article; movementType: "CARICO" | "SCARICO" }
  | { type: "archive"; article: Article };

export function InventoryProvider({ articles, children }: { articles: Article[]; children: React.ReactNode }) {
  const [modal, setModal] = useState<Modal | null>(null);
  const router = useRouter();
  const saved = () => { setModal(null); router.refresh(); };
  return (
    <Context.Provider value={{
      articles,
      openArticle: (article) => setModal({ type: "article", article }),
      openMovement: (article, movementType = "CARICO") => setModal({ type: "movement", article, movementType }),
      archive: (article) => setModal({ type: "archive", article }),
      openBarcode: async (barcode) => {
        try {
          const result = await lookupBarcodeAction(barcode);
          if (!result.ok) { toast.error(result.message); return; }
          const match = result.data;
          if (match.kind === "archived") {
            toast.warning(`${match.nome} è archiviato. Il barcode resta riservato e non può creare un duplicato.`);
          } else if (match.kind === "article") {
            const article = articles.find((item) => item.id === match.id);
            if (!article) { router.refresh(); toast.warning("Catalogo aggiornato. Riprova ad aprire il codice."); return; }
            setModal({ type: "movement", article, movementType: "CARICO" });
          } else {
            setModal({ type: "article", draft: {
              codice: barcode.length <= 40 ? barcode : "", barcode,
              ...(match.product ?? {}),
            } });
          }
        } catch {
          toast.error("Ricerca barcode non riuscita. Controlla la connessione e riprova.");
        }
      },
    }}>
      {children}
      {modal?.type === "article" && <ArticleDialog article={modal.article} draft={modal.draft} close={() => setModal(null)} saved={saved} />}
      {modal?.type === "movement" && <MovementDialog articles={articles} article={modal.article} type={modal.movementType} close={() => setModal(null)} saved={saved} />}
      {modal?.type === "archive" && <ArchiveDialog article={modal.article} close={() => setModal(null)} saved={saved} />}
    </Context.Provider>
  );
}

function ArticleDialog({ article, draft, close, saved }: { article?: Article; draft?: Partial<ArticoloInput>; close: () => void; saved: () => void }) {
  const form = useForm<ArticoloInput>({
    resolver: zodResolver(articoloSchema),
    defaultValues: {
      codice: article?.codice ?? "", nome: article?.nome ?? "", categoria: article?.categoria ?? "",
      barcode: article?.barcode ?? "",
      unitaMisura: article?.unitaMisura ?? "pz",
      quantita: inputNumber(Math.round((article?.quantita ?? 0) * 1000)),
      scortaMinima: inputNumber(Math.round((article?.scortaMinima ?? 0) * 1000)),
      prezzoUnitario: inputNumber(Math.round((article?.prezzoUnitario ?? 0) * 100), 2),
      ...draft,
    },
  });
  const busy = form.formState.isSubmitting;
  const submit = form.handleSubmit(async (data) => {
    const result = await performAction(() => saveArticleAction(data, article ? { id: article.id, versione: article.versione } : undefined));
    notify(result);
    if (result.ok) saved();
    else form.setError("root", { message: result.message });
  });
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-lg" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{article ? "Modifica articolo" : "Nuovo articolo"}</DialogTitle>
          <DialogDescription>{article ? "Le variazioni della giacenza saranno registrate come rettifica inventario. Cambiare unità non converte le quantità." : "Inserisci i dati. La giacenza iniziale sarà registrata come carico."}</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-5" noValidate>
          <fieldset disabled={busy} className="grid gap-4 sm:grid-cols-2">
            {([
              ["codice", "Codice SKU", "Es. AL-011"],
              ["nome", "Nome", "Nome dell'articolo"],
              ["categoria", "Categoria", "Es. Alimentari"],
              ["barcode", "Codice a barre (opzionale)", "EAN / UPC / Code 128"],
            ] as const).map(([key, label, placeholder]) => (
              <div className={key === "nome" ? "space-y-2 sm:col-span-2 sm:row-start-1" : "space-y-2"} key={key}>
                <Label htmlFor={`article-${key}`}>{label}</Label>
                <Input id={`article-${key}`} {...form.register(key)} placeholder={placeholder} aria-invalid={!!form.formState.errors[key]} />
                <FieldError message={form.formState.errors[key]?.message} />
              </div>
            ))}
            <div className="space-y-2">
              <Label htmlFor="article-unit">Unità di misura</Label>
              <Controller control={form.control} name="unitaMisura" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={busy}>
                  <SelectTrigger id="article-unit" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent>{["pz", "kg", "lt", "conf"].map((unit) => <SelectItem key={unit} value={unit}>{unit}</SelectItem>)}</SelectContent>
                </Select>
              )} />
              <FieldError message={form.formState.errors.unitaMisura?.message} />
            </div>
            {([
              ["quantita", "Quantità", "0"],
              ["scortaMinima", "Scorta minima", "0"],
              ["prezzoUnitario", "Prezzo unitario (€)", "0,00"],
            ] as const).map(([key, label, placeholder]) => (
              <div className="space-y-2" key={key}>
                <Label htmlFor={`article-${key}`}>{label}</Label>
                <Input id={`article-${key}`} inputMode="decimal" {...form.register(key)} placeholder={placeholder} aria-invalid={!!form.formState.errors[key]} />
                <FieldError message={form.formState.errors[key]?.message} />
              </div>
            ))}
          </fieldset>
          <FieldError message={form.formState.errors.root?.message} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={busy}>Annulla</Button>
            <Button type="submit" disabled={busy}>{busy ? "Salvataggio..." : "Salva articolo"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function MovementDialog({ articles, article, type, close, saved }: {
  articles: Article[]; article?: Article; type: "CARICO" | "SCARICO"; close: () => void; saved: () => void;
}) {
  const form = useForm<MovimentoInput>({
    resolver: zodResolver(movimentoSchema),
    defaultValues: { articoloId: article?.id ?? "", tipo: type, quantita: "1", nota: "" },
  });
  const busy = form.formState.isSubmitting;
  const selectedId = useWatch({ control: form.control, name: "articoloId" });
  const selected = articles.find((item) => item.id === selectedId);
  const movementType = useWatch({ control: form.control, name: "tipo" });
  const submit = form.handleSubmit(async (data) => {
    const result = await performAction(() => movementAction(data));
    notify(result);
    if (result.ok) saved();
    else form.setError("root", { message: result.message });
  });
  const increment = (amount: number) => {
    const current = parseScaled(form.getValues("quantita"), 3);
    if (current === null) {
      form.setError("quantita", { message: "Inserisci una quantità valida prima di incrementarla." });
      return;
    }
    form.setValue("quantita", inputNumber(current + amount * 1000), { shouldValidate: true });
  };
  return (
    <Dialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-md" showCloseButton={!busy}>
        <DialogHeader>
          <DialogTitle>{movementType === "CARICO" ? "Carico magazzino" : "Scarico magazzino"}</DialogTitle>
          <DialogDescription>Ogni movimento aggiorna la giacenza e resta nello storico.</DialogDescription>
        </DialogHeader>
        <form className="space-y-5" onSubmit={submit} noValidate>
          <fieldset disabled={busy} className="space-y-5">
            <div className="space-y-2">
              <Label htmlFor="movement-article">Articolo</Label>
              <Controller control={form.control} name="articoloId" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={busy}>
                  <SelectTrigger id="movement-article" className="w-full"><SelectValue placeholder="Seleziona un articolo" /></SelectTrigger>
                  <SelectContent>{articles.map((item) => <SelectItem key={item.id} value={item.id}>{item.nome} · {item.codice}</SelectItem>)}</SelectContent>
                </Select>
              )} />
              <FieldError message={form.formState.errors.articoloId?.message} />
              {selected && <p className="text-xs text-muted-foreground">Giacenza attuale: {quantity(selected.quantita)} {selected.unitaMisura}</p>}
              {!articles.length && <p className="text-sm text-muted-foreground">Crea prima un articolo nel catalogo.</p>}
            </div>
            <div className="space-y-2">
              <Label htmlFor="movement-type">Tipo movimento</Label>
              <Controller control={form.control} name="tipo" render={({ field }) => (
                <Select value={field.value} onValueChange={field.onChange} disabled={busy}>
                  <SelectTrigger id="movement-type" className="w-full"><SelectValue /></SelectTrigger>
                  <SelectContent><SelectItem value="CARICO">Carico</SelectItem><SelectItem value="SCARICO">Scarico</SelectItem></SelectContent>
                </Select>
              )} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="movement-quantity">Quantità {selected ? `(${selected.unitaMisura})` : ""}</Label>
              <Input id="movement-quantity" inputMode="decimal" {...form.register("quantita")} aria-invalid={!!form.formState.errors.quantita} />
              <div className="flex gap-2">{[1, 5, 10].map((amount) => <Button key={amount} type="button" size="sm" variant="outline" onClick={() => increment(amount)}>+{amount}</Button>)}</div>
              <FieldError message={form.formState.errors.quantita?.message} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="movement-note">Causale / Nota <span className="font-normal text-muted-foreground">(opzionale)</span></Label>
              <Input id="movement-note" placeholder={movementType === "CARICO" ? "Es. Rifornimento fornitore" : "Es. Vendita banco"} {...form.register("nota")} />
              <FieldError message={form.formState.errors.nota?.message} />
            </div>
          </fieldset>
          <FieldError message={form.formState.errors.root?.message} />
          <DialogFooter>
            <Button type="button" variant="outline" onClick={close} disabled={busy}>Annulla</Button>
            <Button type="submit" disabled={busy || !articles.length}>{busy ? "Registrazione..." : "Registra movimento"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ArchiveDialog({ article, close, saved }: { article: Article; close: () => void; saved: () => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const submit = async () => {
    setBusy(true);
    const result = await performAction(() => archiveAction({ id: article.id, versione: article.versione }));
    notify(result);
    setBusy(false);
    if (result.ok) saved();
    else setError(result.message);
  };
  return (
    <AlertDialog open onOpenChange={(open) => { if (!open && !busy) close(); }}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Eliminare {article.nome}?</AlertDialogTitle>
          <AlertDialogDescription>L&apos;articolo sarà archiviato e rimosso dal catalogo, dai KPI e dagli alert. Lo storico dei movimenti resterà disponibile.</AlertDialogDescription>
        </AlertDialogHeader>
        <FieldError message={error} />
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Annulla</AlertDialogCancel>
          <Button variant="destructive" disabled={busy} onClick={submit}>{busy ? "Archiviazione..." : "Elimina articolo"}</Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
