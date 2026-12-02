import Link from "next/link";

export default function NotFound() {
  return <main className="space-y-4 p-10"><h1 className="text-xl font-semibold">Pagina non trovata</h1><Link className="text-sm underline" href="/">Torna alla Panoramica</Link></main>;
}
