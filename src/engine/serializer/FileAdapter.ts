import { RelayFlowProject } from "../types";

export class FileAdapter {
  /**
   * Detects whether the input is a valid RelayFlow (.rflow) format
   */
  static detectFormat(json: any): "relayflow" | "unknown" {
    if (json?.format === "relayflow" && Array.isArray(json?.nodes)) {
      return "relayflow";
    }
    return "unknown";
  }

  /**
   * Parses .rflow file content into a RelayFlowProject
   */
  static parse(fileContent: string, _fileName?: string): RelayFlowProject {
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

    throw new Error("Unsupported file format. Please upload a valid .rflow file.");
  }

  /**
   * Serializes a project into native .rflow JSON string
   */
  static toRflow(project: RelayFlowProject): string {
    return JSON.stringify(project, null, 2);
  }
}
