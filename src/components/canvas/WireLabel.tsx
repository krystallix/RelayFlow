"use client";

import React, { useState, useRef, useEffect } from "react";
import { useCircuitStore } from "@/store/useCircuitStore";

interface WireLabelProps {
  wireId: string | number;
  label: string;
  x: number;
  y: number;
  orientation: "horizontal" | "vertical";
  isHot?: boolean;
  isSelected?: boolean;
}

export const WireLabel: React.FC<WireLabelProps> = React.memo(({
  wireId,
  label,
  x,
  y,
  orientation,
  isHot = false,
  isSelected = false,
}) => {
  const theme = useCircuitStore((s) => s.theme);
  const updateWireLabel = useCircuitStore((s) => s.updateWireLabel);
  const isSimulating = useCircuitStore((s) => s.isSimulating);
  const wireNumberSize = useCircuitStore((s) => s.canvasPreferences.wireNumberSize);
  const wireThickness = useCircuitStore((s) => s.canvasPreferences.wireThickness);
  const highContrastBadges = useCircuitStore((s) => s.canvasPreferences.highContrastBadges);
  const isDark = theme === "dark";

  const [isEditing, setIsEditing] = useState(false);
  const [editValue, setEditValue] = useState(label);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setEditValue(label);
  }, [label]);

  useEffect(() => {
    if (isEditing) {
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isEditing]);

  const handleDoubleClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (isSimulating) return;
    setIsEditing(true);
  };

  const handleBlur = () => {
    setIsEditing(false);
    updateWireLabel(wireId, editValue);
  };

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === "Enter") {
      e.stopPropagation();
      inputRef.current?.blur();
    } else if (e.key === "Escape") {
      e.stopPropagation();
      setEditValue(label);
      setIsEditing(false);
    }
  };

  // Badge positioning strictly OUTSIDE the wire so it never collides with the cable:
  // - Horizontal wire: bottom-aligned ABOVE the wire with a clear gap
  // - Vertical wire: left-aligned to the RIGHT of the wire with a clear gap
  const halfWire = (typeof wireThickness === "number" ? wireThickness : 3) / 2;
  const effectiveFontSize = typeof wireNumberSize === "number" ? wireNumberSize : 13;

  const badgeBg = !highContrastBadges
    ? isDark
      ? "bg-[#070707]/80 text-zinc-400 border-transparent"
      : "bg-white/85 text-zinc-500 border-transparent"
    : isDark
    ? isHot
      ? "bg-amber-950/95 text-amber-300 border-amber-500/80 shadow-[0_0_8px_rgba(245,158,11,0.5)]"
      : isSelected
      ? "bg-zinc-900/95 text-cyan-300 border-cyan-400/80 shadow-[0_0_8px_rgba(6,182,212,0.4)]"
      : "bg-zinc-900/90 text-zinc-300 border-white/10 hover:border-white/30 hover:text-white"
    : isHot
    ? "bg-amber-50 text-amber-800 border-amber-400 shadow-2xs"
    : isSelected
    ? "bg-cyan-50 text-cyan-800 border-cyan-400 shadow-2xs"
    : "bg-zinc-100/95 text-zinc-500 border-zinc-200/70 hover:border-zinc-400 hover:text-zinc-900";

  const foX = orientation === "horizontal" ? x - 50 : x + halfWire + 6;
  const foY = orientation === "horizontal" ? y - halfWire - 26 : y - 12;
  const foWidth = orientation === "horizontal" ? 100 : 90;
  const foHeight = orientation === "horizontal" ? 22 : 24;

  return (
    <foreignObject
      x={foX}
      y={foY}
      width={foWidth}
      height={foHeight}
      className="overflow-visible pointer-events-auto select-none"
    >
      <div
        className={`w-full h-full flex ${
          orientation === "horizontal"
            ? "items-end justify-center"
            : "items-center justify-start"
        }`}
      >
        {isEditing ? (
          <input
            ref={inputRef}
            type="text"
            value={editValue}
            onChange={(e) => setEditValue(e.target.value)}
            onBlur={handleBlur}
            onKeyDown={handleKeyDown}
            style={{ fontSize: `${effectiveFontSize}px` }}
            className="w-14 h-4 px-1 font-mono font-bold text-center rounded border bg-black text-amber-300 border-amber-400 focus:outline-none"
          />
        ) : (
          <div
            onDoubleClick={handleDoubleClick}
            title={`Wire Net #${label} (Double-click to rename)`}
            style={{ fontSize: `${effectiveFontSize}px` }}
            className={`cursor-pointer px-1.5 py-0.5 rounded font-mono font-bold border transition-all duration-150 leading-tight ${badgeBg}`}
          >
            {label}
          </div>
        )}
      </div>
    </foreignObject>
  );
});
