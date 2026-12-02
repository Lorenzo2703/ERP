import { redirect } from "next/navigation";
import { Package } from "lucide-react";
import { currentUser } from "@/lib/auth";
import { LoginForm } from "@/components/login-form";
import { Card, CardContent } from "@/components/ui/card";
import { useSupabase } from "@/lib/backend";

export const metadata = { title: "Accedi" };
export default async function LoginPage() {
  if (await currentUser()) redirect("/");
  return <main className="flex min-h-screen items-center justify-center bg-muted/20 px-5 py-12">
    <div className="w-full max-w-sm">
      <div className="mb-8 flex items-center justify-center gap-2 text-base font-semibold tracking-tight"><Package className="size-6" />Magazzino<span className="text-xs font-normal text-muted-foreground">ERP</span></div>
      <Card className="shadow-none"><CardContent className="space-y-7 p-7">
        <div><h1 className="text-xl font-semibold tracking-tight">Bentornato</h1><p className="mt-2 text-sm text-muted-foreground">Accedi per gestire il magazzino del tuo negozio.</p></div>
        <LoginForm cloud={useSupabase} />
      </CardContent></Card>
      <p className="mt-6 text-center text-xs text-muted-foreground">Accesso riservato all&apos;amministratore.</p>
    </div>
  </main>;
}
