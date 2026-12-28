import { describe, expect, it } from "vitest";
import { cleanup, fireEvent, render, screen } from "../../test/native";
import SpecRenderer from "../../svelte/SpecRenderer.svelte";
import { validateCanvasSpec } from "./canvas-contract";

const input = { type: "applicationInput", props: { label: "Topic", value: { $bindState: "/draft" } } };
const button = { type: "applicationButton", props: { label: "Apply topic" }, on: {
  press: { action: "setState", params: { statePath: "/topic", value: { $state: "/draft" } } },
} };
const page = {
  root: "content",
  state: { draft: "", topic: "Summary" },
  elements: {
    content: { type: "container", props: {}, children: ["input", "button", "result"] },
    input, button,
    result: { type: "Text", props: { text: { $state: "/topic" } } },
  },
};

describe("sealed chat canvas", () => {
  it("edits local state and applies the current value only on explicit press", async () => {
    render(SpecRenderer, { spec: validateCanvasSpec(page) });
    try {
      await fireEvent.input(screen.getByRole("textbox", { name: "Topic" }), { target: { value: "Inventory" } });
      expect(screen.getByText("Summary")).toBeInTheDocument();
      await fireEvent.click(screen.getByRole("button", { name: "Apply topic" }));
      expect(screen.getByText("Inventory")).toBeInTheDocument();
    } finally {
      cleanup();
    }
  });

  it("keeps feed reads distinct from local writes and rejects undeclared component types", () => {
    for (const invalid of [
      { ...page, state: { ...page.state, plugins: { fake: {} } } },
      { ...page, state: { ...page.state, pluginFeeds: {} } },
      { ...page, elements: { ...page.elements, input: { ...input, props: { label: "Topic", value: { $state: "/draft" } } } } },
      { ...page, elements: { ...page.elements, result: { type: "catalogComponent", props: {} } } },
      { ...page, elements: { ...page.elements, result: { type: "text", props: { text: "legacy" } } } },
    ]) expect(() => validateCanvasSpec(invalid)).toThrow();
    for (const statePath of ["/plugins/chat", "/pluginFeeds", "/__proto__/x", "/a~7", { $state: "/draft" }]) {
      const save = { ...button, on: { press: { action: "setState", params: { statePath, value: true } } } };
      expect(() => validateCanvasSpec({ ...page, elements: { ...page.elements, button: save } })).toThrow();
    }
  });

  it("rejects auto-dispatch, model-supplied grants and privileged targets", () => {
    const params = { plugin: "example", method: "show", arguments: { topic: { $state: "/topic" } } };
    function action(target: object, event = "press") {
      const invoke = { ...button, on: { [event]: { action: "invokePlugin", params: target } } };
      return { ...page, elements: { ...page.elements, button: invoke } };
    }
    expect(() => validateCanvasSpec(action(params, "mount"))).toThrow();
    for (const invalid of [
      { ...params, capability: "invented" }, { ...params, plugin: { $state: "/draft" } },
      { ...params, resultStatePath: "/plugins/example" },
      { ...params, plugin: "elevation", method: "change_grant" },
      { ...params, plugin: "json_render", method: "promote_candidate" },
    ]) expect(() => validateCanvasSpec(action(invalid))).toThrow();
  });

  it("checks every repeated row against the sealed props and refuses empty-list escapes", () => {
    const repeat = (items: unknown[], type = "Text") => ({
      root: "list", state: { items }, elements: {
        list: { type: "container", props: {}, repeat: { statePath: "/items", key: "id" }, children: ["row"] },
        row: { type, props: { text: { $item: "name" } } },
      },
    });
    const item = { id: 1, name: "one" };
    for (const invalid of [repeat([item, item]), repeat([item, { id: 2, name: 7 }]), repeat([], "Unknown"), repeat([{}])])
      expect(() => validateCanvasSpec(invalid)).toThrow();
  });
});
