"use client";

import React, { useState, useRef, useEffect, useCallback, useMemo } from "react";
import { useCircuitStore } from "@/store/useCircuitStore";
import { FlowNode } from "./FlowNode";
import { FlowWire } from "./FlowWire";
import { WireNetResolver } from "@/engine/router/WireNetResolver";
import { WireIntersectionResolver } from "@/engine/router/WireIntersectionResolver";
import { NodePopover } from "./NodePopover";
import { MultiNodePopover } from "./MultiNodePopover";
import { MiniMap } from "./MiniMap";
import { ControlPanelBoard } from "./ControlPanelBoard";
import { ContextMenu, ContextMenuTarget } from "./ContextMenu";
import { VirtualProbeHUD, ProbeReading } from "./VirtualProbeHUD";
import { CanvasSearchBar } from "./CanvasSearchBar";
import {
  AlertTriangle,
  Search,
  ZoomIn,
  ZoomOut,
  Maximize2,
  RotateCcw,
  Gauge,
  Map as MapIcon,
  Crosshair,
  Grid2x2,
  Play,
  Square,
  Plus,
  Undo2,
  Redo2,
  Sparkles,
  Boxes,
  BoxSelect,
  Trash2,
  X,
  ChevronDown,
  Scan,
} from "lucide-react";
import { ManhattanRouter } from "@/engine/router/ManhattanRouter";
import { SimulationEngine } from "@/engine/SimulationEngine";
import { Point, WireMargins, CircuitNode, CircuitWire } from "@/engine/types";
import catalogData from "@/constants/components-catalog.json";

const catalog = catalogData as Record<string, any>;

interface FlowCanvasProps {
  zoomScale: number;
  panOffset: { x: number; y: number };
  setPanOffset: React.Dispatch<React.SetStateAction<{ x: number; y: number }>>;
  setZoomScale: React.Dispatch<React.SetStateAction<number>>;
  onOpenPalette?: () => void;
  showMiniMap?: boolean;
  onToggleMiniMap?: () => void;
  probeActive?: boolean;
  onToggleProbe?: () => void;
  isSearchOpen?: boolean;
  onCloseSearch?: () => void;
  searchFocusTrigger?: number;
  onRegisterZoomToFit?: (fn: () => void) => void;
}

interface DraggingNodeState {
  nodeId: string | number;
  startWorldPos: { x: number; y: number };
  initialPositions: Map<string | number, { x: number; y: number }>;
  initialNodes: CircuitNode[];
  initialWires: CircuitWire[];
  hasMoved: boolean;
  shiftKey: boolean;
}

