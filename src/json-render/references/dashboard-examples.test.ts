import { render, cleanup } from "../../test/native";
import SpecRenderer from "../../svelte/SpecRenderer.svelte";
import { afterEach } from "vitest";
afterEach(cleanup);
import { describe, expect, it } from "vitest";
import { dashboardReferences } from "./dashboard-examples";
import { validateCanvasSpec } from "./canvas-contract";

const sample = { root: "notice", elements: { notice: { type: "Heading", props: { text: "Example", level: "h2" } } } };

describe("dashboard references", () => {
  it("covers all menu entries, renders every example, and records source placeholders", () => {
    expect(dashboardReferences).toHaveLength(46);
    expect(dashboardReferences.filter(item => item.placeholder)).toHaveLength(4);
    for (const item of dashboardReferences) {
      expect(validateCanvasSpec(item.spec), item.id).toEqual(item.spec);
      const markup = render(SpecRenderer, { spec: item.spec }).container.innerHTML;
      expect(markup, item.id).toContain("Static reference");
      expect(markup, item.id).not.toContain("Unknown component");
    }
  });
  it("rejects undeclared actions, runtime controls and unsafe props", () => {
    for (const invalid of [
      { ...sample, state: { plugins: {} } },
      { root: "notice", elements: { notice: { ...sample.elements.notice, on: { press: { action: "invoke" } } } } },
      { root: "notice", elements: { notice: { type: "antigravityChatContainer", props: {} } } },
      { root: "notice", elements: { notice: { ...sample.elements.notice, props: { ...sample.elements.notice.props, html: "<script>" } } } },
      { root: "notice", elements: { notice: { ...sample.elements.notice, props: { ...sample.elements.notice.props, label: { $state: "/secret" } } } } },
    ]) expect(() => validateCanvasSpec(invalid)).toThrow();
  });
  it("rejects cyclic, missing, shared and unreachable children", () => {
    for (const children of [["notice"], ["missing"]]) expect(() => validateCanvasSpec({ root: "notice", elements: { notice: { ...sample.elements.notice, children } } })).toThrow();
    expect(() => validateCanvasSpec({ root: "notice", elements: { ...sample.elements, extra: sample.elements.notice } })).toThrow();
    expect(() => validateCanvasSpec({ root: "root", elements: { root: { type: "container", props: {}, children: ["notice", "notice"] }, ...sample.elements } })).toThrow();
  });
});
