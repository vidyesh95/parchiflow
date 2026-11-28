import { connection } from "next/server";
import { getAiProviderStatus, getAppName } from "@/lib/env";

/**
 * Runtime health and optional AI key availability check.
 * Uses `connection()` so Next.js evaluates environment variables at request time.
 */
export async function GET() {
  await connection();

  return Response.json({
    ok: true,
    app: getAppName(),
    ai: getAiProviderStatus(),
  });
}
