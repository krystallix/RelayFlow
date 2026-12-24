"use client";

import React, { useState, useEffect } from "react";
import { useCircuitStore } from "@/store/useCircuitStore";
import { useAuthStore } from "@/store/useAuthStore";
import {
  Scan,
  ZoomIn,
  ZoomOut,
  Grid2x2,
  Gauge,
  Map as MapIcon,
} from "lucide-react";
import { Tooltip, TooltipTrigger, TooltipContent, Separator } from "@/components/ui";

interface StatusFooterProps {
  zoomScale: number;
  panOffset: { x: number; y: number };
  onZoomIn?: () => void;
  onZoomOut?: () => void;
  onResetZoom?: () => void;
  onZoomToFit?: () => void;
  showMiniMap: boolean;
  onToggleMiniMap: () => void;
  probeActive: boolean;
  onToggleProbe: () => void;
}

interface FooterIconButtonProps {
  onClick: () => void;
  disabled?: boolean;
  tooltip: string;
  active?: boolean;
  isDark: boolean;
  children: React.ReactNode;
}

const FooterIconButton: React.FC<FooterIconButtonProps> = ({
  onClick,
  disabled = false,
  tooltip,
  active = false,
  children,
}) => {
  const colorClasses = active
    ? "bg-secondary text-foreground"
    : "text-muted-foreground hover:text-foreground hover:bg-secondary";

  return (
    <Tooltip>
      <TooltipTrigger
        type="button"
        onClick={onClick}
        disabled={disabled}
        aria-label={tooltip}
        className={`h-7 w-7 rounded-md transition-colors flex items-center justify-center disabled:opacity-25 disabled:pointer-events-none select-none cursor-pointer ${colorClasses}`}
      >
        {children}
      </TooltipTrigger>
      {!disabled && (
        <TooltipContent side="top" sideOffset={8}>
          {tooltip}
        </TooltipContent>
      )}
    </Tooltip>
  );
};

