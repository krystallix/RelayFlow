import { describe, it, expect } from "vitest";
import { filterMatchingNodes } from "@/components/canvas/CanvasSearchBar";
import { CircuitNode } from "@/engine/types";

function createMockNode(partial: Partial<CircuitNode>): CircuitNode {
  return {
    id: partial.id ?? String(Math.random()),
    componentId: "coil",
    name: "Coil",
    category: "coils",
    tag: null,
    comment: null,
    position: { x: 0, y: 0 },
    rotation: 0,
    frameIndex: 0,
    ...partial,
  };
}

describe("filterMatchingNodes", () => {
  const sampleNodes: CircuitNode[] = [
    createMockNode({
      id: "n1",
      componentId: "contactor3p",
      name: "Contactor 3P",
      tag: "-KM1",
      comment: "Main Pump Contactor",
    }),
    createMockNode({
      id: "n2",
      componentId: "buttonNO",
      name: "Push Button NO",
      tag: "-S1",
      comment: "Start Motor",
    }),
    createMockNode({
      id: "n3",
      componentId: "text",
      name: "Text",
      tag: null,
      comment: "Control Circuit Section",
    }),
  ];

  it("returns empty array for empty or whitespace query", () => {
    expect(filterMatchingNodes(sampleNodes, "")).toEqual([]);
    expect(filterMatchingNodes(sampleNodes, "   ")).toEqual([]);
  });

  it("matches nodes by tag (case-insensitive)", () => {
    const res = filterMatchingNodes(sampleNodes, "km1");
    expect(res.map((n) => n.id)).toEqual(["n1"]);
  });

  it("matches component nodes by their comment so the component can be selected", () => {
    const res = filterMatchingNodes(sampleNodes, "start motor");
    expect(res.map((n) => n.id)).toEqual(["n2"]);
  });

  it("matches standalone text/comment nodes by comment", () => {
    const res = filterMatchingNodes(sampleNodes, "control circuit");
    expect(res.map((n) => n.id)).toEqual(["n3"]);
  });

  it("matches nodes by name or componentId", () => {
    const res = filterMatchingNodes(sampleNodes, "contactor");
    expect(res.map((n) => n.id)).toEqual(["n1"]);
  });
});
