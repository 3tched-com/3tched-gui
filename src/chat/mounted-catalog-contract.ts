import { z } from "zod";

const operation = z.strictObject({
  method: z.string().min(1), call_path: z.string().min(1), metadata_path: z.string().min(1),
  currently_granted: z.boolean(),
});
const plugin = z.strictObject({
  plugin_id: z.string().min(1), object_hash: z.string().min(1), schema_hash: z.string().min(1),
  schema: z.record(z.string(), z.unknown()), operations: z.array(operation), state: z.literal("not_requested"),
});
const catalog = z.strictObject({ views: z.array(z.strictObject({
  view_id: z.string().min(1), source_catalog_hash: z.string().min(1),
  source_catalog_generation: z.number().int().nonnegative(), plugins: z.array(plugin),
})).length(2) });
export type MountedCatalog = z.infer<typeof catalog>;

/** Compare JSON data, not serialization order (the mounted door reorders keys). */
export function sameJson(left: unknown, right: unknown): boolean {
  if (left === right) return true;
  if (left === null || right === null || typeof left !== "object" || typeof right !== "object") return false;
  if (Array.isArray(left) || Array.isArray(right))
    return Array.isArray(left) && Array.isArray(right) && left.length === right.length && left.every((value, index) => sameJson(value, right[index]));
  const a = left as Record<string, unknown>, b = right as Record<string, unknown>;
  return Object.keys(a).length === Object.keys(b).length && Object.keys(a).every(key => Object.hasOwn(b, key) && sameJson(a[key], b[key]));
}

/** Validate a fuse.get_catalog receipt independently of the caller's transport. */
export function parseMountedCatalog(result: unknown, pluginId?: string): MountedCatalog {
  const parsed = catalog.parse(result);
  const seen = new Set<string>();
  for (const view of parsed.views) for (const entry of view.plugins) {
    if (seen.has(entry.plugin_id) || (pluginId !== undefined && entry.plugin_id !== pluginId))
      throw new Error("Mounted catalog has ambiguous plugin ownership.");
    seen.add(entry.plugin_id);
  }
  return parsed;
}
