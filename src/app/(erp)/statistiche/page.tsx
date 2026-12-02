import { StatisticsCharts } from "@/components/statistics-charts";
import { getArticles, getMovements } from "@/lib/queries";
import { buildStatistics } from "@/lib/statistics";

export const metadata = { title: "Statistiche" };

export default async function StatisticsPage() {
  const [articles, movements] = await Promise.all([getArticles(), getMovements()]);
  return <StatisticsCharts statistics={buildStatistics(articles, movements)} />;
}
