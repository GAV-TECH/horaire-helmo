import "server-only";
import { createHash, randomBytes } from "node:crypto";

/** Jeton du widget : 32 octets aléatoires en base64url (43 caractères). */
export const newWidgetToken = () => randomBytes(32).toString("base64url");

/** Seule l'empreinte est stockée en base : une fuite de la table ne donne aucun jeton utilisable. */
export const hashWidgetToken = (token: string) => createHash("sha256").update(token).digest("hex");

export const isWidgetToken = (value: string) => /^[A-Za-z0-9_-]{43}$/.test(value);
