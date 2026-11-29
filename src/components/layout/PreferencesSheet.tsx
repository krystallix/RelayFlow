"use client";

import React, { useState, useEffect } from "react";
import { useCircuitStore } from "@/store/useCircuitStore";
import { SlidersHorizontal, ChevronUp, ChevronDown } from "lucide-react";
import {
  Button,
  Checkbox,
  SideSheet,
  SideSheetHeader,
  SideSheetBody,
  SideSheetFooter,
} from "@/components/ui";

interface PxInputProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step?: number;
  unit?: string;
  onChange: (val: number) => void;
}

const PxInput: React.FC<PxInputProps> = ({
  label,
  value,
  min,
  max,
  step = 1,
  unit = "px",
  onChange,
}) => {
  const [draft, setDraft] = useState(String(value));

  useEffect(() => {
    setDraft((prev) => {
      const parsed = parseFloat(prev);
      if (!Number.isNaN(parsed) && parsed === value) return prev;
      return String(value);
    });
  }, [value]);

  const clampAndCommit = (raw: string) => {
    const parsed = parseFloat(raw);
    if (Number.isNaN(parsed)) {
      setDraft(String(value));
      return;
    }
    const clamped = Math.min(max, Math.max(min, Math.round(parsed / step) * step));
    const normalized = Math.round(clamped * 10) / 10;
    onChange(normalized);
    setDraft(String(normalized));
  };

  const handleInputChange = (raw: string) => {
    setDraft(raw);
    const trimmed = raw.trim();
    if (trimmed === "" || trimmed.endsWith(".")) return;
    const parsed = parseFloat(trimmed);
    if (Number.isNaN(parsed)) return;
    if (parsed >= min && parsed <= max) {
      const normalized = Math.round(parsed * 10) / 10;
      onChange(normalized);
    } else if (parsed > max) {
      onChange(max);
    }
  };

  const handleStep = (delta: number) => {
    const base = parseFloat(draft);
    const current = Number.isNaN(base) ? value : base;
    const next = Math.min(max, Math.max(min, Math.round((current + delta) * 10) / 10));
    onChange(next);
    setDraft(String(next));
  };

  const atMax = value >= max;
  const atMin = value <= min;

  return (
    <div className="flex items-center justify-between py-1.5 gap-3">
      <span className="text-[13px] font-normal text-zinc-700 dark:text-zinc-300 truncate">
        {label}
      </span>

      <div className="flex items-center w-[104px] h-8 pl-2.5 pr-0.5 rounded-lg border border-zinc-200/90 dark:border-white/15 bg-white dark:bg-white/[0.04] focus-within:border-zinc-400 dark:focus-within:border-white/35 transition-colors shrink-0 overflow-hidden">
        <input
          type="text"
          inputMode="decimal"
          value={draft}
          onChange={(e) => handleInputChange(e.target.value)}
          onBlur={() => clampAndCommit(draft)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.stopPropagation();
              clampAndCommit(draft);
              e.currentTarget.blur();
            } else if (e.key === "ArrowUp") {
              e.preventDefault();
              e.stopPropagation();
              handleStep(step);
            } else if (e.key === "ArrowDown") {
              e.preventDefault();
              e.stopPropagation();
              handleStep(-step);
            }
          }}
          aria-label={label}
          className="w-full min-w-0 bg-transparent text-[13px] font-mono font-medium text-zinc-900 dark:text-zinc-100 tabular-nums focus:outline-none"
        />
        <span className="text-[11px] font-mono text-zinc-400 dark:text-zinc-500 select-none mx-1 shrink-0">
          {unit}
        </span>
        <div className="flex flex-col border-l border-zinc-200/80 dark:border-white/10 pl-0.5 h-full justify-center shrink-0">
          <button
            type="button"
            tabIndex={-1}
            disabled={atMax}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleStep(step)}
            aria-label={`Increase ${label}`}
            className="flex items-center justify-center w-5 h-3.5 rounded-t text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ChevronUp className="w-3 h-3" />
          </button>
          <button
            type="button"
            tabIndex={-1}
            disabled={atMin}
            onMouseDown={(e) => e.preventDefault()}
            onClick={() => handleStep(-step)}
            aria-label={`Decrease ${label}`}
            className="flex items-center justify-center w-5 h-3.5 rounded-b text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 dark:text-zinc-400 dark:hover:text-white dark:hover:bg-white/10 disabled:opacity-30 disabled:pointer-events-none transition-colors cursor-pointer"
          >
            <ChevronDown className="w-3 h-3" />
          </button>
        </div>
      </div>
    </div>
  );
};

