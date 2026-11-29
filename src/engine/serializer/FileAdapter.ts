import { RelayFlowProject, CircuitNode, CircuitWire, Rotation } from "../types";
import catalogData from "../../constants/components-catalog.json";

const catalog = catalogData as Record<string, any>;

interface LegacyElement {
  type: "ElectricalElement";
  id: number;
  svgData: string;
  position: { x: number; y: number } | null;
  rotation: number;
  tag: string | null;
  comment: string | null;
  tagVisibility: boolean;
  valueTimeOn?: number;
  valueTimeOff?: number;
  colorType?: number;
  frameIndex: number;
}

interface LegacyConnector {
  type: "Connector";
  id: number;
  idElementNode1: number;
  idNode1: number;
  idElementNode2: number;
  idNode2: number;
  margins?: {
    start?: number;
    center?: number;
    end?: number;
  };
}

interface LegacySmrlFile {
  header?: {
    simurelay?: string;
    created_at?: string;
  };
  data: Array<LegacyElement | LegacyConnector>;
}

export class FileAdapter {
  /**
   * Detects whether the input is a native RelayFlow (.rflow) or importable .smrl format
   */
  static detectFormat(json: any): "relayflow" | "smrl" | "unknown" {
    if (json?.format === "relayflow" && Array.isArray(json?.nodes)) {
      return "relayflow";
    }
    if (json?.header?.simurelay === "simurelay" && Array.isArray(json?.data)) {
      return "smrl";
    }
    return "unknown";
  }

  /**
   * Parses .rflow or .smrl file content into a unified RelayFlowProject
   */
  static parse(fileContent: string, fileName?: string): RelayFlowProject {
    let parsed: any;
    try {
      parsed = JSON.parse(fileContent);
    } catch (err: any) {
      throw new Error(`Invalid JSON file content: ${err.message}`);
    }

    const format = this.detectFormat(parsed);

    if (format === "relayflow") {
      return parsed as RelayFlowProject;
    }

    if (format === "smrl") {
      return this.fromSmrl(parsed as LegacySmrlFile, fileName);
    }

    throw new Error("Unsupported file format. Please upload a valid .rflow or .smrl file.");
  }

  /**
   * Converts an imported .smrl file structure into a native RelayFlowProject (.rflow)
   */
  static fromSmrl(smrl: LegacySmrlFile, fileName?: string): RelayFlowProject {
    const rawElements = smrl.data.filter(
      (d): d is LegacyElement => d.type === "ElectricalElement"
    );
    const rawConnectors = smrl.data.filter(
      (d): d is LegacyConnector => d.type === "Connector"
    );

    const nodes: CircuitNode[] = rawElements.map((el) => {
      const compDef = catalog[el.svgData];
      const category = compDef?.category || "general";
      const name = compDef?.name || el.svgData;

      return {
        id: el.id,
        componentId: el.svgData,
        name,
        category,
        tag: el.tag,
        comment: el.comment,
        position: el.position || { x: 0, y: 0 },
        rotation: Math.max(0, Math.min(3, el.rotation || 0)) as Rotation,
        frameIndex: el.frameIndex || 0,
        isClosed: el.frameIndex === 1,
        isEnergized: el.frameIndex === 1,
        valueTimeOn: el.valueTimeOn,
        valueTimeOff: el.valueTimeOff,
        colorType: el.colorType,
        tagVisibility: el.tagVisibility !== false,
      };
    });

    const wires: CircuitWire[] = rawConnectors.map((c) => ({
      id: c.id,
      fromNodeId: c.idElementNode1,
      fromPortId: c.idNode1,
      toNodeId: c.idElementNode2,
      toPortId: c.idNode2,
      margins: {
        start: c.margins?.start || 0,
        center: c.margins?.center || 0,
        end: c.margins?.end || 0,
      },
    }));

    const title = fileName
      ? fileName.replace(/\.(smrl|rflow)$/i, "")
      : "Imported Circuit";

    return {
      format: "relayflow",
      version: "1.0.0",
      metadata: {
        title,
        createdAt: smrl.header?.created_at || new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        author: "RelayFlow",
      },
      settings: {
        gridSize: 30,
        wireRouting: "orthogonal",
        theme: "dark",
      },
      nodes,
      wires,
    };
  }

  /**
   * Serializes a project into native .rflow JSON string
   */
  static toRflow(project: RelayFlowProject): string {
    return JSON.stringify(project, null, 2);
  }
}
