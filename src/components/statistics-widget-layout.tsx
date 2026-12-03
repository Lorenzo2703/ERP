"use client";

import { useEffect, useState, type DragEvent, type ReactNode } from "react";
import { ArrowDown, ArrowUp, EyeOff, GripVertical, LayoutDashboard, RotateCcw } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

export type StatisticsWidget = {
  id: string;
  title: string;
  content: ReactNode;
  wide?: boolean;
};

type Preferences = { order: string[]; hidden: string[] };

const STORAGE_KEY = "magazzino:statistics-widgets:v1";

function isPreferences(value: unknown): value is Preferences {
  return typeof value === "object" && value !== null
    && "order" in value && Array.isArray(value.order)
    && value.order.every((id) => typeof id === "string")
    && "hidden" in value && Array.isArray(value.hidden)
    && value.hidden.every((id) => typeof id === "string");
}

export function StatisticsWidgetLayout({ widgets }: { widgets: StatisticsWidget[] }) {
  const ids = widgets.map((widget) => widget.id);
  const idsKey = ids.join("|");
  const [order, setOrder] = useState(ids);
  const [hidden, setHidden] = useState<string[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [draggedId, setDraggedId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<string | null>(null);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(STORAGE_KEY);
        if (saved !== null) {
          const parsed: unknown = JSON.parse(saved);
          if (!isPreferences(parsed)) throw new Error("Preferenze widget non valide.");
          const knownIds = new Set(idsKey.split("|"));
          const defaultIds = idsKey.split("|");
          setOrder([...new Set(parsed.order.filter((id) => knownIds.has(id))), ...defaultIds.filter((id) => !parsed.order.includes(id))]);
          setHidden([...new Set(parsed.hidden.filter((id) => knownIds.has(id)))]);
        }
      } catch {
        toast.error("Preferenze dei widget non caricate. È stato ripristinato il layout predefinito.");
      } finally {
        setLoaded(true);
      }
    });
    return () => window.clearTimeout(timer);
  }, [idsKey]);

  useEffect(() => {
    if (!loaded) return;
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ order, hidden }));
    } catch {
      toast.error("Layout aggiornato, ma le preferenze non sono state salvate.");
    }
  }, [hidden, loaded, order]);

  function moveWidget(id: string, targetId: string | null) {
    setOrder((current) => {
      const next = current.filter((item) => item !== id);
      if (targetId === null) {
        next.push(id);
        return next;
      }
      const target = next.indexOf(targetId);
      if (target < 0) return current;
      next.splice(target, 0, id);
      return next;
    });
  }

  function moveByKeyboard(id: string, offset: -1 | 1) {
    setOrder((current) => {
      const visible = current.filter((item) => !hidden.includes(item));
      const index = visible.indexOf(id);
      const target = index + offset;
      if (target < 0 || target >= visible.length) return current;
      const next = [...current];
      const from = next.indexOf(id);
      const to = next.indexOf(visible[target]);
      next.splice(from, 1);
      next.splice(to, 0, id);
      return next;
    });
  }

  function handleDrop(event: DragEvent<HTMLElement>, targetId: string | null) {
    event.preventDefault();
    const id = event.dataTransfer.getData("text/plain") || draggedId;
    if (id) moveWidget(id, targetId);
    setDraggedId(null);
    setDropTarget(null);
  }

  const widgetById = new Map(widgets.map((widget) => [widget.id, widget]));
  const visibleWidgets = order.map((id) => widgetById.get(id)).filter((widget): widget is StatisticsWidget =>
    widget !== undefined && !hidden.includes(widget.id));

  return <>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-muted-foreground">Trascina la maniglia verso una zona tratteggiata, oppure usa i pulsanti freccia.</p>
      <Popover>
        <PopoverTrigger asChild><Button variant="outline"><LayoutDashboard />Personalizza widget</Button></PopoverTrigger>
        <PopoverContent align="end" className="w-80">
          <div className="flex items-center justify-between gap-2 px-1 pb-1">
            <p className="font-medium">Widget visibili</p>
            <Button type="button" variant="ghost" size="sm" onClick={() => { setOrder(ids); setHidden([]); }}>
              <RotateCcw />Ripristina
            </Button>
          </div>
          {widgets.map((widget) => <label key={widget.id} className="flex cursor-pointer items-center gap-2 rounded-md px-2 py-1.5 hover:bg-muted">
            <input
              type="checkbox"
              checked={!hidden.includes(widget.id)}
              onChange={(event) => setHidden((current) => event.target.checked
                ? current.filter((id) => id !== widget.id)
                : [...current, widget.id])}
              className="accent-primary"
            />
            <span>{widget.title}</span>
          </label>)}
        </PopoverContent>
      </Popover>
    </div>
    {visibleWidgets.length ? <div className="grid min-w-0 gap-4 lg:grid-cols-2">
      {visibleWidgets.map((widget, index) => <div key={widget.id} className={`min-w-0 ${widget.wide ? "lg:col-span-2" : ""}`}>
        {draggedId && draggedId !== widget.id && <div
          role="group"
          aria-label={`Punto di rilascio prima di ${widget.title}`}
          data-drop-target={`before:${widget.id}`}
          className={`flex min-h-12 cursor-copy items-center justify-center rounded-lg border-2 border-dashed px-3 text-center text-xs transition-colors ${dropTarget === `before:${widget.id}` ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border bg-muted/30 text-muted-foreground"}`}
          onDragEnter={() => setDropTarget(`before:${widget.id}`)}
          onDragOver={(event) => { event.preventDefault(); setDropTarget(`before:${widget.id}`); }}
          onDrop={(event) => handleDrop(event, widget.id)}
        >
          Rilascia qui per inserire prima di <span className="ml-1 font-medium">{widget.title}</span>
        </div>}
        <section
          className={`min-w-0 space-y-2 ${draggedId === widget.id ? "opacity-50" : ""}`}
          aria-label={`Widget: ${widget.title}`}
        >
          <div className="flex items-center justify-end gap-1">
            <Button
              type="button"
              variant="ghost"
              size="icon-xs"
              draggable
              aria-label={`Trascina ${widget.title} per spostarlo`}
              title="Trascina per spostare"
              className="cursor-grab active:cursor-grabbing"
              onDragStart={(event) => {
                setDraggedId(widget.id);
                setDropTarget(null);
                event.dataTransfer.effectAllowed = "move";
                event.dataTransfer.setData("text/plain", widget.id);
              }}
              onDragEnd={() => { setDraggedId(null); setDropTarget(null); }}
            ><GripVertical /></Button>
            <Button type="button" variant="ghost" size="icon-xs" aria-label={`Sposta ${widget.title} in alto`} disabled={index === 0} onClick={() => moveByKeyboard(widget.id, -1)}><ArrowUp /></Button>
            <Button type="button" variant="ghost" size="icon-xs" aria-label={`Sposta ${widget.title} in basso`} disabled={index === visibleWidgets.length - 1} onClick={() => moveByKeyboard(widget.id, 1)}><ArrowDown /></Button>
            <Button type="button" variant="ghost" size="icon-xs" aria-label={`Nascondi ${widget.title}`} onClick={() => setHidden((current) => [...current, widget.id])}><EyeOff /></Button>
          </div>
          {widget.content}
        </section>
      </div>)}
      {draggedId && visibleWidgets.at(-1)?.id !== draggedId && <div
        role="group"
        aria-label="Punto di rilascio in fondo"
        data-drop-target="end"
        className={`flex min-h-12 cursor-copy items-center justify-center rounded-lg border-2 border-dashed px-3 text-center text-xs transition-colors lg:col-span-2 ${dropTarget === "end" ? "border-primary bg-primary/10 font-medium text-foreground" : "border-border bg-muted/30 text-muted-foreground"}`}
        onDragEnter={() => setDropTarget("end")}
        onDragOver={(event) => { event.preventDefault(); setDropTarget("end"); }}
        onDrop={(event) => handleDrop(event, null)}
      >Rilascia qui per spostare il widget in fondo</div>}
    </div> : <div className="rounded-lg border border-dashed p-8 text-center">
      <p className="text-sm text-muted-foreground">Tutti i widget sono nascosti.</p>
      <Button type="button" variant="link" onClick={() => setHidden([])}>Mostra tutti i widget</Button>
    </div>}
  </>;
}
