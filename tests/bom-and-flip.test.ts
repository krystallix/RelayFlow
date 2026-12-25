import { describe, it, expect } from "vitest";
import { SimulationEngine } from "../src/engine/SimulationEngine";
import {
  getDetailedBomGroups,
  getCircuitComponentSummary,
  getWireCountsByLabel,
} from "../src/utils/circuitSummary";
import { CircuitNode, CircuitWire } from "../src/engine/types";

function makeNode(partial: Partial<CircuitNode> & { id: string; componentId: string; category: string; name: string }): CircuitNode {
  return {
    tag: null,
    comment: null,
    position: { x: 0, y: 0 },
    rotation: 0,
    frameIndex: 0,
    ...partial,
  };
}

describe("SimulationEngine.getTransformedPort with flipX and flipY", () => {
  it("flips horizontal (flipX) correctly at rotation 0", () => {
    const res = SimulationEngine.getTransformedPort({ x: 100, y: 200 }, 30, -20, 1, 0, true, false);
    expect(res).toEqual({ x: 70, y: 180, direction: 3 });
  });

  it("flips vertical (flipY) correctly at rotation 0", () => {
    const res = SimulationEngine.getTransformedPort({ x: 100, y: 200 }, 30, -20, 0, 0, false, true);
    expect(res).toEqual({ x: 130, y: 220, direction: 2 });
  });

  it("applies rotation first then screen-space flipX", () => {
    // dx=0, dy=-60, dir=0 (Top) -> rotate 90deg CW => (60, 0), dir=1 (Right) -> flipX => (-60, 0), dir=3 (Left)
    const res = SimulationEngine.getTransformedPort({ x: 100, y: 200 }, 0, -60, 0, 1, true, false);
    expect(res).toEqual({ x: 40, y: 200, direction: 3 });
  });

  it("applies rotation first then screen-space flipY", () => {
    // dx=60, dy=0, dir=1 (Right) -> rotate 90deg CW => (0, 60), dir=2 (Bottom) -> flipY => (0, -60), dir=0 (Top)
    const res = SimulationEngine.getTransformedPort({ x: 100, y: 200 }, 60, 0, 1, 1, false, true);
    expect(res).toEqual({ x: 100, y: 140, direction: 0 });
  });
});

