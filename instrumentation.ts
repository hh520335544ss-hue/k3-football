export async function register() {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { sql } = await import("@/lib/db");
  await sql("select 1");
}
