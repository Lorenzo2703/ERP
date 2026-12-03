"use client";

import { useState, useTransition, type FormEvent } from "react";
import { addUserAction } from "@/app/actions/users";
import { FieldError, notify, performAction } from "@/components/form-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function AddUserForm({ cloud }: { cloud: boolean }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string>();

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    const payload = cloud
      ? { id: data.get("id") }
      : { username: data.get("username"), password: data.get("password") };
    setError(undefined);
    startTransition(async () => {
      const result = await performAction(() => addUserAction(payload));
      if (!result.ok) setError(result.message);
      else { form.reset(); notify(result); }
    });
  }

  return <form onSubmit={submit} className="max-w-md space-y-4">
    {cloud ? <div className="space-y-2">
      <Label htmlFor="new-user-id">UUID utente Supabase</Label>
      <Input id="new-user-id" name="id" required placeholder="UUID da Authentication → Users" />
    </div> : <>
      <div className="space-y-2"><Label htmlFor="new-username">Nome utente</Label><Input id="new-username" name="username" required maxLength={60} autoComplete="off" /></div>
      <div className="space-y-2"><Label htmlFor="new-password">Password iniziale</Label><Input id="new-password" name="password" type="password" required minLength={12} maxLength={128} autoComplete="new-password" /></div>
    </>}
    <p className="text-xs text-muted-foreground">Il nuovo utente avrà pieni permessi: potrà modificare il magazzino, aggiungere altri utenti e leggere il registro attività.</p>
    <FieldError message={error} />
    <Button type="submit" disabled={pending}>{pending ? "Aggiunta in corso…" : "Aggiungi amministratore"}</Button>
  </form>;
}
