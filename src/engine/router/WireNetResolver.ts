import { CircuitNode, CircuitWire, Point } from "../types";

export interface WireNetInfo {
  netId: number;
  label: string;
}

export type PowerSourceKey = "L1" | "L2" | "L3" | "N" | "+DC" | "-DC" | "PE";

export interface DetectedPowerSource {
  key: PowerSourceKey;
  label: string;
  ports: string[];
}

export interface RenumberOptions {
  excludedNumbers?: number[];
  prioritizeMostUsed?: boolean;
  /** Static label numbers/strings pinned to power source rails (e.g. { L1: "1", N: "0" }) */
  staticSourceLabels?: Partial<Record<PowerSourceKey, string>>;
}

const POWER_SOURCE_ORDER: PowerSourceKey[] = ["L1", "L2", "L3", "N", "+DC", "-DC", "PE"];

const POWER_SOURCE_DISPLAY_LABELS: Record<PowerSourceKey, string> = {
  L1: "R (L1)",
  L2: "S (L2)",
  L3: "T (L3)",
  N: "N",
  "+DC": "+DC",
  "-DC": "-DC",
  PE: "PE",
};

/**
 * Disjoint-Set / Union-Find structure for grouping equipotential endpoints
 */
class UnionFind {
  private parent: Map<string, string> = new Map();

  find(i: string): string {
    if (!this.parent.has(i)) {
      this.parent.set(i, i);
      return i;
    }
    const root = this.parent.get(i)!;
    if (root === i) return i;
    const nextRoot = this.find(root);
    this.parent.set(i, nextRoot);
    return nextRoot;
  }

  union(i: string, j: string): void {
    const rootI = this.find(i);
    const rootJ = this.find(j);
    if (rootI !== rootJ) {
      this.parent.set(rootI, rootJ);
    }
  }
}

export class WireNetResolver {
  /**
   * Detects which power source rails (R/L1, S/L2, T/L3, N, +DC, -DC, PE) exist on the canvas
   * and maps their output terminal port keys (`nodeId:portId`).
   */
  static detectPowerSources(nodes: CircuitNode[]): DetectedPowerSource[] {
    const map = new Map<PowerSourceKey, string[]>();
    const addPort = (key: PowerSourceKey, portKey: string) => {
      if (!map.has(key)) map.set(key, []);
      map.get(key)!.push(portKey);
    };

    for (const node of nodes) {
      const cid = node.componentId;
      if (cid === "sourceL1L2L3" || cid === "sourceL1L2L3N") {
        addPort("L1", `${node.id}:0`);
        addPort("L2", `${node.id}:1`);
        addPort("L3", `${node.id}:2`);
        if (cid === "sourceL1L2L3N") {
          addPort("N", `${node.id}:3`);
        }
      } else if (cid === "sourceL1") {
        addPort("L1", `${node.id}:0`);
      } else if (cid === "sourceL2") {
        addPort("L2", `${node.id}:0`);
      } else if (cid === "sourceL3") {
        addPort("L3", `${node.id}:0`);
      } else if (cid === "sourceN") {
        addPort("N", `${node.id}:0`);
      } else if (cid === "sourcePlus") {
        addPort("+DC", `${node.id}:0`);
      } else if (cid === "sourceNegative") {
        addPort("-DC", `${node.id}:0`);
      } else if (cid === "sourceGnd" || cid === "sourcePE") {
        addPort("PE", `${node.id}:0`);
      } else if (cid === "powerSupply" || cid === "powerSupply2") {
        addPort("+DC", `${node.id}:1`);
        addPort("-DC", `${node.id}:3`);
      } else if (cid === "battery") {
        addPort("+DC", `${node.id}:0`);
        addPort("-DC", `${node.id}:1`);
      }
    }

    return POWER_SOURCE_ORDER.filter((key) => map.has(key)).map((key) => ({
      key,
      label: POWER_SOURCE_DISPLAY_LABELS[key],
      ports: map.get(key)!,
    }));
  }

