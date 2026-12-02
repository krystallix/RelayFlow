import { describe, it, expect } from "vitest";
import { CadSvgGenerator, CadExportOptions } from "../src/engine/export/CadSvgGenerator";
import { CircuitNode, CircuitWire } from "../src/engine/types";

const baseOptions: CadExportOptions = {
  paperSize: "A4",
  orientation: "landscape",
  theme: "color",
  projectTitle: "Tall Full-Width Ladder Panel",
  author: "Tester",
  organization: "RelayFlow",
  revision: "REV 1.0",
  date: "2026-12-01",
};

function makeNode(
  id: string,
  componentId: string,
  tag: string,
  x: number,
  y: number,
  rotation: 0 | 1 | 2 | 3 = 0
): CircuitNode {
  return {
    id,
    componentId,
    name: componentId,
    category: "loads",
    tag,
    comment: null,
    position: { x, y },
    rotation,
    frameIndex: 0,
  };
}

describe("CadSvgGenerator.generateMultiPage (Full-Width Vertical Continuation)", () => {
  it("keeps a compact circuit on a single page with no off-sheet connectors", () => {
    const nodes: CircuitNode[] = [
      makeNode("n1", "lamp", "-H1", 200, 120),
      makeNode("n2", "lamp", "-H2", 200, 360),
    ];
    const wires: CircuitWire[] = [
      {
        id: "w1",
        fromNodeId: "n1",
        fromPortId: 1,
        toNodeId: "n2",
        toPortId: 0,
        margins: { start: 0, center: 0, end: 0 },
        label: "L1",
      },
    ];

    const res = CadSvgGenerator.generateMultiPage(nodes, wires, baseOptions);
    expect(res.pages).toHaveLength(1);
    expect(res.slices).toHaveLength(1);
    expect(res.slices[0].offSheetRefs).toHaveLength(0);
    expect(res.pages[0]).toContain("1/1");
  });

  it("fits full-width horizontally, splits vertically downward without cutting components, and adds top/bottom off-sheet symbols with wire source labels", () => {
    // Tall circuit spanning y = 120 .. 2100 (fits full width horizontally, exceeds 1 page vertically)
    const nodes: CircuitNode[] = [
      makeNode("n1", "lamp", "-S1", 300, 120),
      makeNode("n2", "lamp", "-K1", 300, 540),
      makeNode("n3", "lamp", "-K2", 300, 960),
      makeNode("n4", "lamp", "-K3", 300, 1380),
      makeNode("n5", "lamp", "-H1", 300, 1800),
    ];

    const wires: CircuitWire[] = [
      // Downward wire crossing from page 1 -> page 2
      {
        id: "w-down",
        fromNodeId: "n1",
        fromPortId: 1,
        toNodeId: "n3",
        toPortId: 0,
        margins: { start: 0, center: 0, end: 0 },
        label: "L1",
      },
      // Upward return wire crossing from lower page -> upper page
      {
        id: "w-up",
        fromNodeId: "n5",
        fromPortId: 0,
        toNodeId: "n1",
        toPortId: 1,
        margins: { start: 0, center: 180, end: 0 },
        label: "N",
      },
    ];

    const res = CadSvgGenerator.generateMultiPage(nodes, wires, baseOptions);

    // Must split vertically into multiple pages
    expect(res.pages.length).toBeGreaterThanOrEqual(2);

    // Every node must belong to EXACTLY one page and must NOT straddle any horizontal page boundary
    const assignedNodeIds = new Set<string | number>();
    for (const slice of res.slices) {
      for (const id of slice.nodeIds) {
        expect(assignedNodeIds.has(id)).toBe(false);
        assignedNodeIds.add(id);

        const node = nodes.find((n) => n.id === id)!;
        const top = node.position.y - 60;
        const bottom = node.position.y + 60;
        if (slice.pageIndex > 0) {
          expect(top).toBeGreaterThanOrEqual(slice.startY);
        }
        if (slice.pageIndex < res.slices.length - 1) {
          expect(bottom).toBeLessThanOrEqual(slice.endY);
        }
      }
    }
    expect(assignedNodeIds.size).toBe(nodes.length);

    // Page 1 must have bottom-side arrowSource / arrowDestination connectors with wire pin label only (no P.2 / component code)
    const p1BottomRefs = res.slices[0].offSheetRefs.filter((r) => r.side === "bottom");
    expect(p1BottomRefs.length).toBeGreaterThan(0);
    expect(p1BottomRefs.every((r) => r.targetPage === 2)).toBe(true);
    expect(res.pages[0]).toContain("cad-offsheet-connectors");
    expect(res.pages[0]).toContain('data-offsheet="source"');
    expect(res.pages[0]).not.toContain(">P.2<");
    expect(res.pages[0]).toContain(`1/${res.pages.length}`);

    // Page 2 must have top-side arrowDestination / arrowSource connectors
    const p2TopRefs = res.slices[1].offSheetRefs.filter((r) => r.side === "top");
    expect(p2TopRefs.length).toBeGreaterThan(0);
    expect(p2TopRefs.every((r) => r.targetPage === 1)).toBe(true);
    expect(res.pages[1]).toContain('data-offsheet="destination"');
    expect(res.pages[1]).not.toContain(">P.1<");
    expect(res.pages[1]).toContain(`2/${res.pages.length}`);

    // Wire label must be ONLY the wire pin label (e.g. "L1", "N"), without extra codes
    const allRefs = res.slices.flatMap((s) => s.offSheetRefs);
    expect(allRefs.some((r) => r.wireLabel === "L1" && r.sourceLabel === "L1")).toBe(true);
    expect(allRefs.some((r) => r.wireLabel === "N" && r.sourceLabel === "N")).toBe(true);
  });
});
