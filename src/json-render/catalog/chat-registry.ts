import * as uiComponents from "../../svelte/catalog/ui-components";
import { defineCatalog } from "@json-render/core";
import { defineRegistry, type Components } from "@json-render/svelte";
import { schema } from "@json-render/svelte/schema";
import { comicComponents } from "../../container-chat/canvas/registry";
import { canvasCatalog } from "../references/canvas-contract";
import { chatCatalog } from "./chat-catalog";
import { appCatalog } from "./catalog";
import { uiElementSchemas } from "./ui-elements";
import antigravityChatContainer from "../../svelte/catalog/antigravityChatContainer.svelte";
import autoTile from "../../svelte/catalog/autoTile.svelte";
import autoTileItem from "../../svelte/catalog/autoTileItem.svelte";
import chatMessage from "../../svelte/catalog/chatMessage.svelte";
import chatModeSelector from "../../svelte/catalog/chatModeSelector.svelte";
import chatThread from "../../svelte/catalog/chatThread.svelte";
import generatedRegion from "../../svelte/catalog/generatedRegion.svelte";
import interfaceGeneration from "../../svelte/catalog/interfaceGeneration.svelte";
import menuBar from "../../svelte/catalog/menuBar.svelte";
import menuItem from "../../svelte/catalog/menuItem.svelte";
import menuSection from "../../svelte/catalog/menuSection.svelte";
import routeView from "../../svelte/catalog/routeView.svelte";
import tchedRouterPicker from "../../svelte/catalog/tchedRouterPicker.svelte";
import toolApproval from "../../svelte/catalog/toolApproval.svelte";
import workbenchNavigation from "../../svelte/catalog/workbenchNavigation.svelte";
import badge from "../../svelte/catalog/legacyBadge.svelte";
import card from "../../svelte/catalog/legacyCard.svelte";
import cardEl from "../../svelte/catalog/legacyCardEl.svelte";
import grid from "../../svelte/catalog/legacyGrid.svelte";
import heading from "../../svelte/catalog/legacyHeading.svelte";
import statCard from "../../svelte/catalog/legacyStatCard.svelte";
import text from "../../svelte/catalog/legacyText.svelte";

// Only the generated, sealed subset belongs to chat. The container registry
// also owns trusted shell controls that a model must not mount.
const canvasComponents = Object.fromEntries(canvasCatalog.componentNames.map(name => {
  const component = comicComponents[name as keyof typeof comicComponents];
  if (!component) throw new Error(`No Svelte implementation for sealed component ${name}.`);
  return [name, component];
}));
const components = {
  ...canvasComponents,
  antigravityChatContainer,
  autoTileItem,
  chatMessage,
  chatModeSelector,
  chatThread,
  generatedRegion,
  interfaceGeneration,
  menuBar,
  menuItem,
  menuSection,
  routeView,
  tchedRouterPicker,
  toolApproval,
  workbenchNavigation,
} satisfies Omit<Components<typeof chatCatalog>, "autoTile">;

/** Offline UI primitives kept for specs already saved. They are not JSON-declared chatbot canvas types. */
const retainedCatalog = defineCatalog(schema, {
  components: uiElementSchemas,
  actions: {},
});
const retained = {
  ...uiComponents,
} satisfies Components<typeof retainedCatalog>;

/** Legacy operation-dashboard-ui-07 element names kept for saved reference specs
 * (references/recovered/cms-aug21.spec.json). Presentation only; they are not
 * JSON-declared chatbot canvas types and are not added to the sealed profile. */
const legacyNames = ["badge", "card", "cardEl", "grid", "heading", "statCard", "text"] as const;
const legacyCatalog = defineCatalog(schema, {
  components: Object.fromEntries(legacyNames.map(name => [name, appCatalog.data.components[name]])),
  actions: {},
});
const legacy = {
  badge,
  card,
  cardEl,
  grid,
  heading,
  statCard,
  text,
} satisfies Components<typeof legacyCatalog>;


export const chatRegistry = {
  ...defineRegistry(chatCatalog, { components }).registry,
  autoTile,
  ...defineRegistry(retainedCatalog, { components: retained }).registry,
  ...defineRegistry(legacyCatalog, { components: legacy }).registry,
};
