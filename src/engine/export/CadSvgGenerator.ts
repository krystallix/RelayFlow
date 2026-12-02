import { CircuitNode, CircuitWire, Point } from "@/engine/types";
import { ManhattanRouter, Box } from "@/engine/router/ManhattanRouter";
import { SimulationEngine } from "@/engine/SimulationEngine";
import { WireIntersectionResolver } from "@/engine/router/WireIntersectionResolver";
import { WireNetResolver } from "@/engine/router/WireNetResolver";
import { TEXT_CENTERS } from "@/constants/symbol-text-centers";
import { CanvasPreferences, DEFAULT_CANVAS_PREFERENCES } from "@/store/useCircuitStore";
import catalogData from "@/constants/components-catalog.json";

const catalog = catalogData as Record<string, any>;

export interface CadExportOptions {
  paperSize: "A4" | "A3";
  orientation: "landscape" | "portrait";
  theme?: "monochrome" | "color";
  projectTitle: string;
  author: string;
  organization: string;
  revision: string;
  date: string;
  sheetNumber?: string;
  scale?: string;
  preferences?: CanvasPreferences;
  showWireLabels?: boolean;
}

export interface OffSheetRef {
  side: "top" | "bottom";
  direction: "in" | "out";
  x: number;
  targetPage: number; // 1-based page number
  wireLabel: string;
  sourceLabel: string;
}

export interface CadPageSlice {
  pageIndex: number; // 0-based
  totalPages: number;
  startY: number;
  endY: number;
  nodeIds: Set<string | number>;
  offSheetRefs: OffSheetRef[];
}

export interface CadMultiPageResult {
  pages: string[];
  slices: CadPageSlice[];
  effectiveScale: number;
}

export class CadSvgGenerator {
  private static escapeXml(str: string): string {
    return str.replace(/[<>&]/g, "");
  }

  /**
   * Builds component obstacle boxes matching FlowCanvas.tsx so wire routing in PDF
   * matches the worldspace canvas 1:1.
   */
  private static buildNodeObstacles(nodes: CircuitNode[]): Box[] {
    return nodes.map((n) => {
      const c = catalog[n.componentId];
      const w = c?.width || 120;
      const h = c?.height || 120;
      return {
        id: n.id,
        x: n.position.x - w / 2,
        y: n.position.y - h / 2,
        width: w,
        height: h,
      };
    });
  }

  /**
   * Renders a wire ferrule label matching WireLabel.tsx exact worldspace positioning:
   * - Horizontal wire: centered ABOVE the wire with a 4px gap outside halfWire
   * - Vertical wire: left-aligned to the RIGHT of the wire with a 6px gap outside halfWire
   */
  private static renderWireLabelSvg(
    labelText: string,
    pos: { x: number; y: number; orientation: "horizontal" | "vertical" },
    opts: { wireNumberSize: number; wireThickness: number; highContrastBadges: boolean; isMono: boolean }
  ): string {
    const safeLabel = this.escapeXml(labelText);
    const halfWire = opts.wireThickness / 2;
    const charW = Math.max(5.5, opts.wireNumberSize * 0.62);
    const tw = Math.max(16, safeLabel.length * charW + 10);
    const th = Math.max(14, opts.wireNumberSize + 5);

    const lx = pos.orientation === "horizontal" ? pos.x : pos.x + halfWire + 6 + tw / 2;
    const ly = pos.orientation === "horizontal" ? pos.y - halfWire - 4 - th / 2 : pos.y;

    if (opts.highContrastBadges) {
      const fill = opts.isMono ? "#ffffff" : "#f4f4f5";
      const stroke = opts.isMono ? "#0f0f0f" : "#e4e4e7";
      return `<g transform="translate(${lx}, ${ly})">
        <rect x="${-tw / 2}" y="${-th / 2}" width="${tw}" height="${th}" rx="3" fill="${fill}" stroke="${stroke}" stroke-width="0.9" />
        <text x="0" y="0.5" class="cad-wire-label">${safeLabel}</text>
      </g>`;
    }
    return `<g transform="translate(${lx}, ${ly})">
      <text x="0" y="0.5" class="cad-wire-label">${safeLabel}</text>
    </g>`;
  }

