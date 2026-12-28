import { z } from "zod";
import type { DoorClient } from "../grpc/door";
import { applicationProfile } from "../json-render/references/application-contract";
import { resolveApplicationValue, validateApplicationSpec } from "../json-render/references/application-validation";
import { parseMountedCatalog, sameJson, type MountedCatalog } from "./mounted-catalog-contract";

const applicationPins = new WeakMap<object, string>();
export function applicationRendererPin(spec: object): string | undefined {
  return applicationPins.get(spec);
}

export async function readMountedCatalog(client: DoorClient, pluginId?: string): Promise<MountedCatalog> {
  const { result } = await client.call<unknown>("fuse", "get_catalog", { plugin: pluginId ?? null },
    "cap.storage.fuse.contract.read@v1");
  return parseMountedCatalog(result, pluginId);
}

/** A model can name a target, never supply the grant for a chat button. */
export function mountedAction(target: MountedCatalog["views"][number]["plugins"][number] | undefined, method: string, args: Record<string, unknown>) {
  if (!target?.operations.some(entry => entry.method === method && entry.currently_granted))
    throw new Error("This action is not currently granted.");
  const methods = z.record(z.string(), z.unknown()).parse(target.schema.methods);
  const declaration = z.object({
    required_capability: z.string().min(1),
    args: z.record(z.string(), z.unknown()),
  }).parse(methods[method]);
  z.fromJSONSchema(declaration.args).parse(args);
  return { capability: declaration.required_capability, hash: target.schema_hash };
}

/** Admit a generated or retained application against current caller-visible seals. */
export async function admitMountedApplication(client: DoorClient, value: unknown, rendererHash: string) {
  const current = await readMountedCatalog(client);
  const plugins = new Map(current.views.flatMap(view => view.plugins).map(entry => [entry.plugin_id, entry]));
  const renderer = plugins.get("json_render");
  const fields = z.record(z.string(), z.unknown()).parse(renderer?.schema.fields);
  const profile = z.object({ default: z.unknown() }).parse(fields.application_profile).default;
  if (!rendererHash || renderer?.schema_hash !== rendererHash || !sameJson(profile, applicationProfile))
    throw new Error("Application renderer is stale or differs from this UI bundle. Regenerate with the current renderer.");
  const spec = validateApplicationSpec(value);
  for (const [name, hash] of Object.entries(spec.target_contracts ?? {})) {
    if (plugins.get(name)?.schema_hash !== hash) throw new Error("Application target seal is stale. Regenerate the application.");
  }
  for (const element of Object.values(spec.elements)) for (const binding of Object.values(element.on ?? {})) {
    const action = z.object({ action: z.string(), params: z.unknown() }).parse(binding);
    if (action.action !== "invokePlugin") continue;
    const params = z.object({ plugin: z.string(), method: z.string(), capability: z.string(), arguments: z.record(z.string(), z.unknown()) })
      .parse(resolveApplicationValue(action.params, spec.state ?? {}));
    const actionPin = mountedAction(plugins.get(params.plugin), params.method, params.arguments);
    if (actionPin.capability !== params.capability) throw new Error("Application capability changed. Regenerate the application.");
  }
  applicationPins.set(spec, rendererHash);
  return spec;
}
