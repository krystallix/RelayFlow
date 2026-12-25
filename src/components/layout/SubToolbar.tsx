"use client";

import React, { useState } from "react";
import { useCircuitStore } from "@/store/useCircuitStore";
import { getTranslation } from "@/i18n/translations";
import {
  Play,
  Square,
  FastForward,
  RotateCcw,
  Sparkles,
  GitCommit,
  Hash,
  Undo2,
  Redo2,
  MoreVertical,
  SlidersHorizontal,
  LayoutGrid,
  Search,
} from "lucide-react";
import {
  Dropdown,
  DropdownItem,
  Tooltip,
  TooltipTrigger,
  TooltipContent,
} from "@/components/ui";
import { RenumberWiresModal } from "@/components/modals/RenumberWiresModal";

interface SubToolbarProps {
  onAutoLayout?: () => void;
  isSearchOpen?: boolean;
  onToggleSearch?: () => void;
}

interface TooltipButtonProps {
  onClick: () => void;
  disabled?: boolean;
  tooltip: string;
  description?: string;
  shortcut?: string;
  active?: boolean;
  isDark: boolean;
  children: React.ReactNode;
}

const TooltipButton: React.FC<TooltipButtonProps> = ({
  onClick,
  disabled = false,
  tooltip,
  description,
  shortcut,
  active = false,
  children,
}) => {
  const colorClasses = disabled
    ? "opacity-35 cursor-not-allowed text-muted-foreground"
    : active
    ? "bg-secondary text-foreground cursor-pointer"
    : "text-muted-foreground hover:text-foreground hover:bg-secondary cursor-pointer";

  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        onClick={(e) => {
          if (disabled) {
            e.preventDefault();
            return;
          }
          onClick();
        }}
        aria-disabled={disabled}
        aria-label={tooltip}
        className={`p-1.5 rounded-lg transition-all flex items-center justify-center select-none ${colorClasses}`}
      >
        {children}
      </TooltipTrigger>
      <TooltipContent
        side="bottom"
        sideOffset={8}
        className={description ? "flex flex-col gap-0.5 max-w-[230px] py-1.5" : "flex items-center gap-1.5"}
      >
        <div className="flex items-center gap-1.5">
          <span className="font-semibold">{tooltip}</span>
          {shortcut && (
            <span className="text-[9.5px] font-mono px-1 py-0.2 rounded border border-current/20 bg-current/10">
              {shortcut}
            </span>
          )}
        </div>
        {description && (
          <span className="text-[11px] font-normal opacity-80 leading-snug">
            {description}
          </span>
        )}
      </TooltipContent>
    </Tooltip>
  );
};

