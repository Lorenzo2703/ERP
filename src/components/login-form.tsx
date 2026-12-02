"use client";

import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { login } from "@/app/actions/auth";
import { loginSchema, type LoginInput } from "@/lib/validation";
import { FieldError, performAction } from "./form-feedback";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function LoginForm({ cloud }: { cloud: boolean }) {
  const router = useRouter();
  const form = useForm<LoginInput>({ resolver: zodResolver(loginSchema), defaultValues: { username: "", password: "" } });
  const submit = form.handleSubmit(async (data) => {
    const result = await performAction(() => login(data));
    if (!result.ok) form.setError("root", { message: result.message });
    else { router.replace("/"); router.refresh(); }
  });
  return <form className="space-y-5" onSubmit={submit} noValidate>
    <div className="space-y-2"><Label htmlFor="username">{cloud ? "Email" : "Nome utente"}</Label><Input id="username" autoComplete="username" {...form.register("username")} /><FieldError message={form.formState.errors.username?.message} /></div>
    <div className="space-y-2"><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="current-password" {...form.register("password")} /><FieldError message={form.formState.errors.password?.message} /></div>
    <FieldError message={form.formState.errors.root?.message} />
    <Button type="submit" className="w-full" disabled={form.formState.isSubmitting}>{form.formState.isSubmitting ? "Accesso..." : "Accedi"}</Button>
  </form>;
}
