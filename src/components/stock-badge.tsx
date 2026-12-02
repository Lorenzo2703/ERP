import { Badge } from "@/components/ui/badge";
import { stockStatus } from "@/lib/numbers";
import type { Article } from "@/lib/queries";

export function StockBadge({ article }: { article: Pick<Article, "quantita" | "scortaMinima"> }) {
  const status = stockStatus(article.quantita, article.scortaMinima);
  return <Badge
    variant={status === "Esaurito" ? "destructive" : "secondary"}
    className={status === "Scorta bassa" ? "border-warning-foreground/20 bg-warning text-warning-foreground" : undefined}
  >{status}</Badge>;
}
