"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { useTheme } from "next-themes";
import { ArrowDownUp, Bell, ChartNoAxesCombined, ChevronRight, LayoutDashboard, LogOut, Menu, Moon, Package, Sun } from "lucide-react";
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
];

function Navigation({ close }: { close?: () => void }) {
  const pathname = usePathname();
  return <nav className="space-y-1 px-3" aria-label="Navigazione principale">
    {links.map(({ href, label, icon: Icon }) => <Link key={href} href={href} onClick={close} aria-current={pathname === href ? "page" : undefined}
      className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${pathname === href ? "bg-accent font-medium text-foreground" : "text-muted-foreground hover:bg-accent/60 hover:text-foreground"}`}>
      <Icon className="size-4" />{label}
    </Link>)}
  </nav>;
}

export function Shell({ username, children }: { username: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const { resolvedTheme, setTheme } = useTheme();
  const { articles, openMovement } = useInventory();
  const [menuOpen, setMenuOpen] = useState(false);
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [pending, startTransition] = useTransition();
  const critical = articles.filter((article) => article.quantita <= article.scortaMinima);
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
  return (
    <div className="min-h-screen">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-56 flex-col border-r bg-sidebar md:flex">
        <Link href="/" className="flex h-16 items-center gap-2.5 border-b px-6 text-sm font-semibold tracking-tight"><Package className="size-5" />Magazzino<span className="text-xs font-normal text-muted-foreground">ERP</span></Link>
        <div className="py-6"><Navigation /></div>
        <div className="mt-auto border-t px-6 py-5 text-xs text-muted-foreground">Un negozio. Tutto sotto controllo.</div>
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
            <span className="text-sm font-medium">{links.find((link) => link.href === pathname)?.label ?? "Magazzino"}</span>
          </div>
          <div className="flex items-center gap-1 sm:gap-2">
            <Button size="icon" variant="ghost" aria-label="Cambia tema" onClick={() => setTheme(resolvedTheme === "dark" ? "light" : "dark")}>
              <Sun className="size-4 dark:hidden" /><Moon className="hidden size-4 dark:block" />
            </Button>
            <Popover open={alertsOpen} onOpenChange={setAlertsOpen}>
              <PopoverTrigger asChild>
                <Button size="icon" variant="ghost" className="relative" aria-label={`Notifiche scorte: ${critical.length} articoli`}>
                  <Bell className="size-4" />
                  {critical.length > 0 && <span className="absolute right-0 top-0 flex min-w-4 items-center justify-center rounded-full bg-destructive px-1 text-[10px] font-semibold text-white">{critical.length}</span>}
                </Button>
              </PopoverTrigger>
              <PopoverContent align="end" className="w-[min(360px,calc(100vw-2rem))] p-0">
                <div className="flex items-center justify-between border-b p-4"><p className="text-sm font-semibold">Articoli da riordinare</p><Badge variant="secondary">{critical.length}</Badge></div>
                <div className="max-h-80 overflow-y-auto">
                  {!critical.length && <p className="p-5 text-sm text-muted-foreground">Nessun articolo sotto scorta. Tutto in ordine.</p>}
                  {critical.map((article) => <div key={article.id} className="flex items-center justify-between gap-3 border-b p-4 last:border-0">
                    <div className="min-w-0"><p className="truncate text-sm font-medium">{article.nome}</p><p className="text-xs text-muted-foreground">{quantity(article.quantita)} / {quantity(article.scortaMinima)} {article.unitaMisura}</p></div>
                    <Button size="sm" variant="outline" onClick={() => { setAlertsOpen(false); openMovement(article, "CARICO"); }}>Rifornisci</Button>
                  </div>)}
                </div>
              </PopoverContent>
            </Popover>
            <span className="mx-2 hidden border-l pl-4 text-xs text-muted-foreground lg:inline">{username}</span>
            <Button variant="ghost" size="icon" disabled={pending} aria-label="Esci" onClick={() => startTransition(async () => {
              try { await logout(); }
              catch { toast.error("Uscita non riuscita. Riprova."); }
            })}><LogOut className="size-4" /></Button>
          </div>
        </header>
        <main className="mx-auto max-w-7xl space-y-8 p-4 py-8 sm:p-8 lg:p-10">{children}</main>
      </div>
    </div>
  );
}
