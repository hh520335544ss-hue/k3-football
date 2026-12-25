import { APP_BUILD, APP_NAME, APP_VERSION } from "@/lib/version";

export const dynamic = "force-dynamic";

export async function GET() {
  return Response.json(
    {
      name: APP_NAME,
      version: APP_VERSION,
      build: APP_BUILD,
      now: new Date().toISOString(),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