  /**
   * Resolves the equipotential net for every wire in the circuit.
   *
   * Logic:
   * - Wires that connect directly or via wire-to-wire taps belong to the SAME net.
   * - Passing through switches, coils, loads, or contacts breaks the net into a NEW net.
   * - If wires in a net have explicit or existing numbers, preserve them (Mazhab 2: persistent).
   * - For newly created nets without a number, reuse the lowest available positive integer gap (1, 2, 3...).
   * - Supports optional static power source labels, most-used prioritization, and excluded numbers.
   */
  static resolveWireNets(
    wires: CircuitWire[],
    nodes: CircuitNode[] = [],
    optionsOrExcluded: number[] | RenumberOptions = []
  ): Map<string | number, WireNetInfo> {
    const resultMap = new Map<string | number, WireNetInfo>();
    if (!wires || wires.length === 0) return resultMap;

    const options: RenumberOptions = Array.isArray(optionsOrExcluded)
      ? { excludedNumbers: optionsOrExcluded }
      : optionsOrExcluded || {};

    const excludedNumbers = options.excludedNumbers ?? [];
    const prioritizeMostUsed = Boolean(options.prioritizeMostUsed);
    const staticSourceLabels = options.staticSourceLabels ?? {};

    const uf = new UnionFind();
    const wireKey = (wId: string | number) => `w:${wId}`;
    const portKey = (nId: string | number, pId: number) => `p:${nId}:${pId}`;

    // 1. Group wires and ports into equipotential sets
    for (const wire of wires) {
      const wK = wireKey(wire.id);
      const fromPK = portKey(wire.fromNodeId, wire.fromPortId);
      uf.union(wK, fromPK);

      if (wire.toWireId) {
        // Wire-to-wire branch connection
        const targetWK = wireKey(wire.toWireId);
        uf.union(wK, targetWK);
      } else {
        const toPK = portKey(wire.toNodeId, wire.toPortId);
        uf.union(wK, toPK);
      }
    }

    // 2. Cluster wires by their connected component root
    const clusters = new Map<string, CircuitWire[]>();
    for (const wire of wires) {
      const root = uf.find(wireKey(wire.id));
      if (!clusters.has(root)) {
        clusters.set(root, []);
      }
      clusters.get(root)!.push(wire);
    }

    // Node lookup for spatial coordinates
    const nodeMap = new Map<string | number, CircuitNode>();
    for (const n of nodes) {
      nodeMap.set(n.id, n);
    }

    // 3. For each cluster, check if any wire already has a valid numeric label
    const clusterNetIds = new Map<string, number>();
    const clusterStaticLabels = new Map<string, string>();
    const usedNetIds = new Set<number>();

    // First pass A: pin static power source labels so other nets can never take or shift them
    const hasStaticConfig = Object.values(staticSourceLabels).some(
      (val) => typeof val === "string" && val.trim().length > 0
    );
    if (hasStaticConfig) {
      const detectedSources = this.detectPowerSources(nodes);
      const portToSourceKey = new Map<string, PowerSourceKey>();
      for (const src of detectedSources) {
        const pinned = staticSourceLabels[src.key]?.trim();
        if (!pinned) continue;
        for (const portKey of src.ports) {
          portToSourceKey.set(portKey, src.key);
        }
        // Reserve numeric static labels immediately so no non-static net can ever claim them
        if (/^\d+$/.test(pinned)) {
          usedNetIds.add(parseInt(pinned, 10));
        }
      }

      for (const [root, clusterWires] of clusters.entries()) {
        for (const w of clusterWires) {
          const fromKey = `${w.fromNodeId}:${w.fromPortId}`;
          const toKey = `${w.toNodeId}:${w.toPortId}`;
          const matchedSource =
            portToSourceKey.get(fromKey) || portToSourceKey.get(toKey);
          if (matchedSource) {
            const pinned = staticSourceLabels[matchedSource]?.trim();
            if (pinned) {
              clusterStaticLabels.set(root, pinned);
              if (/^\d+$/.test(pinned)) {
                const parsed = parseInt(pinned, 10);
                clusterNetIds.set(root, parsed);
                usedNetIds.add(parsed);
              }
              break;
            }
          }
        }
      }
    }

    // First pass B: collect already assigned/existing numbers in each cluster
    for (const [root, clusterWires] of clusters.entries()) {
      if (clusterStaticLabels.has(root) || clusterNetIds.has(root)) continue;
      let existingId: number | null = null;

      for (const w of clusterWires) {
        if (w.label) {
          const trimmed = String(w.label).trim();
          if (/^\d+$/.test(trimmed)) {
            const parsed = parseInt(trimmed, 10);
            if (!isNaN(parsed) && parsed >= 0) {
              existingId = parsed;
              break;
            }
          }
        }
      }

      if (existingId !== null && !usedNetIds.has(existingId)) {
        clusterNetIds.set(root, existingId);
        usedNetIds.add(existingId);
      }
    }

    // Sort unassigned clusters by wire count (if prioritizeMostUsed) and/or spatially (Top-to-Bottom, Left-to-Right)
    const unassignedRoots = Array.from(clusters.keys()).filter(
      (r) => !clusterNetIds.has(r) && !clusterStaticLabels.has(r)
    );

    const getClusterPosition = (clusterWires: CircuitWire[]): { x: number; y: number } => {
      let minX = Infinity;
      let minY = Infinity;
      for (const w of clusterWires) {
        const fn = nodeMap.get(w.fromNodeId);
        if (fn) {
          minX = Math.min(minX, fn.position.x);
          minY = Math.min(minY, fn.position.y);
        }
        if (w.tapPoint) {
          minX = Math.min(minX, w.tapPoint.x);
          minY = Math.min(minY, w.tapPoint.y);
        } else {
          const tn = nodeMap.get(w.toNodeId);
          if (tn) {
            minX = Math.min(minX, tn.position.x);
            minY = Math.min(minY, tn.position.y);
          }
        }
      }
      return {
        x: minX === Infinity ? 0 : minX,
        y: minY === Infinity ? 0 : minY,
      };
    };

    unassignedRoots.sort((a, b) => {
      if (prioritizeMostUsed) {
        const countA = clusters.get(a)!.length;
        const countB = clusters.get(b)!.length;
        if (countB !== countA) {
          return countB - countA;
        }
      }
      const posA = getClusterPosition(clusters.get(a)!);
      const posB = getClusterPosition(clusters.get(b)!);
      if (Math.abs(posA.y - posB.y) > 15) {
        return posA.y - posB.y;
      }
      return posA.x - posB.x;
    });

    // Helper to find the lowest unused integer >= 1 (Mazhab 2 Gap Recycle)
    // Excludes any candidate number whose decimal representation contains any excluded number/digit
    // (e.g., excluding [6, 9] skips 6, 9, 16, 19, 26, 29, 60..69, 90..99, ...)
    const rawValidExcluded = excludedNumbers
      .filter((n) => Number.isInteger(n) && n > 0)
      .slice(0, this.MAX_EXCLUDED_NUMBERS);
    const validExcluded = this.areAllNumbersExcluded(rawValidExcluded)
      ? []
      : rawValidExcluded;
    let nextCandidate = 1;
    const getNextAvailableId = (): number => {
      let guard = 0;
      while (
        guard < 100000 &&
        (usedNetIds.has(nextCandidate) ||
          this.isNumberExcluded(nextCandidate, validExcluded))
      ) {
        nextCandidate++;
        guard++;
      }
      usedNetIds.add(nextCandidate);
      return nextCandidate;
    };

    // Assign IDs to clusters needing new numbers
    for (const root of unassignedRoots) {
      const assignedId = getNextAvailableId();
      clusterNetIds.set(root, assignedId);
    }

    // 4. Fill resultMap for all wires
    for (const [root, clusterWires] of clusters.entries()) {
      const staticLabel = clusterStaticLabels.get(root);
      const netId = clusterNetIds.has(root) ? clusterNetIds.get(root)! : 1;
      const netLabel = staticLabel ?? String(netId);

      for (const w of clusterWires) {
        // If static power source label is pinned, always enforce it; otherwise respect custom non-numeric manual override
        const finalLabel = staticLabel
          ? staticLabel
          : w.label && isNaN(Number(w.label))
          ? w.label
          : netLabel;
        resultMap.set(w.id, {
          netId,
          label: finalLabel,
        });
      }
    }

    return resultMap;
  }

