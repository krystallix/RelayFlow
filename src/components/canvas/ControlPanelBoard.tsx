"use client";

import React, { useMemo } from "react";
import { Clock } from "lucide-react";
import { useCircuitStore } from "@/store/useCircuitStore";
import { CircuitNode } from "@/engine/types";
import catalogData from "@/constants/components-catalog.json";
import { SymbolRenderer } from "@/components/canvas/SymbolRenderer";
import { getDefaultComponentRotation } from "@/utils/componentDefaults";

const catalog = catalogData as Record<string, any>;

type PanelSectionKey = "mcb" | "switches" | "coils" | "loads" | "motors";

interface PanelSection {
  key: PanelSectionKey;
  labelEn: string;
  labelId: string;
  items: CircuitNode[];
}

function classifyPanelSection(node: CircuitNode): PanelSectionKey | null {
  const cid = (node.componentId || "").toLowerCase();
  const cat = (node.category || catalog[node.componentId]?.category || "").toLowerCase();

  // Exclude virtual symbols & passive fuses
  if (cid.startsWith("junction") || cid.startsWith("arrow") || cid === "text") return null;
  if (cid.includes("fuse")) return null;

  // 1. MCB & Breakers (interactive circuit breakers & isolators)
  if (
    cid.includes("breaker") ||
    cid.includes("isolator")
  ) {
    return "mcb";
  }

  // Exclude remaining non-breaker protections (e.g. overload)
  if (cat === "protections" || cid.includes("overload")) {
    return null;
  }

  // 2. Switches & Buttons
  if (
    cat === "switches" ||
    cid.startsWith("panelbutton") ||
    cid.startsWith("button") ||
    cid.startsWith("switch") ||
    cid.startsWith("emergency")
  ) {
    return "switches";
  }

  // 3. Coils & Relays (relay coils, timer coils, solenoids)
  if (cat === "coils" || cid.startsWith("coil")) {
    return "coils";
  }

  // 4. Lamps & Indicators (loads + panelLamp)
  if (
    cat === "loads" ||
    cid === "panellamp" ||
    cid.startsWith("lamp") ||
    cid === "buzzer" ||
    cid === "ring" ||
    cid === "siren"
  ) {
    return "loads";
  }

  // 5. Motors
  if (cat === "motors" || cid.startsWith("motor")) {
    return "motors";
  }

  return null;
}

const LAMP_COLOR_STYLES: Record<string, { on: string; ring: string; off: string }> = {
  green: { on: "bg-emerald-500 shadow-[0_0_12px_rgba(16,185,129,0.8)]", ring: "border-emerald-400", off: "bg-emerald-950/40" },
  red: { on: "bg-red-500 shadow-[0_0_12px_rgba(239,68,68,0.8)]", ring: "border-red-400", off: "bg-red-950/40" },
  yellow: { on: "bg-amber-400 shadow-[0_0_12px_rgba(251,191,36,0.8)]", ring: "border-amber-300", off: "bg-amber-950/40" },
  blue: { on: "bg-sky-500 shadow-[0_0_12px_rgba(14,165,233,0.8)]", ring: "border-sky-400", off: "bg-sky-950/40" },
  white: { on: "bg-white shadow-[0_0_12px_rgba(255,255,255,0.9)]", ring: "border-zinc-200", off: "bg-zinc-500/30" },
};

const BUTTON_COLOR_STYLES: Record<string, string> = {
  green: "bg-emerald-600 border-emerald-400",
  red: "bg-red-600 border-red-400",
  yellow: "bg-amber-500 border-amber-300",
  blue: "bg-sky-600 border-sky-400",
  white: "bg-zinc-100 border-zinc-300",
  black: "bg-zinc-800 border-zinc-600",
};

/**
 * World-space CAD dashed-border Control Panel frame rendered directly on the canvas
 * beside the schematic circuit. Moves & zooms 1:1 with the canvas.
 */