export const FlowCanvas: React.FC<FlowCanvasProps> = ({
  zoomScale,
  panOffset,
  setPanOffset,
  setZoomScale,
  onOpenPalette,
  showMiniMap: controlledShowMiniMap,
  onToggleMiniMap,
  probeActive: controlledProbeActive,
  onToggleProbe,
  isSearchOpen = false,
  onCloseSearch,
  searchFocusTrigger = 0,
  onRegisterZoomToFit,
}) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const [isPanning, setIsPanning] = useState(false);
  const [panStart, setPanStart] = useState({ x: 0, y: 0 });

  // Direct Node Dragging state
  const [draggingNodeState, setDraggingNodeState] = useState<DraggingNodeState | null>(null);

  // Marquee selection state (Track both screen coords for pixel-exact cursor alignment and world coords for circuit node queries)
  interface MarqueeSelectionState {
    startScreenX: number;
    startScreenY: number;
    currentScreenX: number;
    currentScreenY: number;
    startWorldX: number;
    startWorldY: number;
    currentWorldX: number;
    currentWorldY: number;
  }
  const [marquee, setMarquee] = useState<MarqueeSelectionState | null>(null);

  // Quick Spotlight Symbol Search (Tab / Space on Canvas)
  const [showQuickSearch, setShowQuickSearch] = useState(false);
  const [quickSearchQuery, setQuickSearchQuery] = useState("");
  const [quickSearchPos, setQuickSearchPos] = useState({ x: 300, y: 300 });
  const mouseWorldPosRef = useRef({ x: 300, y: 300 });

  // Smart Alignment Guidelines
  interface SmartGuideline {
    type: "horizontal" | "vertical";
    coord: number;
    start: number;
    end: number;
  }
  const [smartGuidelines, setSmartGuidelines] = useState<SmartGuideline[]>([]);

  // Right-Click Context Menu state
  const [contextMenu, setContextMenu] = useState<{
    x: number;
    y: number;
    target: ContextMenuTarget;
  } | null>(null);

  // Virtual Multimeter / Voltage Probe Tool (supports controlled or uncontrolled state)
  const [internalProbeActive, setInternalProbeActive] = useState(false);
  const probeActive = controlledProbeActive !== undefined ? controlledProbeActive : internalProbeActive;
  const setProbeActive = (updater: boolean | ((prev: boolean) => boolean)) => {
    if (onToggleProbe) {
      onToggleProbe();
    } else {
      setInternalProbeActive(updater);
    }
  };
  const probeActiveRef = useRef(probeActive);
  probeActiveRef.current = probeActive;
  const [probeReading, setProbeReading] = useState<ProbeReading | null>(null);

  // Mini-Map visibility (supports controlled or uncontrolled state)
  const [internalShowMiniMap, setInternalShowMiniMap] = useState(false);
  const showMiniMap = controlledShowMiniMap !== undefined ? controlledShowMiniMap : internalShowMiniMap;
  const setShowMiniMap = (updater: boolean | ((prev: boolean) => boolean)) => {
    if (onToggleMiniMap) {
      onToggleMiniMap();
    } else {
      setInternalShowMiniMap(updater);
    }
  };
  useEffect(() => {
    if (controlledShowMiniMap === undefined && typeof window !== "undefined" && window.innerWidth >= 768) {
      setInternalShowMiniMap(true);
    }
  }, [controlledShowMiniMap]);

  // Real-time Cursor Coordinates via DOM refs (zero React re-renders on mouse movement!)
  const cursorXRef = useRef<HTMLElement>(null);
  const cursorYRef = useRef<HTMLElement>(null);

  // Mobile Multi-Select Mode (toggles 1-finger marquee box select & tap-to-add selection)
  const [mobileSelectMode, setMobileSelectMode] = useState(false);

  // Touch gesture state ref for silky-smooth mobile multi-touch
  const touchStateRef = useRef<{
    mode: "none" | "pan" | "pinch" | "nodeDrag" | "marquee" | "cornerDrag";
    lastTapTime: number;
    lastTouchTimestamp: number;
    startDistance: number;
    startZoom: number;
    startCentroidScreen: { x: number; y: number };
    startCentroidWorld: { x: number; y: number };
    startPan: { x: number; y: number };
    startTouchPos: { x: number; y: number };
    longPressTimer: any;
    hasMoved: boolean;
  }>({
    mode: "none",
    lastTapTime: 0,
    lastTouchTimestamp: 0,
    startDistance: 0,
    startZoom: 1,
    startCentroidScreen: { x: 0, y: 0 },
    startCentroidWorld: { x: 0, y: 0 },
    startPan: { x: 0, y: 0 },
    startTouchPos: { x: 0, y: 0 },
    longPressTimer: null,
    hasMoved: false,
  });

  // Granular store subscriptions (prevents re-rendering FlowCanvas when HardwareSheet, modals, or unrelated store properties update)
  const nodes = useCircuitStore((s) => s.nodes);
  const wires = useCircuitStore((s) => s.wires);
  const selectedNodeIds = useCircuitStore((s) => s.selectedNodeIds);
  const selectedWireIds = useCircuitStore((s) => s.selectedWireIds);
  const wireRoutingMode = useCircuitStore((s) => s.wireRoutingMode);
  const wireDraft = useCircuitStore((s) => s.wireDraft);
  const theme = useCircuitStore((s) => s.theme);
  const locale = useCircuitStore((s) => s.locale);
  const showGrid = useCircuitStore((s) => s.canvasPreferences.showGrid);
  const showSubGrid = useCircuitStore((s) => s.canvasPreferences.showSubGrid);
  const showMajorGrid = useCircuitStore((s) => s.canvasPreferences.showMajorGrid);
  const showWireLabels = useCircuitStore((s) => s.showWireLabels);
  const pageViewEnabled = useCircuitStore((s) => s.pageViewEnabled);
  const isSimulating = useCircuitStore((s) => s.isSimulating);
  const simulationSpeed = useCircuitStore((s) => s.simulationSpeed);
  const isReadOnlyViewer = useCircuitStore((s) => s.isReadOnlyViewer);
  const shortCircuit = useCircuitStore((s) => s.shortCircuit);
  const shortCircuitMessage = useCircuitStore((s) => s.shortCircuitMessage);
  const clipboard = useCircuitStore((s) => s.clipboard);
  const undoStack = useCircuitStore((s) => s.undoStack);
  const redoStack = useCircuitStore((s) => s.redoStack);
  const recentComponentIds = useCircuitStore((s) => s.recentComponentIds);

  // Actions (reference-stable, won't trigger re-renders)
  const togglePageView = useCircuitStore((s) => s.togglePageView);
  const addNode = useCircuitStore((s) => s.addNode);
  const rotateSelectedNodes = useCircuitStore((s) => s.rotateSelectedNodes);
  const rotateNode = useCircuitStore((s) => s.rotateNode);
  const flipSelectedNodes = useCircuitStore((s) => s.flipSelectedNodes);
  const flipNode = useCircuitStore((s) => s.flipNode);
  const deleteSelection = useCircuitStore((s) => s.deleteSelection);
  const deleteNode = useCircuitStore((s) => s.deleteNode);
  const deleteWire = useCircuitStore((s) => s.deleteWire);
  const bringToFront = useCircuitStore((s) => s.bringToFront);
  const sendToBack = useCircuitStore((s) => s.sendToBack);
  const duplicateSelection = useCircuitStore((s) => s.duplicateSelection);
  const copySelection = useCircuitStore((s) => s.copySelection);
  const pasteSelection = useCircuitStore((s) => s.pasteSelection);
  const clearSelection = useCircuitStore((s) => s.clearSelection);
  const selectAll = useCircuitStore((s) => s.selectAll);
  const selectNode = useCircuitStore((s) => s.selectNode);
  const selectWire = useCircuitStore((s) => s.selectWire);
  const toggleComponentState = useCircuitStore((s) => s.toggleComponentState);
  const setComponentPressed = useCircuitStore((s) => s.setComponentPressed);
  const updateNodesPositions = useCircuitStore((s) => s.updateNodesPositions);
  const startSimulation = useCircuitStore((s) => s.startSimulation);
  const stopSimulation = useCircuitStore((s) => s.stopSimulation);
  const tickTimerSimulation = useCircuitStore((s) => s.tickTimerSimulation);
  const splitWireAtJunction = useCircuitStore((s) => s.splitWireAtJunction);
  const updateWireMargins = useCircuitStore((s) => s.updateWireMargins);
  const updateWireWaypoints = useCircuitStore((s) => s.updateWireWaypoints);
  const updateWireTapPoint = useCircuitStore((s) => s.updateWireTapPoint);
  const undo = useCircuitStore((s) => s.undo);
  const redo = useCircuitStore((s) => s.redo);
  const autoLayout = useCircuitStore((s) => s.autoLayout);
  const startWireDraft = useCircuitStore((s) => s.startWireDraft);
  const updateWireDraft = useCircuitStore((s) => s.updateWireDraft);
  const completeWireDraft = useCircuitStore((s) => s.completeWireDraft);
  const cancelWireDraft = useCircuitStore((s) => s.cancelWireDraft);
  const updateNodeData = useCircuitStore((s) => s.updateNodeData);

  const [isSpacePressed, setIsSpacePressed] = useState(false);
  const [editingCommentNodeId, setEditingCommentNodeId] = useState<string | number | null>(null);
  const [popoverEditingNodeId, setPopoverEditingNodeId] = useState<string | number | null>(null);
  const [initialCommentChar, setInitialCommentChar] = useState<string | null>(null);
  const [draggingCornerState, setDraggingCornerState] = useState<{
    wireId: string | number;
    cornerIndex: number;
    cornerCount: number;
    initialPoint: Point;
    initialMargins: WireMargins;
    p1: Point;
    dir1: number;
    p2: Point;
    dir2: number;
    points: Point[];
    isVerticalRouting: boolean;
  } | null>(null);
  const draggingCornerRef = useRef<typeof draggingCornerState>(null);
  draggingCornerRef.current = draggingCornerState;
  const [draggingTapPointState, setDraggingTapPointState] = useState<{
    wireId: string | number;
    initialTapPoint: Point;
    targetWirePoints: Point[];
  } | null>(null);
  const [draggingSegmentState, setDraggingSegmentState] = useState<{
    wireId: string | number;
    segmentIndex: number;
    orientation: "horizontal" | "vertical";
    initialPoints: Point[];
    hasMoved: boolean;
  } | null>(null);
  const draggingSegmentRef = useRef<typeof draggingSegmentState>(null);
  draggingSegmentRef.current = draggingSegmentState;

  const zoomScaleRef = useRef(zoomScale);
  zoomScaleRef.current = zoomScale;

  const panOffsetRef = useRef(panOffset);
  panOffsetRef.current = panOffset;

  // Cached container rect to completely eliminate DOM layout thrashing (getBoundingClientRect) during 60-120fps mouse moves
  const cachedRectRef = useRef<DOMRect | null>(null);

  useEffect(() => {
    const handleResize = () => {
      cachedRectRef.current = null;
    };
    window.addEventListener("resize", handleResize);
    window.addEventListener("scroll", handleResize, { passive: true });

    let observer: ResizeObserver | null = null;
    if (containerRef.current && typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(() => {
        if (containerRef.current) {
          cachedRectRef.current = containerRef.current.getBoundingClientRect();
        }
      });
      observer.observe(containerRef.current);
    }

    return () => {
      window.removeEventListener("resize", handleResize);
      window.removeEventListener("scroll", handleResize);
      if (observer) observer.disconnect();
    };
  }, []);

  // Convert screen coordinates to canvas world coordinates with stable callback
  const screenToWorld = useCallback((clientX: number, clientY: number) => {
    if (!containerRef.current) return { x: 0, y: 0 };
    if (!cachedRectRef.current) {
      cachedRectRef.current = containerRef.current.getBoundingClientRect();
    }
    const rect = cachedRectRef.current;
    const x = (clientX - rect.left - panOffsetRef.current.x) / zoomScaleRef.current;
    const y = (clientY - rect.top - panOffsetRef.current.y) / zoomScaleRef.current;
    return { x, y };
  }, []);

  // Zoom to Fit (Fits all circuit nodes neatly inside viewport)
  const handleZoomToFit = useCallback(() => {
    if (!containerRef.current || nodes.length === 0) {
      if (pageViewEnabled && containerRef.current) {
        const cW = containerRef.current.clientWidth;
        const cH = containerRef.current.clientHeight;
        const fitScale = Math.min(Math.max(0.3, Math.min(cW / 1300, cH / 1000)), 1);
        setZoomScale(fitScale);
        setPanOffset({
          x: cW / 2 - 600 * fitScale,
          y: cH / 2 - 450 * fitScale,
        });
        return;
      }
      setZoomScale(1);
      setPanOffset({ x: 100, y: 50 });
      return;
    }

    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;

    for (const n of nodes) {
      if (n.position.x < minX) minX = n.position.x;
      if (n.position.y < minY) minY = n.position.y;
      if (n.position.x + 120 > maxX) maxX = n.position.x + 120;
      if (n.position.y + 120 > maxY) maxY = n.position.y + 120;
    }

    const padding = 120;
    const circuitW = maxX - minX + padding * 2;
    const circuitH = maxY - minY + padding * 2;

    const cW = containerRef.current.clientWidth;
    const cH = containerRef.current.clientHeight;

    const fitScale = Math.min(Math.max(0.3, Math.min(cW / circuitW, cH / circuitH)), 1.8);
    const centerX = (minX + maxX) / 2;
    const centerY = (minY + maxY) / 2;

    setZoomScale(fitScale);
    setPanOffset({
      x: cW / 2 - centerX * fitScale,
      y: cH / 2 - centerY * fitScale,
    });
  }, [nodes, containerRef, setZoomScale, setPanOffset]);

  useEffect(() => {
    onRegisterZoomToFit?.(handleZoomToFit);
  }, [onRegisterZoomToFit, handleZoomToFit]);

  const handleZoomIn = () => setZoomScale((prev) => Math.min(3, prev * 1.15));
  const handleZoomOut = () => setZoomScale((prev) => Math.max(0.2, prev * 0.85));
  const handleResetZoom = () => {
    setZoomScale(1);
    setPanOffset({ x: 100, y: 50 });
  };

  const [hoveredWireId, setHoveredWireId] = useState<string | number | null>(null);

  // Virtual Multimeter Probe Handlers
  const handleWireHover = useCallback((wire: CircuitWire, e: React.MouseEvent) => {
    setHoveredWireId(wire.id);
    if (!probeActiveRef.current) return;
    setProbeReading({
      potential: wire.potential || null,
      isEnergized: Boolean(wire.isHot),
      name: "Wire Conductor",
      screenPos: { x: e.clientX, y: e.clientY },
    });
  }, []);

  const handleWireLeave = useCallback(() => {
    setHoveredWireId(null);
    if (probeActiveRef.current) setProbeReading(null);
  }, []);

  const handlePortHover = useCallback((node: CircuitNode, portId: number, e: React.MouseEvent) => {
    if (!probeActiveRef.current) return;
    const state = useCircuitStore.getState();
    const comp = catalog[node.componentId];
    const port = comp?.nodes?.find((n: any) => n.id === portId);

    let potential: string | null = null;
    const connectedWire = state.wires.find(
      (w) =>
        (w.fromNodeId === node.id && w.fromPortId === portId) ||
        (w.toNodeId === node.id && w.toPortId === portId)
    );

    if (connectedWire?.potential) {
      potential = connectedWire.potential;
    } else if (node.componentId === "sourceL1") potential = "L1";
    else if (node.componentId === "sourceL2") potential = "L2";
    else if (node.componentId === "sourceL3") potential = "L3";
    else if (node.componentId === "sourceN") potential = "N";
    else if (node.componentId === "sourcePlus") potential = "+24V";
    else if (node.componentId === "sourceNegative") potential = "-24V";
    else if (node.componentId === "sourceL1L2L3" || node.componentId === "sourceL1L2L3N") {
      if (portId === 0) potential = "L1";
      else if (portId === 1) potential = "L2";
      else if (portId === 2) potential = "L3";
      else if (portId === 3) potential = "N";
    }

    setProbeReading({
      potential,
      isEnergized: Boolean(node.isEnergized || connectedWire?.isHot),
      name: node.name,
      terminalTag: port?.tag || String(portId),
      screenPos: { x: e.clientX, y: e.clientY },
    });
  }, []);

  const handlePortLeave = useCallback(() => {
    if (probeActiveRef.current) setProbeReading(null);
  }, []);

  // Context Menu Handlers
  const handleNodeContextMenu = useCallback((node: CircuitNode, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const state = useCircuitStore.getState();
    if (state.isReadOnlyViewer) return;
    if (!state.selectedNodeIds.has(node.id)) {
      state.selectNode(node.id, false);
    }
    const worldPos = screenToWorld(e.clientX, e.clientY);
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      target: { type: "node", node, worldPos },
    });
  }, [screenToWorld]);

  const handleWireContextMenu = useCallback((wire: CircuitWire, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    const state = useCircuitStore.getState();
    if (state.isReadOnlyViewer) return;
    if (!state.selectedWireIds.has(wire.id)) {
      state.selectWire(wire.id, false);
    }
    const worldPos = screenToWorld(e.clientX, e.clientY);
    setContextMenu({
      x: e.clientX,
      y: e.clientY,
      target: { type: "wire", wire, worldPos },
    });
  }, [screenToWorld]);

  // Canvas Mouse Down
  const handleMouseDown = (e: React.MouseEvent) => {
    // Ignore synthetic mouse events fired right after touch interactions on mobile
    if (Date.now() - touchStateRef.current.lastTouchTimestamp < 500) return;

    if (contextMenu) setContextMenu(null);
    if (popoverEditingNodeId) setPopoverEditingNodeId(null);
    if (editingCommentNodeId) {
      if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      } else {
        setEditingCommentNodeId(null);
        setInitialCommentChar(null);
      }
    }

    // If drawing a wire and clicking empty area, cancel draft
    if (wireDraft) {
      cancelWireDraft();
      return;
    }

    // In Read-Only Viewer mode: Left click drag, Middle click, or Space+Click smoothly pans the diagram
    if (isReadOnlyViewer) {
      if (e.button === 0 || e.button === 1 || isSpacePressed) {
        setIsPanning(true);
        setPanStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
        return;
      }
    }

    // Middle click or Space+Click initiates Pan
    if (e.button === 1 || isSpacePressed) {
      setIsPanning(true);
      setPanStart({ x: e.clientX - panOffset.x, y: e.clientY - panOffset.y });
      if (!e.shiftKey) clearSelection();
      return;
    }

    // Left Click on empty canvas: Start Marquee Selection (CAD Box Selection)
    if (e.button === 0) {
      if (containerRef.current) {
        cachedRectRef.current = containerRef.current.getBoundingClientRect();
      }
      const rect = cachedRectRef.current || { left: 0, top: 0 };
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;
      const worldPos = screenToWorld(e.clientX, e.clientY);
      setMarquee({
        startScreenX: screenX,
        startScreenY: screenY,
        currentScreenX: screenX,
        currentScreenY: screenY,
        startWorldX: worldPos.x,
        startWorldY: worldPos.y,
        currentWorldX: worldPos.x,
        currentWorldY: worldPos.y,
      });
      if (!e.shiftKey && !mobileSelectMode) clearSelection();
    }
  };

  // Core Node Dragging (Unified for Mouse & Touch)
  const startDraggingNode = useCallback((
    nodeId: string | number,
    clientX: number,
    clientY: number,
    shiftKey: boolean = false
  ) => {
    const state = useCircuitStore.getState();
    if (state.isSimulating) {
      state.toggleComponentState(nodeId);
      return;
    }

    if (state.isReadOnlyViewer) {
      return;
    }

    setPopoverEditingNodeId(null);

    const worldPos = screenToWorld(clientX, clientY);

    // Determine nodes to drag together
    let targetIds: (string | number)[] = [nodeId];
    if (state.selectedNodeIds.has(nodeId)) {
      targetIds = Array.from(state.selectedNodeIds);
    } else if (!shiftKey) {
      state.selectNode(nodeId, false);
      targetIds = [nodeId];
    }

    const initialPositions = new Map<string | number, { x: number; y: number }>();
    for (const id of targetIds) {
      const n = state.nodes.find((node) => node.id === id);
      if (n && !n.locked) {
        initialPositions.set(id, { ...n.position });
      }
    }

    setDraggingNodeState({
      nodeId,
      startWorldPos: worldPos,
      initialPositions,
      initialNodes: state.nodes,
      initialWires: state.wires,
      hasMoved: false,
      shiftKey,
    });
  }, [screenToWorld]);

  const moveDraggingNode = (worldPos: { x: number; y: number }) => {
    if (!draggingNodeState || draggingNodeState.initialPositions.size === 0) return;

    let dx = worldPos.x - draggingNodeState.startWorldPos.x;
    let dy = worldPos.y - draggingNodeState.startWorldPos.y;

    if (Math.hypot(dx, dy) > 3) {
      draggingNodeState.hasMoved = true;
    }

    if (draggingNodeState.hasMoved) {
      const newGuidelines: SmartGuideline[] = [];
      const SNAP_THRESHOLD = 8;
      const primaryNode = nodes.find((n) => n.id === draggingNodeState.nodeId);

      if (primaryNode) {
        const initPos = draggingNodeState.initialPositions.get(primaryNode.id) || primaryNode.position;
        let candidateX = initPos.x + dx;
        let candidateY = initPos.y + dy;

        // Check vertical alignment (same X)
        for (const other of nodes) {
          if (draggingNodeState.initialPositions.has(other.id)) continue;
          if (Math.abs(candidateX - other.position.x) <= SNAP_THRESHOLD) {
            dx = other.position.x - initPos.x;
            candidateX = other.position.x;
            newGuidelines.push({
              type: "vertical",
              coord: other.position.x,
              start: Math.min(candidateY, other.position.y) - 60,
              end: Math.max(candidateY, other.position.y) + 60,
            });
            break;
          }
        }

        // Check horizontal alignment (same Y)
        for (const other of nodes) {
          if (draggingNodeState.initialPositions.has(other.id)) continue;
          if (Math.abs(candidateY - other.position.y) <= SNAP_THRESHOLD) {
            dy = other.position.y - initPos.y;
            candidateY = other.position.y;
            newGuidelines.push({
              type: "horizontal",
              coord: other.position.y,
              start: Math.min(candidateX, other.position.x) - 60,
              end: Math.max(candidateX, other.position.x) + 60,
            });
            break;
          }
        }
      }

      setSmartGuidelines(newGuidelines);

      const updates = Array.from(draggingNodeState.initialPositions.entries()).map(([id, pos]) => ({
        id,
        position: {
          x: pos.x + dx,
          y: pos.y + dy,
        },
      }));
      updateNodesPositions(updates, false, {
        nodes: draggingNodeState.initialNodes,
        wires: draggingNodeState.initialWires,
      }); // live drag
    }
  };

  const finishDraggingNode = () => {
    setSmartGuidelines([]);
    if (!draggingNodeState) return;

    if (draggingNodeState.hasMoved) {
      // Restore initial nodes & wires briefly so pushHistory captures pre-drag state, then commit final snapped positions
      const finalUpdates = Array.from(draggingNodeState.initialPositions.entries()).map(([id]) => {
        const n = nodes.find((node) => node.id === id);
        return {
          id,
          position: n?.position || { x: 0, y: 0 },
        };
      });
      useCircuitStore.setState({
        nodes: draggingNodeState.initialNodes,
        wires: draggingNodeState.initialWires,
      });
      updateNodesPositions(finalUpdates, true);
    } else {
      // Simple Click without movement
      if (isSimulating) {
        toggleComponentState(draggingNodeState.nodeId);
      } else {
        selectNode(draggingNodeState.nodeId, draggingNodeState.shiftKey);
      }
    }
    setDraggingNodeState(null);
  };

  // Node Mouse Down (initiates drag or click)
  const handleNodeMouseDown = useCallback((nodeId: string | number, e: React.MouseEvent) => {
    e.stopPropagation();
    // Ignore synthetic mouse events fired right after touch interactions on mobile
    if (Date.now() - touchStateRef.current.lastTouchTimestamp < 500) return;

    if (popoverEditingNodeId && popoverEditingNodeId !== nodeId) {
      setPopoverEditingNodeId(null);
    }
    if (editingCommentNodeId && editingCommentNodeId !== nodeId) {
      if (typeof document !== "undefined" && document.activeElement instanceof HTMLElement) {
        document.activeElement.blur();
      } else {
        setEditingCommentNodeId(null);
        setInitialCommentChar(null);
      }
    }
    if (e.button !== 0) return;
    startDraggingNode(nodeId, e.clientX, e.clientY, e.shiftKey || mobileSelectMode);
  }, [startDraggingNode, editingCommentNodeId, popoverEditingNodeId, mobileSelectMode]);

  // Node Touch Start (mobile node touch & drag)
  const handleNodeTouchStart = useCallback((nodeId: string | number, e: React.TouchEvent) => {
    e.stopPropagation();
    touchStateRef.current.lastTouchTimestamp = Date.now();
    setContextMenu(null);

    const touch = e.touches[0];
    if (!touch) return;

    if (touchStateRef.current.longPressTimer) {
      clearTimeout(touchStateRef.current.longPressTimer);
      touchStateRef.current.longPressTimer = null;
    }

    // Set long press timer for Node Context Menu on mobile (500ms)
    const targetNode = useCircuitStore.getState().nodes.find((n) => n.id === nodeId);
    if (targetNode) {
      const clientX = touch.clientX;
      const clientY = touch.clientY;
      const worldPos = screenToWorld(clientX, clientY);
      touchStateRef.current.longPressTimer = setTimeout(() => {
        if (!touchStateRef.current.hasMoved) {
          setContextMenu({
            x: clientX,
            y: clientY,
            target: { type: "node", node: targetNode, worldPos },
          });
        }
      }, 500);
    }

    touchStateRef.current.mode = "nodeDrag";
    touchStateRef.current.startTouchPos = { x: touch.clientX, y: touch.clientY };
    touchStateRef.current.hasMoved = false;

    startDraggingNode(nodeId, touch.clientX, touch.clientY, mobileSelectMode);
  }, [screenToWorld, startDraggingNode, mobileSelectMode]);

  const updateDraggingCorner = (worldPos: Point) => {
    const activeCorner = draggingCornerRef.current || draggingCornerState;
    if (!activeCorner) return;
    const { wireId, cornerIndex, points } = activeCorner;
    const target: Point = {
      x: Math.round(worldPos.x / 30) * 30,
      y: Math.round(worldPos.y / 30) * 30,
    };

    let nextWaypoints: Point[];
    if (points.length === 2) {
      // Straight wire: pulling sideways/vertically creates a clean 4-bend U-detour channel
      const p1 = points[0];
      const p2 = points[1];
      const isStraightVert = Math.abs(p1.x - p2.x) < 2;
      const isStraightHoriz = Math.abs(p1.y - p2.y) < 2;

      if (isStraightVert) {
        if (Math.abs(target.x - p1.x) < 2) {
          nextWaypoints = [];
        } else {
          const dirSign = p2.y >= p1.y ? 1 : -1;
          const halfSpan = Math.abs(p2.y - p1.y) / 2;
          const offset = Math.min(30, Math.floor(halfSpan / 30) * 30 || halfSpan);
          const y1 = Math.round((p1.y + dirSign * offset) / 30) * 30;
          const y2 = Math.round((p2.y - dirSign * offset) / 30) * 30;
          nextWaypoints = [
            { x: target.x, y: y1 },
            { x: target.x, y: y2 },
          ];
        }
      } else if (isStraightHoriz) {
        if (Math.abs(target.y - p1.y) < 2) {
          nextWaypoints = [];
        } else {
          const dirSign = p2.x >= p1.x ? 1 : -1;
          const halfSpan = Math.abs(p2.x - p1.x) / 2;
          const offset = Math.min(30, Math.floor(halfSpan / 30) * 30 || halfSpan);
          const x1 = Math.round((p1.x + dirSign * offset) / 30) * 30;
          const x2 = Math.round((p2.x - dirSign * offset) / 30) * 30;
          nextWaypoints = [
            { x: x1, y: target.y },
            { x: x2, y: target.y },
          ];
        }
      } else {
        nextWaypoints = [target];
      }
    } else {
      const corners = points.slice(1, -1).map((p) => ({ ...p }));
      const cIdx = Math.max(0, Math.min(corners.length - 1, cornerIndex - 1));
      const oldCorner = corners[cIdx];
      corners[cIdx] = target;

      if (cIdx > 0) {
        const prev = corners[cIdx - 1];
        if (Math.abs(prev.x - oldCorner.x) < 2) prev.x = target.x;
        else if (Math.abs(prev.y - oldCorner.y) < 2) prev.y = target.y;
      }
      if (cIdx < corners.length - 1) {
        const next = corners[cIdx + 1];
        if (Math.abs(next.x - oldCorner.x) < 2) next.x = target.x;
        else if (Math.abs(next.y - oldCorner.y) < 2) next.y = target.y;
      }

      nextWaypoints = corners;
    }

    updateWireWaypoints(wireId, nextWaypoints, false);
  };

  const handleStartDragSegment = useCallback(
    (
      wire: CircuitWire,
      segmentIndex: number,
      orientation: "horizontal" | "vertical",
      points: Point[],
      e: React.MouseEvent
    ) => {
      if (isReadOnlyViewer || isSimulating) return;
      e.stopPropagation();
      const state = {
        wireId: wire.id,
        segmentIndex,
        orientation,
        initialPoints: points.map((p) => ({ ...p })),
        hasMoved: false,
      };
      draggingSegmentRef.current = state;
      setDraggingSegmentState(state);
    },
    [isReadOnlyViewer, isSimulating]
  );

  const updateDraggingSegment = (worldPos: Point) => {
    const activeSeg = draggingSegmentRef.current || draggingSegmentState;
    if (!activeSeg) return;

    const { wireId, segmentIndex, orientation, initialPoints } = activeSeg;
    const targetX = Math.round(worldPos.x / 15) * 15;
    const targetY = Math.round(worldPos.y / 15) * 15;

    let nextWaypoints: Point[];

    if (initialPoints.length === 2) {
      const p0 = initialPoints[0];
      const p1 = initialPoints[1];
      if (orientation === "horizontal") {
        if (Math.abs(targetY - p0.y) < 1) {
          nextWaypoints = [];
        } else {
          nextWaypoints = [
            { x: p0.x, y: targetY },
            { x: p1.x, y: targetY },
          ];
        }
      } else {
        if (Math.abs(targetX - p0.x) < 1) {
          nextWaypoints = [];
        } else {
          nextWaypoints = [
            { x: targetX, y: p0.y },
            { x: targetX, y: p1.y },
          ];
        }
      }
    } else {
      const pts = initialPoints.map((p) => ({ ...p }));
      const lastIdx = pts.length - 1;
      const i = segmentIndex;

      if (orientation === "horizontal") {
        if (i === 0) {
          pts[1] = { ...pts[1], y: targetY };
          pts.splice(1, 0, { x: pts[0].x, y: targetY });
        } else if (i + 1 === lastIdx) {
          pts[i] = { ...pts[i], y: targetY };
          pts.splice(lastIdx, 0, { x: pts[lastIdx].x, y: targetY });
        } else {
          pts[i] = { ...pts[i], y: targetY };
          pts[i + 1] = { ...pts[i + 1], y: targetY };
        }
      } else {
        if (i === 0) {
          pts[1] = { ...pts[1], x: targetX };
          pts.splice(1, 0, { x: targetX, y: pts[0].y });
        } else if (i + 1 === lastIdx) {
          pts[i] = { ...pts[i], x: targetX };
          pts.splice(lastIdx, 0, { x: targetX, y: pts[lastIdx].y });
        } else {
          pts[i] = { ...pts[i], x: targetX };
          pts[i + 1] = { ...pts[i + 1], x: targetX };
        }
      }

      nextWaypoints = pts.slice(1, -1);
    }

    if (!activeSeg.hasMoved) {
      const movedState = { ...activeSeg, hasMoved: true };
      draggingSegmentRef.current = movedState;
      setDraggingSegmentState(movedState);
    }
    updateWireWaypoints(wireId, nextWaypoints, false);
  };

  // Canvas Mouse Move
  const handleMouseMove = (e: React.MouseEvent) => {
    const worldPos = screenToWorld(e.clientX, e.clientY);
    mouseWorldPosRef.current = worldPos;

    // Fast O(1) text update without re-rendering the whole canvas tree
    const rx = Math.round(worldPos.x);
    const ry = Math.round(worldPos.y);
    if (cursorXRef.current) cursorXRef.current.textContent = String(rx);
    if (cursorYRef.current) cursorYRef.current.textContent = String(ry);

    // -1. Live Wire Connection Point (Tap Junction Dot) Dragging - strictly constrained to host wire segments
    if (draggingTapPointState) {
      const nearest = ManhattanRouter.getNearestPointOnSegments(
        worldPos,
        draggingTapPointState.targetWirePoints
      );
      const currentWire = wires.find((w) => w.id === draggingTapPointState.wireId);
      if (
        !currentWire?.tapPoint ||
        currentWire.tapPoint.x !== nearest.point.x ||
        currentWire.tapPoint.y !== nearest.point.y
      ) {
        updateWireTapPoint(draggingTapPointState.wireId, nearest.point, false);
      }
      return;
    }

    // 0. Live Wire Segment Dragging (direct perpendicular drag on any segment)
    if (draggingSegmentRef.current || draggingSegmentState) {
      updateDraggingSegment(worldPos);
      return;
    }

    // 0. Live Wire Corner Dragging (Corner Handles on hover)
    if (draggingCornerState) {
      updateDraggingCorner(worldPos);
      return;
    }

    // 1. Handle active node dragging (120 FPS live update) with Magnetic Alignment Smart Guides
    if (draggingNodeState) {
      moveDraggingNode(worldPos);
      return;
    }

    // 2. Update active wire draft line
    if (wireDraft) {
      updateWireDraft(worldPos);
    }

    // 3. Pan canvas
    if (isPanning) {
      setPanOffset({
        x: e.clientX - panStart.x,
        y: e.clientY - panStart.y,
      });
      return;
    }

    // 4. Marquee selection
    if (marquee) {
      const rect = cachedRectRef.current || containerRef.current?.getBoundingClientRect() || { left: 0, top: 0 };
      const screenX = e.clientX - rect.left;
      const screenY = e.clientY - rect.top;
      setMarquee((prev) =>
        prev
          ? {
              ...prev,
              currentScreenX: screenX,
              currentScreenY: screenY,
              currentWorldX: worldPos.x,
              currentWorldY: worldPos.y,
            }
          : null
      );
    }
  };

  const commitMarqueeSelection = (m: MarqueeSelectionState, additive: boolean) => {
    const minX = Math.min(m.startWorldX, m.currentWorldX);
    const maxX = Math.max(m.startWorldX, m.currentWorldX);
    const minY = Math.min(m.startWorldY, m.currentWorldY);
    const maxY = Math.max(m.startWorldY, m.currentWorldY);

    if (maxX - minX > 5 || maxY - minY > 5) {
      const newlySelected = new Set(additive ? selectedNodeIds : []);
      for (const node of nodes) {
        const comp = catalog[node.componentId];
        const w = comp?.width || 120;
        const h = comp?.height || 120;
        const nodeLeft = node.position.x - w / 2;
        const nodeRight = node.position.x + w / 2;
        const nodeTop = node.position.y - h / 2;
        const nodeBottom = node.position.y + h / 2;

        if (
          nodeLeft <= maxX &&
          nodeRight >= minX &&
          nodeTop <= maxY &&
          nodeBottom >= minY
        ) {
          newlySelected.add(node.id);
        }
      }

      useCircuitStore.setState({
        selectedNodeIds: newlySelected,
        selectedWireIds: new Set(),
      });
    }
    setMarquee(null);
  };

  // Canvas Mouse Up
  const handleMouseUp = (e: React.MouseEvent) => {
    setSmartGuidelines([]);

    if (draggingTapPointState) {
      const currentWire = wires.find((w) => w.id === draggingTapPointState.wireId);
      if (currentWire && currentWire.tapPoint) {
        updateWireTapPoint(draggingTapPointState.wireId, currentWire.tapPoint, true);
      }
      setDraggingTapPointState(null);
      return;
    }

    const activeSeg = draggingSegmentRef.current || draggingSegmentState;
    if (activeSeg) {
      if (activeSeg.hasMoved) {
        const currentWire = wires.find((w) => w.id === activeSeg.wireId);
        if (currentWire) {
          updateWireWaypoints(activeSeg.wireId, currentWire.waypoints, true);
        }
      }
      draggingSegmentRef.current = null;
      setDraggingSegmentState(null);
      return;
    }

    if (draggingCornerState) {
      const currentWire = wires.find((w) => w.id === draggingCornerState.wireId);
      if (currentWire) {
        updateWireWaypoints(draggingCornerState.wireId, currentWire.waypoints, true);
      }
      setDraggingCornerState(null);
      return;
    }

    if (draggingNodeState) {
      finishDraggingNode();
    }

    // Process Marquee Selection
    if (marquee) {
      commitMarqueeSelection(marquee, e.shiftKey || mobileSelectMode);
    }

    setIsPanning(false);
  };

  // Canvas Touch Start
  const handleTouchStart = (e: React.TouchEvent) => {
    touchStateRef.current.lastTouchTimestamp = Date.now();
    if (contextMenu) setContextMenu(null);

    if (touchStateRef.current.longPressTimer) {
      clearTimeout(touchStateRef.current.longPressTimer);
      touchStateRef.current.longPressTimer = null;
    }

    // 2-Finger Touch: Smooth Anchored Pinch Zoom & 2-finger Pan
    if (e.touches.length === 2) {
      // Cancel any in-progress 1-finger marquee, node drag, or wire corner drag when transitioning to 2-finger pan/zoom
      if (marquee) setMarquee(null);
      if (draggingNodeState) setDraggingNodeState(null);
      if (draggingCornerRef.current || draggingCornerState) {
        draggingCornerRef.current = null;
        setDraggingCornerState(null);
      }
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const cx = (t1.clientX + t2.clientX) / 2;
      const cy = (t1.clientY + t2.clientY) / 2;

      if (!cachedRectRef.current && containerRef.current) {
        cachedRectRef.current = containerRef.current.getBoundingClientRect();
      }
      const rect = cachedRectRef.current || { left: 0, top: 0 };
      const currentZoom = zoomScaleRef.current;
      const currentPan = panOffsetRef.current;

      const worldCentroid = {
        x: (cx - rect.left - currentPan.x) / currentZoom,
        y: (cy - rect.top - currentPan.y) / currentZoom,
      };

      touchStateRef.current = {
        ...touchStateRef.current,
        mode: "pinch",
        startDistance: dist,
        startZoom: currentZoom,
        startCentroidScreen: { x: cx, y: cy },
        startCentroidWorld: worldCentroid,
        startPan: { ...currentPan },
        hasMoved: false,
      };
      return;
    }

    // 1-Finger Touch on Canvas Background
    if (e.touches.length === 1) {
      // Do not start panning/marquee if a wire corner drag just started synchronously
      if (draggingCornerRef.current || touchStateRef.current.mode === "cornerDrag") {
        return;
      }
      const touch = e.touches[0];
      const now = Date.now();
      const isDoubleTap = now - touchStateRef.current.lastTapTime < 300;
      touchStateRef.current.lastTapTime = now;

      // Double tap on empty canvas zooms to fit entire schematic!
      if (isDoubleTap && !draggingNodeState) {
        handleZoomToFit();
        return;
      }

      // If drafting wire and tapped empty canvas, cancel draft
      if (wireDraft && !draggingNodeState) {
        cancelWireDraft();
        return;
      }

      const worldPos = screenToWorld(touch.clientX, touch.clientY);
      mouseWorldPosRef.current = worldPos;

      const startMarqueeMode = mobileSelectMode && !isSimulating && !isReadOnlyViewer && !draggingNodeState;

      touchStateRef.current = {
        ...touchStateRef.current,
        mode: draggingNodeState ? "nodeDrag" : startMarqueeMode ? "marquee" : "pan",
        startTouchPos: { x: touch.clientX, y: touch.clientY },
        startPan: { ...panOffsetRef.current },
        hasMoved: false,
      };

      if (startMarqueeMode) {
        if (containerRef.current) {
          cachedRectRef.current = containerRef.current.getBoundingClientRect();
        }
        const rect = cachedRectRef.current || { left: 0, top: 0 };
        const screenX = touch.clientX - rect.left;
        const screenY = touch.clientY - rect.top;
        setMarquee({
          startScreenX: screenX,
          startScreenY: screenY,
          currentScreenX: screenX,
          currentScreenY: screenY,
          startWorldX: worldPos.x,
          startWorldY: worldPos.y,
          currentWorldX: worldPos.x,
          currentWorldY: worldPos.y,
        });
      }

      // Long press (500ms) on empty canvas opens Context Menu
      if (!draggingNodeState && !startMarqueeMode) {
        const clientX = touch.clientX;
        const clientY = touch.clientY;
        touchStateRef.current.longPressTimer = setTimeout(() => {
          if (!touchStateRef.current.hasMoved) {
            setContextMenu({
              x: clientX,
              y: clientY,
              target: { type: "canvas", worldPos },
            });
          }
        }, 500);
      }
    }
  };

  // Canvas Touch Move
  const handleTouchMove = (e: React.TouchEvent) => {
    // 2-Finger Pinch Zoom
    if (e.touches.length === 2 && touchStateRef.current.mode === "pinch") {
      const t1 = e.touches[0];
      const t2 = e.touches[1];
      const dist = Math.hypot(t2.clientX - t1.clientX, t2.clientY - t1.clientY);
      const cx = (t1.clientX + t2.clientX) / 2;
      const cy = (t1.clientY + t2.clientY) / 2;

      if (!cachedRectRef.current && containerRef.current) {
        cachedRectRef.current = containerRef.current.getBoundingClientRect();
      }
      const rect = cachedRectRef.current || { left: 0, top: 0 };
      const ratio = dist / Math.max(1, touchStateRef.current.startDistance);
      const newZoom = Math.min(Math.max(0.2, touchStateRef.current.startZoom * ratio), 3);

      const world = touchStateRef.current.startCentroidWorld;
      const newPan = {
        x: cx - rect.left - world.x * newZoom,
        y: cy - rect.top - world.y * newZoom,
      };

      zoomScaleRef.current = newZoom;
      panOffsetRef.current = newPan;
      setZoomScale(newZoom);
      setPanOffset(newPan);
      return;
    }

    // 1-Finger Drag
    if (e.touches.length === 1) {
      const touch = e.touches[0];
      const dx = touch.clientX - touchStateRef.current.startTouchPos.x;
      const dy = touch.clientY - touchStateRef.current.startTouchPos.y;

      if (Math.hypot(dx, dy) > 8) {
        touchStateRef.current.hasMoved = true;
        if (touchStateRef.current.longPressTimer) {
          clearTimeout(touchStateRef.current.longPressTimer);
          touchStateRef.current.longPressTimer = null;
        }
      }

      const worldPos = screenToWorld(touch.clientX, touch.clientY);
      mouseWorldPosRef.current = worldPos;
      const rx = Math.round(worldPos.x);
      const ry = Math.round(worldPos.y);
      if (cursorXRef.current) cursorXRef.current.textContent = String(rx);
      if (cursorYRef.current) cursorYRef.current.textContent = String(ry);

      // Dragging a wire corner handle with touch
      if (draggingCornerRef.current || draggingCornerState || touchStateRef.current.mode === "cornerDrag") {
        updateDraggingCorner(worldPos);
        return;
      }

      // Dragging a node with touch
      if (draggingNodeState) {
        moveDraggingNode(worldPos);
        return;
      }

      // Updating wire draft with touch
      if (wireDraft) {
        updateWireDraft(worldPos);
        return;
      }

      // Marquee selection box with touch
      if (touchStateRef.current.mode === "marquee") {
        const rect = cachedRectRef.current || { left: 0, top: 0 };
        const screenX = touch.clientX - rect.left;
        const screenY = touch.clientY - rect.top;
        setMarquee((prev) =>
          prev
            ? {
                ...prev,
                currentScreenX: screenX,
                currentScreenY: screenY,
                currentWorldX: worldPos.x,
                currentWorldY: worldPos.y,
              }
            : null
        );
        return;
      }

      // Panning canvas with touch
      if (touchStateRef.current.mode === "pan") {
        const newPan = {
          x: touchStateRef.current.startPan.x + dx,
          y: touchStateRef.current.startPan.y + dy,
        };
        panOffsetRef.current = newPan;
        setPanOffset(newPan);
      }
    }
  };

  // Canvas Touch End
  const handleTouchEnd = (e: React.TouchEvent) => {
    touchStateRef.current.lastTouchTimestamp = Date.now();
    if (touchStateRef.current.longPressTimer) {
      clearTimeout(touchStateRef.current.longPressTimer);
      touchStateRef.current.longPressTimer = null;
    }

    const activeCorner = draggingCornerRef.current || draggingCornerState;
    if (activeCorner) {
      const currentWire = wires.find((w) => w.id === activeCorner.wireId);
      if (currentWire) {
        updateWireWaypoints(activeCorner.wireId, currentWire.waypoints, true);
      }
      draggingCornerRef.current = null;
      setDraggingCornerState(null);
    }

    if (draggingNodeState) {
      finishDraggingNode();
    }

    if (marquee) {
      commitMarqueeSelection(marquee, mobileSelectMode);
    } else if (
      touchStateRef.current.mode === "pan" &&
      !touchStateRef.current.hasMoved &&
      !mobileSelectMode
    ) {
      clearSelection();
    }

    touchStateRef.current.mode = "none";
    touchStateRef.current.hasMoved = false;
    setSmartGuidelines([]);
  };

  // Native Wheel & Trackpad Pinch Zoom Listener (Non-passive to prevent browser page-zoom)
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const handleWheelNative = (e: WheelEvent) => {
      // Prevent zooming canvas when quick search spotlight is open
      if (showQuickSearch) return;

      // Crucial: prevent browser default behavior (page zoom & swipe navigation)
      e.preventDefault();

      if (!cachedRectRef.current) {
        cachedRectRef.current = container.getBoundingClientRect();
      }
      const rect = cachedRectRef.current;
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const currentZoom = zoomScaleRef.current;
      const currentPan = panOffsetRef.current;

      // Normalize wheel delta across pixel, line, and page modes
      const deltaMultiplier =
        e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
      const normalizedDeltaX = e.deltaX * deltaMultiplier;
      const normalizedDeltaY = e.deltaY * deltaMultiplier;

      // Trackpad pinch-to-zoom (or Ctrl+wheel / Cmd+wheel)
      if (e.ctrlKey || e.metaKey) {
        if (normalizedDeltaY === 0) return;

        // Discrete mouse wheels (e.g. Windows/external mouse Ctrl+Scroll) emit large
        // deltaY notches (>= 50px, typically 100-120px) or line-mode events.
        // Step them smoothly by ~10% per notch instead of jumping 100% -> 37%.
        // Smooth trackpad pinch emits small pixel deltas (< 50px): keep fluid exponential zoom.
        const isMouseWheelNotch =
          e.deltaMode !== 0 || Math.abs(normalizedDeltaY) >= 50;
        const zoomFactor = isMouseWheelNotch
          ? Math.exp(-Math.sign(normalizedDeltaY) * 0.1)
          : Math.exp(-Math.max(-24, Math.min(24, normalizedDeltaY)) * 0.008);

        const newZoom = Math.min(Math.max(0.2, currentZoom * zoomFactor), 3);

        const newPan = {
          x: mouseX - (mouseX - currentPan.x) * (newZoom / currentZoom),
          y: mouseY - (mouseY - currentPan.y) * (newZoom / currentZoom),
        };

        zoomScaleRef.current = newZoom;
        panOffsetRef.current = newPan;
        setZoomScale(newZoom);
        setPanOffset(newPan);
      } else {
        // Trackpad 2-finger pan or wheel scroll
        const newPan = {
          x: currentPan.x - normalizedDeltaX,
          y: currentPan.y - normalizedDeltaY,
        };
        panOffsetRef.current = newPan;
        setPanOffset(newPan);
      }
    };

    const handleGesture = (e: Event) => {
      e.preventDefault();
    };

    container.addEventListener("wheel", handleWheelNative, { passive: false });
    container.addEventListener("gesturestart", handleGesture, { passive: false });
    container.addEventListener("gesturechange", handleGesture, { passive: false });
    container.addEventListener("gestureend", handleGesture, { passive: false });

    return () => {
      container.removeEventListener("wheel", handleWheelNative);
      container.removeEventListener("gesturestart", handleGesture);
      container.removeEventListener("gesturechange", handleGesture);
      container.removeEventListener("gestureend", handleGesture);
    };
  }, [showQuickSearch, setZoomScale, setPanOffset]);

  // Drop component from sidebar
  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    if (isReadOnlyViewer) return;
    const componentId = e.dataTransfer.getData("componentId");
    if (!componentId) return;

    const worldPos = screenToWorld(e.clientX, e.clientY);
    addNode(componentId, worldPos);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  // Port mouse interaction
  const handlePortMouseDown = useCallback((
    nodeId: string | number,
    portId: number,
    portPos: { x: number; y: number }
  ) => {
    const state = useCircuitStore.getState();
    if (state.isReadOnlyViewer) return;
    if (state.wireDraft) {
      // Connect to target port
      state.completeWireDraft(nodeId, portId);
    } else {
      // Start dragging new wire
      state.startWireDraft(nodeId, portId, portPos);
    }
  }, []);

  const handleStartEditComment = useCallback((nodeId: string | number) => {
    setInitialCommentChar(null);
    setEditingCommentNodeId(nodeId);
  }, []);

  const handleEndEditComment = useCallback(() => {
    setEditingCommentNodeId(null);
    setInitialCommentChar(null);
  }, []);

  const handleNodeDoubleClick = useCallback((nodeId: string | number) => {
    const state = useCircuitStore.getState();
    if (state.isSimulating || state.isReadOnlyViewer) return;
    state.selectNode(nodeId);
    setEditingCommentNodeId(null);
    setInitialCommentChar(null);
    setPopoverEditingNodeId(nodeId);
  }, []);

  // Global Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (["INPUT", "TEXTAREA"].includes((e.target as HTMLElement)?.tagName)) return;

      if (e.code === "Space") {
        setIsSpacePressed(true);
      }

      // In Read-Only Viewer Mode, permit simulation controls & panning but strictly block selection, copy/paste, and mutations
      if (isReadOnlyViewer) {
        if (e.key === "F5") {
          e.preventDefault();
          if (isSimulating) stopSimulation();
          else startSimulation();
        } else if (
          (e.ctrlKey || e.metaKey) &&
          ["c", "v", "x", "a", "d", "s"].includes(e.key.toLowerCase())
        ) {
          e.preventDefault();
        }
        return;
      }

      if (e.key === "/" || ((e.ctrlKey || e.metaKey) && (e.key === "k" || e.key === "K"))) {
        e.preventDefault();
        setQuickSearchPos({ ...mouseWorldPosRef.current });
        setShowQuickSearch(true);
        setQuickSearchQuery("");
      } else if (e.key === "Delete" || e.key === "Backspace") {
        deleteSelection();
      } else if (e.key === "F5") {
        e.preventDefault();
        if (isSimulating) stopSimulation();
        else startSimulation();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "c" || e.key === "C")) {
        e.preventDefault();
        copySelection();
      } else if ((e.ctrlKey || e.metaKey) && (e.key === "v" || e.key === "V")) {
        e.preventDefault();
        pasteSelection();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "z") {
        e.preventDefault();
        if (e.shiftKey) redo();
        else undo();
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "y") {
        e.preventDefault();
        redo();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "d") {
        e.preventDefault();
        duplicateSelection();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "]") {
        e.preventDefault();
        bringToFront();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "[") {
        e.preventDefault();
        sendToBack();
      } else if ((e.ctrlKey || e.metaKey) && e.key === "a") {
        e.preventDefault();
        selectAll();
      } else if (e.altKey && (e.key === "l" || e.key === "L")) {
        e.preventDefault();
        autoLayout();
      } else if (
        e.key === "ArrowUp" ||
        e.key === "ArrowDown" ||
        e.key === "ArrowLeft" ||
        e.key === "ArrowRight"
      ) {
        e.preventDefault();
        let dx = 0;
        let dy = 0;
        if (e.key === "ArrowUp") dy = -30;
        else if (e.key === "ArrowDown") dy = 30;
        else if (e.key === "ArrowLeft") dx = -30;
        else if (e.key === "ArrowRight") dx = 30;

        // 1. If nodes are selected, move them by 30px on grid
        if (selectedNodeIds.size > 0 && !isSimulating) {
          const updates = Array.from(selectedNodeIds).map((id) => {
            const n = nodes.find((node) => node.id === id);
            return {
              id,
              position: {
                x: Math.round(((n?.position.x || 0) + dx) / 30) * 30,
                y: Math.round(((n?.position.y || 0) + dy) / 30) * 30,
              },
            };
          });
          updateNodesPositions(updates, true);
        } else if (selectedWireIds.size > 0 && !isSimulating) {
          // 2. If wires are selected, nudge center position by 30px on grid
          for (const wireId of selectedWireIds) {
            const w = wires.find((wire) => wire.id === wireId);
            if (!w) continue;
            const currentCenter = w.margins?.center || 0;
            const delta = dy !== 0 ? dy : dx;
            updateWireMargins(wireId, { ...w.margins, center: currentCenter + delta }, true);
          }
        } else {
          // 3. Pan canvas smoothly with arrow keys if nothing is selected
          setPanOffset((prev) => ({ x: prev.x - dx, y: prev.y - dy }));
        }
      } else if (e.key === "Escape") {
        if (showQuickSearch) {
          setShowQuickSearch(false);
          return;
        }
        if (popoverEditingNodeId) {
          setPopoverEditingNodeId(null);
          return;
        }
        if (editingCommentNodeId) {
          setEditingCommentNodeId(null);
          setInitialCommentChar(null);
          return;
        }
        cancelWireDraft();
        clearSelection();
      } else if (e.key === "Enter" && selectedNodeIds.size === 1 && !isSimulating) {
        e.preventDefault();
        const targetNodeId = Array.from(selectedNodeIds)[0];
        setInitialCommentChar(null);
        setEditingCommentNodeId(targetNodeId);
      } else if (
        selectedNodeIds.size === 1 &&
        !isSimulating &&
        !e.ctrlKey &&
        !e.metaKey &&
        !e.altKey &&
        e.key.length === 1
      ) {
        // Direct type to comment on selected symbol (CAD smart annotation)
        e.preventDefault();
        const targetNodeId = Array.from(selectedNodeIds)[0];
        setInitialCommentChar(e.key);
        setEditingCommentNodeId(targetNodeId);
      }
    };

    const handleKeyUp = (e: KeyboardEvent) => {
      if (e.code === "Space") setIsSpacePressed(false);
    };

    window.addEventListener("keydown", handleKeyDown);
    window.addEventListener("keyup", handleKeyUp);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      window.removeEventListener("keyup", handleKeyUp);
    };
  }, [
    deleteSelection,
    rotateSelectedNodes,
    copySelection,
    pasteSelection,
    undo,
    redo,
    duplicateSelection,
    selectAll,
    autoLayout,
    cancelWireDraft,
    clearSelection,
    isSimulating,
    startSimulation,
    stopSimulation,
    selectedNodeIds,
    selectedWireIds,
    nodes,
    wires,
    updateNodesPositions,
    updateWireMargins,
    setPanOffset,
    updateNodeData,
    editingCommentNodeId,
  ]);

  // Global mouse release for spring (momentary) buttons and marquee safety
  useEffect(() => {
    const handleGlobalRelease = () => {
      setMarquee(null);
      if (isSimulating) {
        const anyPressed = nodes.some((n) => n.isPressed);
        if (anyPressed) {
          for (const n of nodes) {
            if (n.isPressed) {
              setComponentPressed(n.id, false);
            }
          }
        }
      }
    };

    window.addEventListener("mouseup", handleGlobalRelease);
    return () => window.removeEventListener("mouseup", handleGlobalRelease);
  }, [isSimulating, nodes, setComponentPressed]);

  // Reset popover editing state whenever selection changes away from a single node
  useEffect(() => {
    if (selectedNodeIds.size !== 1) {
      setPopoverEditingNodeId(null);
    }
  }, [selectedNodeIds]);

  // Check if circuit contains any timer coils requiring real-time clock ticking
  const hasTimerCoils = useMemo(() => {
    return nodes.some((n) => {
      const comp = catalog[n.componentId];
      return (
        n.componentId.includes("Delay") ||
        comp?.tagType === "timerCoils" ||
        comp?.timerType !== undefined
      );
    });
  }, [nodes]);

  // Real-time Timer Tick Loop (only runs when simulating AND when timer coils actually exist)
  useEffect(() => {
    if (!isSimulating || !hasTimerCoils) return;

    const interval = setInterval(() => {
      tickTimerSimulation(0.1 * simulationSpeed);
    }, 100);

    return () => clearInterval(interval);
  }, [isSimulating, hasTimerCoils, simulationSpeed, tickTimerSimulation]);

  const nodeMap = React.useMemo(() => new Map(nodes.map((n) => [n.id, n])), [nodes]);
  const wireMap = React.useMemo(() => new Map(wires.map((w) => [w.id, w])), [wires]);
  const isDark = theme === "dark";

  // Precompute component obstacle boxes for orthogonal routing clearance
  const nodeObstacles = React.useMemo(() => {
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
  }, [nodes]);

  // Precompute wire nets once at top level instead of in every render loop
  const wireNetMap = React.useMemo(() => {
    if (!showWireLabels) return null;
    return WireNetResolver.resolveWireNets(wires, nodes);
  }, [showWireLabels, wires, nodes]);

  // Precompute orthogonal routes for all wires (1x single computation for Canvas, Wires, and Minimap)
  const wireRoutesMap = React.useMemo(() => {
    const routesMap = new Map<string | number, { points: Point[]; svgPath: string }>();
    if (wireRoutingMode !== "orthogonal") return routesMap;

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
      routesMap.set(wire.id, routed);
    }
    return routesMap;
  }, [wires, nodeMap, wireMap, nodeObstacles, wireRoutingMode]);

  // Precompute wire crossings and arc jump points based on layer z-order
  const wireCrossingsMap = React.useMemo(() => {
    if (wireRoutingMode !== "orthogonal" || wires.length < 2) {
      return new Map<string | number, Point[]>();
    }

    const wirePointsMap = new Map<string | number, Point[]>();
    for (const [id, route] of wireRoutesMap.entries()) {
      if (route.points && route.points.length >= 2) {
        wirePointsMap.set(id, route.points);
      }
    }

    return WireIntersectionResolver.resolveAllCrossings(wires, wirePointsMap);
  }, [wires, wireRoutesMap, wireRoutingMode]);

  // Precompute port connectivity map: Map<nodeId, Set<portId>>
  const nodeConnectedPortsMap = React.useMemo(() => {
    const map = new Map<string | number, Set<number>>();
    for (const wire of wires) {
      let s1 = map.get(wire.fromNodeId);
      if (!s1) {
        s1 = new Set<number>();
        map.set(wire.fromNodeId, s1);
      }
      s1.add(wire.fromPortId);

      let s2 = map.get(wire.toNodeId);
      if (!s2) {
        s2 = new Set<number>();
        map.set(wire.toNodeId, s2);
      }
      s2.add(wire.toPortId);
    }
    return map;
  }, [wires]);

  // Precompute component tag counts for cross-reference badges
  const tagCountMap = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const n of nodes) {
      if (n.tag) {
        map.set(n.tag, (map.get(n.tag) || 0) + 1);
      }
    }
    return map;
  }, [nodes]);

  // Draw.io Style Page Sheets Calculation (1200x900 per sheet, auto-expanding seamlessly on boundary crossing)
  const PAGE_WIDTH = 1200;
  const PAGE_HEIGHT = 900;
  const pageBounds = React.useMemo(() => {
    if (!pageViewEnabled) return null;

    let minCol = 0;
    let maxCol = 0;
    let minRow = 0;
    let maxRow = 0;

    for (const node of nodes) {
      const c = catalog[node.componentId];
      const hw = (c?.width || 120) / 2;
      const hh = (c?.height || 120) / 2;

      const left = node.position.x - hw;
      const right = node.position.x + hw;
      const top = node.position.y - hh;
      const bottom = node.position.y + hh;

      minCol = Math.min(minCol, Math.floor(left / PAGE_WIDTH));
      maxCol = Math.max(maxCol, Math.floor(right / PAGE_WIDTH));
      minRow = Math.min(minRow, Math.floor(top / PAGE_HEIGHT));
      maxRow = Math.max(maxRow, Math.floor(bottom / PAGE_HEIGHT));
    }

    for (const wire of wires) {
      if (wire.tapPoint) {
        minCol = Math.min(minCol, Math.floor(wire.tapPoint.x / PAGE_WIDTH));
        maxCol = Math.max(maxCol, Math.floor(wire.tapPoint.x / PAGE_WIDTH));
        minRow = Math.min(minRow, Math.floor(wire.tapPoint.y / PAGE_HEIGHT));
        maxRow = Math.max(maxRow, Math.floor(wire.tapPoint.y / PAGE_HEIGHT));
      }
    }

    const x = minCol * PAGE_WIDTH;
    const y = minRow * PAGE_HEIGHT;
    const width = (maxCol - minCol + 1) * PAGE_WIDTH;
    const height = (maxRow - minRow + 1) * PAGE_HEIGHT;
    const totalSheets = (maxCol - minCol + 1) * (maxRow - minRow + 1);

    return {
      x,
      y,
      width,
      height,
      totalSheets,
    };
  }, [pageViewEnabled, nodes, wires]);

  const handleStartDragCorner = useCallback((targetWire: CircuitWire, cornerIndex: number, cornerPoint: Point, points: Point[], dir1: number, dir2: number) => {
    if (useCircuitStore.getState().isReadOnlyViewer) return;
    touchStateRef.current.lastTouchTimestamp = Date.now();
    touchStateRef.current.mode = "cornerDrag";
    if (touchStateRef.current.longPressTimer) {
      clearTimeout(touchStateRef.current.longPressTimer);
      touchStateRef.current.longPressTimer = null;
    }
    const nextState = {
      wireId: targetWire.id,
      cornerIndex,
      cornerCount: points.length >= 3 ? points.length - 2 : 1,
      initialPoint: cornerPoint,
      initialMargins: targetWire.margins || { start: 0, center: 0, end: 0 },
      p1: points[0],
      dir1,
      p2: points[points.length - 1],
      dir2,
      points,
      isVerticalRouting: dir1 === 0 || dir1 === 2,
    };
    draggingCornerRef.current = nextState;
    setDraggingCornerState(nextState);
  }, []);

  const handleStartDragTapPoint = useCallback((targetWire: CircuitWire, currentTapPoint: Point) => {
    const state = useCircuitStore.getState();
    if (state.isReadOnlyViewer || state.isSimulating || !targetWire.toWireId) return;

    const hostWire = state.wires.find((w) => w.id === targetWire.toWireId);
    if (!hostWire) return;

    const currentWireMap = new Map(state.wires.map((w) => [w.id, w]));
    const currentNodeMap = new Map(state.nodes.map((n) => [n.id, n]));
    const endpoints = ManhattanRouter.resolveWireEndpoints(hostWire, currentNodeMap, currentWireMap);
    if (!endpoints) return;

    const effectiveTargetMargins = endpoints.isTapWire
      ? { ...hostWire.margins, end: -30 }
      : hostWire.margins;

    const routedTarget = ManhattanRouter.routeOrthogonal(
      endpoints.p1,
      endpoints.dir1,
      endpoints.p2,
      endpoints.dir2,
      effectiveTargetMargins
    );

    if (!routedTarget.points || routedTarget.points.length < 2) return;

    setDraggingTapPointState({
      wireId: targetWire.id,
      initialTapPoint: currentTapPoint,
      targetWirePoints: routedTarget.points,
    });
  }, []);

  // Single selected node for Popover
  const selectedNode =
    selectedNodeIds.size === 1 && !isSimulating
      ? nodeMap.get(Array.from(selectedNodeIds)[0])
      : null;

  // Multiple selected nodes for Alignment & Distribution Popover (2 or more nodes)
  const selectedNodesList =
    selectedNodeIds.size >= 2 && !isSimulating
      ? Array.from(selectedNodeIds)
          .map((id) => nodeMap.get(id))
          .filter(Boolean) as CircuitNode[]
      : [];

  const comp = selectedNode ? catalog[selectedNode.componentId] : null;
  const compHeight = comp?.height || 120;

  // Compute screen coordinates for single node popover
  const screenNodeTopY = selectedNode
    ? panOffset.y + (selectedNode.position.y - compHeight / 2) * zoomScale
    : 0;
  const screenNodeCenterX = selectedNode
    ? panOffset.x + selectedNode.position.x * zoomScale
    : 0;
  const screenNodeBottomY = selectedNode
    ? panOffset.y + (selectedNode.position.y + compHeight / 2) * zoomScale
    : 0;

  const containerHeight = containerRef.current?.clientHeight || 800;
  const bottomThreshold = selectedNode && popoverEditingNodeId === selectedNode.id ? 280 : 135;
  const isNearBottom = screenNodeBottomY > containerHeight - bottomThreshold;
  const popoverY = isNearBottom ? screenNodeTopY - 38 : screenNodeBottomY + 26;
  const placement = isNearBottom ? "top" : "bottom";

  // Compute collective bounding box for multi-node popover
  let multiPopoverCenterX = 0;
  let multiPopoverY = 0;
  let multiIsNearTop = false;

  if (selectedNodesList.length >= 2) {
    let minX = Infinity;
    let maxX = -Infinity;
    let minY = Infinity;
    let maxY = -Infinity;

    for (const n of selectedNodesList) {
      const c = catalog[n.componentId];
      const w = c?.width || 120;
      const h = c?.height || 120;
      minX = Math.min(minX, n.position.x - w / 2);
      maxX = Math.max(maxX, n.position.x + w / 2);
      minY = Math.min(minY, n.position.y - h / 2);
      maxY = Math.max(maxY, n.position.y + h / 2);
    }

    const screenMinX = panOffset.x + minX * zoomScale;
    const screenMaxX = panOffset.x + maxX * zoomScale;
    const screenMinY = panOffset.y + minY * zoomScale;
    const screenMaxY = panOffset.y + maxY * zoomScale;

    multiPopoverCenterX = (screenMinX + screenMaxX) / 2;
    multiIsNearTop = screenMinY < 65;
    multiPopoverY = multiIsNearTop ? screenMaxY + 14 : screenMinY - 14;
  }

  return (
    <div
      ref={containerRef}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
      onTouchCancel={handleTouchEnd}
      onDrop={handleDrop}
      onDragOver={handleDragOver}
      onContextMenu={(e) => {
        e.preventDefault();
        if (isReadOnlyViewer) return;
        if (wireDraft) {
          cancelWireDraft();
          return;
        }
        const worldPos = screenToWorld(e.clientX, e.clientY);
        setContextMenu({
          x: e.clientX,
          y: e.clientY,
          target: { type: "canvas", worldPos },
        });
      }}
      className={`flex-1 min-h-0 relative overflow-hidden select-none transition-colors duration-150 ${
        pageViewEnabled
          ? isDark
            ? "bg-[#0f0f0f]"
            : "bg-[#eaedf3]"
          : isDark
          ? "bg-[#0a0a0a]"
          : "bg-white"
      } ${
        draggingTapPointState || draggingCornerState
          ? "cursor-move"
          : probeActive
          ? "cursor-crosshair"
          : draggingNodeState?.hasMoved
          ? "cursor-grabbing"
          : isPanning || isSpacePressed
          ? "cursor-grab active:cursor-grabbing"
          : marquee
          ? "cursor-crosshair"
          : "cursor-default"
      }`}
      style={{
        touchAction: "none",
      }}
    >
      {/* Crisp Non-Scaling SVG Grid Layer (Infinite Canvas Mode) — locked to exact world-space pan/zoom matrix */}
      {!pageViewEnabled && showGrid && (
        <svg
          aria-hidden="true"
          className="absolute inset-0 w-full h-full pointer-events-none"
        >
          <defs>
            <pattern
              id="infinite-canvas-grid"
              width="90"
              height="90"
              patternUnits="userSpaceOnUse"
              patternTransform={`translate(${panOffset.x}, ${panOffset.y}) scale(${zoomScale})`}
            >
              {showSubGrid && (
                <path
                  d="M 15 0 L 15 90 M 45 0 L 45 90 M 75 0 L 75 90 M 0 15 L 90 15 M 0 45 L 90 45 M 0 75 L 90 75"
                  fill="none"
                  stroke={isDark ? "rgba(255, 255, 255, 0.042)" : "rgba(0, 0, 0, 0.045)"}
                  strokeWidth={1}
                  vectorEffect="non-scaling-stroke"
                />
              )}
              <path
                d="M 30 0 L 30 90 M 60 0 L 60 90 M 0 30 L 90 30 M 0 60 L 90 60"
                fill="none"
                stroke={isDark ? "rgba(255, 255, 255, 0.065)" : "rgba(0, 0, 0, 0.065)"}
                strokeWidth={1}
                vectorEffect="non-scaling-stroke"
              />
              <path
                d="M 90 0 L 0 0 0 90"
                fill="none"
                stroke={
                  showMajorGrid
                    ? isDark
                      ? "rgba(255, 255, 255, 0.11)"
                      : "rgba(0, 0, 0, 0.105)"
                    : isDark
                    ? "rgba(255, 255, 255, 0.065)"
                    : "rgba(0, 0, 0, 0.065)"
                }
                strokeWidth={showMajorGrid ? 1.5 : 1}
                vectorEffect="non-scaling-stroke"
              />
            </pattern>
          </defs>
          <rect width="100%" height="100%" fill="url(#infinite-canvas-grid)" />
        </svg>
      )}
      {/* Short Circuit Warning Floating Banner */}
      {shortCircuit && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 bg-white border border-zinc-200 text-black px-4 py-2.5 rounded-2xl shadow-2xl animate-bounce">
          <AlertTriangle className="w-5 h-5 text-red-600 shrink-0" />
          <span className="text-xs font-semibold text-black">{shortCircuitMessage || "Short circuit detected! Simulation halted."}</span>
        </div>
      )}

      {/* Wire Drafting Active Indicator Pill (Super clear on mobile & desktop) */}
      {wireDraft && (
        <div className="absolute top-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2.5 bg-white text-black px-4 py-2 rounded-2xl shadow-2xl text-xs font-semibold border border-zinc-200 animate-in fade-in zoom-in-95">
          <span className="w-2 h-2 rounded-full bg-black animate-ping" />
          <span>Tap destination terminal to complete wire</span>
          <button
            onClick={() => cancelWireDraft()}
            className="ml-1 bg-black/10 hover:bg-black/20 active:scale-95 text-black px-2 py-0.5 rounded-lg text-[10px] uppercase font-bold transition-all"
          >
            Cancel
          </button>
        </div>
      )}

      {/* Canvas Component Search Bar (Top-Right Corner, Ctrl/Cmd+F) */}
      <CanvasSearchBar
        isOpen={isSearchOpen}
        onClose={() => onCloseSearch?.()}
        nodes={nodes}
        isDark={isDark}
        locale={locale}
        focusTrigger={searchFocusTrigger}
        onSelectMatch={(node) => {
          if (!isReadOnlyViewer) {
            selectNode(node.id);
          }
          const rect = containerRef.current?.getBoundingClientRect();
          const viewW = rect ? rect.width : typeof window !== "undefined" ? window.innerWidth : 800;
          const viewH = rect ? rect.height : typeof window !== "undefined" ? window.innerHeight : 600;
          setPanOffset({
            x: viewW / 2 - node.position.x * zoomScaleRef.current,
            y: viewH / 2 - node.position.y * zoomScaleRef.current,
          });
        }}
      />

      {/* World Space Container (Transformed via Pan & Zoom) */}
      <div
        style={{
          transform: `translate(${panOffset.x}px, ${panOffset.y}px) scale(${zoomScale})`,
          transformOrigin: "0 0",
        }}
        className="w-full h-full absolute inset-0 pointer-events-none"
      >
        {/* Draw.io Style Page Sheet Layer (Seamless sheet without dividing lines between pages) */}
        {pageViewEnabled && pageBounds && (
          <div
            style={{
              left: `${pageBounds.x}px`,
              top: `${pageBounds.y}px`,
              width: `${pageBounds.width}px`,
              height: `${pageBounds.height}px`,
            }}
            className={`absolute rounded-[2px] overflow-hidden transition-all duration-200 pointer-events-none ${
              isDark
                ? "bg-[#0b0b0b] border border-white/10 shadow-[0_12px_40px_rgba(0,0,0,0.85)] ring-1 ring-white/5"
                : "bg-white border border-slate-300 shadow-[0_10px_30px_rgba(0,0,0,0.12)]"
            }`}
          >
            {/* SVG Crisp Non-Scaling Grid Pattern (Always visible even when deeply zoomed out) */}
            {showGrid && (
              <svg className="absolute inset-0 w-full h-full pointer-events-none">
                <defs>
                  <pattern
                    id="page-sheet-grid"
                    width="90"
                    height="90"
                    patternUnits="userSpaceOnUse"
                  >
                    {showSubGrid && (
                      <path
                        d="M 15 0 L 15 90 M 45 0 L 45 90 M 75 0 L 75 90 M 0 15 L 90 15 M 0 45 L 90 45 M 0 75 L 90 75"
                        fill="none"
                        stroke={isDark ? "rgba(255, 255, 255, 0.06)" : "rgba(0, 0, 0, 0.065)"}
                        strokeWidth={0.75}
                        vectorEffect="non-scaling-stroke"
                      />
                    )}
                    <path
                      d="M 30 0 L 30 90 M 60 0 L 60 90 M 0 30 L 90 30 M 0 60 L 90 60"
                      fill="none"
                      stroke={isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.08)"}
                      strokeWidth={1}
                      vectorEffect="non-scaling-stroke"
                    />
                    <path
                      d="M 90 0 L 0 0 0 90"
                      fill="none"
                      stroke={
                        showMajorGrid
                          ? isDark
                            ? "rgba(255, 255, 255, 0.14)"
                            : "rgba(0, 0, 0, 0.14)"
                          : isDark
                          ? "rgba(255, 255, 255, 0.08)"
                          : "rgba(0, 0, 0, 0.08)"
                      }
                      strokeWidth={showMajorGrid ? 2 : 1}
                      vectorEffect="non-scaling-stroke"
                    />
                  </pattern>
                </defs>
                <rect width="100%" height="100%" fill="url(#page-sheet-grid)" />
              </svg>
            )}

            {/* Sheet Dimension Watermark */}
            <div
              className={`absolute bottom-3 right-4 select-none font-mono text-[10px] font-bold tracking-widest uppercase opacity-40 pointer-events-none ${
                isDark ? "text-zinc-500" : "text-slate-400"
              }`}
            >
              Canvas Sheet {pageBounds.totalSheets > 1 ? `(${pageBounds.totalSheets} Pages • ${pageBounds.width}×${pageBounds.height})` : `(${pageBounds.width}×${pageBounds.height})`}
            </div>
          </div>
        )}

        {/* SVG Layer for Wires & Smart Guidelines */}
        <svg className="w-full h-full absolute inset-0 pointer-events-none overflow-visible">
          <g>
            {/* Smart Alignment Guidelines */}
            {smartGuidelines.map((guide, idx) => (
              <g key={`guide-${idx}`} className="pointer-events-none">
                {guide.type === "vertical" ? (
                  <>
                    <line
                      x1={guide.coord}
                      y1={guide.start}
                      x2={guide.coord}
                      y2={guide.end}
                      stroke={isDark ? "#8c8c8c" : "#3d3d3d"}
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                    />
                    <circle cx={guide.coord} cy={guide.start} r={3} fill={isDark ? "#8c8c8c" : "#3d3d3d"} />
                    <circle cx={guide.coord} cy={guide.end} r={3} fill={isDark ? "#8c8c8c" : "#3d3d3d"} />
                  </>
                ) : (
                  <>
                    <line
                      x1={guide.start}
                      y1={guide.coord}
                      x2={guide.end}
                      y2={guide.coord}
                      stroke={isDark ? "#8c8c8c" : "#3d3d3d"}
                      strokeWidth={1.5}
                      strokeDasharray="4 3"
                    />
                    <circle cx={guide.start} cy={guide.coord} r={3} fill={isDark ? "#8c8c8c" : "#3d3d3d"} />
                    <circle cx={guide.end} cy={guide.coord} r={3} fill={isDark ? "#8c8c8c" : "#3d3d3d"} />
                  </>
                )}
              </g>
            ))}

            {wires.map((wire) => (
              <FlowWire
                key={wire.id}
                wire={wire}
                label={wireNetMap?.get(wire.id)?.label || wire.label}
                showLabel={showWireLabels}
                fromNode={nodeMap.get(wire.fromNodeId)}
                toNode={nodeMap.get(wire.toNodeId)}
                nodeMap={nodeMap}
                wireMap={wireMap}
                crossings={wireCrossingsMap.get(wire.id)}
                precomputedRoute={wireRoutesMap.get(wire.id)}
                isSelected={selectedWireIds.has(wire.id)}
                routingMode={wireRoutingMode}
                obstacles={nodeObstacles}
                screenToWorld={screenToWorld}
                onContextMenu={handleWireContextMenu}
                onWireLongPress={(targetWire, clientX, clientY) => {
                  const worldPos = screenToWorld(clientX, clientY);
                  setContextMenu({
                    x: clientX,
                    y: clientY,
                    target: { type: "wire", wire: targetWire, worldPos },
                  });
                }}
                onWireTouchSelect={() => {
                  touchStateRef.current.lastTouchTimestamp = Date.now();
                }}
                onWireHover={handleWireHover}
                onWireLeave={handleWireLeave}
                onStartDragCorner={handleStartDragCorner}
                onStartDragSegment={handleStartDragSegment}
                onStartDragTapPoint={handleStartDragTapPoint}
              />
            ))}

            {/* Wire Draft Line (Active Connection under cursor) */}
            {wireDraft && (
              <g className="pointer-events-none">
                <path
                  d={
                    wireRoutingMode === "orthogonal"
                      ? ManhattanRouter.routeOrthogonal(
                          wireDraft.startPos,
                          2,
                          wireDraft.currentMousePos,
                          0
                        ).svgPath
                      : `M ${wireDraft.startPos.x} ${wireDraft.startPos.y} L ${wireDraft.currentMousePos.x} ${wireDraft.currentMousePos.y}`
                  }
                  fill="none"
                  stroke="#f59e0b"
                  strokeWidth={2.5}
                  strokeDasharray="4, 4"
                />
                {/* Magnetic Port Start Dot */}
                <circle
                  cx={wireDraft.startPos.x}
                  cy={wireDraft.startPos.y}
                  r={5}
                  fill="#f59e0b"
                  stroke="#ffffff"
                  strokeWidth={1.5}
                />
                {/* Cursor Target Dot */}
                <circle
                  cx={wireDraft.currentMousePos.x}
                  cy={wireDraft.currentMousePos.y}
                  r={4.5}
                  fill="#fbbf24"
                  stroke="#f59e0b"
                  strokeWidth={1}
                />
              </g>
            )}
          </g>
        </svg>

        {/* DOM Layer for Component Nodes */}
        <div className="pointer-events-auto">
          {nodes.map((node) => (
            <FlowNode
              key={node.id}
              node={node}
              isSelected={selectedNodeIds.has(node.id)}
              connectedPortIds={nodeConnectedPortsMap.get(node.id)}
              pairedCount={node.tag && tagCountMap.get(node.tag) ? tagCountMap.get(node.tag)! - 1 : 0}
              isEditingComment={editingCommentNodeId === node.id}
              initialCommentChar={editingCommentNodeId === node.id ? initialCommentChar : null}
              onStartEditComment={handleStartEditComment}
              onEndEditComment={handleEndEditComment}
              onNodeDoubleClick={handleNodeDoubleClick}
              onPortMouseDown={handlePortMouseDown}
              onNodeMouseDown={handleNodeMouseDown}
              onNodeTouchStart={handleNodeTouchStart}
              onContextMenu={handleNodeContextMenu}
              onPortHover={handlePortHover}
              onPortLeave={handlePortLeave}
            />
          ))}
        </div>

        {/* World-Space Dashed-Border Control Panel Frame (toggled from SubToolbar) */}
        <ControlPanelBoard />

        {/* Top SVG Overlay for Active Wire Corner Handles (never blocked by FlowNode 120x120 boxes) */}
        {!isSimulating && !isReadOnlyViewer && !wireDraft && wireRoutingMode === "orthogonal" && (
          <svg className="w-full h-full absolute inset-0 pointer-events-none overflow-visible z-20">
            {wires
              .filter((w) => selectedWireIds.has(w.id) || hoveredWireId === w.id || draggingCornerState?.wireId === w.id)
              .map((w) => {
                const route = wireRoutesMap.get(w.id);
                if (!route || !route.points || route.points.length < 2) return null;
                const fromNode = nodeMap.get(w.fromNodeId);
                const toNode = nodeMap.get(w.toNodeId);
                if (!fromNode || !toNode) return null;
                const comp1 = catalog[fromNode.componentId];
                const port1Def = comp1?.nodes?.find((p: any) => p.id === w.fromPortId);
                const dir1 = port1Def
                  ? SimulationEngine.getTransformedPort(
                      fromNode.position,
                      port1Def.dx,
                      port1Def.dy,
                      port1Def.direction,
                      fromNode.rotation,
                      Boolean(fromNode.flipX),
                      Boolean(fromNode.flipY)
                    ).direction
                  : 2;
                const comp2 = catalog[toNode.componentId];
                const port2Def = comp2?.nodes?.find((p: any) => p.id === w.toPortId);
                const dir2 = port2Def
                  ? SimulationEngine.getTransformedPort(
                      toNode.position,
                      port2Def.dx,
                      port2Def.dy,
                      port2Def.direction,
                      toNode.rotation,
                      Boolean(toNode.flipX),
                      Boolean(toNode.flipY)
                    ).direction
                  : 0;

                const corners: Array<{ index: number; point: Point }> = [];
                if (route.points.length >= 3) {
                  for (let i = 1; i < route.points.length - 1; i++) {
                    corners.push({ index: i, point: route.points[i] });
                  }
                } else if (route.points.length === 2) {
                  corners.push({
                    index: 1,
                    point: {
                      x: (route.points[0].x + route.points[1].x) / 2,
                      y: (route.points[0].y + route.points[1].y) / 2,
                    },
                  });
                }

                return corners.map((corner, idx) => (
                  <g
                    key={`top-corner-${w.id}-${corner.index}-${idx}`}
                    transform={`translate(${corner.point.x}, ${corner.point.y})`}
                    className="cursor-move pointer-events-auto group/handle"
                    onMouseEnter={() => setHoveredWireId(w.id)}
                    onMouseLeave={() => {
                      if (!draggingCornerState) setHoveredWireId(null);
                    }}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      handleStartDragCorner(w, corner.index, corner.point, route.points, dir1, dir2);
                    }}
                    onTouchStart={(e) => {
                      e.stopPropagation();
                      handleStartDragCorner(w, corner.index, corner.point, route.points, dir1, dir2);
                    }}
                    onClick={(e) => e.stopPropagation()}
                  >
                    <circle r={22} fill="transparent" style={{ touchAction: "none" }} />
                    <circle
                      r={6}
                      fill={isDark ? "#0f0f0f" : "#ffffff"}
                      stroke="#f59e0b"
                      strokeWidth={2}
                      className="drop-shadow-sm transition-colors group-hover/handle:stroke-amber-300"
                    />
                    <circle
                      r={2.5}
                      fill="#f59e0b"
                      className="transition-colors group-hover/handle:fill-amber-300"
                    />
                  </g>
                ));
              })}
          </svg>
        )}
      </div>

      {/* Marquee Selection Rectangle (Amber CAD Selection) - Screen Space Rendered for 100% exact cursor alignment */}
      {marquee && (
        <div
          style={{
            left: `${Math.min(marquee.startScreenX, marquee.currentScreenX)}px`,
            top: `${Math.min(marquee.startScreenY, marquee.currentScreenY)}px`,
            width: `${Math.abs(marquee.currentScreenX - marquee.startScreenX)}px`,
            height: `${Math.abs(marquee.currentScreenY - marquee.startScreenY)}px`,
          }}
          className="absolute border border-dashed border-zinc-900/70 dark:border-white/60 bg-zinc-900/[0.04] dark:bg-white/[0.05] rounded-xs pointer-events-none z-30"
        />
      )}

      {/* Node Action Popover (when 1 symbol is selected) */}
      {!isReadOnlyViewer && selectedNode && !draggingNodeState?.hasMoved && (
        <div
          style={{
            left: `${screenNodeCenterX}px`,
            top: `${popoverY}px`,
            transform: placement === "bottom" ? "translate(-50%, 0)" : "translate(-50%, -100%)",
          }}
          className="absolute z-40 pointer-events-auto"
        >
          <NodePopover
            node={selectedNode}
            isDark={isDark}
            placement={placement}
            isEditing={popoverEditingNodeId === selectedNode.id}
            onEditingChange={(editing) => {
              setPopoverEditingNodeId(editing ? selectedNode.id : null);
            }}
            onRotateRight={() => rotateSelectedNodes("cw")}
            onRotateLeft={() => rotateSelectedNodes("ccw")}
            onFlipHorizontal={() => flipSelectedNodes("x")}
            onFlipVertical={() => flipSelectedNodes("y")}
            onDuplicate={() => duplicateSelection()}
            onToggleLock={() =>
              useCircuitStore
                .getState()
                .updateNodeData(selectedNode.id, { locked: !selectedNode.locked })
            }
            onDelete={() => deleteSelection()}
          />
        </div>
      )}

      {/* Selected Wire Action Popover (Mobile & Desktop quick delete / reset path) */}
      {!isReadOnlyViewer &&
        !isSimulating &&
        selectedWireIds.size >= 1 &&
        selectedNodeIds.size === 0 &&
        !draggingCornerState &&
        (() => {
          const firstWireId = Array.from(selectedWireIds)[0];
          const selectedWire = wires.find((w) => w.id === firstWireId);
          if (!selectedWire) return null;
          const route = wireRoutesMap.get(selectedWire.id);
          if (!route || !route.points || route.points.length < 2) return null;
          const midIdx = Math.floor(route.points.length / 2);
          const pA = route.points[Math.max(0, midIdx - 1)];
          const pB = route.points[Math.min(route.points.length - 1, midIdx)];
          const midWorldX = (pA.x + pB.x) / 2;
          const midWorldY = (pA.y + pB.y) / 2;
          const screenX = midWorldX * zoomScale + panOffset.x;
          const screenY = Math.max(76, midWorldY * zoomScale + panOffset.y - 24);
          const hasCustomRoute = Boolean(
            (selectedWire.waypoints && selectedWire.waypoints.length > 0) ||
              selectedWire.margins?.center
          );
          const netLabel = wireNetMap?.get(selectedWire.id)?.label || selectedWire.label;

          return (
            <div
              onMouseDown={(e) => e.stopPropagation()}
              onTouchStart={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                left: `${screenX}px`,
                top: `${screenY}px`,
                transform: "translate(-50%, -100%)",
              }}
              className="absolute z-40 pointer-events-auto"
            >
              <div
                className={`flex items-center gap-1 p-1.5 rounded-2xl shadow-2xl backdrop-blur-md border select-none animate-in fade-in zoom-in-95 duration-100 ${
                  isDark
                    ? "bg-[#080808]/95 border-white/15 text-zinc-200 shadow-[0_12px_32px_rgba(0,0,0,0.65)]"
                    : "bg-white/95 border-slate-200 text-slate-700 shadow-xl shadow-slate-300/60"
                }`}
              >
                <span
                  className={`px-2 py-0.5 rounded-lg text-[11px] font-mono font-semibold ${
                    isDark ? "bg-white/5 text-zinc-300" : "bg-slate-100 text-slate-700"
                  }`}
                >
                  {selectedWireIds.size > 1
                    ? `${selectedWireIds.size} Wires`
                    : netLabel
                    ? `Wire ${netLabel}`
                    : "Wire"}
                </span>

                {selectedWireIds.size === 1 && hasCustomRoute && (
                  <button
                    type="button"
                    onClick={() => {
                      updateWireWaypoints(selectedWire.id, undefined, true);
                      updateWireMargins(selectedWire.id, { start: 0, center: 0, end: 0 }, true);
                    }}
                    className={`p-1.5 rounded-lg text-xs transition-colors cursor-pointer ${
                      isDark
                        ? "text-zinc-300 hover:text-white hover:bg-white/10"
                        : "text-slate-600 hover:text-slate-900 hover:bg-slate-100"
                    }`}
                    title="Reset Wire Path"
                    aria-label="Reset Wire Path"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                  </button>
                )}

                <button
                  type="button"
                  onClick={() => deleteSelection()}
                  className="p-1.5 rounded-lg text-xs text-red-500 hover:text-red-400 hover:bg-red-500/15 transition-colors cursor-pointer"
                  title="Delete Wire"
                  aria-label="Delete Wire"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          );
        })()}

      {/* Multi-Node Alignment & Distribution Popover (when 2 or more symbols are selected) */}
      {!isReadOnlyViewer && selectedNodesList.length >= 2 && !draggingNodeState?.hasMoved && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          onTouchStart={(e) => e.stopPropagation()}
          onClick={(e) => e.stopPropagation()}
          style={{
            left: `${multiPopoverCenterX}px`,
            top: `${multiPopoverY}px`,
            transform: multiIsNearTop ? "translate(-50%, 0)" : "translate(-50%, -100%)",
          }}
          className="absolute z-40 pointer-events-auto"
        >
          <MultiNodePopover
            selectedNodes={selectedNodesList}
            isDark={isDark}
            placement={multiIsNearTop ? "bottom" : "top"}
            onRotateRight={() => rotateSelectedNodes("cw")}
            onRotateLeft={() => rotateSelectedNodes("ccw")}
            onFlipHorizontal={() => flipSelectedNodes("x")}
            onFlipVertical={() => flipSelectedNodes("y")}
            onDuplicate={() => duplicateSelection()}
            onToggleLock={() => useCircuitStore.getState().toggleLockSelectedNodes()}
            onDelete={() => deleteSelection()}
          />
        </div>
      )}

      {/* MOBILE Floating Bottom CAD Control Dock (Compact & Thumb-Friendly) */}
      <div className="flex md:hidden absolute bottom-3 left-3 right-3 z-30 items-center justify-between pointer-events-none">
        <div
          className={`w-full flex items-center justify-between gap-1 p-1.5 rounded-2xl border backdrop-blur-xl shadow-2xl pointer-events-auto transition-colors ${
            isDark
              ? "bg-[#101010]/95 border-white/10 text-zinc-300 shadow-black/80"
              : "bg-white/95 border-slate-200 text-slate-700 shadow-slate-300"
          }`}
        >
          {/* Add Component Palette Button (Editor Only) */}
          {!isReadOnlyViewer && (
            <button
              onClick={onOpenPalette}
              className={`flex items-center gap-1 px-3 py-1.5 rounded-xl text-xs font-bold shadow-sm active:scale-95 transition-transform border ${
                isDark
                  ? "bg-white text-black border-white"
                  : "bg-slate-900 text-white border-slate-900"
              }`}
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add</span>
            </button>
          )}

          {/* Mobile Multi-Select Mode Toggle (Editor Only) */}
          {!isReadOnlyViewer && (
            <button
              onClick={() => setMobileSelectMode((prev) => !prev)}
              className={`p-2 rounded-xl transition-all active:scale-95 border ${
                mobileSelectMode
                  ? "bg-slate-900 text-white border-slate-900 shadow-sm dark:bg-white dark:text-black dark:border-white"
                  : isDark
                  ? "border-transparent hover:bg-white/10 text-zinc-300"
                  : "border-transparent hover:bg-slate-100 text-slate-700"
              }`}
              title="Multi-Select Mode (Box Select & Tap to Add)"
            >
              <BoxSelect className="w-4 h-4" />
            </button>
          )}

          {/* Undo & Redo & AutoLayout (Editor Only) */}
          {!isReadOnlyViewer && (
            <>
              <button
                onClick={() => undo()}
                disabled={undoStack.length === 0}
                className={`p-2 rounded-xl transition-all disabled:opacity-30 active:scale-95 ${
                  isDark ? "hover:bg-white/10 text-zinc-300" : "hover:bg-slate-100 text-slate-700"
                }`}
                title="Undo"
              >
                <Undo2 className="w-4 h-4" />
              </button>

              <button
                onClick={() => redo()}
                disabled={redoStack.length === 0}
                className={`p-2 rounded-xl transition-all disabled:opacity-30 active:scale-95 ${
                  isDark ? "hover:bg-white/10 text-zinc-300" : "hover:bg-slate-100 text-slate-700"
                }`}
                title="Redo"
              >
                <Redo2 className="w-4 h-4" />
              </button>

              <button
                onClick={autoLayout}
                disabled={nodes.length === 0}
                className={`p-2 rounded-xl transition-all disabled:opacity-30 active:scale-95 ${
                  isDark ? "hover:bg-white/10 text-zinc-300" : "hover:bg-slate-100 text-slate-700"
                }`}
                title="Auto Layout"
              >
                <Sparkles className="w-4 h-4 text-zinc-400" />
              </button>
            </>
          )}

          {/* Zoom to Fit */}
          <button
            onClick={handleZoomToFit}
            className={`p-2 rounded-xl transition-all active:scale-95 ${
              isDark ? "hover:bg-white/10 text-zinc-300" : "hover:bg-slate-100 text-slate-700"
            }`}
            title="Fit to Screen"
          >
            <Maximize2 className="w-4 h-4" />
          </button>

          {/* Page View Toggle */}
          <button
            onClick={togglePageView}
            className={`p-2 rounded-xl transition-all active:scale-95 ${
              pageViewEnabled
                ? isDark
                  ? "bg-white/15 text-white border border-white/20"
                  : "bg-slate-900 text-white border border-slate-900"
                : isDark
                ? "hover:bg-white/10 text-zinc-400"
                : "hover:bg-slate-100 text-slate-600"
            }`}
            title="Toggle Page View"
          >
            <Grid2x2 className="w-4 h-4" />
          </button>

          {/* Voltage Probe HUD Toggle */}
          <button
            onClick={() => setProbeActive((prev) => !prev)}
            className={`p-2 rounded-xl transition-all active:scale-95 ${
              probeActive
                ? isDark
                  ? "bg-white/15 text-white border border-white/20"
                  : "bg-slate-900 text-white border border-slate-900"
                : isDark
                ? "hover:bg-white/10 text-zinc-400"
                : "hover:bg-slate-100 text-slate-600"
            }`}
            title="Voltage Probe HUD"
          >
            <Gauge className="w-4 h-4" />
          </button>

          {/* Mini-Map Toggle */}
          <button
            onClick={() => setShowMiniMap((prev) => !prev)}
            className={`p-2 rounded-xl transition-all active:scale-95 ${
              showMiniMap
                ? isDark
                  ? "bg-white/15 text-white border border-white/20"
                  : "bg-slate-900 text-white border border-slate-900"
                : isDark
                ? "hover:bg-white/10 text-zinc-400"
                : "hover:bg-slate-100 text-slate-600"
            }`}
            title="Toggle Mini-Map"
          >
            <MapIcon className="w-4 h-4" />
          </button>
        </div>
      </div>

      {/* Mini-Map Navigator Widget */}
      {showMiniMap && (
        <MiniMap
          nodes={nodes}
          wires={wires}
          panOffset={panOffset}
          zoomScale={zoomScale}
          onPanChange={setPanOffset}
          containerRef={containerRef}
          isDark={isDark}
          wireRoutesMap={wireRoutesMap}
        />
      )}

      {/* Virtual Multimeter / Voltage Probe Tool HUD */}
      {probeActive && (
        <VirtualProbeHUD
          reading={probeReading}
          isSimulating={isSimulating}
          isDark={isDark}
        />
      )}

      {/* Right-Click Smart Context Menu */}
      {contextMenu && (
        <ContextMenu
          x={contextMenu.x}
          y={contextMenu.y}
          target={contextMenu.target}
          isDark={isDark}
          isSimulating={isSimulating}
          probeActive={probeActive}
          onClose={() => setContextMenu(null)}
          onRotateNode={(id) => rotateNode(id, "cw")}
          onFlipNode={(id, axis) => flipNode(id, axis)}
          onDuplicate={() => duplicateSelection()}
          onDeleteNode={(id) => deleteNode(id)}
          onDeleteWire={(id) => deleteWire(id)}
          onBringToFront={(id) => bringToFront(id)}
          onSendToBack={(id) => sendToBack(id)}
          onInsertJunction={(wireId, pos) => splitWireAtJunction(wireId, pos)}
          onEditNode={(node) => {
            selectNode(node.id, false);
            setEditingCommentNodeId(null);
            setPopoverEditingNodeId(node.id);
          }}
          onSetLampColor={(id, color) => {
            updateNodeData(id, { lampColor: color });
          }}
          onSetButtonColor={(id, color) => {
            updateNodeData(id, { buttonColor: color });
          }}
          onToggleNodeState={(id) => toggleComponentState(id)}
          onOpenSearch={() => {
            setQuickSearchPos({ ...mouseWorldPosRef.current });
            setShowQuickSearch(true);
            setQuickSearchQuery("");
          }}
          onZoomToFit={handleZoomToFit}
          onResetZoom={handleResetZoom}
          onAutoLayout={autoLayout}
          onSelectAll={() => selectAll()}
          onToggleProbe={() => setProbeActive((prev) => !prev)}
        />
      )}

      {/* Quick Search Spotlight Modal (Ctrl+K or /) */}
      {!isReadOnlyViewer && showQuickSearch && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 backdrop-blur-xs p-4"
          onClick={() => setShowQuickSearch(false)}
          onWheel={(e) => e.stopPropagation()}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            onWheel={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl border p-3 shadow-2xl animate-in zoom-in-95 duration-150 ${
              isDark ? "bg-[#0d0d0d] border-white/15 text-white" : "bg-white border-slate-200 text-slate-800"
            }`}
          >
            <div className="flex items-center gap-2 px-3 py-2 border-b border-white/10">
              <Search className="w-4 h-4 text-zinc-400" />
              <input
                type="text"
                placeholder="Search symbol (e.g. coil, switch, motor)..."
                value={quickSearchQuery}
                onChange={(e) => setQuickSearchQuery(e.target.value)}
                autoFocus
                className="flex-1 bg-transparent border-none outline-none text-sm placeholder:text-zinc-500"
                onKeyDown={(e) => {
                  if (e.key === "Escape") setShowQuickSearch(false);
                }}
              />
              <span className="text-[10px] text-zinc-500 font-mono">ESC</span>
            </div>

            <div className="max-h-64 overflow-y-auto mt-2 space-y-1">
              {Object.entries(catalog)
                .filter(([id, comp]: [string, any]) => {
                  const q = quickSearchQuery.toLowerCase();
                  return comp.name.toLowerCase().includes(q) || id.toLowerCase().includes(q);
                })
                .slice(0, 8)
                .map(([id, comp]: [string, any]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => {
                      addNode(id, {
                        x: Math.round(quickSearchPos.x / 30) * 30,
                        y: Math.round(quickSearchPos.y / 30) * 30,
                      });
                      setShowQuickSearch(false);
                    }}
                    className={`w-full px-3 py-2 rounded-xl flex items-center justify-between text-left text-xs transition-colors cursor-pointer ${
                      isDark ? "hover:bg-white/10" : "hover:bg-slate-100"
                    }`}
                  >
                    <div className="flex items-center gap-2.5">
                      <div className={`w-6 h-6 flex items-center justify-center rounded p-1 border ${
                        isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"
                      }`}>
                        <img
                          src={comp.svgPath}
                          alt={comp.name}
                          className={`w-full h-full object-contain ${isDark ? "" : "filter invert"}`}
                        />
                      </div>
                      <span className="font-medium">{comp.name}</span>
                    </div>
                    <span className="text-[10px] text-zinc-500 font-mono">{comp.category}</span>
                  </button>
                ))}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