export const PreferencesSheet: React.FC = React.memo(() => {
  const isPreferencesOpen = useCircuitStore((s) => s.isPreferencesOpen);
  const setIsPreferencesOpen = useCircuitStore((s) => s.setIsPreferencesOpen);
  const preferences = useCircuitStore((s) => s.canvasPreferences);
  const updatePreferences = useCircuitStore((s) => s.updateCanvasPreferences);
  const resetPreferences = useCircuitStore((s) => s.resetCanvasPreferences);
  const locale = useCircuitStore((s) => s.locale);

  const isId = locale === "id";

  return (
    <SideSheet
      isOpen={isPreferencesOpen}
      onClose={() => setIsPreferencesOpen(false)}
      side="right"
      modal={false}
      widthClassName="w-full sm:w-[340px] md:w-[356px]"
      className="bg-white text-zinc-950 border-zinc-200/80 dark:bg-[#0a0a0a] dark:text-zinc-100 dark:border-white/10 select-none pointer-events-auto"
    >
      <SideSheetHeader
        title={isId ? "Preferensi Tampilan" : "View Preferences"}
        icon={<SlidersHorizontal className="w-4 h-4" />}
        onClose={() => setIsPreferencesOpen(false)}
      />

      <SideSheetBody className="space-y-0 divide-y divide-zinc-100 dark:divide-white/10 py-1">
        {/* Section: Labels & Typography */}
        <section className="py-4 space-y-2.5">
          <h3 className="font-mono text-[10.5px] font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-[0.14em]">
            {isId ? "Label & Tipografi" : "Labels & Typography"}
          </h3>

          <div className="space-y-1">
            <PxInput
              label={isId ? "Ukuran Nomor Kawat" : "Wire Label Size"}
              value={typeof preferences.wireNumberSize === "number" ? preferences.wireNumberSize : 13}
              min={7}
              max={16}
              step={1}
              unit="px"
              onChange={(val) => updatePreferences({ wireNumberSize: val })}
            />

            <PxInput
              label={isId ? "Ukuran Tag Komponen" : "Component Tag Size"}
              value={typeof preferences.componentTagSize === "number" ? preferences.componentTagSize : 13}
              min={8}
              max={22}
              step={1}
              unit="px"
              onChange={(val) => updatePreferences({ componentTagSize: val })}
            />

            <PxInput
              label={isId ? "Ukuran Teks Komentar" : "Comment Text Size"}
              value={typeof preferences.commentTextSize === "number" ? preferences.commentTextSize : 13}
              min={8}
              max={18}
              step={1}
              unit="px"
              onChange={(val) => updatePreferences({ commentTextSize: val })}
            />
          </div>

          <div className="pt-1 space-y-0.5">
            <Checkbox
              id="pref-show-comment"
              checked={preferences.showCommentText}
              onChange={(checked) => updatePreferences({ showCommentText: checked })}
              label={
                isId
                  ? "Tampilkan catatan deskripsi di bawah tag komponen"
                  : "Display description notes below component tags"
              }
            />
            <Checkbox
              id="pref-high-contrast"
              checked={preferences.highContrastBadges}
              onChange={(checked) => updatePreferences({ highContrastBadges: checked })}
              label={
                isId
                  ? "Tampilkan kotak latar pada nomor kawat dan tag komponen"
                  : "Show background box on wire numbers and component tags"
              }
            />
          </div>
        </section>

        {/* Section: Wires & Connections */}
        <section className="py-4 space-y-2.5">
          <h3 className="font-mono text-[10.5px] font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-[0.14em]">
            {isId ? "Kawat & Sambungan" : "Wires & Connections"}
          </h3>

          <PxInput
            label={isId ? "Ketebalan Garis Kawat" : "Wire Line Thickness"}
            value={Math.max(3, typeof preferences.wireThickness === "number" ? preferences.wireThickness : 3)}
            min={3}
            max={6}
            step={0.5}
            unit="px"
            onChange={(val) => updatePreferences({ wireThickness: Math.max(3, val) })}
          />

          <div className="pt-1 space-y-0.5">
            <Checkbox
              id="pref-terminal-pins"
              checked={preferences.showTerminalPinsAlways}
              onChange={(checked) => updatePreferences({ showTerminalPinsAlways: checked })}
              label={
                isId
                  ? "Selalu tampilkan nomor pin terminal (A1/A2, 13/14)"
                  : "Keep terminal port numbers visible at all times"
              }
            />
            <Checkbox
              id="pref-highlight-crossings"
              checked={preferences.highlightCrossings}
              onChange={(checked) => updatePreferences({ highlightCrossings: checked })}
              label={
                isId
                  ? "Gambarkan lengkungan lompatan saat kawat bersilangan"
                  : "Render bridge arc jump when wires cross"
              }
            />
            <Checkbox
              id="pref-blue-neutral-wires"
              checked={preferences.blueNeutralWires}
              onChange={(checked) => updatePreferences({ blueNeutralWires: checked })}
              label={
                isId
                  ? "Tampilkan kabel netral / return berwarna biru saat simulasi"
                  : "Render active neutral / return wires in blue during simulation"
              }
            />
          </div>
        </section>

        {/* Section: Canvas Grid */}
        <section className="py-4 space-y-2.5">
          <h3 className="font-mono text-[10.5px] font-medium text-zinc-400 dark:text-zinc-500 uppercase tracking-[0.14em]">
            {isId ? "Kisi Kanvas (Grid)" : "Canvas Grid"}
          </h3>

          <div className="space-y-0.5">
            <Checkbox
              id="pref-show-grid"
              checked={preferences.showGrid}
              onChange={(checked) => updatePreferences({ showGrid: checked })}
              label={isId ? "Tampilkan Grid" : "Show Grid"}
            />
            <Checkbox
              id="pref-show-major-grid"
              checked={preferences.showGrid && preferences.showMajorGrid}
              disabled={!preferences.showGrid}
              onChange={(checked) => updatePreferences({ showMajorGrid: checked })}
              label="Major Grid (3×3)"
            />
            <Checkbox
              id="pref-show-sub-grid"
              checked={preferences.showGrid && preferences.showSubGrid}
              disabled={!preferences.showGrid}
              onChange={(checked) => updatePreferences({ showSubGrid: checked })}
              label="Sub Grid"
            />
          </div>
        </section>
      </SideSheetBody>

      <SideSheetFooter>
        <Button
          variant="outline"
          size="sm"
          onClick={resetPreferences}
          className="h-9 px-3.5 rounded-lg border-zinc-200/90 bg-white hover:bg-zinc-50 text-zinc-700 dark:border-white/15 dark:bg-transparent dark:text-zinc-200 dark:hover:bg-white/5 font-medium"
        >
          {isId ? "Kembalikan Bawaan" : "Reset Default"}
        </Button>

        <Button
          variant="primary"
          size="sm"
          onClick={() => setIsPreferencesOpen(false)}
          className="h-9 px-5 rounded-lg bg-zinc-950 hover:bg-zinc-800 text-white dark:bg-white dark:hover:bg-zinc-200 dark:text-zinc-950 font-semibold"
        >
          {isId ? "Selesai" : "Done"}
        </Button>
      </SideSheetFooter>
    </SideSheet>
  );
});

PreferencesSheet.displayName = "PreferencesSheet";
