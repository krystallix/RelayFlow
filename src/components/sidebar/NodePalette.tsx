"use client";

import React, { useState } from "react";
import {
  Search,
  ChevronDown,
  ChevronRight,
  ChevronLeft,
  Layers,
  X,
} from "lucide-react";
import catalogData from "@/constants/components-catalog.json";
import { COMPONENT_METADATA } from "@/constants/component-descriptions";
import { useCircuitStore } from "@/store/useCircuitStore";
import { getTranslation } from "@/i18n/translations";
import { getDefaultComponentRotation } from "@/utils/componentDefaults";
import { SymbolRenderer } from "@/components/canvas/SymbolRenderer";

const catalog = catalogData as Record<string, any>;

interface NodePaletteProps {
  zoomScale?: number;
  panOffset?: { x: number; y: number };
  isOpen?: boolean;
  onClose?: () => void;
  onToggle?: () => void;
}

export const NodePalette: React.FC<NodePaletteProps> = ({
  zoomScale = 1,
  panOffset = { x: 0, y: 0 },
  isOpen = true,
  onClose,
  onToggle,
}) => {
  const [search, setSearch] = useState("");
  const searchInputRef = React.useRef<HTMLInputElement>(null);
  const [expandedCategories, setExpandedCategories] = useState<Record<string, boolean>>({
    __recent__: true,
  });
  const [hoveredComp, setHoveredComp] = useState<{ comp: any; rect: DOMRect } | null>(null);
  const [paletteWidth, setPaletteWidth] = useState<number>(264);
  const [isResizing, setIsResizing] = useState(false);
  const widthRef = React.useRef(264);
  const dragRef = React.useRef<{ startX: number; startWidth: number; moved: boolean } | null>(null);

  React.useEffect(() => {
    widthRef.current = paletteWidth;
  }, [paletteWidth]);

  React.useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem("relayflow_palette_width"));
      if (saved >= 180 && saved <= 460) {
        setPaletteWidth(saved);
        widthRef.current = saved;
      }
    } catch {}
  }, []);

  const handleResizeStart = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = { startX: e.clientX, startWidth: widthRef.current, moved: false };
    setIsResizing(true);
  };

  const handleResizeMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    if (!drag) return;
    const dx = e.clientX - drag.startX;
    if (Math.abs(dx) > 3) drag.moved = true;
    if (drag.moved) {
      const next = Math.min(460, Math.max(180, Math.round(drag.startWidth + dx)));
      setPaletteWidth(next);
      widthRef.current = next;
    }
  };

  const handleResizeEnd = (e: React.PointerEvent<HTMLButtonElement>) => {
    const drag = dragRef.current;
    dragRef.current = null;
    setIsResizing(false);
    if (!drag) return;
    if (!drag.moved) {
      onToggle?.();
    } else {
      try {
        window.localStorage.setItem("relayflow_palette_width", String(widthRef.current));
      } catch {}
    }
  };

  const addNode = useCircuitStore((state) => state.addNode);
  const theme = useCircuitStore((state) => state.theme);
  const locale = useCircuitStore((state) => state.locale);
  const recentComponentIds = useCircuitStore((state) => state.recentComponentIds);
  const isDark = theme === "dark";
  const t = getTranslation(locale).palette;

  // Group components by category (excluding internal junctionDot and dummy general symbols)
  const categorized: Record<string, any[]> = {};
  for (const [id, comp] of Object.entries(catalog)) {
    if (id === "junctionDot" || comp.category === "general") {
      continue;
    }

    const meta = COMPONENT_METADATA[id];
    const info = meta?.[locale] || meta?.id || meta;

    // Smart filter matching name, id, category, summary, and function description
    if (search) {
      const q = search.toLowerCase();
      const matchName = comp.name?.toLowerCase().includes(q) || info?.name?.toLowerCase().includes(q);
      const matchId = id.toLowerCase().includes(q);
      const matchDesc = info?.functionDesc?.toLowerCase().includes(q);
      const matchSummary = info?.summary?.toLowerCase().includes(q);
      const matchCategory = comp.category?.toLowerCase().includes(q);
      if (!matchName && !matchId && !matchDesc && !matchSummary && !matchCategory) {
        continue;
      }
    }

    const cat = comp.category || "others";
    if (!categorized[cat]) categorized[cat] = [];
    categorized[cat].push(comp);
  }

  const toggleCategory = (cat: string) => {
    setExpandedCategories((prev) => ({ ...prev, [cat]: !prev[cat] }));
  };

  const handleAdd = (comp: any) => {
    const screenW = typeof window !== "undefined" ? window.innerWidth : 1200;
    const screenH = typeof window !== "undefined" ? window.innerHeight : 800;
    const centerX = (-panOffset.x + screenW / 2) / zoomScale;
    const centerY = (-panOffset.y + screenH / 2) / zoomScale;
    addNode(comp.id, {
      x: Math.round(centerX / 30) * 30,
      y: Math.round(centerY / 30) * 30,
    });
    // On mobile screens, auto-close the palette after adding
    if (typeof window !== "undefined" && window.innerWidth < 768) {
      onClose?.();
    }
  };

  return (
    <>
      {/* Mobile Backdrop Overlay */}
      {isOpen && (
        <div
          onClick={onClose}
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-40 md:hidden animate-in fade-in duration-200"
        />
      )}

      <aside
        style={{ ["--pw" as string]: `${paletteWidth}px` } as React.CSSProperties}
        className={`fixed md:relative top-0 bottom-0 left-0 z-50 md:z-20 w-[85vw] max-w-[320px] md:max-w-none flex flex-col select-none h-dvh md:h-full overflow-hidden shadow-2xl md:shadow-none ${
          isResizing ? "transition-none" : "transition-[width,transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]"
        } ${
          isDark
            ? "border-white/10 bg-[#0a0a0a] text-white"
            : "border-zinc-200/80 bg-white text-zinc-800"
        } ${
          isOpen
            ? "translate-x-0 opacity-100 md:w-[var(--pw)] border-r"
            : "-translate-x-full md:translate-x-0 md:w-0 border-r-0 opacity-0 pointer-events-none"
        }`}
      >
        <div
          style={{ ["--pw" as string]: `${paletteWidth}px` } as React.CSSProperties}
          className="flex flex-col h-full w-full md:w-[var(--pw)] shrink-0"
        >
        {/* Mobile Header Bar */}
        <div
          className={`p-3 border-b flex items-center justify-between md:hidden ${
            isDark ? "border-white/10" : "border-zinc-200/80"
          }`}
        >
          <div className="flex items-center gap-2">
            <Layers className="w-4 h-4 text-zinc-400" />
            <span className="font-display font-semibold text-sm tracking-tight">Component Library</span>
          </div>
          <button
            onClick={onClose}
            className={`p-1.5 rounded-lg border transition-colors ${
              isDark
                ? "bg-white/5 border-white/10 text-zinc-400 hover:text-white"
                : "bg-zinc-100 border-zinc-200 text-zinc-600 hover:text-zinc-900"
            }`}
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Desktop Sidebar Title */}
        <div className="hidden md:flex items-center px-3.5 pt-3.5 pb-1 shrink-0">
          <h2
            className={`font-display font-semibold text-[15px] tracking-tight ${
              isDark ? "text-zinc-100" : "text-zinc-900"
            }`}
          >
            Component Library
          </h2>
        </div>

        {/* Search Header */}
        <div className="px-3 pt-3 md:pt-2 pb-2 flex items-center gap-1.5 shrink-0">
          <div className="relative flex-1 min-w-0">
            <Search className="w-3.5 h-3.5 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400 pointer-events-none" />
            <input
              ref={searchInputRef}
              type="text"
              placeholder={t.searchPlaceholder}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className={`w-full pl-8 pr-8 py-2 rounded-lg text-[12.5px] placeholder-zinc-400 focus:outline-none border transition-colors ${
                isDark
                  ? "bg-white/[0.04] border-white/10 text-zinc-100 focus:border-white/25"
                  : "bg-zinc-50 border-zinc-200/90 text-zinc-900 focus:border-zinc-400 focus:bg-white"
              }`}
            />
            {search && (
              <button
                type="button"
                onClick={() => {
                  setSearch("");
                  searchInputRef.current?.focus();
                }}
                title={locale === "id" ? "Hapus pencarian" : "Clear search"}
                className={`absolute right-2 top-1/2 -translate-y-1/2 p-1 rounded-md transition-colors cursor-pointer ${
                  isDark
                    ? "text-zinc-400 hover:text-white hover:bg-white/10"
                    : "text-zinc-400 hover:text-zinc-900 hover:bg-zinc-200/80"
                }`}
                aria-label="Clear search"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Component Groups List (Frameless Collapsible Style) */}
        <div className="flex-1 overflow-y-auto px-2.5 pb-4 pt-0 space-y-1">
          {/* Recent Symbols Group */}
          {!search && recentComponentIds && recentComponentIds.length > 0 && (() => {
            const validRecent = recentComponentIds
              .filter((id) => catalog[id] && id !== "junctionDot" && catalog[id].category !== "general")
              .map((id) => catalog[id]);
            if (validRecent.length === 0) return null;
            const isRecentExpanded = Boolean(expandedCategories["__recent__"]);

            return (
              <div className="mb-1.5">
                <button
                  type="button"
                  onClick={() => toggleCategory("__recent__")}
                  className={`w-full px-1.5 py-2 rounded-lg flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    isDark
                      ? "text-zinc-100 hover:bg-white/[0.05]"
                      : "text-zinc-900 hover:bg-zinc-100/70"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {isRecentExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    )}
                    <span className="text-[12.5px] font-semibold tracking-[-0.01em] truncate">
                      {t.recentSymbols}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0 pr-0.5">
                    {validRecent.length}
                  </span>
                </button>

                {isRecentExpanded && (
                  <div className="pt-1 pb-2 px-0.5 grid grid-cols-2 gap-2">
                    {validRecent.map((comp) => (
                      <div
                        key={`recent-${comp.id}`}
                        onClick={() => handleAdd(comp)}
                        onMouseEnter={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHoveredComp({ comp, rect });
                        }}
                        onMouseLeave={() => setHoveredComp(null)}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("componentId", comp.id);
                        }}
                        className={`group px-2 py-3 rounded-xl cursor-pointer flex flex-col items-center justify-center text-center transition-all duration-150 ${
                          isDark
                            ? "bg-transparent hover:bg-white/[0.04] border border-white/[0.06] hover:border-white/15"
                            : "bg-transparent hover:bg-zinc-50/70 border border-zinc-200/55 hover:border-zinc-300/90"
                        }`}
                      >
                        <div className="w-16 h-16 flex items-center justify-center mb-1.5 shrink-0">
                          {(() => {
                            const defaultRot = getDefaultComponentRotation(comp.id, comp.category);
                            return (
                              <div
                                style={{ transform: `rotate(${defaultRot * 90}deg)` }}
                                className="w-full h-full flex items-center justify-center transition-transform duration-150 group-hover:scale-105"
                              >
                                <SymbolRenderer
                                  svgPath={comp.svgPath}
                                  componentId={comp.id}
                                  name={comp.name}
                                  rotation={defaultRot}
                                  isDark={isDark}
                                />
                              </div>
                            );
                          })()}
                        </div>
                        <span
                          className={`text-[11px] font-medium leading-[1.3] line-clamp-2 w-full transition-colors ${
                            isDark
                              ? "text-zinc-400 group-hover:text-zinc-100"
                              : "text-zinc-500 group-hover:text-zinc-900"
                          }`}
                        >
                          {comp.name}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })()}

          {/* Categorized Groups */}
          {Object.entries(categorized).map(([category, items]) => {
            const isExpanded = search.trim().length > 0 ? true : Boolean(expandedCategories[category]);
            const shouldStick = isExpanded && items.length >= 6;

            return (
              <div key={category} className="relative">
                <button
                  type="button"
                  onClick={() => toggleCategory(category)}
                  className={`py-2 flex items-center justify-between gap-2 text-left transition-colors cursor-pointer ${
                    shouldStick
                      ? isDark
                        ? "sticky top-0 z-20 -mx-2.5 w-[calc(100%+1.25rem)] px-4 bg-[#0a0a0a] border-b border-white/10"
                        : "sticky top-0 z-20 -mx-2.5 w-[calc(100%+1.25rem)] px-4 bg-white border-b border-zinc-200/80"
                      : "w-full px-1.5 rounded-lg"
                  } ${
                    isDark
                      ? "text-zinc-300 hover:text-white hover:bg-white/[0.05]"
                      : "text-zinc-700 hover:text-zinc-950 hover:bg-zinc-100/70"
                  }`}
                >
                  <span className="flex items-center gap-2 min-w-0">
                    {isExpanded ? (
                      <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    ) : (
                      <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                    )}
                    <span className="text-[12.5px] font-medium tracking-[-0.01em] truncate">
                      {(t.categories as Record<string, string>)[category] || category}
                    </span>
                  </span>
                  <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0 pr-0.5">
                    {items.length}
                  </span>
                </button>

                {isExpanded && (
                  <div className="pt-1 pb-2.5 px-0.5 grid grid-cols-2 gap-2">
                    {items.map((comp) => (
                      <div
                        key={comp.id}
                        onClick={() => handleAdd(comp)}
                        onMouseEnter={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          setHoveredComp({ comp, rect });
                        }}
                        onMouseLeave={() => setHoveredComp(null)}
                        draggable
                        onDragStart={(e) => {
                          e.dataTransfer.setData("componentId", comp.id);
                        }}
                        className={`group px-2 py-3 rounded-xl cursor-pointer flex flex-col items-center justify-center text-center transition-all duration-150 ${
                          isDark
                            ? "bg-transparent hover:bg-white/[0.04] border border-white/[0.06] hover:border-white/15"
                            : "bg-transparent hover:bg-zinc-50/70 border border-zinc-200/55 hover:border-zinc-300/90"
                        }`}
                      >
                        <div className="w-16 h-16 flex items-center justify-center mb-1.5 shrink-0">
                          {(() => {
                            const defaultRot = getDefaultComponentRotation(comp.id, comp.category);
                            return (
                              <div
                                style={{ transform: `rotate(${defaultRot * 90}deg)` }}
                                className="w-full h-full flex items-center justify-center transition-transform duration-150 group-hover:scale-105"
                              >
                                <SymbolRenderer
                                  svgPath={comp.svgPath}
                                  componentId={comp.id}
                                  name={comp.name}
                                  rotation={defaultRot}
                                  isDark={isDark}
                                />
                              </div>
                            );
                          })()}
                        </div>
                        <span
                          className={`text-[11px] font-medium leading-[1.3] line-clamp-2 w-full transition-colors ${
                            isDark
                              ? "text-zinc-400 group-hover:text-zinc-100"
                              : "text-zinc-500 group-hover:text-zinc-900"
                          }`}
                        >
                          {comp.name}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
        </div>
      </aside>

      {/* Sidebar handle: click to hide/show, drag to resize */}
      {onToggle && (
        <button
          type="button"
          onPointerDown={handleResizeStart}
          onPointerMove={handleResizeMove}
          onPointerUp={handleResizeEnd}
          onPointerCancel={handleResizeEnd}
          style={{ left: isOpen ? paletteWidth - 7 : 0 }}
          className={`hidden md:flex fixed top-1/2 -translate-y-1/2 z-20 h-12 w-5 items-center justify-center rounded-md border border-zinc-200/90 bg-white text-zinc-400 shadow-sm hover:text-zinc-900 hover:bg-zinc-50 dark:border-white/10 dark:bg-[#0f0f0f] dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/5 touch-none select-none ${
            isResizing ? "transition-none cursor-ew-resize text-zinc-900 dark:text-white" : "transition-[left,color,background-color] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] cursor-ew-resize"
          }`}
          title={isOpen ? "Drag to resize · Click to hide" : "Click to show library"}
          aria-label={isOpen ? "Hide Component Library" : "Show Component Library"}
        >
          {isOpen ? <ChevronLeft className="w-3 h-3" /> : <ChevronRight className="w-3 h-3" />}
        </button>
      )}

      {/* Floating Rich Popover Card on Symbol Hover */}
      {hoveredComp &&
        (() => {
          const { comp, rect } = hoveredComp;
          const meta = COMPONENT_METADATA[comp.id];
          const info = meta?.[locale] || meta?.id || meta;
          const screenW = typeof window !== "undefined" ? window.innerWidth : 1200;
          const screenH = typeof window !== "undefined" ? window.innerHeight : 800;

          // Position: render next to sidebar item
          const cardW = 300;
          let left = rect.right + 12;
          if (left + cardW > screenW - 12) {
            left = Math.max(12, rect.left - cardW - 12);
          }

          // Bound vertical position to viewport
          const cardEstimatedH = 320;
          let top = Math.max(16, Math.min(screenH - cardEstimatedH - 16, rect.top - 20));

          return (
            <div
              style={{
                position: "fixed",
                left: `${left}px`,
                top: `${top}px`,
                width: `${cardW}px`,
                zIndex: 9999,
              }}
              className={`pointer-events-none rounded-xl border p-3.5 shadow-2xl backdrop-blur-xl animate-in fade-in zoom-in-95 duration-100 flex flex-col gap-2.5 select-none transition-all ${
                isDark
                  ? "bg-[#0c0c0c]/95 border-zinc-800/90 text-zinc-100 shadow-black/80 ring-1 ring-white/10"
                  : "bg-white/98 border-zinc-200 text-zinc-900 shadow-zinc-950/15 ring-1 ring-black/5"
              }`}
            >
              {/* Card Header: Category Chip, IEC Badge & Thumbnail */}
              <div
                className={`flex items-start justify-between gap-2.5 pb-2.5 border-b ${
                  isDark ? "border-zinc-800" : "border-zinc-200"
                }`}
              >
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-1.5 mb-1.5 flex-wrap">
                    {/* Category Monochrome Tag */}
                    <span
                      className={`text-[9px] font-mono uppercase tracking-wider font-bold px-1.5 py-0.5 rounded border ${
                        isDark
                          ? "bg-zinc-800 text-zinc-300 border-zinc-700"
                          : "bg-zinc-100 text-zinc-700 border-zinc-300"
                      }`}
                    >
                      {(t.categories as Record<string, string>)[comp.category] || comp.category}
                    </span>

                    {/* IEC Prefix Tag */}
                    {meta?.tagPrefix && (
                      <span
                        className={`text-[9px] font-mono font-medium px-1.5 py-0.5 rounded border ${
                          isDark
                            ? "bg-zinc-900/90 text-zinc-400 border-zinc-800"
                            : "bg-zinc-50 text-zinc-600 border-zinc-200"
                        }`}
                      >
                        IEC: {meta.tagPrefix}
                      </span>
                    )}
                  </div>

                  <h4
                    className={`font-bold text-xs tracking-tight leading-snug line-clamp-2 ${
                      isDark ? "text-zinc-100" : "text-zinc-900"
                    }`}
                  >
                    {info?.name || comp.name}
                  </h4>
                </div>

                {/* Monochrome Symbol Visual Thumbnail */}
                <div
                  className={`w-16 h-16 shrink-0 rounded-lg border flex items-center justify-center p-1 transition-colors ${
                    isDark
                      ? "bg-zinc-900 border-zinc-800"
                      : "bg-zinc-50 border-zinc-200"
                  }`}
                >
                  {(() => {
                    const defaultRot = getDefaultComponentRotation(comp.id, comp.category);
                    return (
                      <div
                        style={{ transform: `rotate(${defaultRot * 90}deg)` }}
                        className="w-full h-full flex items-center justify-center"
                      >
                        <SymbolRenderer
                          svgPath={comp.svgPath}
                          componentId={comp.id}
                          name={comp.name}
                          rotation={defaultRot}
                          isDark={isDark}
                        />
                      </div>
                    );
                  })()}
                </div>
              </div>

              {/* Function & Description */}
              <div className="space-y-1 text-[11px] leading-relaxed">
                {info?.summary && (
                  <p
                    className={`font-semibold tracking-tight ${
                      isDark ? "text-zinc-200" : "text-zinc-800"
                    }`}
                  >
                    {info.summary}
                  </p>
                )}
                <p className={isDark ? "text-zinc-400" : "text-zinc-600"}>
                  {info?.functionDesc || comp.description || "Komponen rangkaian kontrol listrik."}
                </p>
              </div>

              {/* Real-world Application Box */}
              {info?.application && (
                <div
                  className={`p-2 rounded-lg text-[10.5px] leading-normal border ${
                    isDark
                      ? "bg-zinc-900/60 border-zinc-800/80 text-zinc-400"
                      : "bg-zinc-50 border-zinc-200 text-zinc-600"
                  }`}
                >
                  <span
                    className={`font-semibold font-mono text-[9.5px] uppercase tracking-wide mr-1.5 ${
                      isDark ? "text-zinc-300" : "text-zinc-800"
                    }`}
                  >
                    {t.popover.application}
                  </span>
                  <span>{info.application}</span>
                </div>
              )}

              {/* Ports / Terminals Badges */}
              {comp.nodes && comp.nodes.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
                  <span
                    className={`text-[9.5px] font-mono uppercase tracking-wider font-medium ${
                      isDark ? "text-zinc-400" : "text-zinc-500"
                    }`}
                  >
                    {t.popover.terminals}
                  </span>
                  {comp.nodes
                    .filter((n: any) => n.tag)
                    .slice(0, 8)
                    .map((n: any, idx: number) => (
                      <span
                        key={idx}
                        className={`text-[9px] font-mono font-semibold px-1.5 py-0.5 rounded border shadow-2xs ${
                          isDark
                            ? "bg-zinc-800/90 text-zinc-200 border-zinc-700"
                            : "bg-zinc-100 text-zinc-800 border-zinc-300"
                        }`}
                      >
                        {n.tag}
                      </span>
                    ))}
                </div>
              )}

              {/* Footer tip */}
              <div
                className={`text-[9px] font-mono text-center pt-2 border-t ${
                  isDark ? "border-zinc-800 text-zinc-500" : "border-zinc-200 text-zinc-400"
                }`}
              >
                {t.popover.clickOrDrag}
              </div>
            </div>
          );
        })()}
    </>
  );
};
