"use client";

import React, { useEffect, useState } from "react";
import { TEXT_CENTERS } from "@/constants/symbol-text-centers";

export { TEXT_CENTERS };

// In-memory cache for raw SVG strings so fetches happen only once
export const svgCache = new Map<string, string>();
const fetchPromises = new Map<string, Promise<string>>();

function processSvg(
  rawSvg: string,
  componentId: string,
  rotation: number,
  flipX: boolean = false,
  flipY: boolean = false
): string {
  let cleanSvg = rawSvg.replace(/<\?xml[^>]*\?>/g, "").replace(/<!--[\s\S]*?-->/g, "").trim();

  if (rotation === 0 && !flipX && !flipY) return cleanSvg;

  const centers = TEXT_CENTERS[componentId];
  if (!centers) return cleanSvg;

  const rotAngle = -rotation * 90;
  const sx = flipX ? -1 : 1;
  const sy = flipY ? -1 : 1;

  for (const [id, { cx, cy }] of Object.entries(centers)) {
    const regex = new RegExp(`(<path[^>]*id="${id}"[^>]*\\/?>)`, "g");
    const transformStr =
      flipX || flipY
        ? `translate(${cx} ${cy}) rotate(${rotAngle}) scale(${sx} ${sy}) translate(${-cx} ${-cy})`
        : `rotate(${rotAngle} ${cx} ${cy})`;
    cleanSvg = cleanSvg.replace(regex, `<g transform="${transformStr}">$1</g>`);
  }

  return cleanSvg;
}

interface SymbolRendererProps {
  svgPath: string;
  componentId: string;
  name: string;
  rotation: number;
  flipX?: boolean;
  flipY?: boolean;
  isEnergized?: boolean;
  isDark: boolean;
}

export const SymbolRenderer: React.FC<SymbolRendererProps> = React.memo(({
  svgPath,
  componentId,
  name,
  rotation,
  flipX = false,
  flipY = false,
  isEnergized,
  isDark,
}) => {
  const hasText = Boolean(TEXT_CENTERS[componentId]);
  const isOverload = componentId.toLowerCase().startsWith("overload");
  const needsInline = hasText || isOverload;
  const versionedSvgPath = `${svgPath}?v=3`;
  const [svgContent, setSvgContent] = useState<string | null>(() => svgCache.get(versionedSvgPath) || null);

  useEffect(() => {
    if (!needsInline) return;
    if (svgCache.has(versionedSvgPath)) {
      setSvgContent(svgCache.get(versionedSvgPath)!);
      return;
    }

    let promise = fetchPromises.get(versionedSvgPath);
    if (!promise) {
      promise = fetch(versionedSvgPath)
        .then((res) => res.text())
        .then((text) => {
          svgCache.set(versionedSvgPath, text);
          fetchPromises.delete(versionedSvgPath);
          return text;
        });
      fetchPromises.set(versionedSvgPath, promise);
    }

    promise.then((text) => setSvgContent(text));
  }, [versionedSvgPath, needsInline]);

  const filterClass = isOverload
    ? ""
    : isDark
    ? isEnergized
      ? "brightness-125"
      : "opacity-95"
    : isEnergized
    ? "filter invert brightness-110"
    : "filter invert opacity-95";

  if (!needsInline || !svgContent) {
    return (
      <img
        src={versionedSvgPath}
        alt={name}
        className={`w-full h-full object-contain pointer-events-none select-none transition-opacity duration-150 ${filterClass}`}
      />
    );
  }

  if (isOverload && svgContent) {
    let cleanSvg = svgContent
      .replace(/<\?xml[^>]*\?>/g, "")
      .replace(/<!--[\s\S]*?-->/g, "")
      .trim();

    if (!isDark) {
      // In light mode, turn white strokes into dark slate CAD strokes, preserving vivid red fill
      cleanSvg = cleanSvg
        .replace(/stroke:#ffffff/g, "stroke:#0f0f0f")
        .replace(/stroke="#ffffff"/g, 'stroke="#0f0f0f"')
        .replace(/stroke:#f9f9f9/g, "stroke:#0f0f0f");
    }

    return (
      <div
        className="w-full h-full flex items-center justify-center pointer-events-none select-none [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain"
        dangerouslySetInnerHTML={{ __html: cleanSvg }}
      />
    );
  }

  const processed = processSvg(svgContent, componentId, rotation, flipX, flipY);

  return (
    <div
      className={`w-full h-full flex items-center justify-center pointer-events-none select-none transition-opacity duration-150 [&>svg]:w-full [&>svg]:h-full [&>svg]:object-contain ${filterClass}`}
      dangerouslySetInnerHTML={{ __html: processed }}
    />
  );
});
SymbolRenderer.displayName = "SymbolRenderer";
