// SQLite remains the default until the cloud cutover is explicitly enabled.
if (process.env.VERCEL && process.env.ERP_BACKEND !== "supabase") {
  throw new Error("Su Vercel configura ERP_BACKEND=supabase: SQLite locale non è persistente.");
}
export const useSupabase = process.env.ERP_BACKEND === "supabase";
