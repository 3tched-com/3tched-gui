import { render, cleanup } from "../../test/native";
import SpecRenderer from "../../svelte/SpecRenderer.svelte";
import { afterEach } from "vitest";
afterEach(cleanup);
import { describe, expect, it } from "vitest";
import { validateCanvasSpec } from "./canvas-contract";
import { storyReferences } from "./story-examples";

describe("story walkthrough", () => {
  it("renders every chapter from catalog components only", () => {
    expect(storyReferences.map(item => item.id)).toEqual(["stack", "identity", "lungs", "accountability", "compliance"]);
    for (const item of storyReferences) {
      expect(validateCanvasSpec(item.spec), item.id).toEqual(item.spec);
      const markup = render(SpecRenderer, { spec: item.spec }).container.innerHTML;
      expect(markup, item.id).toContain("Static reference");
      expect(markup, item.id).not.toContain("Unknown component");
    }
  });

  it("keeps live identifiers and internal addresses out of the walkthrough", () => {
    const serialized = JSON.stringify(storyReferences.map(item => item.spec));
    expect(serialized).not.toMatch(/\b10\.\d+\.\d+\.\d+\b/);
    expect(serialized).not.toMatch(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/);
  });
});