  static readonly MAX_EXCLUDED_NUMBERS = 5;

  /**
   * Returns true if every positive integer would be excluded (i.e. all digits 1..9 are excluded).
   */
  static areAllNumbersExcluded(excludedNumbers: number[]): boolean {
    if (!excludedNumbers || excludedNumbers.length < 9) return false;
    const set = new Set(excludedNumbers);
    for (let d = 1; d <= 9; d++) {
      if (!set.has(d)) return false;
    }
    return true;
  }

  /**
   * Returns true if `candidate` matches or contains any excluded number/digit.
   * Example: excludedNumbers = [6, 9] excludes 6, 9, 16, 19, 26, 29, 60..69, 90..99, etc.
   */
  static isNumberExcluded(candidate: number, excludedNumbers: number[]): boolean {
    if (!excludedNumbers || excludedNumbers.length === 0) return false;
    const candidateStr = String(candidate);
    for (const ex of excludedNumbers) {
      if (!Number.isInteger(ex) || ex <= 0) continue;
      if (candidateStr.includes(String(ex))) {
        return true;
      }
    }
    return false;
  }

  /**
   * Parses a comma/space/bracket-separated string (e.g. "1, 2, 3" or "[1,2,3]")
   * into a sorted, deduplicated array of positive integers to exclude.
   */
  static parseExcludedNumbers(input: string): number[] {
    if (!input || !input.trim()) return [];
    const tokens = input
      .replace(/[\[\]]/g, "")
      .split(/[,\s]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    const unique = new Set<number>();
    for (const token of tokens) {
      if (!/^\d+$/.test(token)) continue;
      const num = parseInt(token, 10);
      if (Number.isInteger(num) && num > 0) {
        unique.add(num);
      }
    }

    return Array.from(unique).sort((a, b) => a - b);
  }

  /**
   * Renumbers ALL wire nets strictly sequentially from 1 to N
   * (Top-to-Bottom, Left-to-Right ladder order, or most-used-first) without gaps.
   * Supports excluded numbers, most-used prioritization, and static power source labels.
   */
  static renumberAll(
    wires: CircuitWire[],
    nodes: CircuitNode[],
    optionsOrExcluded: number[] | RenumberOptions = []
  ): CircuitWire[] {
    if (!wires || wires.length === 0) return wires;

    // Reset all existing wire labels to null so resolveWireNets re-indexes everything
    const cleared = wires.map((w) => ({ ...w, label: null }));
    const nets = this.resolveWireNets(cleared, nodes, optionsOrExcluded);

    return wires.map((w) => {
      const net = nets.get(w.id);
      return {
        ...w,
        label: net ? net.label : null,
      };
    });
  }

  /**
   * Finds the best placement for the wire number labels following "Terminal Near" ferrule style:
   * - Threshold: 80px total wire length.
   * - If total wire length < 80px (kawat pendek):
   *     Returns exactly ONE label placed at the midpoint of the wire route.
   * - If total wire length >= 80px (kawat panjang):
   *     Returns TWO labels (ferrule collars near both terminal ends: ~18px from source and ~18px from destination).
   */
  static getOptimalLabelPositions(points: Point[]): Array<{
    x: number;
    y: number;
    orientation: "horizontal" | "vertical";
  }> {
    if (!points || points.length < 2) return [];

    // Calculate total wire length
    let totalLength = 0;
    const segLens: number[] = [];
    for (let i = 0; i < points.length - 1; i++) {
      const dx = points[i + 1].x - points[i].x;
      const dy = points[i + 1].y - points[i].y;
      const len = Math.sqrt(dx * dx + dy * dy);
      segLens.push(len);
      totalLength += len;
    }

    if (totalLength < 16) {
      // Too tiny to fit any label cleanly
      return [];
    }

    // Helper: interpolate a point along the wire path at given distance from start
    const getPointAtDist = (dist: number): { x: number; y: number; orientation: "horizontal" | "vertical" } => {
      let accumulated = 0;
      for (let i = 0; i < points.length - 1; i++) {
        const segLen = segLens[i];
        if (accumulated + segLen >= dist || i === points.length - 2) {
          const remain = Math.max(0, Math.min(segLen, dist - accumulated));
          const pA = points[i];
          const pB = points[i + 1];
          const ratio = segLen > 0 ? remain / segLen : 0;
          const isHoriz = Math.abs(pB.y - pA.y) <= Math.abs(pB.x - pA.x);
          return {
            x: pA.x + (pB.x - pA.x) * ratio,
            y: pA.y + (pB.y - pA.y) * ratio,
            orientation: isHoriz ? "horizontal" : "vertical",
          };
        }
        accumulated += segLen;
      }
      const lastP = points[points.length - 1];
      return { x: lastP.x, y: lastP.y, orientation: "horizontal" };
    };

    // SHORT WIRE (< 80px): exactly 1 label at the exact midpoint!
    if (totalLength < 80) {
      const mid = getPointAtDist(totalLength / 2);
      return [mid];
    }

    // LONG WIRE (>= 80px): TWO labels (one near start terminal, one near end terminal)
    const ferruleDistance = 18;
    const startFerrule = getPointAtDist(ferruleDistance);
    const endFerrule = getPointAtDist(totalLength - ferruleDistance);

    return [startFerrule, endFerrule];
  }

  // Backward compatibility alias for single position lookup
  static getOptimalLabelPosition(points: Point[]): {
    x: number;
    y: number;
    orientation: "horizontal" | "vertical";
  } | null {
    const list = this.getOptimalLabelPositions(points);
    return list.length > 0 ? list[0] : null;
  }
}
