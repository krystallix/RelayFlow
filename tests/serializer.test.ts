import { describe, it, expect } from "vitest";
import fs from "fs";
import path from "path";
import { FileAdapter } from "../src/engine/serializer/FileAdapter";

describe("FileAdapter (.rflow)", () => {
  it("should parse dol-starter.rflow into RelayFlowProject", () => {
    const rflowPath = path.resolve("./public/examples/dol-starter.rflow");
    expect(fs.existsSync(rflowPath)).toBe(true);

    const rflowContent = fs.readFileSync(rflowPath, "utf-8");
    const project = FileAdapter.parse(rflowContent, "dol-starter.rflow");

    expect(project.format).toBe("relayflow");
    expect(project.version).toBe("1.0.0");
    expect(project.nodes.length).toBeGreaterThan(0);
    expect(project.wires.length).toBeGreaterThan(0);

    // Verify KM1 contactor and Motor exist in nodes
    const motor = project.nodes.find((n) => n.componentId === "motor3ph");
    expect(motor).toBeDefined();
    expect(motor?.tag).toBe("-M1");

    const contactor = project.nodes.find((n) => n.tag === "-KM1");
    expect(contactor).toBeDefined();
  });

  it("should serialize to .rflow and parse back identically", () => {
    const rflowPath = path.resolve("./public/examples/dol-starter.rflow");
    const rflowContent = fs.readFileSync(rflowPath, "utf-8");
    const project = FileAdapter.parse(rflowContent, "dol-starter.rflow");

    const rflowJson = FileAdapter.toRflow(project);
    const roundtripProject = FileAdapter.parse(rflowJson);

    expect(roundtripProject.format).toBe("relayflow");
    expect(roundtripProject.nodes.length).toBe(project.nodes.length);
    expect(roundtripProject.wires.length).toBe(project.wires.length);
  });
});