  /**
   * Renders a circuit node matching FlowNode.tsx worldspace canvas 1:1:
   * - Exact port-aware tag & comment placement using SimulationEngine.getTransformedPort
   * - Exact terminal pin placement (with outwardOffset for compact circular symbols)
   * - Text symbols & junction dots rendered identically to canvas
   */
  private static renderNodeSvg(
    node: CircuitNode,
    tagCountMap: Map<string, number>,
    symbolSvgMap: Map<string, string> | undefined,
    opts: {
      isMono: boolean;
      componentTagSize: number;
      commentTextSize: number;
      showCommentText: boolean;
      highContrastBadges: boolean;
      showTerminalPinsAlways: boolean;
    }
  ): string {
    const parts: string[] = [];
    const c = catalog[node.componentId];
    const nw = c?.width || 120;
    const nh = c?.height || 120;
    const halfW = nw / 2;
    const halfH = nh / 2;
    const rotAngle = (node.rotation || 0) * 90;
    const sx = node.flipX ? -1 : 1;
    const sy = node.flipY ? -1 : 1;

    // Junction dot symbol
    if (node.componentId === "junctionDot") {
      return `<g id="node-${node.id}" transform="translate(${node.position.x}, ${node.position.y})"><circle cx="0" cy="0" r="5" fill="#1e293b" stroke="#475569" stroke-width="1.5" /></g>`;
    }

    const isTextSymbol = node.componentId === "text" || c?.type === "text";

    parts.push(`<g id="node-${node.id}" transform="translate(${node.position.x}, ${node.position.y})">`);

    if (isTextSymbol) {
      const textContent = this.escapeXml(node.comment || "Text");
      parts.push(`<g transform="rotate(${rotAngle})"><text x="0" y="0" text-anchor="middle" dominant-baseline="central" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="14" font-weight="600" fill="#0f0f0f">${textContent}</text></g>`);
      parts.push(`</g>`);
      return parts.join("\n");
    }

    // Inlined SVG Symbol or Fallback Image
    const svgPath = c?.svgPath || `/symbols/${node.componentId}.svg`;
    const inlinedSvg = symbolSvgMap?.get(svgPath);

    if (inlinedSvg) {
      let cleanSymbol = inlinedSvg
        .replace(/<\?xml[^>]*\?>/g, "")
        .replace(/<!--[\s\S]*?-->/g, "")
        .replace(/<sodipodi:namedview[\s\S]*?\/>/gi, "")
        .replace(/<metadata[\s\S]*?<\/metadata>/gi, "")
        .trim();

      if ((node.rotation || node.flipX || node.flipY) && TEXT_CENTERS[node.componentId]) {
        const centers = TEXT_CENTERS[node.componentId];
        const counterRot = -(node.rotation || 0) * 90;
        for (const [tId, { cx, cy }] of Object.entries(centers)) {
          const regex = new RegExp(`(<path[^>]*id="${tId}"[^>]*\\/?>)`, "g");
          const transformStr =
            node.flipX || node.flipY
              ? `translate(${cx} ${cy}) rotate(${counterRot}) scale(${sx} ${sy}) translate(${-cx} ${-cy})`
              : `rotate(${counterRot} ${cx} ${cy})`;
          cleanSymbol = cleanSymbol.replace(regex, `<g transform="${transformStr}">$1</g>`);
        }
      }

      cleanSymbol = cleanSymbol.replace(/<svg\b([^>]*)>/i, (_match, attrs) => {
        let cleanAttrs = attrs
          .replace(/\s*x="[^"]*"/gi, "")
          .replace(/\s*y="[^"]*"/gi, "")
          .replace(/\s*width="[^"]*"/gi, "")
          .replace(/\s*height="[^"]*"/gi, "");
        if (!/viewBox=/i.test(cleanAttrs)) {
          cleanAttrs += ` viewBox="0 0 ${nw} ${nh}"`;
        }
        return `<svg x="0" y="0" width="${nw}" height="${nh}" ${cleanAttrs}>`;
      });

      if (opts.isMono) {
        cleanSymbol = cleanSymbol
          .replace(/stroke\s*:\s*(?!none\b|transparent\b)[^;"]+/gi, `stroke:#0f0f0f`)
          .replace(/stroke\s*=\s*["'](?!none["']|transparent["'])[^"']+["']/gi, `stroke="#0f0f0f"`)
          .replace(/fill\s*:\s*#(?:ffffff|fff|f9f9f9|white)\b/gi, `fill:#0f0f0f`)
          .replace(/fill\s*=\s*["']#(?:ffffff|fff|f9f9f9|white)["']/gi, `fill="#0f0f0f"`)
          .replace(/fill\s*:\s*(?!none\b|transparent\b)#[0-9a-fA-F]{3,6}/gi, `fill:#0f0f0f`)
          .replace(/fill\s*=\s*["'](?!none["']|transparent["'])#[0-9a-fA-F]{3,6}["']/gi, `fill="#0f0f0f"`);
      } else {
        cleanSymbol = cleanSymbol
          .replace(/stroke\s*:\s*#(?:ffffff|fff|f9f9f9|white)\b/gi, `stroke:#0f0f0f`)
          .replace(/stroke\s*=\s*["']#(?:ffffff|fff|f9f9f9|white)["']/gi, `stroke="#0f0f0f"`)
          .replace(/fill\s*:\s*#(?:ffffff|fff|f9f9f9|white)\b/gi, `fill:#0f0f0f`)
          .replace(/fill\s*=\s*["']#(?:ffffff|fff|f9f9f9|white)["']/gi, `fill="#0f0f0f"`);
      }

      parts.push(`<g transform="scale(${sx}, ${sy}) rotate(${rotAngle}) translate(${-halfW}, ${-halfH})">
        ${cleanSymbol}
      </g>`);
    } else {
      parts.push(`<g transform="scale(${sx}, ${sy}) rotate(${rotAngle}) translate(${-halfW}, ${-halfH})">
        <image href="${svgPath}" width="${nw}" height="${nh}" />
      </g>`);
    }

    // Pre-calculate transformed ports (exact match with FlowNode.tsx)
    const rawPorts: any[] = Array.isArray(c?.nodes) ? c.nodes : [];
    const transformedPorts = rawPorts.map((port: any) => ({
      ...port,
      ...SimulationEngine.getTransformedPort(
        { x: halfW, y: halfH },
        port.dx,
        port.dy,
        port.direction,
        node.rotation,
        Boolean(node.flipX),
        Boolean(node.flipY)
      ),
    }));

    const isMotor = node.componentId.toLowerCase().startsWith("motor");
    const isTagVisible = node.tagVisibility !== false;
    const showTag = isTagVisible && Boolean(node.tag);
    const showComment = Boolean(node.comment) && opts.showCommentText;

    if (showTag || showComment) {
      const hasTopPort = transformedPorts.some((p: any) => p.y < nh * 0.25);
      const hasBottomPort = transformedPorts.some((p: any) => p.y > nh * 0.75);
      const hasLeftPort = transformedPorts.some((p: any) => p.x < nw * 0.25);
      const hasRightPort = transformedPorts.some((p: any) => p.x > nw * 0.75);

      const tagLineH = opts.componentTagSize + 4;
      const commentLineH = opts.commentTextSize + 3;
      const totalBlockH =
        (showTag ? tagLineH : 0) + (showComment ? commentLineH : 0) + (showTag && showComment ? 2 : 0);

      let labelX = 0;
      let startY = 0;
      let anchor: "start" | "middle" | "end" = "middle";

      // Exact 5-branch port-aware placement from FlowNode.tsx lines 238-282
      if (isMotor || (hasTopPort && !hasBottomPort)) {
        labelX = 0;
        startY = halfH + 6;
        anchor = "middle";
      } else if (hasBottomPort && !hasTopPort) {
        labelX = 0;
        startY = -halfH - 6 - totalBlockH;
        anchor = "middle";
      } else if (hasTopPort && hasBottomPort) {
        if (hasRightPort && !hasLeftPort) {
          labelX = -halfW - 8;
          startY = -totalBlockH / 2;
          anchor = "end";
        } else {
          labelX = halfW + 8;
          startY = -totalBlockH / 2;
          anchor = "start";
        }
      } else if (hasLeftPort || hasRightPort) {
        labelX = 0;
        startY = -halfH - 6 - totalBlockH;
        anchor = "middle";
      } else {
        labelX = 0;
        startY = halfH + 6;
        anchor = "middle";
      }

      const pairedCount = node.tag ? (tagCountMap.get(node.tag) || 1) - 1 : 0;
      let cursorY = startY;

      if (showTag) {
        const safeTag = this.escapeXml(node.tag || "");
        const baselineY = cursorY + opts.componentTagSize * 0.85;
        if (opts.highContrastBadges) {
          const approxTagW = safeTag.length * opts.componentTagSize * 0.65 + 10;
          const approxTagH = opts.componentTagSize + 6;
          const badgeX =
            anchor === "middle"
              ? labelX - approxTagW / 2
              : anchor === "end"
              ? labelX - approxTagW
              : labelX - 4;
          parts.push(
            `<rect x="${badgeX}" y="${cursorY - 1}" width="${approxTagW}" height="${approxTagH}" rx="3" fill="#ffffff" stroke="${opts.isMono ? "#0f0f0f" : "#e5e5e5"}" stroke-width="0.8" />`
          );
        }
        parts.push(`<text x="${labelX}" y="${baselineY}" class="cad-tag" text-anchor="${anchor}">${safeTag}</text>`);
        if (pairedCount > 0) {
          const crossRefText = `↔ ${pairedCount}`;
          const crX =
            anchor === "middle"
              ? labelX + (safeTag.length * opts.componentTagSize * 0.65) / 2 + 8
              : anchor === "end"
              ? labelX - safeTag.length * opts.componentTagSize * 0.65 - 26
              : labelX + safeTag.length * opts.componentTagSize * 0.65 + 8;
          parts.push(
            `<text x="${crX}" y="${baselineY}" font-family="-apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif" font-size="9" font-weight="600" fill="${opts.isMono ? "#0f0f0f" : "#d97706"}">${crossRefText}</text>`
          );
        }
        cursorY += tagLineH + 2;
      }

      if (showComment) {
        const safeComment = this.escapeXml(node.comment || "");
        const baselineY = cursorY + opts.commentTextSize * 0.85;
        parts.push(`<text x="${labelX}" y="${baselineY}" class="cad-comment" text-anchor="${anchor}">${safeComment}</text>`);
      }
    }

    // Port Pin Numbers (exact match with FlowNode.tsx lines 998-1093)
    if (opts.showTerminalPinsAlways && transformedPorts.length > 0) {
      const isCompactCircleNode =
        node.componentId.startsWith("source") ||
        node.componentId === "lamp" ||
        node.componentId === "lampBlink" ||
        node.componentId === "buzzer" ||
        node.componentId === "ring" ||
        node.componentId === "siren" ||
        node.category === "motors";
      const outwardOffset = isCompactCircleNode ? 14 : 0;

      for (const transformed of transformedPorts) {
        const pinLabel = transformed.tag || transformed.name || transformed.label || String(transformed.id);
        if (!pinLabel) continue;
        const displayX =
          transformed.x -
          halfW +
          (transformed.direction === 1 ? outwardOffset : transformed.direction === 3 ? -outwardOffset : 0);
        const displayY =
          transformed.y -
          halfH +
          (transformed.direction === 2 ? outwardOffset : transformed.direction === 0 ? -outwardOffset : 0);

        let pinX = displayX;
        let pinY = displayY;
        let pinAnchor: "start" | "middle" | "end" = "middle";

        if (transformed.y <= 15) {
          pinY = displayY - 8;
          pinAnchor = "middle";
        } else if (transformed.y >= nh - 15) {
          pinY = displayY + 12;
          pinAnchor = "middle";
        } else if (transformed.x <= 15) {
          pinX = displayX - 8;
          pinY = displayY + 3;
          pinAnchor = "end";
        } else {
          pinX = displayX + 8;
          pinY = displayY + 3;
          pinAnchor = "start";
        }

        parts.push(`<text x="${pinX}" y="${pinY}" class="cad-pin" text-anchor="${pinAnchor}">${this.escapeXml(String(pinLabel))}</text>`);
      }
    }

    parts.push(`</g>`);
    return parts.join("\n");
  }

  /**
   * Generates a complete, standalone, high-resolution CAD Blueprint SVG string.
   */
  static generateSvg(
    nodes: CircuitNode[],
    wires: CircuitWire[],
    options: CadExportOptions,
    symbolSvgMap?: Map<string, string>
  ): string {
    const prefs: CanvasPreferences = options.preferences || DEFAULT_CANVAS_PREFERENCES;
    const wireNumberSize = typeof prefs.wireNumberSize === "number" ? prefs.wireNumberSize : 13;
    const componentTagSize = typeof prefs.componentTagSize === "number" ? prefs.componentTagSize : 13;
    const commentTextSize = typeof prefs.commentTextSize === "number" ? prefs.commentTextSize : 13;
    const wireThickness = Math.max(3, typeof prefs.wireThickness === "number" ? prefs.wireThickness : 3);
    const showCommentText = prefs.showCommentText !== false;
    const highContrastBadges = prefs.highContrastBadges !== false;
    const showTerminalPinsAlways = prefs.showTerminalPinsAlways === true;
    const highlightCrossings = prefs.highlightCrossings !== false;
    const showWireLabels = options.showWireLabels !== false;

    // 1. Determine Sheet Dimensions (in standard CAD points: 72/96 DPI compliant)
    // A4: 1190 x 842 pt (Landscape) or 842 x 1190 pt (Portrait)
    // A3: 1684 x 1190 pt (Landscape) or 1190 x 1684 pt (Portrait)
    let pageWidth = 1190;
    let pageHeight = 842;

    if (options.paperSize === "A3") {
      pageWidth = options.orientation === "portrait" ? 1190 : 1684;
      pageHeight = options.orientation === "portrait" ? 1684 : 1190;
    } else {
      pageWidth = options.orientation === "portrait" ? 842 : 1190;
      pageHeight = options.orientation === "portrait" ? 1190 : 842;
    }

    const isMono = options.theme === "monochrome";
    const bgFill = "#ffffff";
    const cadBorderStroke = isMono ? "#0f0f0f" : "#171717";
    // Color style matches canvas light mode: #262626 for idle wires, vibrant #d97706 (amber-600) for tags
    const wireStroke = isMono ? "#0f0f0f" : "#262626";
    const textColor = "#0f0f0f";
    const subTextColor = "#6b6b6b";
    const tagTextColor = isMono ? "#0f0f0f" : "#d97706";

    // 2. Margins & Inner Drawing Frame (Left binding margin: 40px, Others: 20px)
    const marginL = 40;
    const marginT = 20;
    const marginR = 20;
    const marginB = 20;

    const frameX = marginL;
    const frameY = marginT;
    const frameW = pageWidth - marginL - marginR;
    const frameH = pageHeight - marginT - marginB;

    // 3. Title Block Dimensions (Bottom-Right ISO 7200 format)
    const titleBlockW = 340;
    const titleBlockH = 92;
    const tbX = frameX + frameW - titleBlockW;
    const tbY = frameY + frameH - titleBlockH;

    // 4. Compute Circuit Bounding Box (including rotated visual dimensions & tag/comment extents)
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const node of nodes) {
      const c = catalog[node.componentId];
      const rawW = c?.width || 120;
      const rawH = c?.height || 120;
      const isRotated = node.rotation === 1 || node.rotation === 3;
      const hw = (isRotated ? rawH : rawW) / 2;
      const hh = (isRotated ? rawW : rawH) / 2;

      // Account for tag & comment text overhang so labels never bleed outside the CAD frame
      const tagLen = node.tagVisibility !== false && node.tag ? node.tag.length : 0;
      const commentLen = showCommentText && node.comment ? node.comment.length : 0;
      const maxLabelPx = Math.max(tagLen * componentTagSize * 0.65, commentLen * commentTextSize * 0.58);
      const extraSideX = !isRotated && maxLabelPx > 0 ? maxLabelPx + 24 : Math.max(0, maxLabelPx / 2 - hw + 12);
      const extraTopY = isRotated && (tagLen > 0 || commentLen > 0) ? 44 : 12;

      minX = Math.min(minX, node.position.x - hw - extraSideX);
      maxX = Math.max(maxX, node.position.x + hw + extraSideX);
      minY = Math.min(minY, node.position.y - hh - extraTopY);
      maxY = Math.max(maxY, node.position.y + hh + 12);
    }

    // Include wire tap points in bounds
    for (const wire of wires) {
      if (wire.tapPoint) {
        minX = Math.min(minX, wire.tapPoint.x);
        maxX = Math.max(maxX, wire.tapPoint.x);
        minY = Math.min(minY, wire.tapPoint.y);
        maxY = Math.max(maxY, wire.tapPoint.y);
      }
    }

    if (minX === Infinity) {
      // Empty circuit fallback
      minX = 0;
      maxX = 400;
      minY = 0;
      maxY = 300;
    }

    // Add padding to circuit bounds
    const pad = 48;
    const circuitW = Math.max(100, maxX - minX + pad * 2);
    const circuitH = Math.max(100, maxY - minY + pad * 2);
    const cCenterX = (minX + maxX) / 2;
    const cCenterY = (minY + maxY) / 2;

    // Available drawing area strictly inside frame with safe margin away from borders & ISO 7200 Title Block
    const innerMarginX = 36;
    const innerMarginTop = 28;
    const innerMarginBottom = 24;
    const safeTopY = frameY + innerMarginTop;
    const safeBottomY = tbY - innerMarginBottom;
    const drawAreaW = Math.max(200, frameW - innerMarginX * 2);
    const drawAreaH = Math.max(200, safeBottomY - safeTopY);
    const drawCenterX = frameX + frameW / 2;
    const drawCenterY = (safeTopY + safeBottomY) / 2;

    // Scale to fit strictly inside safe drawing area (never overflows frame or title block)
    const scaleFactor = Math.min(drawAreaW / circuitW, drawAreaH / circuitH, 1.0);
    const effectiveScale = Number(scaleFactor.toFixed(4));

    // Translation to center the circuit inside the safe zone
    const transX = drawCenterX - cCenterX * effectiveScale;
    const transY = drawCenterY - cCenterY * effectiveScale;

    // 5. Precompute Wires & Routes (matching FlowCanvas obstacle routing & waypoints 1:1)
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const wireMap = new Map(wires.map((w) => [w.id, w]));
    const nodeObstacles = this.buildNodeObstacles(nodes);
    const wireRoutes = new Map<string | number, Point[]>();
    const wireSvgPaths = new Map<string | number, string>();

    for (const wire of wires) {
      const endpoints = ManhattanRouter.resolveWireEndpoints(wire, nodeMap, wireMap);
      if (!endpoints) continue;
      const { p1, dir1, p2, dir2, isTapWire } = endpoints;
      const effectiveMargins = isTapWire ? { ...wire.margins, end: -30 } : wire.margins;
      const ignoreObstacleIds = wire.toWireId ? [wire.fromNodeId] : [wire.fromNodeId, wire.toNodeId];
      const routed = ManhattanRouter.routeOrthogonal(
        p1,
        dir1,
        p2,
        dir2,
        effectiveMargins,
        nodeObstacles,
        ignoreObstacleIds,
        wire.waypoints
      );
      wireRoutes.set(wire.id, routed.points);
      wireSvgPaths.set(wire.id, routed.svgPath);
    }

    // Resolve Crossing Bridge Jumps
    const crossingsMap = WireIntersectionResolver.resolveAllCrossings(wires, wireRoutes);
    const wireNets = WireNetResolver.resolveWireNets(wires, nodes);

    // Precompute tag counts for cross-reference badges
    const tagCountMap = new Map<string, number>();
    for (const n of nodes) {
      if (n.tag) {
        tagCountMap.set(n.tag, (tagCountMap.get(n.tag) || 0) + 1);
      }
    }

    // 6. Build SVG XML Content
    const svgParts: string[] = [];

    // Header
    svgParts.push(`<?xml version="1.0" encoding="UTF-8"?>`);
    svgParts.push(
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pageWidth} ${pageHeight}" width="${pageWidth}" height="${pageHeight}">`
    );

    // Styles
    svgParts.push(`<style>
      .cad-bg { fill: ${bgFill}; }
      .cad-border { stroke: ${cadBorderStroke}; stroke-width: 1.5; fill: none; }
      .cad-thin { stroke: ${cadBorderStroke}; stroke-width: 0.75; fill: none; }
      .cad-grid-text { font-family: 'Courier New', monospace; font-size: 10px; font-weight: bold; fill: ${subTextColor}; text-anchor: middle; dominant-baseline: central; }
      .cad-tb-title { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 13px; font-weight: bold; fill: ${textColor}; }
      .cad-tb-header { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 8px; font-weight: bold; fill: ${subTextColor}; text-transform: uppercase; }
      .cad-tb-val { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 10px; font-weight: 600; fill: ${textColor}; }
      .cad-wire { stroke: ${wireStroke}; stroke-width: ${wireThickness}; fill: none; stroke-linecap: round; stroke-linejoin: round; }
      .cad-wire-dot { fill: ${wireStroke}; }
      .cad-tag { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace, sans-serif; font-size: ${componentTagSize}px; font-weight: bold; fill: ${tagTextColor}; }
      .cad-comment { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: ${commentTextSize}px; fill: ${subTextColor}; font-style: normal; }
      .cad-pin { font-family: 'Courier New', monospace; font-size: 8px; font-weight: bold; fill: ${subTextColor}; }
      .cad-wire-label { font-family: 'Courier New', monospace; font-size: ${wireNumberSize}px; font-weight: bold; fill: ${textColor}; text-anchor: middle; dominant-baseline: central; }
    </style>`);

    // Paper Background
    svgParts.push(`<rect width="${pageWidth}" height="${pageHeight}" class="cad-bg" />`);

    // 7. Outer & Inner CAD Border
    // Outer Border (5px inset)
    svgParts.push(`<rect x="8" y="8" width="${pageWidth - 16}" height="${pageHeight - 16}" class="cad-thin" />`);
    // Main Drawing Inner Frame
    svgParts.push(`<rect x="${frameX}" y="${frameY}" width="${frameW}" height="${frameH}" class="cad-border" />`);

    // 8. Coordinate Grid Reference System (Columns 1-8 Top/Bottom, Rows A-F Left/Right)
    const cols = 8;
    const rows = 6;
    const colStep = frameW / cols;
    const rowStep = frameH / rows;

    // Top & Bottom Columns (1..8)
    for (let c = 0; c < cols; c++) {
      const cx = frameX + c * colStep + colStep / 2;
      const colNum = String(c + 1);
      // Top marker
      svgParts.push(`<text x="${cx}" y="${marginT / 2 + 1}" class="cad-grid-text">${colNum}</text>`);
      // Bottom marker
      svgParts.push(`<text x="${cx}" y="${pageHeight - marginB / 2}" class="cad-grid-text">${colNum}</text>`);
      // Top tick
      if (c > 0) {
        const tickX = frameX + c * colStep;
        svgParts.push(`<line x1="${tickX}" y1="${marginT - 4}" x2="${tickX}" y2="${marginT}" class="cad-thin" />`);
        svgParts.push(`<line x1="${tickX}" y1="${pageHeight - marginB}" x2="${tickX}" y2="${pageHeight - marginB + 4}" class="cad-thin" />`);
      }
    }

    // Left & Right Rows (A..F)
    const rowLetters = ["A", "B", "C", "D", "E", "F"];
    for (let r = 0; r < rows; r++) {
      const cy = frameY + r * rowStep + rowStep / 2;
      const letter = rowLetters[r] || String.fromCharCode(65 + r);
      // Left marker
      svgParts.push(`<text x="${marginL / 2}" y="${cy}" class="cad-grid-text">${letter}</text>`);
      // Right marker
      svgParts.push(`<text x="${pageWidth - marginR / 2}" y="${cy}" class="cad-grid-text">${letter}</text>`);
      // Tick marks
      if (r > 0) {
        const tickY = frameY + r * rowStep;
        svgParts.push(`<line x1="${marginL - 4}" y1="${tickY}" x2="${marginL}" y2="${tickY}" class="cad-thin" />`);
        svgParts.push(`<line x1="${pageWidth - marginR}" y1="${tickY}" x2="${pageWidth - marginR + 4}" y2="${tickY}" class="cad-thin" />`);
      }
    }

    // 9. Standard ISO 7200 Title Block (Etiket)
    svgParts.push(`<g id="cad-title-block">`);
    // Outer box
    svgParts.push(`<rect x="${tbX}" y="${tbY}" width="${titleBlockW}" height="${titleBlockH}" class="cad-border" fill="#ffffff" />`);
    // Horizontal dividers separating the 4 distinct rows
    svgParts.push(`<line x1="${tbX}" y1="${tbY + 28}" x2="${tbX + titleBlockW}" y2="${tbY + 28}" class="cad-thin" />`);
    svgParts.push(`<line x1="${tbX}" y1="${tbY + 52}" x2="${tbX + titleBlockW}" y2="${tbY + 52}" class="cad-thin" />`);
    svgParts.push(`<line x1="${tbX}" y1="${tbY + 76}" x2="${tbX + titleBlockW}" y2="${tbY + 76}" class="cad-thin" />`);

    // Vertical dividers strictly inside Row 3 (Drafter, Date, Scale, Revision)
    const col3W = titleBlockW / 4;
    svgParts.push(`<line x1="${tbX + col3W}" y1="${tbY + 52}" x2="${tbX + col3W}" y2="${tbY + 76}" class="cad-thin" />`);
    svgParts.push(`<line x1="${tbX + col3W * 2}" y1="${tbY + 52}" x2="${tbX + col3W * 2}" y2="${tbY + 76}" class="cad-thin" />`);
    svgParts.push(`<line x1="${tbX + col3W * 3}" y1="${tbY + 52}" x2="${tbX + col3W * 3}" y2="${tbY + 76}" class="cad-thin" />`);

    // Row 1 Content: Project Title & Format (tbY to tbY + 28)
    const safeTitle = (options.projectTitle || "RelayFlow Circuit").replace(/[<>&]/g, "");
    svgParts.push(`<text x="${tbX + 8}" y="${tbY + 18}" class="cad-tb-title">${safeTitle}</text>`);
    svgParts.push(`<text x="${tbX + titleBlockW - 8}" y="${tbY + 18}" text-anchor="end" class="cad-tb-header">${options.paperSize} ${options.orientation.toUpperCase()}</text>`);

    // Row 2 Content: Organization / Institution (tbY + 28 to tbY + 52)
    const safeOrg = (options.organization || "RelayFlow Industrial CAD Studio").replace(/[<>&]/g, "");
    svgParts.push(`<text x="${tbX + 8}" y="${tbY + 38}" class="cad-tb-header">ORGANIZATION / COMPANY</text>`);
    svgParts.push(`<text x="${tbX + 8}" y="${tbY + 48}" class="cad-tb-val">${safeOrg}</text>`);

    // Row 3 Content: 4 Columns (Drafter, Date, Scale, Revision) (tbY + 52 to tbY + 76)
    // Col 1: Drafter
    const safeAuthor = (options.author || "RelayFlow Web").replace(/[<>&]/g, "");
    svgParts.push(`<text x="${tbX + 6}" y="${tbY + 62}" class="cad-tb-header">DRAFTER</text>`);
    svgParts.push(`<text x="${tbX + 6}" y="${tbY + 72}" class="cad-tb-val">${safeAuthor}</text>`);

    // Col 2: Date
    const safeDate = (options.date || new Date().toISOString().slice(0, 10)).replace(/[<>&]/g, "");
    svgParts.push(`<text x="${tbX + col3W + 6}" y="${tbY + 62}" class="cad-tb-header">DATE</text>`);
    svgParts.push(`<text x="${tbX + col3W + 6}" y="${tbY + 72}" class="cad-tb-val">${safeDate}</text>`);

    // Col 3: Scale & Sheet
    const safeScale = (options.scale || `1:${(1 / effectiveScale).toFixed(1)}`).replace(/[<>&]/g, "");
    svgParts.push(`<text x="${tbX + col3W * 2 + 6}" y="${tbY + 62}" class="cad-tb-header">SCALE / SHEET</text>`);
    svgParts.push(`<text x="${tbX + col3W * 2 + 6}" y="${tbY + 72}" class="cad-tb-val">${safeScale} • ${options.sheetNumber || "1/1"}</text>`);

    // Col 4: Revision
    const safeRev = (options.revision || "REV 1.0").replace(/[<>&]/g, "");
    svgParts.push(`<text x="${tbX + col3W * 3 + 6}" y="${tbY + 62}" class="cad-tb-header">REVISION</text>`);
    svgParts.push(`<text x="${tbX + col3W * 3 + 6}" y="${tbY + 72}" class="cad-tb-val">${safeRev}</text>`);

    // Row 4: Watermark & Standard (tbY + 76 to tbY + 92)
    svgParts.push(`<text x="${tbX + 8}" y="${tbY + 86}" class="cad-tb-header" fill="${subTextColor}">IEC 61082 / ISO 7200 STANDARD • RELAYFLOW ELECTRICAL CAD</text>`);
    svgParts.push(`</g>`);

    // 10. Render Circuit Content (Clipped strictly inside safe drawing frame above Title Block)
    svgParts.push(`<defs><clipPath id="cad-safe-clip-single"><rect x="${frameX + 10}" y="${frameY + 10}" width="${frameW - 20}" height="${tbY - frameY - 20}" /></clipPath></defs>`);
    svgParts.push(`<g clip-path="url(#cad-safe-clip-single)"><g id="cad-schematic-drawing" transform="translate(${transX}, ${transY}) scale(${effectiveScale})">`);

    // Render Wires
    for (const wire of wires) {
      const points = wireRoutes.get(wire.id);
      if (!points || points.length < 2) continue;

      const crossings = crossingsMap.get(wire.id);
      let pathD = wireSvgPaths.get(wire.id) || "";

      // Inject bridge arc jumps if crossings exist and highlightCrossings is enabled
      if (highlightCrossings && crossings && crossings.length > 0) {
        pathD = WireIntersectionResolver.injectArcJumps(points, crossings);
      }

      svgParts.push(`<path d="${pathD}" class="cad-wire" />`);

      // Wire Tap Dots (Junction connections)
      if (wire.tapPoint) {
        svgParts.push(`<circle cx="${wire.tapPoint.x}" cy="${wire.tapPoint.y}" r="3.5" class="cad-wire-dot" />`);
      }

      // Wire Labels (Ferrules) matching WireLabel.tsx exact placement
      if (showWireLabels) {
        const netInfo = wireNets.get(wire.id);
        const labelText = wire.label || netInfo?.label;
        if (labelText) {
          const optimalPositions = WireNetResolver.getOptimalLabelPositions(points);
          for (const pos of optimalPositions) {
            svgParts.push(
              this.renderWireLabelSvg(labelText, pos, {
                wireNumberSize,
                wireThickness,
                highContrastBadges,
                isMono,
              })
            );
          }
        }
      }
    }

    // Render Component Nodes (exact worldspace parity with FlowNode.tsx)
    for (const node of nodes) {
      svgParts.push(
        this.renderNodeSvg(node, tagCountMap, symbolSvgMap, {
          isMono,
          componentTagSize,
          commentTextSize,
          showCommentText,
          highContrastBadges,
          showTerminalPinsAlways,
        })
      );
    }

    svgParts.push(`</g></g>`); // End #cad-schematic-drawing & clip wrapper

    // Close SVG
    svgParts.push(`</svg>`);

    return svgParts.join("\n");
  }

  /**
   * Computes non-cutting horizontal page slices and off-sheet wire references
   * so wide schematics print at full readable width across multiple PDF pages
   * without slicing any component across a page boundary.
   */
  static generateMultiPage(
    nodes: CircuitNode[],
    wires: CircuitWire[],
    options: CadExportOptions,
    symbolSvgMap?: Map<string, string>
  ): CadMultiPageResult {
    const prefs: CanvasPreferences = options.preferences || DEFAULT_CANVAS_PREFERENCES;
    const wireNumberSize = typeof prefs.wireNumberSize === "number" ? prefs.wireNumberSize : 13;
    const componentTagSize = typeof prefs.componentTagSize === "number" ? prefs.componentTagSize : 13;
    const commentTextSize = typeof prefs.commentTextSize === "number" ? prefs.commentTextSize : 13;
    const wireThickness = Math.max(3, typeof prefs.wireThickness === "number" ? prefs.wireThickness : 3);
    const showCommentText = prefs.showCommentText !== false;
    const highContrastBadges = prefs.highContrastBadges !== false;
    const showTerminalPinsAlways = prefs.showTerminalPinsAlways === true;
    const highlightCrossings = prefs.highlightCrossings !== false;
    const showWireLabels = options.showWireLabels !== false;

    // 1. Page dimensions
    let pageWidth = 1190;
    let pageHeight = 842;
    if (options.paperSize === "A3") {
      pageWidth = options.orientation === "portrait" ? 1190 : 1684;
      pageHeight = options.orientation === "portrait" ? 1684 : 1190;
    } else {
      pageWidth = options.orientation === "portrait" ? 842 : 1190;
      pageHeight = options.orientation === "portrait" ? 1190 : 842;
    }

    const isMono = options.theme === "monochrome";
    const bgFill = "#ffffff";
    const cadBorderStroke = isMono ? "#0f0f0f" : "#171717";
    const wireStroke = isMono ? "#0f0f0f" : "#262626";
    const textColor = "#0f0f0f";
    const subTextColor = "#6b6b6b";
    const tagTextColor = isMono ? "#0f0f0f" : "#d97706";

    const marginL = 40;
    const marginT = 20;
    const marginR = 20;
    const marginB = 20;
    const frameX = marginL;
    const frameY = marginT;
    const frameW = pageWidth - marginL - marginR;
    const frameH = pageHeight - marginT - marginB;

    const titleBlockW = 340;
    const titleBlockH = 92;
    const tbX = frameX + frameW - titleBlockW;
    const tbY = frameY + frameH - titleBlockH;

    // 2. Precompute node visual bounds & wire routes (matching FlowCanvas obstacle routing & waypoints 1:1)
    const nodeMap = new Map(nodes.map((n) => [n.id, n]));
    const wireMap = new Map(wires.map((w) => [w.id, w]));
    const nodeObstacles = this.buildNodeObstacles(nodes);
    const wireRoutes = new Map<string | number, Point[]>();

    for (const wire of wires) {
      const endpoints = ManhattanRouter.resolveWireEndpoints(wire, nodeMap, wireMap);
      if (!endpoints) continue;
      const { p1, dir1, p2, dir2, isTapWire } = endpoints;
      const effectiveMargins = isTapWire ? { ...wire.margins, end: -30 } : wire.margins;
      const ignoreObstacleIds = wire.toWireId ? [wire.fromNodeId] : [wire.fromNodeId, wire.toNodeId];
      const routed = ManhattanRouter.routeOrthogonal(
        p1,
        dir1,
        p2,
        dir2,
        effectiveMargins,
        nodeObstacles,
        ignoreObstacleIds,
        wire.waypoints
      );
      wireRoutes.set(wire.id, routed.points);
    }

    const crossingsMap = WireIntersectionResolver.resolveAllCrossings(wires, wireRoutes);
    const wireNets = WireNetResolver.resolveWireNets(wires, nodes);

    const nodeBounds = nodes.map((node) => {
      const c = catalog[node.componentId];
      const rawW = c?.width || 120;
      const rawH = c?.height || 120;
      const isRotated = node.rotation === 1 || node.rotation === 3;
      const w = isRotated ? rawH : rawW;
      const h = isRotated ? rawW : rawH;

      // Include tag/comment overhang for accurate full-width bounds so labels never overflow the frame
      const tagLen = node.tagVisibility !== false && node.tag ? node.tag.length : 0;
      const commentLen = showCommentText && node.comment ? node.comment.length : 0;
      const maxLabelPx = Math.max(tagLen * componentTagSize * 0.65, commentLen * commentTextSize * 0.58);
      const extraSideX = !isRotated && maxLabelPx > 0 ? maxLabelPx + 24 : Math.max(0, maxLabelPx / 2 - w / 2 + 12);
      const extraTopY = isRotated && (tagLen > 0 || commentLen > 0) ? 44 : 12;

      return {
        node,
        left: node.position.x - w / 2,
        right: node.position.x + w / 2,
        top: node.position.y - h / 2,
        bottom: node.position.y + h / 2,
        outerLeft: node.position.x - w / 2 - extraSideX,
        outerRight: node.position.x + w / 2 + extraSideX,
        outerTop: node.position.y - h / 2 - extraTopY,
        outerBottom: node.position.y + h / 2 + 12,
      };
    });

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const nb of nodeBounds) {
      minX = Math.min(minX, nb.outerLeft);
      maxX = Math.max(maxX, nb.outerRight);
      minY = Math.min(minY, nb.outerTop);
      maxY = Math.max(maxY, nb.outerBottom);
    }

    for (const pts of wireRoutes.values()) {
      for (const p of pts) {
        minX = Math.min(minX, p.x);
        maxX = Math.max(maxX, p.x);
        minY = Math.min(minY, p.y);
        maxY = Math.max(maxY, p.y);
      }
    }

    if (minX === Infinity) {
      minX = 0;
      maxX = 400;
      minY = 0;
      maxY = 300;
    }

    const pad = 48;
    const circuitW = Math.max(100, maxX - minX + pad * 2);
    const circuitH = Math.max(100, maxY - minY + pad * 2);
    const cCenterX = (minX + maxX) / 2;

    // 3. Full-width horizontal fit with safe margins inside frame & above Title Block:
    // effectiveScale is ALWAYS <= drawAreaW / circuitW so nothing overflows left/right in portrait or landscape.
    const innerMarginX = 36;
    const innerMarginTop = 28;
    const innerMarginBottom = 24;
    const drawAreaW = Math.max(200, frameW - innerMarginX * 2);
    const drawAreaH = Math.max(200, tbY - innerMarginBottom - (frameY + innerMarginTop));

    const widthScale = Math.min(drawAreaW / circuitW, 1.0);
    const effectiveScale = Number(widthScale.toFixed(4));

    // If the entire circuit height also fits cleanly on 1 page at full width, return 1 single page
    if (circuitH * effectiveScale <= drawAreaH) {
      const singleSvg = this.generateSvg(
        nodes,
        wires,
        { ...options, sheetNumber: options.sheetNumber || "1/1" },
        symbolSvgMap
      );
      return {
        pages: [singleSvg],
        slices: [
          {
            pageIndex: 0,
            totalPages: 1,
            startY: minY - pad,
            endY: maxY + pad,
            nodeIds: new Set(nodes.map((n) => n.id)),
            offSheetRefs: [],
          },
        ],
        effectiveScale,
      };
    }

    // 4. Multi-page vertical slicing (top -> bottom) with generous margins away from frame borders & Title Block
    const OFF_SHEET_GUTTER_TOP = 50;    // Safe margin from top frame border + compact arrowSource/arrowDestination & wire pin label
    const OFF_SHEET_GUTTER_BOTTOM = 52; // Safe margin above Title Block + compact arrowSource/arrowDestination & wire pin label
    const bandTopY = frameY + OFF_SHEET_GUTTER_TOP;
    const bandBottomY = tbY - OFF_SHEET_GUTTER_BOTTOM;
    const usableDrawH = Math.max(180, bandBottomY - bandTopY);
    const pageWorldH = usableDrawH / effectiveScale;

    const rawSlices: Array<{ startY: number; endY: number }> = [];
    let cursorY = minY - pad;
    const worldMaxY = maxY + pad;

    while (cursorY < worldMaxY - 1) {
      const rawEnd = cursorY + pageWorldH;
      if (rawEnd >= worldMaxY) {
        rawSlices.push({ startY: cursorY, endY: worldMaxY });
        break;
      }

      let cutY = rawEnd;
      // Pull cutY up so NO component straddles the horizontal page boundary
      for (let iter = 0; iter < 6; iter++) {
        let topmostStraddler = Infinity;
        for (const nb of nodeBounds) {
          const safeTop = nb.top - 12;
          const safeBottom = nb.bottom + 12;
          if (safeTop < cutY && safeBottom > cutY) {
            if (safeTop > cursorY + 30) {
              topmostStraddler = Math.min(topmostStraddler, safeTop);
            }
          }
        }
        if (topmostStraddler < Infinity && topmostStraddler < cutY) {
          cutY = topmostStraddler;
        } else {
          break;
        }
      }

      // Guarantee forward progress even if a single component is taller than pageWorldH
      if (cutY <= cursorY + 30) {
        cutY = rawEnd;
      }

      rawSlices.push({ startY: cursorY, endY: cutY });
      cursorY = cutY;
    }

    const totalPages = rawSlices.length;

    // Assign every node to a single owning page (no component duplicated or cut)
    const nodePageIndex = new Map<string | number, number>();
    const slices: CadPageSlice[] = rawSlices.map((s, idx) => ({
      pageIndex: idx,
      totalPages,
      startY: s.startY,
      endY: s.endY,
      nodeIds: new Set<string | number>(),
      offSheetRefs: [],
    }));

    for (const nb of nodeBounds) {
      let assigned = slices.length - 1;
      for (let i = 0; i < slices.length; i++) {
        if (nb.node.position.y < slices[i].endY || i === slices.length - 1) {
          assigned = i;
          break;
        }
      }
      nodePageIndex.set(nb.node.id, assigned);
      slices[assigned].nodeIds.add(nb.node.id);
    }

    // Helper: get clean wire pin/number label (no extra page/component codes)
    const getWireSourceMeta = (wire: CircuitWire): { wireLabel: string; sourceLabel: string } => {
      const netInfo = wireNets.get(wire.id);
      const rawLabel = (wire.label || netInfo?.label || "").trim();
      return { wireLabel: rawLabel, sourceLabel: rawLabel };
    };

    // Helper: clip polyline segments to vertical band [startY, endY] and record boundary crossings
    const clipWireToSlice = (
      wire: CircuitWire,
      points: Point[],
      slice: CadPageSlice
    ): { segments: Array<[Point, Point]>; refs: OffSheetRef[] } => {
      const segments: Array<[Point, Point]> = [];
      const refs: OffSheetRef[] = [];
      const { wireLabel, sourceLabel } = getWireSourceMeta(wire);

      const fromPage = nodePageIndex.get(wire.fromNodeId) ?? slice.pageIndex;
      const toPage = !wire.toWireId
        ? (nodePageIndex.get(wire.toNodeId) ?? slice.pageIndex)
        : slice.pageIndex;

      for (let i = 0; i < points.length - 1; i++) {
        const a = points[i];
        const b = points[i + 1];

        const segMinY = Math.min(a.y, b.y);
        const segMaxY = Math.max(a.y, b.y);
        if (segMaxY < slice.startY - 0.5 || segMinY > slice.endY + 0.5) {
          continue;
        }

        let ca: Point = { x: a.x, y: a.y };
        let cb: Point = { x: b.x, y: b.y };

        if (Math.abs(b.y - a.y) > 0.01) {
          // Crosses top boundary (startY)
          if (a.y < slice.startY && b.y >= slice.startY) {
            const t = (slice.startY - a.y) / (b.y - a.y);
            const ix = a.x + t * (b.x - a.x);
            ca = { x: ix, y: slice.startY };
            if (slice.pageIndex > 0) {
              refs.push({
                side: "top",
                direction: fromPage < slice.pageIndex ? "in" : "out",
                x: ix,
                targetPage: slice.pageIndex, // 1-based previous page
                wireLabel,
                sourceLabel,
              });
            }
          } else if (a.y >= slice.startY && b.y < slice.startY) {
            const t = (slice.startY - a.y) / (b.y - a.y);
            const ix = a.x + t * (b.x - a.x);
            cb = { x: ix, y: slice.startY };
            if (slice.pageIndex > 0) {
              refs.push({
                side: "top",
                direction: toPage < slice.pageIndex ? "out" : "in",
                x: ix,
                targetPage: slice.pageIndex, // 1-based previous page
                wireLabel,
                sourceLabel,
              });
            }
          }

          // Crosses bottom boundary (endY)
          if (a.y <= slice.endY && b.y > slice.endY) {
            const t = (slice.endY - a.y) / (b.y - a.y);
            const ix = a.x + t * (b.x - a.x);
            cb = { x: ix, y: slice.endY };
            if (slice.pageIndex < slice.totalPages - 1) {
              refs.push({
                side: "bottom",
                direction: toPage > slice.pageIndex || fromPage <= slice.pageIndex ? "out" : "in",
                x: ix,
                targetPage: slice.pageIndex + 2, // 1-based next page
                wireLabel,
                sourceLabel,
              });
            }
          } else if (a.y > slice.endY && b.y <= slice.endY) {
            const t = (slice.endY - a.y) / (b.y - a.y);
            const ix = a.x + t * (b.x - a.x);
            ca = { x: ix, y: slice.endY };
            if (slice.pageIndex < slice.totalPages - 1) {
              refs.push({
                side: "bottom",
                direction: fromPage > slice.pageIndex ? "in" : "out",
                x: ix,
                targetPage: slice.pageIndex + 2, // 1-based next page
                wireLabel,
                sourceLabel,
              });
            }
          }
        }

        if (Math.hypot(cb.x - ca.x, cb.y - ca.y) > 0.5) {
          segments.push([ca, cb]);
        }
      }

      return { segments, refs };
    };

    const tagCountMap = new Map<string, number>();
    for (const n of nodes) {
      if (n.tag) {
        tagCountMap.set(n.tag, (tagCountMap.get(n.tag) || 0) + 1);
      }
    }

    const escapeXml = (str: string) => str.replace(/[<>&]/g, "");

    // 5. Render each page SVG
    const pages: string[] = slices.map((slice) => {
      const drawCenterX = frameX + frameW / 2;
      const transX = drawCenterX - cCenterX * effectiveScale;
      const transY = bandTopY - slice.startY * effectiveScale;

      const svgParts: string[] = [];
      svgParts.push(`<?xml version="1.0" encoding="UTF-8"?>`);
      svgParts.push(
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${pageWidth} ${pageHeight}" width="${pageWidth}" height="${pageHeight}">`
      );
      svgParts.push(`<style>
      .cad-bg { fill: ${bgFill}; }
      .cad-border { stroke: ${cadBorderStroke}; stroke-width: 1.5; fill: none; }
      .cad-thin { stroke: ${cadBorderStroke}; stroke-width: 0.75; fill: none; }
      .cad-grid-text { font-family: 'Courier New', monospace; font-size: 10px; font-weight: bold; fill: ${subTextColor}; text-anchor: middle; dominant-baseline: central; }
      .cad-tb-title { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 13px; font-weight: bold; fill: ${textColor}; }
      .cad-tb-header { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 8px; font-weight: bold; fill: ${subTextColor}; text-transform: uppercase; }
      .cad-tb-val { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: 10px; font-weight: 600; fill: ${textColor}; }
      .cad-wire { stroke: ${wireStroke}; stroke-width: ${wireThickness}; fill: none; stroke-linecap: round; stroke-linejoin: round; }
      .cad-wire-dot { fill: ${wireStroke}; }
      .cad-tag { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, monospace, sans-serif; font-size: ${componentTagSize}px; font-weight: bold; fill: ${tagTextColor}; }
      .cad-comment { font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; font-size: ${commentTextSize}px; fill: ${subTextColor}; font-style: normal; }
      .cad-pin { font-family: 'Courier New', monospace; font-size: 8px; font-weight: bold; fill: ${subTextColor}; }
      .cad-wire-label { font-family: 'Courier New', monospace; font-size: ${wireNumberSize}px; font-weight: bold; fill: ${textColor}; text-anchor: middle; dominant-baseline: central; }
      .cad-offsheet-src { font-family: 'Courier New', monospace; font-size: 7.5px; font-weight: bold; fill: ${textColor}; dominant-baseline: central; }
    </style>`);

      // Paper background & CAD borders
      svgParts.push(`<rect width="${pageWidth}" height="${pageHeight}" class="cad-bg" />`);
      svgParts.push(`<rect x="8" y="8" width="${pageWidth - 16}" height="${pageHeight - 16}" class="cad-thin" />`);
      svgParts.push(`<rect x="${frameX}" y="${frameY}" width="${frameW}" height="${frameH}" class="cad-border" />`);

      // Coordinate Grid Reference System
      const cols = 8;
      const rows = 6;
      const colStep = frameW / cols;
      const rowStep = frameH / rows;
      for (let c = 0; c < cols; c++) {
        const cx = frameX + c * colStep + colStep / 2;
        const colNum = String(c + 1);
        svgParts.push(`<text x="${cx}" y="${marginT / 2 + 1}" class="cad-grid-text">${colNum}</text>`);
        svgParts.push(`<text x="${cx}" y="${pageHeight - marginB / 2}" class="cad-grid-text">${colNum}</text>`);
        if (c > 0) {
          const tickX = frameX + c * colStep;
          svgParts.push(`<line x1="${tickX}" y1="${marginT - 4}" x2="${tickX}" y2="${marginT}" class="cad-thin" />`);
          svgParts.push(`<line x1="${tickX}" y1="${pageHeight - marginB}" x2="${tickX}" y2="${pageHeight - marginB + 4}" class="cad-thin" />`);
        }
      }
      const rowLetters = ["A", "B", "C", "D", "E", "F"];
      for (let r = 0; r < rows; r++) {
        const cy = frameY + r * rowStep + rowStep / 2;
        const letter = rowLetters[r] || String.fromCharCode(65 + r);
        svgParts.push(`<text x="${marginL / 2}" y="${cy}" class="cad-grid-text">${letter}</text>`);
        svgParts.push(`<text x="${pageWidth - marginR / 2}" y="${cy}" class="cad-grid-text">${letter}</text>`);
        if (r > 0) {
          const tickY = frameY + r * rowStep;
          svgParts.push(`<line x1="${marginL - 4}" y1="${tickY}" x2="${marginL}" y2="${tickY}" class="cad-thin" />`);
          svgParts.push(`<line x1="${pageWidth - marginR}" y1="${tickY}" x2="${pageWidth - marginR + 4}" y2="${tickY}" class="cad-thin" />`);
        }
      }

      // ISO 7200 Title Block with automatic Sheet Number (e.g. 1/3, 2/3, 3/3)
      svgParts.push(`<g id="cad-title-block">`);
      svgParts.push(`<rect x="${tbX}" y="${tbY}" width="${titleBlockW}" height="${titleBlockH}" class="cad-border" fill="#ffffff" />`);
      svgParts.push(`<line x1="${tbX}" y1="${tbY + 28}" x2="${tbX + titleBlockW}" y2="${tbY + 28}" class="cad-thin" />`);
      svgParts.push(`<line x1="${tbX}" y1="${tbY + 52}" x2="${tbX + titleBlockW}" y2="${tbY + 52}" class="cad-thin" />`);
      svgParts.push(`<line x1="${tbX}" y1="${tbY + 76}" x2="${tbX + titleBlockW}" y2="${tbY + 76}" class="cad-thin" />`);
      const col3W = titleBlockW / 4;
      svgParts.push(`<line x1="${tbX + col3W}" y1="${tbY + 52}" x2="${tbX + col3W}" y2="${tbY + 76}" class="cad-thin" />`);
      svgParts.push(`<line x1="${tbX + col3W * 2}" y1="${tbY + 52}" x2="${tbX + col3W * 2}" y2="${tbY + 76}" class="cad-thin" />`);
      svgParts.push(`<line x1="${tbX + col3W * 3}" y1="${tbY + 52}" x2="${tbX + col3W * 3}" y2="${tbY + 76}" class="cad-thin" />`);

      const safeTitle = escapeXml(options.projectTitle || "RelayFlow Circuit");
      svgParts.push(`<text x="${tbX + 8}" y="${tbY + 18}" class="cad-tb-title">${safeTitle}</text>`);
      svgParts.push(`<text x="${tbX + titleBlockW - 8}" y="${tbY + 18}" text-anchor="end" class="cad-tb-header">${options.paperSize} ${options.orientation.toUpperCase()}</text>`);

      const safeOrg = escapeXml(options.organization || "RelayFlow Industrial CAD Studio");
      svgParts.push(`<text x="${tbX + 8}" y="${tbY + 38}" class="cad-tb-header">ORGANIZATION / COMPANY</text>`);
      svgParts.push(`<text x="${tbX + 8}" y="${tbY + 48}" class="cad-tb-val">${safeOrg}</text>`);

      const safeAuthor = escapeXml(options.author || "RelayFlow Web");
      svgParts.push(`<text x="${tbX + 6}" y="${tbY + 62}" class="cad-tb-header">DRAFTER</text>`);
      svgParts.push(`<text x="${tbX + 6}" y="${tbY + 72}" class="cad-tb-val">${safeAuthor}</text>`);

      const safeDate = escapeXml(options.date || new Date().toISOString().slice(0, 10));
      svgParts.push(`<text x="${tbX + col3W + 6}" y="${tbY + 62}" class="cad-tb-header">DATE</text>`);
      svgParts.push(`<text x="${tbX + col3W + 6}" y="${tbY + 72}" class="cad-tb-val">${safeDate}</text>`);

      const safeScale = escapeXml(options.scale || `1:${(1 / effectiveScale).toFixed(1)}`);
      svgParts.push(`<text x="${tbX + col3W * 2 + 6}" y="${tbY + 62}" class="cad-tb-header">SCALE / SHEET</text>`);
      svgParts.push(`<text x="${tbX + col3W * 2 + 6}" y="${tbY + 72}" class="cad-tb-val">${safeScale} • ${slice.pageIndex + 1}/${totalPages}</text>`);

      const safeRev = escapeXml(options.revision || "REV 1.0");
      svgParts.push(`<text x="${tbX + col3W * 3 + 6}" y="${tbY + 62}" class="cad-tb-header">REVISION</text>`);
      svgParts.push(`<text x="${tbX + col3W * 3 + 6}" y="${tbY + 72}" class="cad-tb-val">${safeRev}</text>`);

      svgParts.push(`<text x="${tbX + 8}" y="${tbY + 86}" class="cad-tb-header" fill="${subTextColor}">IEC 61082 / ISO 7200 STANDARD • RELAYFLOW ELECTRICAL CAD</text>`);
      svgParts.push(`</g>`);

      // Clip schematic strictly inside safe drawing frame (above Title Block) so nothing can ever bleed onto borders
      const clipId = `cad-safe-clip-${slice.pageIndex}`;
      svgParts.push(`<defs><clipPath id="${clipId}"><rect x="${frameX + 10}" y="${frameY + 10}" width="${frameW - 20}" height="${tbY - frameY - 20}" /></clipPath></defs>`);

      // Schematic Drawing Group
      svgParts.push(`<g clip-path="url(#${clipId})"><g id="cad-schematic-drawing" transform="translate(${transX}, ${transY}) scale(${effectiveScale})">`);

      const pageOffSheetRefs: OffSheetRef[] = [];
      const seenRefKeys = new Set<string>();

      // Render clipped wires for this slice
      for (const wire of wires) {
        const points = wireRoutes.get(wire.id);
        if (!points || points.length < 2) continue;

        const { segments, refs } = clipWireToSlice(wire, points, slice);
        for (const r of refs) {
          const dedupKey = `${r.side}|${Math.round(r.x / 4)}|${r.targetPage}|${r.wireLabel}`;
          if (!seenRefKeys.has(dedupKey)) {
            seenRefKeys.add(dedupKey);
            pageOffSheetRefs.push(r);
          }
        }

        if (segments.length === 0) continue;

        // Build path for clipped segments (injecting crossing arc jumps when inside slice)
        const crossings = (crossingsMap.get(wire.id) || []).filter(
          (cp) => cp.y >= slice.startY && cp.y <= slice.endY
        );

        for (const [segA, segB] of segments) {
          const segCrossings = highlightCrossings
            ? crossings.filter((cp) => {
                const minSx = Math.min(segA.x, segB.x) - 1;
                const maxSx = Math.max(segA.x, segB.x) + 1;
                const minSy = Math.min(segA.y, segB.y) - 1;
                const maxSy = Math.max(segA.y, segB.y) + 1;
                return cp.x >= minSx && cp.x <= maxSx && cp.y >= minSy && cp.y <= maxSy;
              })
            : [];

          const pathD =
            segCrossings.length > 0
              ? WireIntersectionResolver.injectArcJumps([segA, segB], segCrossings)
              : `M ${segA.x} ${segA.y} L ${segB.x} ${segB.y}`;
          svgParts.push(`<path d="${pathD}" class="cad-wire" />`);
        }

        // Wire Tap Dots (if inside this slice)
        if (wire.tapPoint && wire.tapPoint.y >= slice.startY && wire.tapPoint.y <= slice.endY) {
          svgParts.push(`<circle cx="${wire.tapPoint.x}" cy="${wire.tapPoint.y}" r="3.5" class="cad-wire-dot" />`);
        }

        // Wire Labels (Ferrules) that fall inside this slice, matching WireLabel.tsx exact placement
        if (showWireLabels) {
          const netInfo = wireNets.get(wire.id);
          const labelText = wire.label || netInfo?.label;
          if (labelText) {
            const optimalPositions = WireNetResolver.getOptimalLabelPositions(points).filter(
              (pos) => pos.y >= slice.startY + 10 && pos.y <= slice.endY - 10
            );
            for (const pos of optimalPositions) {
              svgParts.push(
                this.renderWireLabelSvg(labelText, pos, {
                  wireNumberSize,
                  wireThickness,
                  highContrastBadges,
                  isMono,
                })
              );
            }
          }
        }
      }

      slice.offSheetRefs = pageOffSheetRefs;

      // Render ONLY nodes owned by this page slice (exact worldspace parity with FlowNode.tsx)
      for (const node of nodes) {
        if (!slice.nodeIds.has(node.id)) continue;
        svgParts.push(
          this.renderNodeSvg(node, tagCountMap, symbolSvgMap, {
            isMono,
            componentTagSize,
            commentTextSize,
            showCommentText,
            highContrastBadges,
            showTerminalPinsAlways,
          })
        );
      }

      svgParts.push(`</g></g>`); // End #cad-schematic-drawing & clip wrapper

      // Render Off-Sheet Cross-Reference Symbols using project's arrowSource / arrowDestination symbols
      if (pageOffSheetRefs.length > 0) {
        svgParts.push(`<g id="cad-offsheet-connectors">`);
        const topRefs = pageOffSheetRefs.filter((r) => r.side === "top").sort((a, b) => a.x - b.x);
        const bottomRefs = pageOffSheetRefs.filter((r) => r.side === "bottom").sort((a, b) => a.x - b.x);

        // Compact symbol scale matching public/symbols/arrowSource.svg & arrowDestination.svg (viewBox 0 0 60 120)
        const arrowScale = 0.2; // 12px wide x 24px tall
        const arrowH = 120 * arrowScale; // 24px

        const renderArrowSymbol = (kind: "source" | "destination") => {
          // Exact paths from public/symbols/arrowSource.svg and public/symbols/arrowDestination.svg
          const headPath =
            kind === "source"
              ? "M 40,93.333332 30,120 20,93.333332 Z"
              : "M 40,120 30,93.333335 20,120 Z";
          return `<path d="M 30,93.333332 V 0" fill="none" stroke="${wireStroke}" stroke-width="7" stroke-linecap="round" /><path d="${headPath}" fill="${wireStroke}" stroke="${wireStroke}" stroke-width="3" stroke-linejoin="round" />`;
        };

        const renderSideRefs = (refsList: OffSheetRef[], side: "top" | "bottom") => {
          let lastLabelX = -Infinity;
          let staggerRow = 0;
          for (const ref of refsList) {
            const sx = transX + ref.x * effectiveScale;
            const edgeY = side === "top" ? transY + slice.startY * effectiveScale : transY + slice.endY * effectiveScale;

            if (sx - lastLabelX < 28) {
              staggerRow = (staggerRow + 1) % 2;
            } else {
              staggerRow = 0;
            }
            lastLabelX = sx;

            const kind: "source" | "destination" = ref.direction === "out" ? "source" : "destination";
            const safeWirePin = escapeXml(ref.wireLabel);

            if (side === "bottom") {
              // Stem connects at (sx, edgeY) and points downward
              svgParts.push(
                `<g data-offsheet="${kind}" transform="translate(${sx}, ${edgeY}) scale(${arrowScale}) translate(-30, 0)">${renderArrowSymbol(kind)}</g>`
              );
              if (safeWirePin) {
                svgParts.push(
                  `<text x="${sx}" y="${edgeY + arrowH + 8 + staggerRow * 9}" text-anchor="middle" class="cad-offsheet-src">${safeWirePin}</text>`
                );
              }
            } else {
              // Rotated 180deg so stem connects at (sx, edgeY) and extends upward
              svgParts.push(
                `<g data-offsheet="${kind}" transform="translate(${sx}, ${edgeY}) rotate(180) scale(${arrowScale}) translate(-30, 0)">${renderArrowSymbol(kind)}</g>`
              );
              if (safeWirePin) {
                svgParts.push(
                  `<text x="${sx}" y="${edgeY - arrowH - 8 - staggerRow * 9}" text-anchor="middle" class="cad-offsheet-src">${safeWirePin}</text>`
                );
              }
            }
          }
        };

        renderSideRefs(topRefs, "top");
        renderSideRefs(bottomRefs, "bottom");
        svgParts.push(`</g>`);
      }

      svgParts.push(`</svg>`);
      return svgParts.join("\n");
    });

    return { pages, slices, effectiveScale };
  }
}
