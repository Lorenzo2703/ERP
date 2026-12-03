"use client";

import Link from "next/link";
import { unstable_rethrow, usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import { flushSync } from "react-dom";
import { useTheme } from "next-themes";
import { ArrowDownUp, Bell, ChartNoAxesCombined, ChevronRight, LayoutDashboard, LogOut, Menu, Moon, Package, Settings, Sun, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { logout } from "@/app/actions/auth";
import { quantity } from "@/lib/numbers";
import { useInventory } from "./inventory-provider";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle, SheetTrigger } from "@/components/ui/sheet";

const links = [
  { href: "/", label: "Panoramica", icon: LayoutDashboard },
  { href: "/articoli", label: "Articoli", icon: Package },
  { href: "/movimenti", label: "Movimenti", icon: ArrowDownUp },
  { href: "/statistiche", label: "Statistiche", icon: ChartNoAxesCombined },
  { href: "/impostazioni", label: "Impostazioni", icon: Settings },
];

const settingsPageTitles: Record<string, string> = {
  "/utenti": "Utenti",
  "/attivita": "Registro attività",
};

const READ_NOTIFICATIONS_KEY = "magazzino:read-low-stock-notifications";
const DISMISSED_NOTIFICATIONS_KEY = "magazzino:dismissed-low-stock-notifications";

function isNotificationVersionMap(value: unknown): value is Record<string, number> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    && Object.entries(value).every(([articleId, version]) =>
      articleId.length > 0 && Number.isSafeInteger(version) && version >= 0);
}

