"use client";

import React, { useState, useEffect, useMemo, useRef, useCallback } from "react";
import { Search, ChevronUp, ChevronDown, X } from "lucide-react";
import { CircuitNode } from "@/engine/types";

export interface CanvasSearchBarProps {
  isOpen: boolean;
  onClose: () => void;
  nodes: CircuitNode[];
  isDark: boolean;
  locale: "en" | "id";
  onSelectMatch: (node: CircuitNode) => void;
  focusTrigger?: number;
}

/**
 * Filter canvas nodes by tag, comment, name, or componentId (case-insensitive).
 */
export function filterMatchingNodes(nodes: CircuitNode[], query: string): CircuitNode[] {
  const q = query.trim().toLowerCase();
  if (!q) return [];

  return nodes.filter((node) => {
    const fields = [node.tag, node.comment, node.name, node.componentId];
    return fields.some((field) => typeof field === "string" && field.toLowerCase().includes(q));
  });
}

export const CanvasSearchBar: React.FC<CanvasSearchBarProps> = ({
  isOpen,
  onClose,
  nodes,
  isDark,
  locale,
  onSelectMatch,
  focusTrigger = 0,
}) => {
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const onSelectMatchRef = useRef(onSelectMatch);

  useEffect(() => {
    onSelectMatchRef.current = onSelectMatch;
  }, [onSelectMatch]);

  const matches = useMemo(() => filterMatchingNodes(nodes, query), [nodes, query]);

  // Auto-focus and select existing text whenever opened or Ctrl/Cmd+F is pressed again
  useEffect(() => {
    if (!isOpen) return;
    const raf = requestAnimationFrame(() => {
      inputRef.current?.focus();
      inputRef.current?.select();
    });
    return () => cancelAnimationFrame(raf);
  }, [isOpen, focusTrigger]);

  // Reset to first match when query changes and auto-select if a match exists
  useEffect(() => {
    if (!isOpen) return;
    if (!query.trim()) {
      setActiveIndex(0);
      return;
    }
    setActiveIndex(0);
    if (matches.length > 0) {
      onSelectMatchRef.current(matches[0]);
    }
    // Only re-run when query changes or bar opens, not on every node mutation
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, isOpen]);

  // Clamp activeIndex if matches shrink while search is open
  useEffect(() => {
    if (matches.length === 0) {
      setActiveIndex(0);
    } else if (activeIndex >= matches.length) {
      setActiveIndex(matches.length - 1);
    }
  }, [matches.length, activeIndex]);

  const handleNext = useCallback(() => {
    if (matches.length === 0) return;
    const nextIdx = (activeIndex + 1) % matches.length;
    setActiveIndex(nextIdx);
    onSelectMatchRef.current(matches[nextIdx]);
  }, [matches, activeIndex]);

  const handlePrev = useCallback(() => {
    if (matches.length === 0) return;
    const prevIdx = (activeIndex - 1 + matches.length) % matches.length;
    setActiveIndex(prevIdx);
    onSelectMatchRef.current(matches[prevIdx]);
  }, [matches, activeIndex]);

  if (!isOpen) return null;

  const placeholder =
    locale === "id" ? "Cari komponen, tag, komentar..." : "Search component, tag, comment...";

  const counterText = matches.length > 0 ? `${activeIndex + 1}/${matches.length}` : "0/0";

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onPointerDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`absolute top-3 right-3 z-40 flex items-center gap-1 px-2.5 py-1.5 rounded-xl border backdrop-blur-md transition-all select-none animate-in fade-in slide-in-from-top-2 duration-150 ${
        isDark
          ? "bg-[#0f0f0f]/95 border-white/10 text-zinc-200 shadow-[0_6px_20px_rgba(0,0,0,0.45)]"
          : "bg-white/98 border-zinc-200/85 text-zinc-800 shadow-[0_4px_16px_rgba(9,9,11,0.08)]"
      }`}
    >
      <Search className="w-3.5 h-3.5 text-muted-foreground shrink-0 mr-0.5" />
      <input
        ref={inputRef}
        type="text"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            e.preventDefault();
            e.stopPropagation();
            onClose();
          } else if (e.key === "Enter") {
            e.preventDefault();
            e.stopPropagation();
            if (e.shiftKey) handlePrev();
            else handleNext();
          } else if (e.key === "ArrowDown") {
            e.preventDefault();
            e.stopPropagation();
            handleNext();
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            e.stopPropagation();
            handlePrev();
          }
        }}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`w-36 sm:w-48 bg-transparent text-xs outline-none ${
          isDark
            ? "text-zinc-100 placeholder:text-zinc-500"
            : "text-zinc-900 placeholder:text-zinc-400"
        }`}
      />
      <span
        data-testid="canvas-search-counter"
        className={`font-mono text-[11px] tabular-nums px-1.5 text-center min-w-[2.5rem] shrink-0 ${
          query.trim() && matches.length === 0
            ? "text-red-500"
            : isDark
            ? "text-zinc-400"
            : "text-zinc-500"
        }`}
      >
        {counterText}
      </span>
      <div className={`h-4 w-px mx-0.5 shrink-0 ${isDark ? "bg-white/10" : "bg-zinc-200"}`} />
      <button
        type="button"
        onClick={handlePrev}
        disabled={matches.length === 0}
        aria-label={locale === "id" ? "Hasil sebelumnya" : "Previous match"}
        title={locale === "id" ? "Sebelumnya (↑ / Shift+Enter)" : "Previous (↑ / Shift+Enter)"}
        className={`p-1 rounded-lg transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none ${
          isDark ? "hover:bg-white/10 text-zinc-300" : "hover:bg-zinc-100 text-zinc-700"
        }`}
      >
        <ChevronUp className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={handleNext}
        disabled={matches.length === 0}
        aria-label={locale === "id" ? "Hasil berikutnya" : "Next match"}
        title={locale === "id" ? "Berikutnya (↓ / Enter)" : "Next (↓ / Enter)"}
        className={`p-1 rounded-lg transition-colors cursor-pointer disabled:opacity-30 disabled:pointer-events-none ${
          isDark ? "hover:bg-white/10 text-zinc-300" : "hover:bg-zinc-100 text-zinc-700"
        }`}
      >
        <ChevronDown className="w-3.5 h-3.5" />
      </button>
      <button
        type="button"
        onClick={onClose}
        aria-label={locale === "id" ? "Tutup pencarian" : "Close search"}
        title={locale === "id" ? "Tutup (Esc)" : "Close (Esc)"}
        className={`p-1 rounded-lg transition-colors cursor-pointer ${
          isDark ? "hover:bg-white/10 text-zinc-400 hover:text-zinc-100" : "hover:bg-zinc-100 text-zinc-500 hover:text-zinc-900"
        }`}
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  );
};
