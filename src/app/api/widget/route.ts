import { NextResponse } from "next/server";
import { createAdminClient } from "@/lib/supabase/admin";
import { toWidgetPayload } from "@/lib/widget";
import { hashWidgetToken, isWidgetToken } from "@/lib/widget-token";

const NO_STORE = { "Cache-Control": "private, no-store" };

/**
 * GET /api/widget — données du widget iPhone (Scriptable).
 * Pas de cookie : le script envoie son jeton personnel dans « Authorization: Bearer … »
 * (pas dans l'adresse, pour qu'il n'apparaisse pas dans les journaux).
 * widget_data() retrouve l'étudiant par l'empreinte du jeton et applique les règles du RLS.
 */
export async function GET(request: Request) {
  const header = request.headers.get("authorization") ?? "";
  const token = header.startsWith("Bearer ") ? header.slice(7).trim() : "";
  if (!isWidgetToken(token)) return NextResponse.json({ error: "Jeton manquant." }, { status: 401, headers: NO_STORE });

  const { data, error } = await createAdminClient().rpc("widget_data", { the_hash: hashWidgetToken(token) });
  if (error) {
    console.error("[api:widget]", error.message);
    return NextResponse.json({ error: "Erreur du serveur." }, { status: 500, headers: NO_STORE });
  }
  if (!data) return NextResponse.json({ error: "Jeton inconnu ou désactivé." }, { status: 401, headers: NO_STORE });
  return NextResponse.json(toWidgetPayload(data), { headers: NO_STORE });
}
