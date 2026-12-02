import { requireUser } from "@/lib/auth";
import { articleDto, getArticles } from "@/lib/queries";
import { InventoryProvider } from "@/components/inventory-provider";
import { Shell } from "@/components/shell";

export default async function ErpLayout({ children }: { children: React.ReactNode }) {
  const user = await requireUser();
  const articles = await getArticles();
  return <InventoryProvider articles={articles.map(articleDto)}><Shell username={user.username}>{children}</Shell></InventoryProvider>;
}
