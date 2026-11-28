// Génère apps/web/src/protocol/messages.ts à partir de packages/protocol/schema.json
// (lui-même exporté depuis les modèles Pydantic : `make gen-protocol`).
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { compile } from "json-schema-to-typescript";

const here = dirname(fileURLToPath(import.meta.url));
const schema = JSON.parse(readFileSync(resolve(here, "schema.json"), "utf8"));
const out = resolve(here, "../../apps/web/src/protocol/messages.ts");

// Les titres Pydantic de chaque propriété produiraient un alias TS par champ : on les retire
// des sous-schémas (jamais des noms de propriétés, ex. TrackInfo.title).
function stripTitles(schema) {
  if (!schema || typeof schema !== "object") return;
  delete schema.title;
  for (const p of Object.values(schema.properties ?? {})) stripTitles(p);
  for (const k of ["anyOf", "oneOf", "allOf", "prefixItems"]) (schema[k] ?? []).forEach(stripTitles);
  for (const k of ["items", "additionalProperties"]) if (typeof schema[k] === "object") stripTitles(schema[k]);
}
const defs = schema.$defs;
for (const [name, d] of Object.entries(defs)) {
  stripTitles(d);
  d.title = name;
}
const root = {
  title: "ProtocolRoot",
  type: "object",
  additionalProperties: false,
  properties: Object.fromEntries(Object.keys(defs).map((k) => [k, { $ref: `#/$defs/${k}` }])),
  $defs: defs,
};

let ts = await compile(root, "ProtocolRoot", {
  bannerComment: "",
  declareExternallyReferenced: true,
  additionalProperties: false,
  unreachableDefinitions: true,
  strictIndexSignatures: false,
  format: true,
  style: { singleQuote: false, semi: true, printWidth: 100 },
});
// L'interface racine n'a aucune utilité côté client.
ts = ts.replace(/export interface ProtocolRoot \{[\s\S]*?\n\}\n/, "");

const map = (entries) =>
  Object.entries(entries)
    .map(([k, v]) => `  "${k}": ${v};`)
    .join("\n");

const header = `/* eslint-disable */
// ⚠️ Fichier généré par packages/protocol/gen.mjs — ne pas modifier à la main.
// Source de vérité : apps/api/deezy_api/protocol.py
`;

const footer = `
export const PROTOCOL_VERSION = ${schema.version} as const;

export interface ClientMessages {
${map(schema.client)}
}

export interface ServerMessages {
${map(schema.server)}
}

export type ClientType = keyof ClientMessages;
export type ServerType = keyof ServerMessages;

export const CLIENT_TYPES = ${JSON.stringify(Object.keys(schema.client))} as const;
export const SERVER_TYPES = ${JSON.stringify(Object.keys(schema.server))} as const;

export const REQUIRED_KEYS: Record<string, readonly string[]> = ${JSON.stringify(schema.required, null, 2)};

export interface Envelope<T extends string = string, D = unknown> {
  v: typeof PROTOCOL_VERSION;
  type: T;
  ts: number;
  data: D;
}

export type ServerEnvelope = {
  [K in ServerType]: Envelope<K, ServerMessages[K]>;
}[ServerType];
`;

mkdirSync(dirname(out), { recursive: true });
writeFileSync(out, header + ts + footer);
console.log(`types écrits dans ${out}`);
