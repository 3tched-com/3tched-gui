import { dashboardReferences } from "./dashboard-examples";
import { catalogForProfile } from "./application-contract";
import { catalogPresentationMessage } from "./reference-chat";

export function referenceBundle(profile: Parameters<typeof catalogForProfile>[0]) {
  return {
    catalogPrompt: catalogPresentationMessage("Design for the user's intent, not the example layout."),
    catalogSchema: catalogForProfile(profile).jsonSchema(),
    examples: dashboardReferences,
  };
}
