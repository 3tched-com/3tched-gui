import { defineCatalog } from "@json-render/core";
import { schema } from "@json-render/svelte/schema";
import { z } from "zod";
import profile from "../../../references/application-profile.json";

interface RenderProfile {
  components: { name: string; props_schema: Record<string, unknown>; slots: string[]; events: string[]; description: string }[];
  actions: { name: string; params_schema: Record<string, unknown>; description: string }[];
}

/** Generated from the sealed declarations, never from chat content. */
export function catalogForProfile({ components, actions }: RenderProfile) {
  return defineCatalog(schema, {
    components: Object.fromEntries(components.map(component => [component.name, {
      props: z.fromJSONSchema(component.props_schema),
      slots: component.slots,
      events: component.events,
      description: component.description,
    }])),
    actions: Object.fromEntries(actions.map(action => [action.name, {
      params: z.fromJSONSchema(action.params_schema),
      description: action.description,
    }])),
  });
}

export const applicationProfile = profile;
export const applicationCatalog = catalogForProfile(profile);
