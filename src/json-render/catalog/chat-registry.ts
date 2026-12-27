import * as uiComponents from "../../svelte/catalog/ui-components";
import { defineCatalog } from "@json-render/core";
import { defineRegistry, type Components } from "@json-render/svelte";
import { schema } from "@json-render/svelte/schema";
import { chatCatalog } from "./chat-catalog";
import { uiElementSchemas } from "./ui-elements";
import applicationButton from "../../svelte/catalog/applicationButton.svelte";
import applicationInput from "../../svelte/catalog/applicationInput.svelte";
import applicationOverlay from "../../svelte/catalog/applicationOverlay.svelte";
import applicationSelect from "../../svelte/catalog/applicationSelect.svelte";
import autoTile from "../../svelte/catalog/autoTile.svelte";
import antigravityChatContainer from "../../svelte/catalog/antigravityChatContainer.svelte";
import autoTileItem from "../../svelte/catalog/autoTileItem.svelte";
import badge from "../../svelte/catalog/badge.svelte";
import card from "../../svelte/catalog/card.svelte";
import cardEl from "../../svelte/catalog/cardEl.svelte";
import catalogIndex from "../../svelte/catalog/catalogIndex.svelte";
import chatMessage from "../../svelte/catalog/chatMessage.svelte";
import chatModeSelector from "../../svelte/catalog/chatModeSelector.svelte";
import chatThread from "../../svelte/catalog/chatThread.svelte";
import catalogComponent from "../../svelte/catalog/catalogComponent.svelte";
import container from "../../svelte/catalog/container.svelte";
import dashboardBarChart from "../../svelte/catalog/dashboardBarChart.svelte";
import dashboardCode from "../../svelte/catalog/dashboardCode.svelte";
import dashboardDisclosure from "../../svelte/catalog/dashboardDisclosure.svelte";
import dashboardEventLog from "../../svelte/catalog/dashboardEventLog.svelte";
import dashboardFormPreview from "../../svelte/catalog/dashboardFormPreview.svelte";
import dashboardKeyValues from "../../svelte/catalog/dashboardKeyValues.svelte";
import dashboardMetric from "../../svelte/catalog/dashboardMetric.svelte";
import dashboardPanel from "../../svelte/catalog/dashboardPanel.svelte";
import dashboardProgress from "../../svelte/catalog/dashboardProgress.svelte";
import dashboardStatus from "../../svelte/catalog/dashboardStatus.svelte";
import dashboardTable from "../../svelte/catalog/dashboardTable.svelte";
import dashboardTabs from "../../svelte/catalog/dashboardTabs.svelte";
import dashboardTopology from "../../svelte/catalog/dashboardTopology.svelte";
import dashboardTree from "../../svelte/catalog/dashboardTree.svelte";
import generatedRegion from "../../svelte/catalog/generatedRegion.svelte";
import grid from "../../svelte/catalog/grid.svelte";
import heading from "../../svelte/catalog/heading.svelte";
import interfaceGeneration from "../../svelte/catalog/interfaceGeneration.svelte";
import kv from "../../svelte/catalog/kv.svelte";
import menuBar from "../../svelte/catalog/menuBar.svelte";
import menuItem from "../../svelte/catalog/menuItem.svelte";
import menuSection from "../../svelte/catalog/menuSection.svelte";
import notebookHeader from "../../svelte/catalog/notebookHeader.svelte";
import notebookSourceList from "../../svelte/catalog/notebookSourceList.svelte";
import notesPanel from "../../svelte/catalog/notesPanel.svelte";
import pageHeader from "../../svelte/catalog/pageHeader.svelte";
import routeView from "../../svelte/catalog/routeView.svelte";
import row from "../../svelte/catalog/row.svelte";
import schemaRenderer from "../../svelte/catalog/schemaRenderer.svelte";
import splitPane from "../../svelte/catalog/splitPane.svelte";
import stat from "../../svelte/catalog/stat.svelte";
import statCard from "../../svelte/catalog/statCard.svelte";
import statusBanner from "../../svelte/catalog/statusBanner.svelte";
import streamObject from "../../svelte/catalog/streamObject.svelte";
import tchedRouterPicker from "../../svelte/catalog/tchedRouterPicker.svelte";
import text from "../../svelte/catalog/text.svelte";
import workbenchNavigation from "../../svelte/catalog/workbenchNavigation.svelte";
import toolApproval from "../../svelte/catalog/toolApproval.svelte";

const components = {
  antigravityChatContainer,
  applicationButton,
  applicationInput,
  applicationOverlay,
  applicationSelect,
  autoTileItem,
  badge,
  card,
  cardEl,
  catalogIndex,
  chatMessage,
  chatModeSelector,
  chatThread,
  catalogComponent,
  container,
  dashboardBarChart,
  dashboardCode,
  dashboardDisclosure,
  dashboardEventLog,
  dashboardFormPreview,
  dashboardKeyValues,
  dashboardMetric,
  dashboardPanel,
  dashboardProgress,
  dashboardStatus,
  dashboardTable,
  dashboardTabs,
  dashboardTopology,
  dashboardTree,
  generatedRegion,
  grid,
  heading,
  interfaceGeneration,
  kv,
  menuBar,
  menuItem,
  menuSection,
  notebookHeader,
  notebookSourceList,
  notesPanel,
  pageHeader,
  routeView,
  row,
  schemaRenderer,
  splitPane,
  stat,
  statCard,
  statusBanner,
  streamObject,
  tchedRouterPicker,
  text,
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

export const chatRegistry = {
  ...defineRegistry(chatCatalog, { components }).registry,
  autoTile,
  ...defineRegistry(retainedCatalog, { components: retained }).registry,
};