export const ControlPanelBoard: React.FC = React.memo(() => {
  const isOpen = useCircuitStore((s) => s.isControlPanelOpen);
  const nodes = useCircuitStore((s) => s.nodes);
  const isSimulating = useCircuitStore((s) => s.isSimulating);
  const toggleComponentState = useCircuitStore((s) => s.toggleComponentState);
  const theme = useCircuitStore((s) => s.theme);
  const locale = useCircuitStore((s) => s.locale);

  const isDark = theme === "dark";
  const isId = locale === "id";

  const { sections, boardX, boardY } = useMemo(() => {
    if (!isOpen) {
      return { sections: [] as PanelSection[], boardX: 480, boardY: 60 };
    }

    const buckets: Record<PanelSectionKey, CircuitNode[]> = {
      mcb: [],
      switches: [],
      coils: [],
      loads: [],
      motors: [],
    };

    let minY = Infinity;
    let maxX = -Infinity;

    for (const node of nodes) {
      const comp = catalog[node.componentId];
      const w = comp?.width || 120;
      const h = comp?.height || 120;
      const rightEdge = node.position.x + w / 2;
      const topEdge = node.position.y - h / 2;
      if (rightEdge > maxX) maxX = rightEdge;
      if (topEdge < minY) minY = topEdge;

      const key = classifyPanelSection(node);
      if (key) {
        buckets[key].push(node);
      }
    }

    const ordered: PanelSection[] = [
      { key: "mcb", labelEn: "MCB & Breakers", labelId: "MCB & Pemutus", items: buckets.mcb },
      { key: "switches", labelEn: "Switches & Buttons", labelId: "Saklar & Tombol", items: buckets.switches },
      { key: "coils", labelEn: "Coils & Relays", labelId: "Koil & Relay", items: buckets.coils },
      { key: "loads", labelEn: "Lamps & Indicators", labelId: "Lampu & Indikator", items: buckets.loads },
      { key: "motors", labelEn: "Motors", labelId: "Motor", items: buckets.motors },
    ];

    const computedX =
      maxX > -Infinity ? Math.ceil((maxX + 120) / 30) * 30 : 480;
    const computedY =
      minY < Infinity ? Math.floor(minY / 30) * 30 : 60;

    return {
      sections: ordered.filter((sec) => sec.items.length > 0),
      boardX: computedX,
      boardY: computedY,
    };
  }, [nodes, isOpen]);

  if (!isOpen) return null;

  const maxRowItems = Math.min(5, Math.max(1, ...sections.map((s) => s.items.length)));

  return (
    <div
      style={{
        transform: `translate(${boardX}px, ${boardY}px)`,
      }}
      className={`absolute top-0 left-0 z-20 pointer-events-auto select-none rounded-2xl border-2 border-dashed p-5 transition-colors duration-150 ${
        isDark
          ? "border-white/25 bg-[#0a0a0a]/55 text-zinc-100"
          : "border-zinc-400/75 bg-white/65 text-zinc-900"
      }`}
    >
      {/* Floating CAD Enclosure Caption on Top Border */}
      <div
        className={`absolute -top-3 left-4 px-2 py-0.5 rounded font-mono text-[10px] font-semibold uppercase tracking-[0.14em] flex items-center gap-2 border ${
          isDark
            ? "bg-[#0a0a0a] border-white/15 text-zinc-300"
            : "bg-white border-zinc-300 text-zinc-700"
        }`}
      >
        <span>{isId ? "PANEL KONTROL" : "CONTROL PANEL"}</span>
        <span
          className={`inline-flex items-center gap-1 text-[9px] ${
            isSimulating ? "text-emerald-500" : "text-zinc-400"
          }`}
        >
          <span
            className={`w-1.5 h-1.5 rounded-full ${
              isSimulating ? "bg-emerald-500 animate-pulse" : "bg-zinc-400"
            }`}
          />
          {isSimulating ? "SIM" : "STANDBY"}
        </span>
      </div>

      {/* Category Rows (Max 5 per row) */}
      <div className="space-y-5 pt-1">
        {sections.length === 0 ? (
          <div className="py-8 px-6 text-center font-mono text-xs text-zinc-400 w-[280px]">
            {isId
              ? "Tambahkan MCB, switch, coil relay, lampu, atau motor di kanvas."
              : "Add MCB, switches, relay coils, lamps, or motors to the canvas."}
          </div>
        ) : (
          sections.map((section) => {
            const cols = Math.min(5, Math.max(section.items.length, Math.min(maxRowItems, 5)));
            const isInteractiveSection = section.key === "mcb" || section.key === "switches";

            return (
              <div key={section.key} className="space-y-2.5">
                <div className="flex items-center justify-between px-0.5">
                  <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-zinc-400 dark:text-zinc-500">
                    {isId ? section.labelId : section.labelEn}
                  </span>
                  <span className="font-mono text-[10.5px] text-zinc-400 dark:text-zinc-500 tabular-nums">
                    {section.items.length}
                  </span>
                </div>

                <div
                  style={{
                    gridTemplateColumns: `repeat(${cols}, 108px)`,
                  }}
                  className="grid gap-3"
                >
                  {section.items.map((node) => {
                    const comp = catalog[node.componentId];
                    const isPanelBtn = node.componentId.startsWith("panelButton");
                    const isPanelLamp = node.componentId === "panelLamp";
                    const isTimer =
                      node.componentId.includes("Delay") ||
                      comp?.tagType === "timerCoils" ||
                      comp?.timerType !== undefined;

                    const isActive = isInteractiveSection
                      ? node.frameIndex === 1
                      : Boolean(node.isEnergized);

                    const canToggle = isInteractiveSection && isSimulating;
                    const defaultRot = getDefaultComponentRotation(
                      node.componentId,
                      node.category || comp?.category
                    );
                    const svgPath = isActive
                      ? `/symbols/${node.componentId}_on.svg`
                      : comp?.svgPath || `/symbols/${node.componentId}.svg`;

                    return (
                      <button
                        key={node.id}
                        type="button"
                        onMouseDown={(e) => {
                          if (canToggle) e.stopPropagation();
                        }}
                        onClick={(e) => {
                          if (canToggle) {
                            e.stopPropagation();
                            toggleComponentState(node.id);
                          }
                        }}
                        title={
                          canToggle
                            ? isId
                              ? `Klik untuk toggle ${node.tag || node.name}`
                              : `Click to toggle ${node.tag || node.name}`
                            : node.tag || node.name
                        }
                        className={`relative flex flex-col items-center justify-between p-2.5 rounded-xl border text-center transition-all duration-150 ${
                          canToggle ? "cursor-pointer active:scale-95" : "cursor-default"
                        } ${
                          isActive
                            ? isDark
                              ? "bg-white/[0.08] border-white/35"
                              : "bg-zinc-100/90 border-zinc-500"
                            : isDark
                            ? "bg-transparent border-white/[0.1] hover:border-white/25"
                            : "bg-transparent border-zinc-300/75 hover:border-zinc-400"
                        }`}
                      >
                        {/* Live State Indicator Dot */}
                        {isSimulating && (
                          <span
                            className={`absolute top-2 right-2 w-1.5 h-1.5 rounded-full transition-colors ${
                              isActive
                                ? "bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.8)]"
                                : isDark
                                ? "bg-zinc-700"
                                : "bg-zinc-300"
                            }`}
                          />
                        )}

                        {/* Component Visual */}
                        <div className="w-14 h-14 flex items-center justify-center mb-1.5 shrink-0">
                          {isPanelLamp ? (
                            (() => {
                              const palette =
                                LAMP_COLOR_STYLES[node.lampColor || "green"] ||
                                LAMP_COLOR_STYLES.green;
                              return (
                                <div
                                  className={`w-9 h-9 rounded-full border-2 transition-all duration-150 ${
                                    isActive
                                      ? `${palette.on} ${palette.ring}`
                                      : `${palette.off} border-zinc-400/50`
                                  }`}
                                />
                              );
                            })()
                          ) : isPanelBtn ? (
                            (() => {
                              const capColor =
                                BUTTON_COLOR_STYLES[
                                  node.buttonColor ||
                                    (node.componentId === "panelButtonMomentary" ? "green" : "black")
                                ] || BUTTON_COLOR_STYLES.green;
                              return (
                                <div
                                  className={`w-9 h-9 rounded-full border-2 flex items-center justify-center transition-transform duration-100 ${capColor} ${
                                    isActive ? "scale-90 ring-2 ring-white/50" : "shadow-sm"
                                  }`}
                                >
                                  <span className="w-3 h-3 rounded-full bg-white/30" />
                                </div>
                              );
                            })()
                          ) : (
                            <div
                              style={{ transform: `rotate(${defaultRot * 90}deg)` }}
                              className="w-full h-full flex items-center justify-center"
                            >
                              <SymbolRenderer
                                svgPath={svgPath}
                                componentId={node.componentId}
                                name={node.name}
                                rotation={defaultRot}
                                isEnergized={isActive}
                                isDark={isDark}
                              />
                            </div>
                          )}
                        </div>

                        {/* Timer Countdown Pill */}
                        {isTimer && (
                          <div
                            className={`mb-1 inline-flex items-center gap-0.5 px-1.5 py-0.2 rounded text-[9.5px] font-mono font-bold border ${
                              isActive
                                ? "bg-amber-500 text-black border-amber-400"
                                : isDark
                                ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                                : "bg-zinc-200 text-zinc-700 border-zinc-300"
                            }`}
                          >
                            <Clock className="w-2.5 h-2.5" />
                            <span>
                              {node.timerElapsed !== undefined && node.timerElapsed > 0
                                ? `${node.timerElapsed.toFixed(1)}s`
                                : `${node.valueTimeOn ?? 3}s`}
                            </span>
                          </div>
                        )}

                        {/* Tag Label & Comment */}
                        <div className="w-full min-w-0 space-y-0.5">
                          <div
                            className={`font-mono text-xs font-bold leading-tight truncate ${
                              isDark ? "text-zinc-100" : "text-zinc-900"
                            }`}
                          >
                            {node.tag || node.name}
                          </div>
                          {node.comment && (
                            <div
                              className={`text-[11px] leading-tight line-clamp-2 ${
                                isDark ? "text-zinc-400" : "text-zinc-500"
                              }`}
                            >
                              {node.comment}
                            </div>
                          )}
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
});

ControlPanelBoard.displayName = "ControlPanelBoard";
