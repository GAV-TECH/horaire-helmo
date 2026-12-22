"use server";

import { refresh } from "next/cache";
import { hashWidgetToken, newWidgetToken } from "@/lib/widget-token";
import { actionContext, dbFail, ok, type ActionResult } from "./context";

/**
 * Crée (ou remplace) le jeton du widget et le renvoie UNE seule fois : seule son empreinte est gardée.
 * Remplacer le jeton désactive l'ancien script.
 */
export async function createWidgetToken(): Promise<{ ok: true; token: string } | { ok: false; error: string }> {
  const { user, supabase } = await actionContext();
  const token = newWidgetToken();
  const { error } = await supabase.from("widget_tokens").upsert({
    user_id: user.id,
    token_hash: hashWidgetToken(token),
    created_at: new Date().toISOString(),
    last_used_at: null,
  });
  if (error) {
    console.error("[action:createWidgetToken]", error);
    return { ok: false, error: "La création a échoué. Réessaie." };
  }
  refresh();
  return { ok: true, token };
}

export async function revokeWidgetToken(): Promise<ActionResult> {
  const { user, supabase } = await actionContext();
  const { error } = await supabase.from("widget_tokens").delete().eq("user_id", user.id);
  if (error) return dbFail(error, "revokeWidgetToken");
  refresh();
  return ok("Widget désactivé.");
}