export const StatusFooter: React.FC<StatusFooterProps> = ({
  zoomScale,
  panOffset,
  onZoomIn,
  onZoomOut,
  onResetZoom,
  onZoomToFit,
  showMiniMap,
  onToggleMiniMap,
  probeActive,
  onToggleProbe,
}) => {
  const theme = useCircuitStore((s) => s.theme);
  const locale = useCircuitStore((s) => s.locale);
  const isReadOnlyViewer = useCircuitStore((s) => s.isReadOnlyViewer);
  const showGrid = useCircuitStore((s) => s.canvasPreferences.showGrid);
  const pageViewEnabled = useCircuitStore((s) => s.pageViewEnabled);
  const togglePageView = useCircuitStore((s) => s.togglePageView);
  const isCloudSynced = useCircuitStore((s) => s.isCloudSynced);
  const wireCount = useCircuitStore((s) => s.wires.length);
  const user = useAuthStore((s) => s.user);

  const [cursorCoords, setCursorCoords] = useState<{ x: number; y: number }>({
    x: Math.round(-panOffset.x / zoomScale),
    y: Math.round(-panOffset.y / zoomScale),
  });

  useEffect(() => {
    const handlePointerMove = (e: PointerEvent) => {
      const worldX = Math.round((e.clientX - panOffset.x) / zoomScale);
      const worldY = Math.round((e.clientY - 56 - panOffset.y) / zoomScale);
      setCursorCoords({ x: worldX, y: worldY });
    };
    window.addEventListener("pointermove", handlePointerMove, { passive: true });
    return () => window.removeEventListener("pointermove", handlePointerMove);
  }, [panOffset.x, panOffset.y, zoomScale]);

  const isDark = theme === "dark";
  const isId = locale === "id";

  const saveLabel = isReadOnlyViewer
    ? "VIEW ONLY"
    : user
    ? isCloudSynced
      ? "AUTO-SAVED"
      : "SAVING..."
    : "AUTO-SAVED";

  return (
    <footer
      className={`hidden md:grid h-9 shrink-0 border-t px-4 grid-cols-[1fr_auto_1fr] items-center gap-3 select-none z-40 transition-colors duration-150 ${
        isDark
          ? "bg-[#0a0a0a] border-white/[0.08] text-zinc-400"
          : "bg-white border-zinc-200/90 text-zinc-500"
      }`}
    >
      {/* Left: Live Coordinates | Grid & Snap */}
      <div className="flex items-center gap-3 font-mono text-[11px] tracking-[0.06em] uppercase tabular-nums justify-self-start min-w-0">
        <span className="min-w-[74px] text-zinc-500 dark:text-zinc-400">
          {cursorCoords.x} × {cursorCoords.y}
        </span>
        <span className={`h-3.5 w-px shrink-0 ${isDark ? "bg-white/12" : "bg-zinc-200"}`} />
        <span className="truncate">{showGrid ? "GRID 30" : "GRID OFF"}</span>
        <span className="truncate">SNAP ON</span>
        <span className={`h-3.5 w-px shrink-0 ${isDark ? "bg-white/12" : "bg-zinc-200"}`} />
        <span className="truncate">
          {isId ? "KAWAT" : "WIRES"}: {wireCount}
        </span>
      </div>

      {/* Center: Canvas Controls (Icon-Only + Upward Tooltips) */}
      <div className="flex items-center gap-0.5 justify-self-center">
        {onZoomToFit && (
          <FooterIconButton
            onClick={onZoomToFit}
            tooltip={isId ? "Sesuaikan Layar (Zoom to Fit)" : "Zoom to Fit"}
            isDark={isDark}
          >
            <Scan className="w-3.5 h-3.5" />
          </FooterIconButton>
        )}

        <span className={`h-3.5 w-px mx-1 shrink-0 ${isDark ? "bg-white/12" : "bg-zinc-200"}`} />

        <FooterIconButton
          onClick={togglePageView}
          tooltip={isId ? "Tampilan Halaman (Page View)" : "Page View"}
          active={pageViewEnabled}
          isDark={isDark}
        >
          <Grid2x2 className="w-3.5 h-3.5" />
        </FooterIconButton>

        <FooterIconButton
          onClick={onToggleProbe}
          tooltip={isId ? "Probe Tegangan Virtual" : "Virtual Probe HUD"}
          active={probeActive}
          isDark={isDark}
        >
          <Gauge className="w-3.5 h-3.5" />
        </FooterIconButton>

        <FooterIconButton
          onClick={onToggleMiniMap}
          tooltip={isId ? "Navigator Mini-Map" : "Navigator Mini-Map"}
          active={showMiniMap}
          isDark={isDark}
        >
          <MapIcon className="w-3.5 h-3.5" />
        </FooterIconButton>
      </div>

      {/* Right: Zoom Out / % / Zoom In | Save Status */}
      <div className="flex items-center gap-2 font-mono text-[11px] tracking-[0.06em] uppercase tabular-nums justify-self-end">
        <div className="flex items-center gap-0.5">
          {onZoomOut && (
            <FooterIconButton
              onClick={onZoomOut}
              tooltip={isId ? "Perkecil (Zoom Out)" : "Zoom Out"}
              isDark={isDark}
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </FooterIconButton>
          )}
          <button
            type="button"
            onClick={onResetZoom}
            className={`px-1.5 h-7 rounded-md transition-colors cursor-pointer ${
              isDark ? "hover:text-white hover:bg-white/10" : "hover:text-zinc-900 hover:bg-zinc-100"
            }`}
            title={isId ? "Reset Zoom ke 100%" : "Reset Zoom to 100%"}
          >
            {Math.round(zoomScale * 100)}%
          </button>
          {onZoomIn && (
            <FooterIconButton
              onClick={onZoomIn}
              tooltip={isId ? "Perbesar (Zoom In)" : "Zoom In"}
              isDark={isDark}
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </FooterIconButton>
          )}
        </div>
        <span className={`h-3.5 w-px shrink-0 ${isDark ? "bg-white/12" : "bg-zinc-200"}`} />
        <span>{saveLabel}</span>
      </div>
    </footer>
  );
};
