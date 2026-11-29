"use client";

import React, { useState, useEffect, useRef } from "react";
import {
  RotateCw,
  RotateCcw,
  FlipHorizontal2,
  FlipVertical2,
  CopyPlus,
  Trash2,
  Check,
  Sparkles,
  Tag as TagIcon,
  Pencil,
  Clock,
  Lock,
  Unlock,
} from "lucide-react";
import { CircuitNode } from "@/engine/types";
import catalogData from "@/constants/components-catalog.json";
import { useCircuitStore } from "@/store/useCircuitStore";
import { useModifierKey } from "@/utils/platform";

const catalog = catalogData as Record<string, any>;

interface NodePopoverProps {
  node: CircuitNode;
  isDark: boolean;
  placement?: "top" | "bottom";
  isEditing?: boolean;
  onEditingChange?: (isEditing: boolean) => void;
  onRotateRight: () => void;
  onRotateLeft: () => void;
  onFlipHorizontal?: () => void;
  onFlipVertical?: () => void;
  onDuplicate: () => void;
  onToggleLock?: () => void;
  onDelete: () => void;
}

export const NodePopover: React.FC<NodePopoverProps> = ({
  node,
  isDark,
  isEditing: externalIsEditing,
  onEditingChange,
  onRotateRight,
  onRotateLeft,
  onFlipHorizontal,
  onFlipVertical,
  onDuplicate,
  onToggleLock,
  onDelete,
}) => {
  const [internalIsEditing, setInternalIsEditing] = useState(false);
  const isEditing = externalIsEditing !== undefined ? externalIsEditing : internalIsEditing;

  const setIsEditing = (val: boolean) => {
    setInternalIsEditing(val);
    onEditingChange?.(val);
  };

  const tagInputRef = useRef<HTMLInputElement>(null);

  const [tagValue, setTagValue] = useState(node.tag || "");
  const [commentValue, setCommentValue] = useState(node.comment || "");
  const [timeValue, setTimeValue] = useState<number>(node.valueTimeOn ?? 3);
  const [lampColor, setLampColor] = useState<"red" | "green" | "yellow" | "blue" | "white">(
    node.lampColor || "green"
  );
  const [buttonColor, setButtonColor] = useState<"red" | "green" | "yellow" | "blue" | "white" | "black">(
    node.buttonColor || (node.componentId === "panelButtonMomentary" ? "green" : "black")
  );
  const modKey = useModifierKey();

  const updateNodeData = useCircuitStore((state) => state.updateNodeData);
  const comp = catalog[node.componentId];
  const isTimerCoil =
    node.componentId.includes("Delay") ||
    comp?.tagType === "timerCoils" ||
    comp?.timerType !== undefined;
  const isPanelLamp = node.componentId === "panelLamp";
  const isPanelButton =
    node.componentId === "panelButtonMomentary" || node.componentId === "panelButtonLatching";

  useEffect(() => {
    setTagValue(node.tag || "");
    setCommentValue(node.comment || "");
    setTimeValue((node.valueTimeOn || node.valueTimeOff) ?? 3);
    setLampColor(node.lampColor || "green");
    setButtonColor(node.buttonColor || (node.componentId === "panelButtonMomentary" ? "green" : "black"));
  }, [node.tag, node.comment, node.valueTimeOn, node.valueTimeOff, node.lampColor, node.buttonColor, node.componentId]);

  useEffect(() => {
    if (isEditing) {
      const timer = setTimeout(() => {
        tagInputRef.current?.focus();
        tagInputRef.current?.select();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isEditing]);

  const handleDuplicate = (e: React.MouseEvent) => {
    e.stopPropagation();
    onDuplicate();
  };

  const handleCancelEdit = () => {
    setTagValue(node.tag || "");
    setCommentValue(node.comment || "");
    setTimeValue((node.valueTimeOn || node.valueTimeOff) ?? 3);
    setLampColor(node.lampColor || "green");
    setButtonColor(node.buttonColor || (node.componentId === "panelButtonMomentary" ? "green" : "black"));
    setIsEditing(false);
  };

  const handleSaveEdit = (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    updateNodeData(node.id, {
      tag: tagValue.trim() || null,
      comment: commentValue.trim() || null,
      valueTimeOn: isTimerCoil ? Number(timeValue) : undefined,
      valueTimeOff: isTimerCoil ? Number(timeValue) : undefined,
      lampColor: isPanelLamp ? lampColor : undefined,
      buttonColor: isPanelButton ? buttonColor : undefined,
    });
    setIsEditing(false);
  };

  const isLocked = Boolean(node.locked);

  return (
    <div
      onMouseDown={(e) => e.stopPropagation()}
      onTouchStart={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className={`relative flex flex-col gap-1.5 p-1 rounded-xl shadow-lg backdrop-blur-md border select-none transition-all duration-150 animate-in fade-in zoom-in-95 ${
        isDark
          ? "bg-[#111111]/95 border-white/15 text-zinc-300 shadow-[0_8px_24px_rgba(0,0,0,0.6)]"
          : "bg-white/98 border-zinc-200/90 text-zinc-600 shadow-[0_6px_20px_rgba(9,9,11,0.08)]"
      }`}
    >
      {/* Main Compact Action Dock */}
      <div className="flex items-center gap-0.5">
        {/* 1. Edit Tag / Comment Trigger */}
        <button
          type="button"
          onClick={() => setIsEditing(!isEditing)}
          className={`flex items-center gap-1.5 px-2 py-1 rounded-lg text-xs font-mono font-medium max-w-[130px] truncate cursor-pointer transition-colors ${
            isEditing
              ? isDark
                ? "bg-white/15 text-white"
                : "bg-zinc-100 text-zinc-900"
              : isDark
              ? "text-zinc-300 hover:text-white hover:bg-white/10"
              : "text-zinc-600 hover:text-zinc-900 hover:bg-zinc-100"
          }`}
          title="Edit Tag / Comment"
        >
          <Pencil className="w-3.5 h-3.5 opacity-75 shrink-0" />
          <span className="font-medium text-[11px] truncate">
            {node.tag || comp?.name || "Edit"}
          </span>
        </button>

        <div className={`w-[1px] h-4 mx-0.5 ${isDark ? "bg-white/10" : "bg-zinc-200"}`} />

        {/* 1.5 Quick Color Picker for Panel Pilot Lamp (positioned left of Rotate buttons) */}
        {isPanelLamp && (
          <>
            <div className="flex items-center gap-1 px-1">
              {(
                [
                  { id: "red", bg: "bg-red-500", ring: "ring-red-400" },
                  { id: "green", bg: "bg-emerald-500", ring: "ring-emerald-400" },
                  { id: "yellow", bg: "bg-amber-400", ring: "ring-amber-300" },
                  { id: "blue", bg: "bg-blue-500", ring: "ring-blue-400" },
                  { id: "white", bg: "bg-white", ring: "ring-slate-300" },
                ] as const
              ).map((c) => (
                <button
                  key={c.id}
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLampColor(c.id);
                    updateNodeData(node.id, { lampColor: c.id });
                  }}
                  onMouseDown={(e) => e.stopPropagation()}
                  className={`w-4 h-4 rounded-full ${c.bg} border border-black/30 transition-all cursor-pointer ${
                    (node.lampColor || "green") === c.id
                      ? `ring-2 ${c.ring} scale-110 shadow-xs`
                      : "opacity-60 hover:opacity-100 hover:scale-105"
                  }`}
                  title={`Color: ${c.id.toUpperCase()}`}
                  aria-label={c.id}
                />
              ))}
            </div>

            <div className={`w-[1px] h-4 mx-0.5 ${isDark ? "bg-white/10" : "bg-slate-200"}`} />
          </>
        )}

        {/* 1.6 Quick Color Picker for Panel Pushbutton & Switch (left of Rotate buttons) */}
        {isPanelButton && (
          <>
            <div className="flex items-center gap-1 px-1">
              {(
                [
                  { id: "green", bg: "bg-emerald-500", ring: "ring-emerald-400" },
                  { id: "red", bg: "bg-red-500", ring: "ring-red-400" },
                  { id: "yellow", bg: "bg-amber-400", ring: "ring-amber-300" },
                  { id: "blue", bg: "bg-blue-500", ring: "ring-blue-400" },
                  { id: "white", bg: "bg-white", ring: "ring-slate-300" },
                  { id: "black", bg: "bg-zinc-900", ring: "ring-zinc-400" },
                ] as const
              ).map((c) => {
                const currentColor =
                  node.buttonColor ||
                  (node.componentId === "panelButtonMomentary" ? "green" : "black");
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setButtonColor(c.id);
                      updateNodeData(node.id, { buttonColor: c.id });
                    }}
                    onMouseDown={(e) => e.stopPropagation()}
                    className={`w-4 h-4 rounded-full ${c.bg} border border-black/30 transition-all cursor-pointer ${
                      currentColor === c.id
                        ? `ring-2 ${c.ring} scale-110 shadow-xs`
                        : "opacity-60 hover:opacity-100 hover:scale-105"
                    }`}
                    title={`Cap Color: ${c.id.toUpperCase()}`}
                    aria-label={c.id}
                  />
                );
              })}
            </div>

            <div className={`w-[1px] h-4 mx-0.5 ${isDark ? "bg-white/10" : "bg-slate-200"}`} />
          </>
        )}

        {/* 2. Rotate Right */}
        <button
          type="button"
          disabled={isLocked}
          onClick={(e) => {
            e.stopPropagation();
            if (!isLocked) onRotateRight();
          }}
          onMouseDown={(e) => e.stopPropagation()}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            isLocked
              ? "opacity-30 cursor-not-allowed text-zinc-400"
              : isDark
              ? "text-zinc-300 hover:text-white hover:bg-white/10 active:bg-white/15 cursor-pointer"
              : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 active:bg-zinc-200 cursor-pointer"
          }`}
          title={isLocked ? "Locked" : "Rotate Right 90° (CW)"}
          aria-label="Rotate Right"
        >
          <RotateCw className="w-3.5 h-3.5" />
        </button>

        {/* 3. Rotate Left */}
        <button
          type="button"
          disabled={isLocked}
          onClick={(e) => {
            e.stopPropagation();
            if (!isLocked) onRotateLeft();
          }}
          onMouseDown={(e) => e.stopPropagation()}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            isLocked
              ? "opacity-30 cursor-not-allowed text-zinc-400"
              : isDark
              ? "text-zinc-300 hover:text-white hover:bg-white/10 active:bg-white/15 cursor-pointer"
              : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 active:bg-zinc-200 cursor-pointer"
          }`}
          title={isLocked ? "Locked" : "Rotate Left 90° (CCW)"}
          aria-label="Rotate Left"
        >
          <RotateCcw className="w-3.5 h-3.5" />
        </button>

        {/* 3.5 Flip Horizontal */}
        {onFlipHorizontal && (
          <button
            type="button"
            disabled={isLocked}
            onClick={(e) => {
              e.stopPropagation();
              if (!isLocked) onFlipHorizontal();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              isLocked
                ? "opacity-30 cursor-not-allowed text-zinc-400"
                : node.flipX
                ? isDark
                  ? "bg-white/15 text-white cursor-pointer"
                  : "bg-zinc-100 text-zinc-900 cursor-pointer"
                : isDark
                ? "text-zinc-300 hover:text-white hover:bg-white/10 active:bg-white/15 cursor-pointer"
                : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 active:bg-zinc-200 cursor-pointer"
            }`}
            title={isLocked ? "Locked" : "Flip Horizontal"}
            aria-label="Flip Horizontal"
          >
            <FlipHorizontal2 className="w-3.5 h-3.5" />
          </button>
        )}

        {/* 3.6 Flip Vertical */}
        {onFlipVertical && (
          <button
            type="button"
            disabled={isLocked}
            onClick={(e) => {
              e.stopPropagation();
              if (!isLocked) onFlipVertical();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className={`p-1.5 rounded-lg text-xs transition-colors ${
              isLocked
                ? "opacity-30 cursor-not-allowed text-zinc-400"
                : node.flipY
                ? isDark
                  ? "bg-white/15 text-white cursor-pointer"
                  : "bg-zinc-100 text-zinc-900 cursor-pointer"
                : isDark
                ? "text-zinc-300 hover:text-white hover:bg-white/10 active:bg-white/15 cursor-pointer"
                : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 active:bg-zinc-200 cursor-pointer"
            }`}
            title={isLocked ? "Locked" : "Flip Vertical"}
            aria-label="Flip Vertical"
          >
            <FlipVertical2 className="w-3.5 h-3.5" />
          </button>
        )}

        <div className={`w-[1px] h-4 mx-0.5 ${isDark ? "bg-white/10" : "bg-zinc-200"}`} />

        {/* 4. Duplicate */}
        <button
          type="button"
          onClick={handleDuplicate}
          onMouseDown={(e) => e.stopPropagation()}
          className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
            isDark
              ? "text-zinc-300 hover:text-white hover:bg-white/10 active:bg-white/15"
              : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 active:bg-zinc-200"
          }`}
          title={`Duplicate (${modKey}+D)`}
          aria-label="Duplicate"
        >
          <CopyPlus className="w-3.5 h-3.5" />
        </button>

        {/* 5.5 Lock / Unlock Node Position */}
        {onToggleLock && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onToggleLock();
            }}
            onMouseDown={(e) => e.stopPropagation()}
            className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
              isLocked
                ? isDark
                  ? "bg-white text-zinc-950 hover:bg-zinc-200"
                  : "bg-zinc-900 text-white hover:bg-zinc-800"
                : isDark
                ? "text-zinc-300 hover:text-white hover:bg-white/10 active:bg-white/15"
                : "text-zinc-500 hover:text-zinc-900 hover:bg-zinc-100 active:bg-zinc-200"
            }`}
            title={isLocked ? "Unlock Node Position" : "Lock Node Position"}
            aria-label={isLocked ? "Unlock Node" : "Lock Node"}
          >
            {isLocked ? <Lock className="w-3.5 h-3.5" /> : <Unlock className="w-3.5 h-3.5" />}
          </button>
        )}

        <div className={`w-[1px] h-4 mx-0.5 ${isDark ? "bg-white/10" : "bg-zinc-200"}`} />

        {/* 6. Delete */}
        <button
          type="button"
          disabled={isLocked}
          onClick={(e) => {
            e.stopPropagation();
            if (!isLocked) onDelete();
          }}
          onMouseDown={(e) => e.stopPropagation()}
          className={`p-1.5 rounded-lg text-xs transition-colors ${
            isLocked
              ? "opacity-30 cursor-not-allowed text-zinc-400"
              : isDark
              ? "text-zinc-400 hover:text-red-400 hover:bg-red-500/10 cursor-pointer"
              : "text-zinc-500 hover:text-red-600 hover:bg-red-50 cursor-pointer"
          }`}
          title={isLocked ? "Locked — unlock to delete" : "Delete (Del)"}
          aria-label="Delete"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      </div>

      {/* Inline Tag & Comment Editor Dropdown */}
      {isEditing && (
        <form
          onSubmit={handleSaveEdit}
          className={`mt-1 pt-2 border-t flex flex-col gap-1.5 ${
            isDark ? "border-white/10" : "border-slate-200"
          }`}
        >
          <div className="flex items-center gap-1.5">
            <TagIcon className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <input
              ref={tagInputRef}
              type="text"
              placeholder="Tag (e.g. -KM1)"
              value={tagValue}
              onChange={(e) => setTagValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  handleCancelEdit();
                }
              }}
              className={`flex-1 px-2 py-1 rounded-lg text-xs font-mono border focus:outline-none focus:border-zinc-500 ${
                isDark
                  ? "bg-black/40 border-white/10 text-white"
                  : "bg-slate-50 border-slate-300 text-slate-800"
              }`}
              autoFocus
            />
          </div>

          <div className="flex items-center gap-1.5">
            <span className="text-[10px] text-zinc-400 w-3.5 text-center shrink-0">#</span>
            <input
              type="text"
              placeholder="Comment (e.g. Main Motor)"
              value={commentValue}
              onChange={(e) => setCommentValue(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Escape") {
                  e.stopPropagation();
                  handleCancelEdit();
                }
              }}
              className={`flex-1 px-2 py-1 rounded-lg text-xs border focus:outline-none focus:border-zinc-500 ${
                isDark
                  ? "bg-black/40 border-white/10 text-white"
                  : "bg-slate-50 border-slate-300 text-slate-800"
              }`}
            />
          </div>

          {isTimerCoil && (
            <div className="flex items-center gap-1.5">
              <Clock className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
              <input
                type="number"
                min="0.5"
                max="3600"
                step="0.5"
                placeholder="Delay (seconds)"
                value={timeValue}
                onChange={(e) => setTimeValue(parseFloat(e.target.value) || 0)}
                onKeyDown={(e) => {
                  if (e.key === "Escape") {
                    e.stopPropagation();
                    handleCancelEdit();
                  }
                }}
                className={`flex-1 px-2 py-1 rounded-lg text-xs font-mono border focus:outline-none focus:border-zinc-500 ${
                  isDark
                    ? "bg-black/40 border-white/10 text-white"
                    : "bg-slate-50 border-slate-300 text-slate-800"
                }`}
              />
              <span className="text-[11px] text-zinc-400">sec</span>
            </div>
          )}

          {isPanelLamp && (
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-zinc-400 w-3.5 text-center shrink-0">🎨</span>
              <div className="flex items-center gap-1.5 flex-1 py-1">
                {(
                  [
                    { id: "red", bg: "bg-red-500", ring: "ring-red-400" },
                    { id: "green", bg: "bg-emerald-500", ring: "ring-emerald-400" },
                    { id: "yellow", bg: "bg-amber-400", ring: "ring-amber-300" },
                    { id: "blue", bg: "bg-blue-500", ring: "ring-blue-400" },
                    { id: "white", bg: "bg-white", ring: "ring-slate-300" },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setLampColor(c.id);
                      updateNodeData(node.id, { lampColor: c.id });
                    }}
                    className={`w-5 h-5 rounded-full ${c.bg} border border-black/30 transition-all cursor-pointer ${
                      lampColor === c.id
                        ? `ring-2 ${c.ring} scale-110 shadow-sm`
                        : "opacity-60 hover:opacity-100 hover:scale-105"
                    }`}
                    title={c.id.toUpperCase()}
                  />
                ))}
              </div>
            </div>
          )}

          {isPanelButton && (
            <div className="flex items-center gap-1.5">
              <span className="text-[10px] text-zinc-400 w-3.5 text-center shrink-0">🎨</span>
              <div className="flex items-center gap-1.5 flex-1 py-1">
                {(
                  [
                    { id: "green", bg: "bg-emerald-500", ring: "ring-emerald-400" },
                    { id: "red", bg: "bg-red-500", ring: "ring-red-400" },
                    { id: "yellow", bg: "bg-amber-400", ring: "ring-amber-300" },
                    { id: "blue", bg: "bg-blue-500", ring: "ring-blue-400" },
                    { id: "white", bg: "bg-white", ring: "ring-slate-300" },
                    { id: "black", bg: "bg-zinc-900", ring: "ring-zinc-400" },
                  ] as const
                ).map((c) => (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => {
                      setButtonColor(c.id);
                      updateNodeData(node.id, { buttonColor: c.id });
                    }}
                    className={`w-5 h-5 rounded-full ${c.bg} border border-black/30 transition-all cursor-pointer ${
                      buttonColor === c.id
                        ? `ring-2 ${c.ring} scale-110 shadow-sm`
                        : "opacity-60 hover:opacity-100 hover:scale-105"
                    }`}
                    title={`Cap Color: ${c.id.toUpperCase()}`}
                  />
                ))}
              </div>
            </div>
          )}

          <div className="flex justify-end gap-1.5 mt-0.5">
            <button
              type="button"
              onClick={handleCancelEdit}
              className={`px-2 py-0.5 rounded text-[11px] transition-colors cursor-pointer ${
                isDark ? "hover:bg-white/10 text-zinc-400" : "hover:bg-slate-100 text-slate-600"
              }`}
            >
              Cancel
            </button>
            <button
              type="submit"
              className={`px-2.5 py-0.5 rounded font-semibold text-[11px] transition-colors border cursor-pointer ${
                isDark
                  ? "bg-white text-black hover:bg-zinc-200 border-white"
                  : "bg-slate-900 text-white hover:bg-slate-800 border-slate-900"
              }`}
            >
              Apply
            </button>
          </div>
        </form>
      )}
    </div>
  );
};
