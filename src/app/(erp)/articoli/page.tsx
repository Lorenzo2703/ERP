import { Catalog } from "@/components/catalog";
import { requireUser } from "@/lib/auth";

export const metadata = { title: "Articoli" };
export default async function ArticlesPage() {
  await requireUser();
  return <Catalog />;
}