describe("BOM Calculation & Detailed Relay / Contactor Breakdown", () => {
  it("counts power contactor + coil + aux contacts with same tag as 1 Contactor (not Relay)", () => {
    const nodes: CircuitNode[] = [
      makeNode({ id: "1", componentId: "coil", category: "coils", name: "Coil", tag: "KM1" }),
      makeNode({ id: "2", componentId: "contactor3p", category: "contactors", name: "Contactor 3P", tag: "KM1" }),
      makeNode({ id: "3", componentId: "contactNO", category: "auxiliaries", name: "Contact NO", tag: "KM1" }),
      makeNode({ id: "4", componentId: "contactNC", category: "auxiliaries", name: "Contact NC", tag: "KM1" }),
    ];

    const groups = getDetailedBomGroups(nodes);
    expect(groups).toHaveLength(1);
    expect(groups[0].type).toBe("Contactor");
    expect(groups[0].total).toBe(1);
    expect(groups[0].variants[0].label).toBe("Contactor 3P + 2 Aux");
    expect(groups[0].variants[0].subVariants?.[0].label).toBe("1 NO 1 NC");
    expect(groups[0].variants[0].subVariants?.[0].description).toBe("3P Main · 1 NO 1 NC");
    expect(groups[0].variants[0].subVariants?.[0].warning).toBeUndefined();
  });

  it("does NOT misclassify auxiliary delay contacts 'for Contactors' as Power Contactors", () => {
    const nodes: CircuitNode[] = [
      makeNode({ id: "1", componentId: "coilDelayOn", category: "coils", name: "On-Delay Relay Coil", tag: "KT1" }),
      makeNode({
        id: "2",
        componentId: "contactNODelayOn",
        category: "auxiliaries",
        name: "On-Delay Contact NO for Contactors",
        tag: "KT1",
      }),
    ];

    const summary = getCircuitComponentSummary(nodes);
    expect(summary).toEqual([["Relay Timer", 1]]);
  });

  it("groups relay coil + 2 aux contacts (1 NO, 1 NC) under 3-level hierarchy: Relay -> Relay 2 Contact -> 1 NO 1 NC", () => {
    const nodes: CircuitNode[] = [
      makeNode({ id: "1", componentId: "coil", category: "coils", name: "Coil", tag: "K1" }),
      makeNode({ id: "2", componentId: "contactNO", category: "auxiliaries", name: "Contact NO", tag: "K1" }),
      makeNode({ id: "3", componentId: "contactNC", category: "auxiliaries", name: "Contact NC", tag: "K1" }),
      // Second identical relay K2
      makeNode({ id: "4", componentId: "coil", category: "coils", name: "Coil", tag: "K2" }),
      makeNode({ id: "5", componentId: "contactNONC", category: "auxiliaries", name: "Contact NCNO", tag: "K2" }),
    ];

    const groups = getDetailedBomGroups(nodes);
    expect(groups).toHaveLength(1);
    expect(groups[0].type).toBe("Relay");
    expect(groups[0].total).toBe(2);
    expect(groups[0].variants).toHaveLength(1);
    expect(groups[0].variants[0].label).toBe("Relay 2 Contact");
    expect(groups[0].variants[0].quantity).toBe(2);
    expect(groups[0].variants[0].subVariants).toHaveLength(1);
    expect(groups[0].variants[0].subVariants?.[0].label).toBe("1 NO 1 NC");
    expect(groups[0].variants[0].subVariants?.[0].quantity).toBe(2);
    expect(groups[0].variants[0].subVariants?.[0].tags).toEqual(["K1", "K2"]);
  });

  it("flags power contactor without coil with Missing Coil warning and does not inflate Relay count for untagged aux", () => {
    const nodes: CircuitNode[] = [
      makeNode({ id: "1", componentId: "contactor3p", category: "contactors", name: "Contactor 3P", tag: "KM2" }),
      makeNode({ id: "2", componentId: "contactNO", category: "auxiliaries", name: "Contact NO", tag: null }),
    ];

    const groups = getDetailedBomGroups(nodes);
    const contactorGroup = groups.find((g) => g.type === "Contactor");
    const relayGroup = groups.find((g) => g.type === "Relay");
    const untaggedGroup = groups.find((g) => g.type === "Auxiliary Contact (Untagged)");

    expect(contactorGroup?.total).toBe(1);
    expect(contactorGroup?.variants[0].warning).toBe("Missing Coil");
    expect(relayGroup).toBeUndefined();
    expect(untaggedGroup?.total).toBe(1);
  });

  it("treats single-pole contactor1p/contactorNC1p as auxiliary contacts rather than Contactor 1P", () => {
    const nodes: CircuitNode[] = [
      makeNode({ id: "1", componentId: "coil", category: "coils", name: "Coil", tag: "KM1" }),
      makeNode({ id: "2", componentId: "contactor1p", category: "contactors", name: "Contactor 1P", tag: "KM1" }),
      makeNode({ id: "3", componentId: "contactorNC1p", category: "contactors", name: "Contactor NC 1P", tag: "KM1" }),
    ];

    const groups = getDetailedBomGroups(nodes);
    expect(groups).toHaveLength(1);
    expect(groups[0].type).toBe("Relay");
    expect(groups[0].total).toBe(1);
    expect(groups[0].variants[0].label).toBe("Relay 2 Contact");
    expect(groups[0].variants[0].subVariants?.[0].label).toBe("1 NO 1 NC");
  });

  it("separates Relay from Relay Timer and aggregates 3-level sub-categories accurately", () => {
    const nodes: CircuitNode[] = [
      // Regular Relays (5 total):
      // 2x Relay 2 Contact (1 NO 1 NC): K1, K2
      makeNode({ id: "k1-c", componentId: "coil", category: "coils", name: "Coil", tag: "K1" }),
      makeNode({ id: "k1-no", componentId: "contactNO", category: "auxiliaries", name: "Contact NO", tag: "K1" }),
      makeNode({ id: "k1-nc", componentId: "contactNC", category: "auxiliaries", name: "Contact NC", tag: "K1" }),
      makeNode({ id: "k2-c", componentId: "coil", category: "coils", name: "Coil", tag: "K2" }),
      makeNode({ id: "k2-nonc", componentId: "contactNONC", category: "auxiliaries", name: "Contact NCNO", tag: "K2" }),
      // 1x Relay 2 Contact (2 NO): K3
      makeNode({ id: "k3-c", componentId: "coil", category: "coils", name: "Coil", tag: "K3" }),
      makeNode({ id: "k3-no1", componentId: "contactNO", category: "auxiliaries", name: "Contact NO", tag: "K3" }),
      makeNode({ id: "k3-no2", componentId: "contactNO", category: "auxiliaries", name: "Contact NO", tag: "K3" }),
      // 1x Relay 1 Contact (1 NO): K4
      makeNode({ id: "k4-c", componentId: "coil", category: "coils", name: "Coil", tag: "K4" }),
      makeNode({ id: "k4-no", componentId: "contactNO", category: "auxiliaries", name: "Contact NO", tag: "K4" }),
      // 1x Relay 1 Contact (1 NC): K5
      makeNode({ id: "k5-c", componentId: "coil", category: "coils", name: "Coil", tag: "K5" }),
      makeNode({ id: "k5-nc", componentId: "contactNC", category: "auxiliaries", name: "Contact NC", tag: "K5" }),

      // Relay Timers (3 total):
      // 1x On-Delay Timer 2 Contact (1 NO 1 NC): KT1
      makeNode({ id: "kt1-c", componentId: "coilDelayOn", category: "coils", name: "On-Delay Relay Coil", tag: "KT1" }),
      makeNode({ id: "kt1-no", componentId: "contactNODelayOn", category: "auxiliaries", name: "On-Delay Contact NO", tag: "KT1" }),
      makeNode({ id: "kt1-nc", componentId: "contactNCDelayOn", category: "auxiliaries", name: "On-Delay Contact NC", tag: "KT1" }),
      // 1x On-Delay Timer 2 Contact (2 NO): KT2
      makeNode({ id: "kt2-c", componentId: "coilDelayOn", category: "coils", name: "On-Delay Relay Coil", tag: "KT2" }),
      makeNode({ id: "kt2-no1", componentId: "contactNODelayOn", category: "auxiliaries", name: "On-Delay Contact NO", tag: "KT2" }),
      makeNode({ id: "kt2-no2", componentId: "contactNODelayOn", category: "auxiliaries", name: "On-Delay Contact NO", tag: "KT2" }),
      // 1x Off-Delay Timer contact without coil (excluded from Relay Timer -> moved to Missing Coil category): KT3
      makeNode({ id: "kt3-no", componentId: "contactNODelayOff", category: "auxiliaries", name: "Off-Delay Contact NO", tag: "KT3" }),
      // 1x On-Delay Timer paired with a regular coil (allowed -> counted as Relay Timer without Missing Coil warning): KT4
      makeNode({ id: "kt4-c", componentId: "coil", category: "coils", name: "Coil", tag: "KT4" }),
      makeNode({ id: "kt4-no", componentId: "contactNODelayOn", category: "auxiliaries", name: "On-Delay Contact NO", tag: "KT4" }),
      // 1x Relay contact without coil (excluded from Relay -> moved to Missing Coil category): K99
      makeNode({ id: "k99-no", componentId: "contactNO", category: "auxiliaries", name: "Contact NO", tag: "K99" }),
    ];

    const groups = getDetailedBomGroups(nodes);
    const relayGroup = groups.find((g) => g.type === "Relay")!;
    const timerGroup = groups.find((g) => g.type === "Relay Timer")!;
    const missingCoilGroup = groups.find((g) => g.type === "Missing Coil")!;

    expect(relayGroup).toBeDefined();
    expect(timerGroup).toBeDefined();
    expect(missingCoilGroup).toBeDefined();
    expect(relayGroup.total).toBe(5);
    expect(timerGroup.total).toBe(3); // KT1, KT2, and KT4 (regular coil + timed contact)
    expect(missingCoilGroup.total).toBe(2); // KT3 and K99

    // Relay Level 2 -> Level 3
    const relay2 = relayGroup.variants.find((v) => v.label === "Relay 2 Contact")!;
    expect(relay2.quantity).toBe(3);
    expect(relay2.subVariants?.map((s) => [s.label, s.quantity])).toEqual([
      ["1 NO 1 NC", 2],
      ["2 NO", 1],
    ]);

    const relay1 = relayGroup.variants.find((v) => v.label === "Relay 1 Contact")!;
    expect(relay1.quantity).toBe(2);
    expect(relay1.subVariants?.map((s) => [s.label, s.quantity])).toEqual([
      ["1 NC", 1],
      ["1 NO", 1],
    ]);

    // Relay Timer Level 2 -> Level 3
    const onDelay2 = timerGroup.variants.find((v) => v.label === "On-Delay Timer 2 Contact")!;
    expect(onDelay2.quantity).toBe(2);
    expect(onDelay2.subVariants?.map((s) => [s.label, s.quantity])).toEqual([
      ["1 NO 1 NC", 1],
      ["2 NO", 1],
    ]);

    const onDelay1 = timerGroup.variants.find((v) => v.label === "On-Delay Timer 1 Contact")!;
    expect(onDelay1.quantity).toBe(1);
    expect(onDelay1.subVariants?.[0].label).toBe("1 NO");
    expect(onDelay1.subVariants?.[0].tags).toEqual(["KT4"]);
    expect(onDelay1.subVariants?.[0].warning).toBeUndefined();

    // Missing Coil category holds both KT3 (timer contact without coil) and K99 (relay contact without coil)
    const missingTimer = missingCoilGroup.variants.find((v) => v.label === "Off-Delay Timer 1 Contact")!;
    expect(missingTimer.quantity).toBe(1);
    expect(missingTimer.subVariants?.[0].tags).toEqual(["KT3"]);
    expect(missingTimer.subVariants?.[0].warning).toBe("Missing Coil");

    const missingRelay = missingCoilGroup.variants.find((v) => v.label === "Relay 1 Contact")!;
    expect(missingRelay.quantity).toBe(1);
    expect(missingRelay.subVariants?.[0].tags).toEqual(["K99"]);
    expect(missingRelay.subVariants?.[0].warning).toBe("Missing Coil");
  });

  it("moves standalone Coil Only (Relay & Timer coils without contacts) into Coil Only category", () => {
    const nodes: CircuitNode[] = [
      makeNode({ id: "c1", componentId: "coil", category: "coils", name: "Coil", tag: "K1" }),
      makeNode({ id: "c2", componentId: "coilDelayOn", category: "coils", name: "On-Delay Relay Coil", tag: "KT1" }),
      makeNode({ id: "c3", componentId: "coil", category: "coils", name: "Coil", tag: null }),
    ];

    const groups = getDetailedBomGroups(nodes);
    const coilOnlyGroup = groups.find((g) => g.type === "Coil Only");
    const relayGroup = groups.find((g) => g.type === "Relay");
    const timerGroup = groups.find((g) => g.type === "Relay Timer");

    expect(relayGroup).toBeUndefined();
    expect(timerGroup).toBeUndefined();
    expect(coilOnlyGroup).toBeDefined();
    expect(coilOnlyGroup!.total).toBe(3);
  });

  it("counts total wires per wire number/label sorted numerically then alphabetically", () => {
    const nodes: CircuitNode[] = [
      makeNode({ id: "n1", componentId: "lamp", category: "loads", name: "Lamp", position: { x: 0, y: 0 } }),
      makeNode({ id: "n2", componentId: "lamp", category: "loads", name: "Lamp", position: { x: 100, y: 0 } }),
      makeNode({ id: "n3", componentId: "lamp", category: "loads", name: "Lamp", position: { x: 200, y: 0 } }),
      makeNode({ id: "n4", componentId: "lamp", category: "loads", name: "Lamp", position: { x: 0, y: 200 } }),
      makeNode({ id: "n5", componentId: "lamp", category: "loads", name: "Lamp", position: { x: 100, y: 200 } }),
    ];

    const wires: CircuitWire[] = [
      { id: "w1", fromNodeId: "n1", fromPortId: 0, toNodeId: "n2", toPortId: 0, label: "1", margins: { start: 0, center: 0, end: 0 } },
      { id: "w2", fromNodeId: "n2", fromPortId: 0, toNodeId: "n3", toPortId: 0, label: "1", margins: { start: 0, center: 0, end: 0 } },
      { id: "w3", fromNodeId: "n4", fromPortId: 0, toNodeId: "n5", toPortId: 0, label: "10", margins: { start: 0, center: 0, end: 0 } },
      { id: "w4", fromNodeId: "n1", fromPortId: 1, toNodeId: "n4", toPortId: 1, label: "2", margins: { start: 0, center: 0, end: 0 } },
      { id: "w5", fromNodeId: "n3", fromPortId: 1, toNodeId: "n5", toPortId: 1, label: "L1", margins: { start: 0, center: 0, end: 0 } },
    ];

    expect(getWireCountsByLabel(wires, nodes)).toEqual([
      { label: "1", count: 2 },
      { label: "2", count: 1 },
      { label: "10", count: 1 },
      { label: "L1", count: 1 },
    ]);
  });
});