function Navigation({ close }: { close?: () => void }) {
  const pathname = usePathname();
  return <nav className="space-y-1 px-3" aria-label="Navigazione principale">
    {links.map(({ href, label, icon: Icon }) => {
      const active = pathname === href || (href === "/impostazioni" && Boolean(settingsPageTitles[pathname]));
      return <Link key={href} href={href} onClick={close} aria-current={pathname === href ? "page" : active ? "location" : undefined}
        className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${active ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"}`}>
        <Icon className="size-4" />{label}
      </Link>;
    })}
  </nav>;
}

export function Shell({ username, children }: { username: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const { articles, openMovement } = useInventory();
  const [menuOpen, setMenuOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [readVersions, setReadVersions] = useState<Record<string, number>>({});
  const readVersionsRef = useRef(readVersions);
  const [dismissedVersions, setDismissedVersions] = useState<Record<string, number>>({});
  const dismissedVersionsRef = useRef(dismissedVersions);
  const [readStateLoaded, setReadStateLoaded] = useState(false);
  const [pending, startTransition] = useTransition();
  const critical = articles.filter((article) => article.quantita <= article.scortaMinima);
  const notifications = readStateLoaded
    ? critical.filter((article) => dismissedVersions[article.id] !== article.versione)
    : critical;
  const unreadCount = notifications.filter((article) => readVersions[article.id] !== article.versione).length;
  useEffect(() => {
    const refresh = () => { if (document.visibilityState === "visible") router.refresh(); };
    const interval = window.setInterval(refresh, 15_000);
    document.addEventListener("visibilitychange", refresh);
    window.addEventListener("focus", refresh);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refresh);
      window.removeEventListener("focus", refresh);
    };
  }, [router]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const saved = window.localStorage.getItem(READ_NOTIFICATIONS_KEY);
        if (saved !== null) {
          const parsed: unknown = JSON.parse(saved);
          if (!isNotificationVersionMap(parsed)) throw new Error("Preferenze notifiche non valide.");
          readVersionsRef.current = parsed;
          setReadVersions(parsed);
        }
      } catch {
        toast.error("Preferenze di lettura non caricate. Le notifiche non lette restano disponibili.");
      } finally {
        try {
          const saved = window.localStorage.getItem(DISMISSED_NOTIFICATIONS_KEY);
          if (saved !== null) {
            const parsed: unknown = JSON.parse(saved);
            if (!isNotificationVersionMap(parsed)) throw new Error("Preferenze notifiche non valide.");
            dismissedVersionsRef.current = parsed;
            setDismissedVersions(parsed);
          }
        } catch {
          toast.error("Preferenze di rimozione non caricate. Le notifiche restano disponibili.");
        } finally {
          setReadStateLoaded(true);
        }
      }
    });
    return () => window.clearTimeout(timer);
  }, []);
  function markNotificationRead(articleId: string, version: number) {
    const updated = { ...readVersionsRef.current, [articleId]: version };
    readVersionsRef.current = updated;
    setReadVersions(updated);
    try {
      window.localStorage.setItem(READ_NOTIFICATIONS_KEY, JSON.stringify(updated));
    } catch {
      toast.error("Notifica segnata come letta, ma la preferenza non è stata salvata.");
    }
  }
  function dismissNotification(articleId: string, version: number) {
    const updated = { ...dismissedVersionsRef.current, [articleId]: version };
    dismissedVersionsRef.current = updated;
    setDismissedVersions(updated);
    try {
      window.localStorage.setItem(DISMISSED_NOTIFICATIONS_KEY, JSON.stringify(updated));
    } catch {
      toast.error("Warning rimosso, ma la preferenza non è stata salvata.");
    }
  }
  function toggleTheme(button: HTMLButtonElement) {
    const nextTheme = resolvedTheme === "dark" ? "light" : "dark";
    if (!document.startViewTransition) {
      setTheme(nextTheme);
      return;
    }

    const bounds = button.getBoundingClientRect();
    const x = bounds.left + bounds.width / 2;
    const y = bounds.top + bounds.height / 2;
    const radius = Math.ceil(Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    ));
    const root = document.documentElement;
    const clearTransitionStyles = () => {
      root.classList.remove("theme-view-transition");
      root.style.removeProperty("--theme-reveal-x");
      root.style.removeProperty("--theme-reveal-y");
      root.style.removeProperty("--theme-reveal-radius");
    };

    root.classList.add("theme-view-transition");
    root.style.setProperty("--theme-reveal-x", `${x}px`);
    root.style.setProperty("--theme-reveal-y", `${y}px`);
    root.style.setProperty("--theme-reveal-radius", `${radius}px`);

    try {
      const transition = document.startViewTransition(() => {
        flushSync(() => setTheme(nextTheme));
      });
      void transition.finished.then(clearTransitionStyles, (error: unknown) => {
        clearTransitionStyles();
        console.error("Transizione del tema non completata:", error);
      });
    } catch (error) {
      clearTransitionStyles();
      console.error("Transizione del tema non avviata:", error);
      setTheme(nextTheme);
    }
  }
  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r bg-sidebar md:flex">
        <Link href="/" className="flex h-16 items-center gap-2.5 border-b px-6 text-sm font-semibold tracking-tight"><Package className="size-5" />Magazzino<span className="text-xs font-normal text-muted-foreground">ERP</span></Link>
        <div className="py-6"><Navigation /></div>
        <div className="mt-auto border-t px-6 py-5 text-xs text-muted-foreground"></div>
      </aside>
      <div className="md:pl-56">
        <header className="sticky top-0 z-20 flex h-16 items-center justify-between gap-3 border-b bg-background/95 px-4 backdrop-blur sm:px-8">
          <div className="flex items-center gap-3">
            <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
              <SheetTrigger asChild><Button className="md:hidden" variant="ghost" size="icon" aria-label="Apri navigazione"><Menu className="size-5" /></Button></SheetTrigger>
              <SheetContent side="left" className="w-64">
                <SheetHeader><SheetTitle>Magazzino</SheetTitle><SheetDescription>Gestione del negozio</SheetDescription></SheetHeader>
                <Navigation close={() => setMenuOpen(false)} />
              </SheetContent>
            </Sheet>
            <span className="hidden text-sm text-muted-foreground sm:inline">Il tuo negozio</span>
            <ChevronRight className="hidden size-3.5 text-muted-foreground sm:block" />
            {settingsPageTitles[pathname] ? <>
              <Link href="/impostazioni" className="hidden text-sm text-muted-foreground hover:text-foreground sm:inline">Impostazioni</Link>
              <ChevronRight className="hidden size-3.5 shrink-0 text-muted-foreground sm:block" />
              <span className="text-sm font-medium">{settingsPageTitles[pathname]}</span>
            </> : <span className="text-sm font-medium">{links.find((link) => link.href === pathname)?.label ?? "Magazzino"}</span>}
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <Button size="icon" variant="ghost" aria-label="Cambia tema" onClick={(event) => toggleTheme(event.currentTarget)}>
              <Sun className="size-4 dark:hidden" /><Moon className="hidden size-4 dark:block" />
            </Button>
            <Popover open={alertsOpen} onOpenChange={setAlertsOpen}>
              <PopoverTrigger asChild>
                <Button size="icon" variant="ghost" className="relative" aria-label={readStateLoaded
                  ? `Notifiche scorte: ${notifications.length} articoli, ${unreadCount} non lette`
                  : `Notifiche scorte: ${critical.length} articoli`}>
                  <Bell className="size-4" />
                  {(readStateLoaded ? unreadCount : critical.length) > 0 && <span className="absolute right-0 top-0 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">{readStateLoaded ? unreadCount : critical.length}</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(360px,calc(100vw-2rem))] p-0">
                <div className="flex items-center justify-between border-b p-4"><p className="text-sm font-semibold">Articoli da riordinare</p><Badge variant="secondary">{notifications.length} · {unreadCount} non lette</Badge></div>
                <div className="max-h-80 overflow-y-auto">
                  {!notifications.length && <p className="p-5 text-sm text-muted-foreground">{critical.length
                    ? "Nessuna notifica da mostrare. Gli avvisi attivi restano nella panoramica."
                    : "Nessun articolo sotto scorta. Tutto in ordine."}</p>}
                  {notifications.map((article) => <div key={article.id} className="flex items-center justify-between gap-3 border-b p-4 last:border-0">
                    <div className="min-w-0"><p className="truncate text-sm font-medium">{article.nome}</p><p className="text-xs text-muted-foreground">{quantity(article.quantita)} / {quantity(article.scortaMinima)} {article.unitaMisura}</p></div>
                    <div className="flex shrink-0 items-center gap-2">
                      {readVersions[article.id] === article.versione
                        ? <>
                          <span className="sr-only">Notifica letta</span>
                          <Button size="sm" variant="destructive" aria-label={`Elimina warning ${article.nome}`} onClick={() => dismissNotification(article.id, article.versione)}><Trash2 className="size-3.5" />Elimina</Button>
                        </>
                        : <Button size="sm" variant="ghost" aria-label={`Segna ${article.nome} come letta`} disabled={!readStateLoaded} onClick={() => markNotificationRead(article.id, article.versione)}>Segna come letta</Button>}
                      <Button size="sm" variant="outline" onClick={() => { setAlertsOpen(false); openMovement(article, "CARICO"); }}>Rifornisci</Button>
                    </div>
                  </div>)}
                </div>
              </PopoverContent>
            </Popover>
            <span className="mx-2 hidden border-l pl-4 text-xs text-muted-foreground lg:inline">{username}</span>
            <Button variant="ghost" size="icon" disabled={pending} aria-label="Esci" onClick={() => startTransition(async () => {
              try { await logout(); }
              catch (error) {
                unstable_rethrow(error);
                toast.error("Uscita non riuscita. Riprova.");
              }
            })}><LogOut className="size-4" /></Button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl space-y-8 p-4 py-8 sm:p-8 lg:p-10">{children}</main>
      </div>
    </div>
  );
}
