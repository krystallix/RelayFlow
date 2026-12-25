"use client";

import React, { useState, useMemo } from "react";
import { useCircuitStore } from "@/store/useCircuitStore";
import {
  getDetailedBomGroups,
  getDetailedHardwareList,
  getWireCountsByLabel,
} from "@/utils/circuitSummary";
import { BomExporter } from "@/engine/export/BomExporter";
import {
  X,
  Copy,
  Check,
  Download,
  Search,
  Activity,
  FileSpreadsheet,
  GitCommit,
  Lightbulb,
  ChevronRight,
  ChevronDown,
  AlertTriangle,
} from "lucide-react";
import {
  SideSheet,
  SideSheetHeader,
  Tabs,
  TabsList,
  TabsTrigger,
  Input,
  Button,
  Badge,
} from "@/components/ui";

interface HardwareSheetProps {
  onLocateNode?: (nodeId: string | number) => void;
}

export const HardwareSheet: React.FC<HardwareSheetProps> = React.memo(({ onLocateNode }) => {
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const isHardwareSheetOpen = useCircuitStore((s) => s.isHardwareSheetOpen);
  const setIsHardwareSheetOpen = useCircuitStore((s) => s.setIsHardwareSheetOpen);
  const projectTitle = useCircuitStore((s) => s.projectTitle);
  const locale = useCircuitStore((s) => s.locale);

  const [activeTab, setActiveTab] = useState<"telemetry" | "bom" | "wires">("telemetry");
  const [searchQuery, setSearchQuery] = useState("");
  const [copiedBom, setCopiedBom] = useState(false);
  const [copiedWires, setCopiedWires] = useState(false);
  const [expandedBomTypes, setExpandedBomTypes] = useState<Set<string>>(() => new Set());
  const [expandedBomSubCategories, setExpandedBomSubCategories] = useState<Set<string>>(() => new Set());
  const [expandedTelemetryCategories, setExpandedTelemetryCategories] = useState<Set<string>>(() => new Set());

  const toggleBomType = (type: string) => {
    setExpandedBomTypes((prev) => {
      const next = new Set(prev);
      if (next.has(type)) next.delete(type);
      else next.add(type);
      return next;
    });
  };

  const toggleBomSubCategory = (key: string) => {
    setExpandedBomSubCategories((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  };

  const toggleTelemetryCategory = (category: string) => {
    setExpandedTelemetryCategories((prev) => {
      const next = new Set(prev);
      if (next.has(category)) next.delete(category);
      else next.add(category);
      return next;
    });
  };

  // Grouped Hardware Telemetry Items (only calculated when sheet is open to prevent idle background compute)
  const hardwareItems = useMemo(() => {
    if (!isHardwareSheetOpen) return [];
    return getDetailedHardwareList(nodes);
  }, [nodes, isHardwareSheetOpen]);

  // Detailed BOM Categories with expandable sub-variants (Relay, Contactor, Timer, etc.)
  const bomGroups = useMemo(() => {
    if (!isHardwareSheetOpen) return [];
    return getDetailedBomGroups(nodes);
  }, [nodes, isHardwareSheetOpen]);

  // Filtered Hardware Items based on search
  const filteredHardware = useMemo(() => {
    if (!searchQuery.trim()) return hardwareItems;
    const q = searchQuery.toLowerCase();
    return hardwareItems.filter(
      (item) =>
        item.tag.toLowerCase().includes(q) ||
        item.type.toLowerCase().includes(q) ||
        (item.comment && item.comment.toLowerCase().includes(q)) ||
        item.nodes.some(
          (n) =>
            (n.name || "").toLowerCase().includes(q) ||
            (n.comment && n.comment.toLowerCase().includes(q))
        )
    );
  }, [hardwareItems, searchQuery]);

  // Group filtered telemetry items by device category/type
  const groupedTelemetry = useMemo(() => {
    const map = new Map<string, typeof filteredHardware>();
    for (const item of filteredHardware) {
      const cat = item.type || "Other";
      if (!map.has(cat)) map.set(cat, []);
      map.get(cat)!.push(item);
    }
    return Array.from(map.entries()).map(([category, items]) => ({
      category,
      items,
    }));
  }, [filteredHardware]);

  // Rich BOM summary with wire stats
  const bomSummary = useMemo(() => {
    if (!isHardwareSheetOpen) return null;
    return BomExporter.generateBomSummary(nodes, wires);
  }, [nodes, wires, isHardwareSheetOpen]);

  // Wire counts grouped by wire number/label (for Wires tab)
  const wireCounts = useMemo(() => {
    if (!isHardwareSheetOpen) return [];
    return getWireCountsByLabel(wires, nodes);
  }, [wires, nodes, isHardwareSheetOpen]);

  const handleCopyWireCounts = () => {
    const header = locale === "id" ? "Nomor Kabel\tJumlah" : "Wire Number\tTotal";
    const rows = wireCounts.map((w) => `${w.label}\t${w.count}`);
    navigator.clipboard.writeText([header, ...rows].join("\n"));
    setCopiedWires(true);
    setTimeout(() => setCopiedWires(false), 2000);
  };

  // Copy BOM as TSV table (Directly pastable into Excel / Google Sheets)
  const handleCopyBom = () => {
    if (!bomSummary) return;
    const text = BomExporter.toTsv(bomSummary);
    navigator.clipboard.writeText(text);
    setCopiedBom(true);
    setTimeout(() => setCopiedBom(false), 2000);
  };

  // Export BOM as RFC-4180 CSV with UTF-8 BOM byte for Excel
  const handleExportBomCsv = () => {
    if (!bomSummary) return;
    const csvContent = BomExporter.toCsv(bomSummary, projectTitle);
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `${(projectTitle || "circuit").toLowerCase().replace(/\s+/g, "_")}_BOM.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  return (
    <SideSheet
      isOpen={isHardwareSheetOpen}
      onClose={() => setIsHardwareSheetOpen(false)}
      side="right"
      modal={false}
      widthClassName="w-full sm:w-[350px] md:w-[380px]"
      className="bg-white text-zinc-950 border-zinc-200 dark:border-white/15 dark:bg-[#0a0a0a] dark:border-white/10 select-none pointer-events-auto"
    >
      <SideSheetHeader
        title={locale === "id" ? "Inspeksi Perangkat" : "Hardware Inspector"}
        onClose={() => setIsHardwareSheetOpen(false)}
        className="py-3.5 border-zinc-100 dark:border-white/10 dark:border-zinc-100"
      />

      {/* 2. Tabs with Icons */}
      <div className="px-5 pt-3 pb-2 shrink-0">
        <Tabs
          value={activeTab}
          onValueChange={(v) => setActiveTab(v as "telemetry" | "bom" | "wires")}
        >
          <TabsList className="grid w-full grid-cols-3">
            <TabsTrigger value="telemetry" className="gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              <span>{locale === "id" ? "Telemetri" : "Telemetry"}</span>
            </TabsTrigger>
            <TabsTrigger value="bom" className="gap-1.5">
              <FileSpreadsheet className="w-3.5 h-3.5" />
              <span>BOM</span>
            </TabsTrigger>
            <TabsTrigger value="wires" className="gap-1.5">
              <GitCommit className="w-3.5 h-3.5" />
              <span>{locale === "id" ? "Kabel" : "Wires"}</span>
            </TabsTrigger>
          </TabsList>
        </Tabs>
      </div>

      {/* 3. Tab Contents */}
      {activeTab === "telemetry" ? (
        <div className="flex-1 flex flex-col min-h-0">
          {/* Input Group with Icon & Tips Caption */}
          <div className="px-5 pt-2 pb-1 shrink-0">
            <Input
              type="text"
              size="md"
              placeholder={locale === "id" ? "Cari tag, nama, atau komentar..." : "Search tag, name, or comment..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              leftIcon={<Search className="w-3.5 h-3.5" />}
              rightElement={
                searchQuery ? (
                  <button
                    type="button"
                    onClick={() => setSearchQuery("")}
                    className="p-0.5 rounded text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                    aria-label="Clear search"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                ) : undefined
              }
            />

            {/* Tips caption below search input */}
            <div className="flex items-center justify-center gap-1.5 mt-2 px-0.5 text-[11px] text-subtle-foreground">
              <Lightbulb className="w-3.5 h-3.5 text-subtle-foreground shrink-0" />
              <span>
                {locale === "id"
                  ? "Klik komponen pada daftar untuk menujunya di kanvas"
                  : "Click any component to locate it on canvas"}
              </span>
            </div>
          </div>

          {/* Categorized Borderless List with Hover & Direct Click-to-Locate */}
          <div className="flex-1 overflow-y-auto px-5 pb-2 pt-0">
            {groupedTelemetry.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-400">
                {locale === "id" ? "Tidak ada komponen" : "No devices found"}
              </div>
            ) : (
              <div className="space-y-3 pb-1">
                {groupedTelemetry.map(({ category, items }) => {
                  const isExpanded = searchQuery.trim().length > 0 || expandedTelemetryCategories.has(category);
                  const shouldStick = isExpanded && items.length >= 4;
                  return (
                    <div key={category} className="relative">
                      <button
                        type="button"
                        onClick={() => toggleTelemetryCategory(category)}
                        className={`flex items-center justify-between py-2 transition-colors cursor-pointer ${
                          shouldStick
                            ? "sticky top-0 z-20 -mx-5 w-[calc(100%+2.5rem)] px-5 bg-white dark:bg-[#0a0a0a] border-b border-zinc-100 dark:border-white/10"
                            : "w-full px-1.5 -mx-1.5 rounded-md hover:bg-zinc-50 dark:hover:bg-white/5"
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {isExpanded ? (
                            <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          ) : (
                            <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                          )}
                          <span className="font-mono text-[10.5px] font-semibold uppercase tracking-[0.12em] text-zinc-500 dark:text-zinc-400 truncate">
                            {category}
                          </span>
                        </div>
                        <span className="font-mono text-[10.5px] font-semibold text-zinc-400 dark:text-zinc-500 tabular-nums shrink-0">
                          {items.length}
                        </span>
                      </button>

                      {isExpanded && (
                        <div className="mt-0.5 divide-y divide-zinc-100 dark:divide-white/10">
                          {items.map((item) => {
                            const targetNode = item.nodes[0];
                            return (
                              <div
                                key={item.id}
                                onClick={() => targetNode && onLocateNode?.(targetNode.id)}
                                className="group flex items-center justify-between py-2 px-2 -mx-2 rounded-md text-xs hover:bg-zinc-50 dark:hover:bg-white/5 cursor-pointer transition-colors"
                                title={targetNode ? (locale === "id" ? "Klik untuk menuju komponen di kanvas" : "Click to locate on canvas") : undefined}
                              >
                                {/* Left: Tag Badge, Component Type & Bold Comment */}
                                <div className="flex items-center gap-2 min-w-0 pr-2">
                                  <span className="font-mono text-xs font-semibold px-1.5 py-0.5 rounded bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-zinc-200 border border-zinc-200 dark:border-white/15 group-hover:border-zinc-300 transition-colors shrink-0">
                                    {item.tag}
                                  </span>
                                  <div className="flex items-center gap-1.5 min-w-0 truncate">
                                    <span className="font-medium text-zinc-600 dark:text-zinc-400 truncate">
                                      {item.type}
                                    </span>
                                    {item.comment && (
                                      <span className="text-[11.5px] font-bold text-zinc-900 dark:text-zinc-100 truncate">
                                        · {item.comment}
                                      </span>
                                    )}
                                  </div>
                                </div>

                                {/* Right: ON/OFF State */}
                                <div className="flex items-center gap-2 shrink-0">
                                  {item.isEnergized !== undefined && (
                                    <Badge
                                      variant={item.isEnergized ? "success" : "neutral"}
                                      className="text-[10px]"
                                    >
                                      {item.isEnergized ? "ON" : "OFF"}
                                    </Badge>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : activeTab === "bom" ? (
        /* Bill of Materials (BOM) Tab */
        <div className="flex-1 flex flex-col min-h-0 px-5 py-3">
          {/* Actions Bar */}
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-zinc-100 dark:border-white/10 shrink-0">
            <span className="text-xs text-zinc-500 font-mono">
              {bomGroups.length} {locale === "id" ? "kategori" : "categories"}
            </span>

            <div className="flex items-center gap-1.5 shrink-0">
              <Button
                variant="outline"
                size="xs"
                onClick={handleCopyBom}
                title="Copy Summary"
              >
                {copiedBom ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
                <span>{copiedBom ? "Copied" : "Copy"}</span>
              </Button>

              <Button
                variant="primary"
                size="xs"
                onClick={handleExportBomCsv}
                title="Export CSV"
              >
                <Download className="w-3.5 h-3.5" />
                <span>CSV</span>
              </Button>
            </div>
          </div>

          {/* Expandable BOM List with Detailed Relay / Contactor / Timer Dropdowns */}
          <div className="flex-1 overflow-y-auto text-xs -mx-5 px-5">
            {bomGroups.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-400">
                {locale === "id" ? "Tidak ada komponen di kanvas" : "No components on canvas"}
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-white/10">
                {bomGroups.map((group) => {
                  const hasVariants = group.variants.length > 0;
                  const isExpanded = hasVariants && expandedBomTypes.has(group.type);
                  const shouldStick = isExpanded && (group.total >= 4 || group.variants.length >= 3);

                  return (
                    <div key={group.type} className="relative">
                      <button
                        type="button"
                        onClick={() => hasVariants && toggleBomType(group.type)}
                        className={`flex items-center justify-between py-2.5 transition-colors text-left ${
                          hasVariants ? "cursor-pointer" : "cursor-default"
                        } ${
                          shouldStick
                            ? "sticky top-0 z-20 -mx-5 w-[calc(100%+2.5rem)] px-5 bg-white dark:bg-[#0a0a0a] border-b border-zinc-100 dark:border-white/10"
                            : `w-full px-2 -mx-2 rounded-md ${hasVariants ? "hover:bg-zinc-50 dark:hover:bg-white/5" : ""}`
                        }`}
                      >
                        <div className="flex items-center gap-1.5 min-w-0">
                          {hasVariants ? (
                            isExpanded ? (
                              <ChevronDown className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            ) : (
                              <ChevronRight className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
                            )
                          ) : (
                            <span className="w-3.5 shrink-0" />
                          )}
                          {group.type === "Missing Coil" && (
                            <AlertTriangle className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                          )}
                          <span className={`font-semibold truncate ${group.type === "Missing Coil" ? "text-amber-600 dark:text-amber-400" : "text-zinc-900 dark:text-zinc-100"}`}>{group.type}</span>
                        </div>
                        <div className="flex items-center gap-2 font-mono shrink-0 ml-2">
                          <span className="text-zinc-400">:</span>
                          <strong className="text-zinc-950 dark:text-zinc-100 font-bold">{group.total}</strong>
                        </div>
                      </button>

                      {/* Expanded Sub-Categories (Level 2 & Level 3) */}
                      {isExpanded && (
                        <div className="mt-0.5 mb-1.5 ml-4 pl-2.5 border-l border-border space-y-1.5">
                          {group.variants.map((variant) => {
                            const hasSubVariants = Boolean(variant.subVariants && variant.subVariants.length > 0);
                            const isSubExpanded = hasSubVariants && expandedBomSubCategories.has(variant.key);

                            if (hasSubVariants && variant.subVariants) {
                              return (
                                <div key={variant.key} className="space-y-1">
                                  {/* Level 2: Sub-Category Header (e.g. Relay 2 Contact : 3) */}
                                  <button
                                    type="button"
                                    onClick={() => toggleBomSubCategory(variant.key)}
                                    className="w-full flex items-center justify-between py-1.5 px-2 rounded-md hover:bg-muted transition-colors text-left cursor-pointer"
                                  >
                                    <div className="flex items-center gap-1.5 min-w-0">
                                      {isSubExpanded ? (
                                        <ChevronDown className="w-3 h-3 text-muted-foreground shrink-0" />
                                      ) : (
                                        <ChevronRight className="w-3 h-3 text-muted-foreground shrink-0" />
                                      )}
                                      <span className="font-semibold text-[11.5px] text-foreground truncate">
                                        {variant.label}
                                      </span>
                                    </div>
                                    <div className="flex items-center gap-1.5 font-mono text-[11px] shrink-0 ml-2">
                                      <span className="text-muted-foreground">:</span>
                                      <strong className="text-foreground font-bold">{variant.quantity}</strong>
                                    </div>
                                  </button>

                                  {/* Level 3: Contact Configuration Sub-Categories (e.g. 1 NO 1 NC, 2 NO) */}
                                  {isSubExpanded && (
                                    <div className="ml-3 pl-2.5 border-l border-border space-y-1.5 pb-0.5">
                                      {variant.subVariants.map((sub) => (
                                        <div
                                          key={sub.key}
                                          className="py-1.5 px-2 rounded-md bg-muted border border-border"
                                        >
                                          <div className="flex items-center justify-between gap-2">
                                            <span className="font-semibold text-[11px] text-foreground truncate">
                                              {sub.label}
                                            </span>
                                            <span className="font-mono text-[11px] font-bold text-foreground shrink-0">
                                              ×{sub.quantity}
                                            </span>
                                          </div>
                                          {((sub.description && sub.description !== sub.label) || sub.warning) && (
                                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-muted-foreground">
                                              {sub.description && sub.description !== sub.label && (
                                                <span>{sub.description}</span>
                                              )}
                                              {sub.warning && (
                                                <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-accent-foreground">
                                                  <AlertTriangle className="w-2.5 h-2.5" />
                                                  {sub.warning}
                                                </span>
                                              )}
                                            </div>
                                          )}
                                          {sub.items.length > 0 && (
                                            <ol className="mt-1.5 space-y-0.5 border-t border-border pt-1.5">
                                              {sub.items.map((inst, idx) => {
                                                const formatted = inst.comment
                                                  ? `${inst.tag} (${inst.comment})`
                                                  : inst.tag;
                                                return (
                                                  <li key={`${sub.key}-${inst.tag}-${idx}`}>
                                                    <button
                                                      type="button"
                                                      onClick={() => inst.nodeId !== undefined && onLocateNode?.(inst.nodeId)}
                                                      className="w-full text-left flex items-baseline gap-1.5 py-0.5 px-1 -mx-1 rounded hover:bg-secondary transition-colors cursor-pointer"
                                                      title={locale === "id" ? "Klik untuk menuju komponen di kanvas" : "Click to locate on canvas"}
                                                    >
                                                      <span className="font-mono text-[10px] text-subtle-foreground tabular-nums w-4 shrink-0 text-right">
                                                        {idx + 1}.
                                                      </span>
                                                      <span className="font-mono text-[11px] font-bold text-foreground truncate">
                                                        {formatted}
                                                      </span>
                                                    </button>
                                                  </li>
                                                );
                                              })}
                                            </ol>
                                          )}
                                        </div>
                                      ))}
                                    </div>
                                  )}
                                </div>
                              );
                            }

                            /* Leaf Level 2 Card (no nested contact configuration) */
                            return (
                              <div
                                key={variant.key}
                                className="py-1.5 px-2 rounded-md bg-muted border border-border"
                              >
                                <div className="flex items-center justify-between gap-2">
                                  <span className="font-semibold text-[11.5px] text-foreground truncate">
                                    {variant.label}
                                  </span>
                                  <span className="font-mono text-[11px] font-bold text-foreground shrink-0">
                                    ×{variant.quantity}
                                  </span>
                                </div>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10.5px] text-muted-foreground">
                                  {variant.description && variant.description !== variant.label && (
                                    <span>{variant.description}</span>
                                  )}
                                  {variant.warning && (
                                    <span className="inline-flex items-center gap-0.5 text-[10px] font-medium text-accent-foreground">
                                      <AlertTriangle className="w-2.5 h-2.5" />
                                      {variant.warning}
                                    </span>
                                  )}
                                </div>
                                {variant.items.length > 0 && (
                                  <ol className="mt-1.5 space-y-0.5 border-t border-border pt-1.5">
                                    {variant.items.map((inst, idx) => {
                                      const formatted = inst.comment
                                        ? `${inst.tag} (${inst.comment})`
                                        : inst.tag;
                                      return (
                                        <li key={`${variant.key}-${inst.tag}-${idx}`}>
                                          <button
                                            type="button"
                                            onClick={() => inst.nodeId !== undefined && onLocateNode?.(inst.nodeId)}
                                            className="w-full text-left flex items-baseline gap-1.5 py-0.5 px-1 -mx-1 rounded hover:bg-secondary transition-colors cursor-pointer"
                                            title={locale === "id" ? "Klik untuk menuju komponen di kanvas" : "Click to locate on canvas"}
                                          >
                                            <span className="font-mono text-[10px] text-subtle-foreground tabular-nums w-4 shrink-0 text-right">
                                              {idx + 1}.
                                            </span>
                                            <span className="font-mono text-[11px] font-bold text-foreground truncate">
                                              {formatted}
                                            </span>
                                          </button>
                                        </li>
                                      );
                                    })}
                                  </ol>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer Card */}
          <div className="mt-3 p-3 rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-white/5 text-xs space-y-1.5 shrink-0">
            <div className="flex items-center justify-between">
              <span className="text-zinc-600 dark:text-zinc-400 font-medium">
                {locale === "id" ? "Total Perangkat Fisik" : "Total Physical Devices"}
              </span>
              <strong className="font-mono text-zinc-950 dark:text-zinc-200 font-bold">
                {bomGroups.reduce((acc, g) => acc + g.total, 0)}
              </strong>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-zinc-200/70 dark:border-white/10">
              <span className="text-zinc-600 dark:text-zinc-400 font-medium">
                {locale === "id" ? "Jumlah Kawat (Wire)" : "Total Wires"}
              </span>
              <strong className="font-mono text-zinc-950 dark:text-zinc-200 font-bold">
                {wires.length}
              </strong>
            </div>
          </div>
        </div>
      ) : (
        /* Wire Count per Number Tab */
        <div className="flex-1 flex flex-col min-h-0 px-5 py-3">
          {/* Actions Bar */}
          <div className="flex items-center justify-between mb-3 pb-2 border-b border-zinc-100 dark:border-white/10 shrink-0">
            <span className="text-xs text-zinc-500 font-mono">
              {wireCounts.length} {locale === "id" ? "nomor kabel" : "wire numbers"}
            </span>

            <Button
              variant="outline"
              size="xs"
              onClick={handleCopyWireCounts}
              disabled={wireCounts.length === 0}
              title={locale === "id" ? "Salin daftar nomor kabel" : "Copy wire number counts"}
            >
              {copiedWires ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copiedWires ? "Copied" : "Copy"}</span>
            </Button>
          </div>

          {/* Wire Number Counts List */}
          <div className="flex-1 overflow-y-auto text-xs -mx-5 px-5">
            {wireCounts.length === 0 ? (
              <div className="py-12 text-center text-xs text-zinc-400">
                {locale === "id" ? "Tidak ada kabel di kanvas" : "No wires on canvas"}
              </div>
            ) : (
              <div className="divide-y divide-zinc-100 dark:divide-white/10">
                {wireCounts.map((item) => {
                  const isNumeric = /^\d+$/.test(item.label);
                  return (
                    <div
                      key={item.label}
                      className="flex items-center justify-between py-2.5 px-2 -mx-2 rounded-md hover:bg-zinc-50 dark:hover:bg-white/5 transition-colors"
                    >
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="font-mono text-xs font-semibold px-2 py-0.5 rounded bg-zinc-100 dark:bg-white/10 text-zinc-900 dark:text-zinc-100 border border-zinc-200 dark:border-white/15 shrink-0">
                          {isNumeric ? `#${item.label}` : item.label}
                        </span>
                        <span className="text-zinc-500 dark:text-zinc-400 truncate">
                          {locale === "id" ? `Kabel nomor ${item.label}` : `Wire ${item.label}`}
                        </span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono shrink-0 ml-2">
                        <span className="text-zinc-400">:</span>
                        <strong className="text-zinc-950 dark:text-zinc-100 font-bold tabular-nums">
                          {item.count}
                        </strong>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Footer Card */}
          <div className="mt-3 p-3 rounded-lg border border-zinc-200 dark:border-white/15 bg-zinc-50 dark:bg-white/5 text-xs space-y-1.5 shrink-0">
            <div className="flex items-center justify-between">
              <span className="text-zinc-600 dark:text-zinc-400 font-medium">
                {locale === "id" ? "Total Nomor Kabel" : "Distinct Wire Numbers"}
              </span>
              <strong className="font-mono text-zinc-950 dark:text-zinc-200 font-bold">
                {wireCounts.length}
              </strong>
            </div>
            <div className="flex items-center justify-between pt-1.5 border-t border-zinc-200/70 dark:border-white/10">
              <span className="text-zinc-600 dark:text-zinc-400 font-medium">
                {locale === "id" ? "Total Kabel (Wire)" : "Total Wires"}
              </span>
              <strong className="font-mono text-zinc-950 dark:text-zinc-200 font-bold">
                {wires.length}
              </strong>
            </div>
          </div>
        </div>
      )}
    </SideSheet>
  );
});
