import { connection } from "next/server";
import { getAppName, getEngine, getGeminiConfig } from "@/lib/env";

/**
 * Runtime health check. Reports the active AI engine (and Gemini model when
 * enabled) without exposing secret values.
 * Uses `connection()` so Next.js evaluates environment variables at request time.
 */
export async function GET() {
  await connection();

  const engine = getEngine();
  const gemini = getGeminiConfig();

  const stt = gemini.available && (process.env.GEMINI_STT ?? "").trim().toLowerCase() !== "off";

  return Response.json({
    ok: true,
    app: getAppName(),
    engine,
    stt,
    ...(gemini.available ? { model: gemini.model } : {}),
  });
}