export const SubToolbar: React.FC<SubToolbarProps> = ({
  onAutoLayout,
  isSearchOpen = false,
  onToggleSearch,
}) => {
  const {
    isSimulating,
    simulationSpeed,
    isReadOnlyViewer,
    startSimulation,
    stopSimulation,
    resetSimulation,
    cycleSimulationSpeed,
    autoLayout,
    showWireLabels,
    toggleWireLabels,
    theme,
    locale,
    nodes,
    undo,
    redo,
    undoStack,
    redoStack,
    isPreferencesOpen,
    setIsPreferencesOpen,
    isControlPanelOpen,
    toggleControlPanel,
  } = useCircuitStore();

  const [mobileMoreOpen, setMobileMoreOpen] = useState(false);
  const [showRenumberModal, setShowRenumberModal] = useState(false);

  const isDark = theme === "dark";
  const t = getTranslation(locale).subtoolbar;

  const handleAutoLayout = () => {
    if (onAutoLayout) onAutoLayout();
    else autoLayout();
  };

  return (
    <div className="absolute top-3 left-1/2 -translate-x-1/2 z-30 pointer-events-none select-none max-w-[calc(100%-1.5rem)]">
      {/* Floating Island / Capsule Container */}
      <div
        className={`inline-flex pointer-events-auto items-center gap-1 sm:gap-1 px-1.5 py-1 rounded-xl border backdrop-blur-md transition-all duration-200 ${
          isDark
            ? "bg-[#0f0f0f]/95 border-white/10 text-zinc-300 shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
            : "bg-white/98 border-zinc-200/85 text-zinc-700 shadow-[0_4px_16px_rgba(9,9,11,0.06)]"
        }`}
      >
        {/* Simulation: Primary Pill Button */}
        {isSimulating ? (
          <button
            onClick={stopSimulation}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-md text-xs font-semibold transition-all border shadow-xs ${
              isDark
                ? "bg-red-600/90 hover:bg-red-500 text-white border-red-500 shadow-red-950/40"
                : "bg-red-600 hover:bg-red-700 text-white border-red-600 shadow-red-600/20"
            }`}
            title={t.stopSimTooltip}
          >
            <Square className="w-3.5 h-3.5 fill-current text-white" />
            <span>{t.stop}</span>
          </button>
        ) : (
          <button
            onClick={startSimulation}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-md text-xs font-semibold transition-all shadow-xs ${
              isDark
                ? "bg-white hover:bg-zinc-200 text-black shadow-sm"
                : "bg-slate-900 hover:bg-slate-800 text-white shadow-sm"
            }`}
            title={t.runSimTooltip}
          >
            <Play className="w-3.5 h-3.5 fill-current" />
            <span>{t.simulate}</span>
          </button>
        )}

        {/* Fast Forward Simulation Speed (1x -> 2x -> 4x -> 1x) */}
        <TooltipButton
          onClick={cycleSimulationSpeed}
          disabled={!isSimulating}
          active={isSimulating && simulationSpeed > 1}
          tooltip={
            simulationSpeed === 1
              ? t.fastForward1xTooltip
              : simulationSpeed === 2
              ? t.fastForward2xTooltip
              : t.fastForward4xTooltip
          }
          description={
            !isSimulating
              ? t.fastForwardDisabledDesc
              : t.fastForwardDesc
          }
          isDark={isDark}
        >
          {simulationSpeed > 1 ? (
            <span className="min-w-4 h-4 flex items-center justify-center font-mono text-[11px] font-bold leading-none">
              {simulationSpeed}x
            </span>
          ) : (
            <FastForward className="w-4 h-4" />
          )}
        </TooltipButton>

        {/* Reset Simulation (clears short circuit, tripped breakers, isPressed, isClosed, timers) */}
        <TooltipButton
          onClick={resetSimulation}
          tooltip={t.resetTooltip}
          description={t.resetDesc}
          isDark={isDark}
        >
          <RotateCcw className="w-4 h-4" />
        </TooltipButton>

        {/* Undo & Redo (Editor only) */}
        {!isReadOnlyViewer && (
          <>
            <div
              className={`h-4 w-[1px] mx-0.5 sm:mx-1 shrink-0 ${
                isDark ? "bg-white/10" : "bg-slate-200"
              }`}
            />
            <TooltipButton
              onClick={undo}
              disabled={undoStack.length === 0}
              tooltip={locale === "id" ? "Batal Aksi (Undo)" : "Undo"}
              shortcut="Ctrl+Z"
              isDark={isDark}
            >
              <Undo2 className="w-4 h-4" />
            </TooltipButton>
            <TooltipButton
              onClick={redo}
              disabled={redoStack.length === 0}
              tooltip={locale === "id" ? "Ulangi Aksi (Redo)" : "Redo"}
              shortcut="Ctrl+Shift+Z"
              isDark={isDark}
            >
              <Redo2 className="w-4 h-4" />
            </TooltipButton>
          </>
        )}

        {/* Desktop Secondary Tools (Inline on sm+) */}
        <div className="hidden sm:flex items-center gap-1.5">
          {!isReadOnlyViewer && (
            <TooltipButton
              onClick={handleAutoLayout}
              disabled={nodes.length === 0}
              tooltip={t.autoLayoutTooltip}
              shortcut="Alt+L"
              isDark={isDark}
            >
              <Sparkles className="w-4 h-4" />
            </TooltipButton>
          )}

          <div
            className={`h-4 w-[1px] mx-1 ${
              isDark ? "bg-white/10" : "bg-slate-200"
            }`}
          />

          <TooltipButton
            onClick={toggleWireLabels}
            tooltip={showWireLabels ? t.wireLabelsHideTooltip : t.wireLabelsShowTooltip}
            active={showWireLabels}
            isDark={isDark}
          >
            <Hash className="w-4 h-4" />
          </TooltipButton>

          {!isReadOnlyViewer && (
            <TooltipButton
              onClick={() => setShowRenumberModal(true)}
              tooltip={t.renumberTooltip}
              isDark={isDark}
            >
              <GitCommit className="w-4 h-4" />
            </TooltipButton>
          )}

          <div
            className={`h-4 w-[1px] mx-0.5 ${
              isDark ? "bg-white/10" : "bg-zinc-200"
            }`}
          />

          <TooltipButton
            onClick={() => setIsPreferencesOpen(!isPreferencesOpen)}
            tooltip={locale === "id" ? "Preferensi Tampilan" : "View Preferences"}
            active={isPreferencesOpen}
            isDark={isDark}
          >
            <SlidersHorizontal className="w-4 h-4" />
          </TooltipButton>

          <TooltipButton
            onClick={toggleControlPanel}
            tooltip={locale === "id" ? "Panel Kontrol Langsung" : "Live Control Panel"}
            active={isControlPanelOpen}
            isDark={isDark}
          >
            <LayoutGrid className="w-4 h-4" />
          </TooltipButton>

          {onToggleSearch && (
            <TooltipButton
              onClick={onToggleSearch}
              tooltip={locale === "id" ? "Cari Komponen" : "Find Component"}
              shortcut="Ctrl+F"
              active={isSearchOpen}
              isDark={isDark}
            >
              <Search className="w-4 h-4" />
            </TooltipButton>
          )}
        </div>

        {/* Mobile Overflow Menu (3-dot button collapsing secondary tools) */}
        <div className="flex sm:hidden items-center">
          <Dropdown
            isOpen={mobileMoreOpen}
            onClose={() => setMobileMoreOpen(false)}
            align="right"
            widthClassName="w-52"
            trigger={
              <button
                type="button"
                onClick={() => setMobileMoreOpen((prev) => !prev)}
                className={`p-2 rounded-xl transition-all cursor-pointer ${
                  mobileMoreOpen
                    ? isDark
                      ? "bg-white/15 text-white"
                      : "bg-slate-200 text-slate-900"
                    : isDark
                    ? "text-zinc-300 hover:text-white hover:bg-white/10"
                    : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                }`}
                title={locale === "id" ? "Menu Lainnya" : "More Tools"}
              >
                <MoreVertical className="w-4 h-4" />
              </button>
            }
          >
            {!isReadOnlyViewer && (
              <DropdownItem
                icon={<Sparkles className="w-4 h-4" />}
                disabled={nodes.length === 0}
                shortcut="Alt+L"
                onClick={() => {
                  handleAutoLayout();
                  setMobileMoreOpen(false);
                }}
              >
                {t.autoLayoutTooltip}
              </DropdownItem>
            )}
            <DropdownItem
              icon={<Hash className="w-4 h-4" />}
              checked={showWireLabels}
              onClick={() => {
                toggleWireLabels();
                setMobileMoreOpen(false);
              }}
            >
              {showWireLabels ? t.wireLabelsHideTooltip : t.wireLabelsShowTooltip}
            </DropdownItem>
            {!isReadOnlyViewer && (
              <DropdownItem
                icon={<GitCommit className="w-4 h-4" />}
                onClick={() => {
                  setShowRenumberModal(true);
                  setMobileMoreOpen(false);
                }}
              >
                {t.renumberTooltip}
              </DropdownItem>
            )}
            <DropdownItem
              icon={<LayoutGrid className="w-4 h-4" />}
              checked={isControlPanelOpen}
              onClick={() => {
                toggleControlPanel();
                setMobileMoreOpen(false);
              }}
            >
              {locale === "id" ? "Panel Kontrol Langsung" : "Live Control Panel"}
            </DropdownItem>
            {onToggleSearch && (
              <DropdownItem
                icon={<Search className="w-4 h-4" />}
                checked={isSearchOpen}
                shortcut="Ctrl+F"
                onClick={() => {
                  onToggleSearch();
                  setMobileMoreOpen(false);
                }}
              >
                {locale === "id" ? "Cari Komponen" : "Find Component"}
              </DropdownItem>
            )}
          </Dropdown>
        </div>
      </div>
      <RenumberWiresModal
        isOpen={showRenumberModal}
        onClose={() => setShowRenumberModal(false)}
      />
    </div>
  );
};
