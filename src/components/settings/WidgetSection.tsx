"use client";

import { useState, useTransition } from "react";
import { createWidgetToken, revokeWidgetToken } from "@/lib/actions/widget";
import type { ActionResult } from "@/lib/actions/context";
import { formatFr } from "@/lib/time";
import { widgetScript } from "@/lib/widget";
import { ActionMessage, buttonClass, cardClass, inputClass } from "@/components/ui";

const SCRIPTABLE = "https://apps.apple.com/app/scriptable/id1405459188";

type Status = { createdAt: string; lastUsedAt: string | null } | null;

/** Réglages → Widget iPhone : crée la clé, montre le script à coller dans Scriptable, ou la désactive. */
export function WidgetSection({ status }: { status: Status }) {
  const [script, setScript] = useState<string | null>(null);
  const [result, setResult] = useState<ActionResult | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  const create = () =>
    start(async () => {
      const r = await createWidgetToken();
      if (!r.ok) return setResult(r);
      setResult(null);
      setCopied(false);
      setScript(widgetScript(window.location.origin, r.token));
    });

  const revoke = () =>
    start(async () => {
      setResult(await revokeWidgetToken());
      setScript(null);
    });

  const copy = async () => {
    if (!script) return;
    await navigator.clipboard.writeText(script);
    setCopied(true);
  };

  return (
    <section className={cardClass}>
      <h2 className="mb-1 font-semibold">Widget iPhone</h2>
      <p className="mb-3 text-sm text-zinc-500">
        Sur ton écran d&apos;accueil : le cours en cours et le suivant (heure et local), puis tes tâches de demain. Il passe par
        l&apos;app gratuite Scriptable.
      </p>

      {status && !script && (
        <p className="mb-3 text-sm">
          Activé le {formatFr(status.createdAt, "d MMMM yyyy")}
          {status.lastUsedAt ? ` · dernière mise à jour le ${formatFr(status.lastUsedAt, "d MMMM à HH:mm")}` : " · pas encore utilisé"}
        </p>
      )}

      {script ? (
        <ol className="mb-3 flex list-decimal flex-col gap-2 pl-5 text-sm">
          <li>
            Installe{" "}
            <a href={SCRIPTABLE} target="_blank" rel="noreferrer" className="text-blue-600 underline dark:text-blue-400">
              Scriptable
            </a>{" "}
            depuis l&apos;App Store.
          </li>
          <li>
            <button type="button" onClick={copy} className={buttonClass.primary}>
              {copied ? "Script copié ✓" : "Copier le script"}
            </button>
            <textarea readOnly value={script} rows={4} className={`${inputClass} mt-2 font-mono text-xs`} aria-label="Script du widget" />
          </li>
          <li>Dans Scriptable, touche ＋, colle le script, puis renomme-le « Horaire HELMO » (en haut).</li>
          <li>
            Sur l&apos;écran d&apos;accueil : appui long → ＋ → Scriptable → choisis une taille → Ajouter. Appui long sur le widget →
            Modifier le widget → Script : « Horaire HELMO ».
          </li>
          <li>
            Écran verrouillé : ajoute deux petits widgets Scriptable avec le même script. Dans le second, écris 2 dans
            « Parameter » : il affiche le cours d&apos;après.
          </li>
          <li>Grand widget de l&apos;écran d&apos;accueil : écris 3 dans « Parameter » pour voir la semaine en colonnes (évaluations en couleur).</li>
          <li className="text-zinc-500">Ce script contient ta clé personnelle : ne le partage pas. Ce lien ne sera plus affiché.</li>
        </ol>
      ) : null}

      <ActionMessage result={result} />
      <div className="flex flex-wrap gap-2">
        <button type="button" onClick={create} disabled={pending} className={script ? buttonClass.secondary : buttonClass.primary}>
          {status || script ? "Créer une nouvelle clé" : "Créer mon widget"}
        </button>
        {(status || script) && (
          <button type="button" onClick={revoke} disabled={pending} className={buttonClass.danger}>
            Désactiver le widget
          </button>
        )}
      </div>
      {status && !script && <p className="mt-2 text-xs text-zinc-500">Une nouvelle clé désactive l&apos;ancien script.</p>}
    </section>
  );
}
