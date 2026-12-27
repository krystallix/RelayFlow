import { create } from "zustand";
import { CircuitNode, CircuitWire, CircuitSheet, RelayFlowProject, Rotation, WireMargins, WireRenumberConfig } from "../engine/types";
import { SimulationEngine } from "../engine/SimulationEngine";
import { FileAdapter } from "../engine/serializer/FileAdapter";
import { AutoLayoutEngine } from "../engine/layout/AutoLayoutEngine";
import catalogData from "../constants/components-catalog.json";
import { DEFAULT_SIMPLE_LAMP_PROJECT } from "../constants/default-circuit";
import { WireNetResolver, RenumberOptions } from "../engine/router/WireNetResolver";
import { ManhattanRouter } from "../engine/router/ManhattanRouter";
import { UserPreferencesService } from "@/lib/userPreferencesService";
import { useAuthStore } from "./useAuthStore";
import { getDefaultComponentRotation } from "@/utils/componentDefaults";

const catalog = catalogData as Record<string, any>;

const LOCAL_STORAGE_KEY = "relayflow_saved_project";
const LOCAL_STORAGE_THEME_KEY = "relayflow_saved_theme";
const LOCAL_STORAGE_LOCALE_KEY = "relayflow_saved_locale";
const LOCAL_STORAGE_PREFERENCES_KEY = "relayflow_canvas_preferences";

export interface CanvasPreferences {
  // Label & Typography (in px)
  wireNumberSize: number; // default: 13 (range: 7 - 16)
  componentTagSize: number; // default: 13 (range: 8 - 22)
  commentTextSize: number; // default: 13 (range: 8 - 18)
  wireThickness: number; // default: 3 (range: 3 - 6)
  showCommentText: boolean;
  highContrastBadges: boolean;

  // Wires & Connections
  showTerminalPinsAlways: boolean;
  highlightCrossings: boolean;
  blueNeutralWires: boolean;

  // Canvas Grid
  showGrid: boolean;
  showMajorGrid: boolean;
  showSubGrid: boolean;
}

export const DEFAULT_CANVAS_PREFERENCES: CanvasPreferences = {
  wireNumberSize: 13,
  componentTagSize: 13,
  commentTextSize: 13,
  wireThickness: 3,
  showCommentText: true,
  highContrastBadges: false,
  showTerminalPinsAlways: false,
  highlightCrossings: true,
  blueNeutralWires: true,
  showGrid: true,
  showMajorGrid: true,
  showSubGrid: true,
};

function syncDocumentTheme(theme: "dark" | "light") {
  if (typeof document === "undefined") return;
  if (theme === "dark") {
    document.documentElement.classList.add("dark");
    document.documentElement.classList.remove("light");
    document.documentElement.style.backgroundColor = "#070707";
    document.documentElement.style.colorScheme = "dark";
  } else {
    document.documentElement.classList.remove("dark");
    document.documentElement.classList.add("light");
    document.documentElement.style.backgroundColor = "#f4f4f4";
    document.documentElement.style.colorScheme = "light";
  }
}

// Initial state is deterministic across both SSR and first client render
function getInitialState(): {
  projectTitle: string;
  theme: "dark" | "light";
  locale: "en" | "id";
  nodes: CircuitNode[];
  wires: CircuitWire[];
} {
  let theme: "dark" | "light" = "dark";
  let locale: "en" | "id" = "en";

  if (typeof window !== "undefined") {
    try {
      const savedTheme = localStorage.getItem(LOCAL_STORAGE_THEME_KEY);
      if (savedTheme === "light" || savedTheme === "dark") {
        theme = savedTheme;
      }
      const savedLocale = localStorage.getItem(LOCAL_STORAGE_LOCALE_KEY);
      if (savedLocale === "en" || savedLocale === "id") {
        locale = savedLocale;
      }
    } catch (e) {}
  }

  return {
    projectTitle: "Simple Switch & Lamp Circuit",
    theme,
    locale,
    nodes: DEFAULT_SIMPLE_LAMP_PROJECT.nodes.map((n) => ({ ...n })),
    wires: DEFAULT_SIMPLE_LAMP_PROJECT.wires.map((w) => ({ ...w })),
  };
}

export const DEFAULT_RENUMBER_CONFIG: WireRenumberConfig = {
  excludeInput: "",
  prioritizeMostUsed: false,
  enableStaticSources: false,
  staticSourceLabels: {},
};

function sanitizeRenumberConfig(raw: any): WireRenumberConfig {
  if (!raw || typeof raw !== "object") {
    return { ...DEFAULT_RENUMBER_CONFIG, staticSourceLabels: {} };
  }
  const staticSourceLabels: WireRenumberConfig["staticSourceLabels"] = {};
  if (raw.staticSourceLabels && typeof raw.staticSourceLabels === "object") {
    const allowedKeys = ["L1", "L2", "L3", "N", "+DC", "-DC", "PE"] as const;
    for (const k of allowedKeys) {
      const val = raw.staticSourceLabels[k];
      if (typeof val === "string" && /^\d+$/.test(val.trim())) {
        staticSourceLabels[k] = val.trim();
      }
    }
  }
  return {
    excludeInput: typeof raw.excludeInput === "string" ? raw.excludeInput : "",
    prioritizeMostUsed: Boolean(raw.prioritizeMostUsed),
    enableStaticSources: Boolean(raw.enableStaticSources),
    staticSourceLabels,
  };
}

// Debounced autosave to localStorage
let autosaveTimeout: any = null;
let getStoreState: (() => any) | null = null;
function saveToLocalStorage(
  partial?: {
    projectTitle?: string;
    nodes?: CircuitNode[];
    wires?: CircuitWire[];
    sheets?: CircuitSheet[];
    activeSheetId?: string;
    currentProjectId?: string | null;
    renumberConfig?: WireRenumberConfig;
  },
  immediate = false
) {
  if (typeof window === "undefined") return;
  if (autosaveTimeout) {
    clearTimeout(autosaveTimeout);
    autosaveTimeout = null;
  }

  const persist = () => {
    try {
      const fullState = getStoreState ? getStoreState() : null;
      const title = partial?.projectTitle ?? fullState?.projectTitle ?? "My Circuit";
      const nodes = partial?.nodes ?? fullState?.nodes ?? [];
      const wires = partial?.wires ?? fullState?.wires ?? [];
      const activeSheetId = partial?.activeSheetId ?? fullState?.activeSheetId ?? "sheet_1";
      const rawSheets: CircuitSheet[] = partial?.sheets ?? fullState?.sheets ?? [
        { id: activeSheetId, name: "Sheet 1", nodes, wires },
      ];
      const sheets = rawSheets.map((s) =>
        s.id === activeSheetId ? { ...s, nodes, wires } : s
      );
      const currentProjectId =
        partial?.currentProjectId !== undefined
          ? partial.currentProjectId
          : fullState?.currentProjectId ?? null;
      const renumberConfig =
        partial?.renumberConfig ?? fullState?.renumberConfig ?? DEFAULT_RENUMBER_CONFIG;

      const dataToSave = {
        format: "relayflow",
        version: "1.0.0",
        metadata: {
          id: currentProjectId || undefined,
          title,
          updatedAt: new Date().toISOString(),
        },
        settings: {
          renumberConfig,
        },
        currentProjectId: currentProjectId || null,
        nodes,
        wires,
        sheets,
        activeSheetId,
      };
      localStorage.setItem(LOCAL_STORAGE_KEY, JSON.stringify(dataToSave));
    } catch (e) {
      console.error("Failed to autosave project to localStorage", e);
    }
  };

  if (immediate) {
    persist();
  } else {
    autosaveTimeout = setTimeout(persist, 500);
  }
}

function getNextTag(tag: string | null, existingNodes: CircuitNode[]): string | null {
  if (!tag) return null;
  const match = tag.match(/^(.*?)(\d+)$/);
  if (!match) return `${tag}_1`;
  const prefix = match[1];
  let maxNum = parseInt(match[2], 10);
  for (const n of existingNodes) {
    if (n.tag && n.tag.startsWith(prefix)) {
      const m = n.tag.match(/^(.*?)(\d+)$/);
      if (m && m[1] === prefix) {
        const val = parseInt(m[2], 10);
        if (val > maxNum) maxNum = val;
      }
    }
  }
  return `${prefix}${maxNum + 1}`;
}

interface HistorySnapshot {
  nodes: CircuitNode[];
  wires: CircuitWire[];
}

const sheetHistoryMap = new Map<string, { undoStack: HistorySnapshot[]; redoStack: HistorySnapshot[] }>();

function syncSheetsWithActive(
  sheets: CircuitSheet[],
  activeSheetId: string,
  nodes: CircuitNode[],
  wires: CircuitWire[]
): CircuitSheet[] {
  return sheets.map((s) => (s.id === activeSheetId ? { ...s, nodes, wires } : s));
}

interface CircuitStoreState {
  projectTitle: string;
  fileFormat: "rflow";
  nodes: CircuitNode[];
  wires: CircuitWire[];
  sheets: CircuitSheet[];
  activeSheetId: string;
  selectedNodeIds: Set<string | number>;
  selectedWireIds: Set<string | number>;
  wireRoutingMode: "orthogonal" | "bezier";
  theme: "dark" | "light";
  locale: "en" | "id";
  showWireLabels: boolean;
  pageViewEnabled: boolean;
  renumberConfig: WireRenumberConfig;

  // Simulation state
  isSimulating: boolean;
  simulationSpeed: 1 | 2 | 4;
  shortCircuit: boolean;
  shortCircuitMessage: string | null;

  // History stack for Undo / Redo
  undoStack: HistorySnapshot[];
  redoStack: HistorySnapshot[];

  // Clipboard for copy & paste
  clipboard: {
    nodes: CircuitNode[];
    wires: CircuitWire[];
  } | null;

  // Active wire drawing state
  wireDraft: {
    fromNodeId: string | number;
    fromPortId: number;
    startPos: { x: number; y: number };
    currentMousePos: { x: number; y: number };
  } | null;

  // Recent symbols used
  recentComponentIds: string[];

  // Cloud & Sharing state
  currentProjectId: string | null;
  currentProjectOwnerId: string | null;
  isCloudSynced: boolean;
  isReadOnlyViewer: boolean;
  isHardwareSheetOpen: boolean;
  isPreferencesOpen: boolean;
  isControlPanelOpen: boolean;
  canvasPreferences: CanvasPreferences;

  // Actions
  hydrateFromLocalStorage: () => void;
  setCloudProjectId: (id: string | null) => void;
  setCurrentProjectOwnerId: (ownerId: string | null) => void;
  setIsCloudSynced: (synced: boolean) => void;
  setIsReadOnlyViewer: (viewer: boolean) => void;
  setIsHardwareSheetOpen: (open: boolean) => void;
  toggleHardwareSheet: () => void;
  setIsPreferencesOpen: (open: boolean) => void;
  togglePreferences: () => void;
  setIsControlPanelOpen: (open: boolean) => void;
  toggleControlPanel: () => void;
  updateCanvasPreferences: (patch: Partial<CanvasPreferences>) => void;
  resetCanvasPreferences: () => void;
  setProjectTitle: (title: string) => void;
  setWireRoutingMode: (mode: "orthogonal" | "bezier") => void;
  setTheme: (theme: "dark" | "light") => void;
  toggleTheme: () => void;
  setLocale: (locale: "en" | "id") => void;
  toggleLocale: () => void;
  toggleGrid: () => void;
  toggleSubGrid: () => void;
  toggleMajorGrid: () => void;
  togglePageView: () => void;
  setPageViewEnabled: (enabled: boolean) => void;
  loadProject: (project: RelayFlowProject, format?: "rflow") => void;
  resetCanvas: () => void;
  autoLayout: () => void;

  // Multi-Sheet Actions
  switchSheet: (sheetId: string) => void;
  addSheet: (name?: string) => void;
  renameSheet: (sheetId: string, name: string) => void;
  duplicateSheet: (sheetId: string) => void;
  deleteSheet: (sheetId: string) => void;
  reorderSheets: (fromId: string, toId: string) => void;

  // Selection
  selectNode: (id: string | number, multi?: boolean) => void;
  selectWire: (id: string | number, multi?: boolean) => void;
  clearSelection: () => void;
  selectAll: () => void;

  // Mutation
  addNode: (componentId: string, position: { x: number; y: number }) => void;
  updateNodeData: (
    nodeId: string | number,
    data: {
      tag?: string | null;
      comment?: string | null;
      valueTimeOn?: number;
      valueTimeOff?: number;
      lampColor?: "red" | "green" | "yellow" | "blue" | "white";
      buttonColor?: "red" | "green" | "yellow" | "blue" | "white" | "black";
      locked?: boolean;
    },
    commitToHistory?: boolean
  ) => void;
  moveSelectedNodes: (delta: { x: number; y: number }) => void;
  updateNodesPositions: (
    updates: Array<{ id: string | number; position: { x: number; y: number } }>,
    commitToHistory?: boolean,
    baseSnapshot?: { nodes: CircuitNode[]; wires: CircuitWire[] }
  ) => void;
  rotateSelectedNodes: (direction?: "cw" | "ccw") => void;
  rotateNode: (nodeId: string | number, direction?: "cw" | "ccw") => void;
  flipSelectedNodes: (axis: "x" | "y") => void;
  flipNode: (nodeId: string | number, axis: "x" | "y") => void;
  toggleLockSelectedNodes: () => void;
  deleteSelection: () => void;
  deleteNode: (nodeId: string | number) => void;
  deleteWire: (wireId: string | number) => void;
  bringToFront: (targetId?: string | number) => void;
  sendToBack: (targetId?: string | number) => void;
  duplicateSelection: () => void;
  copySelection: () => void;
  pasteSelection: (targetPos?: { x: number; y: number }) => void;

  // Wire Connection
  startWireDraft: (nodeId: string | number, portId: number, startPos: { x: number; y: number }) => void;
  updateWireDraft: (mousePos: { x: number; y: number }) => void;
  completeWireDraft: (toNodeId: string | number, toPortId: number) => void;
  cancelWireDraft: () => void;

  // Interactive component toggling during simulation
  toggleComponentState: (nodeId: string | number) => void;
  setComponentPressed: (nodeId: string | number, pressed: boolean) => void;
  tickTimerSimulation: (deltaSeconds: number) => void;
  splitWireAtJunction: (wireId: string | number, clickPoint: { x: number; y: number }, startDraft?: boolean) => void;
  connectWireToWire: (targetWireId: string | number, tapPoint: { x: number; y: number }) => void;
  updateWireMargins: (wireId: string | number, margins: WireMargins, commit?: boolean) => void;
  updateWireWaypoints: (wireId: string | number, waypoints: { x: number; y: number }[] | undefined, commit?: boolean) => void;
  updateWireTapPoint: (wireId: string | number, tapPoint: { x: number; y: number }, commit?: boolean) => void;
  updateWireLabel: (wireId: string | number, label: string | null) => void;
  toggleWireLabels: () => void;
  setRenumberConfig: (config: WireRenumberConfig) => void;
  renumberWires: (optionsOrExcluded?: number[] | RenumberOptions) => void;

  // Simulation controls
  startSimulation: () => void;
  stopSimulation: () => void;
  resetSimulation: () => void;
  cycleSimulationSpeed: () => void;
  stepSimulation: () => void;

  // Undo / Redo
  undo: () => void;
  redo: () => void;
}

export const useCircuitStore = create<CircuitStoreState>((set, get) => {
  getStoreState = get;
  const initial = getInitialState();

  const pushHistory = (state: CircuitStoreState): { undoStack: HistorySnapshot[]; redoStack: HistorySnapshot[]; isCloudSynced: boolean } => {
    const currentSnapshot: HistorySnapshot = {
      nodes: state.nodes.map((n) => ({ ...n })),
      wires: state.wires.map((w) => ({ ...w })),
    };
    const newUndo = [...state.undoStack.slice(-49), currentSnapshot];
    return { undoStack: newUndo, redoStack: [], isCloudSynced: false };
  };

  return {
    projectTitle: initial.projectTitle,
    fileFormat: "rflow",
    nodes: initial.nodes,
    wires: initial.wires,
    sheets: [{ id: "sheet_1", name: "Sheet 1", nodes: initial.nodes, wires: initial.wires }],
    activeSheetId: "sheet_1",
    selectedNodeIds: new Set(),
    selectedWireIds: new Set(),
    wireRoutingMode: "orthogonal",
    theme: initial.theme,
    locale: initial.locale,
    showWireLabels: true,
    pageViewEnabled: false,
    renumberConfig: { ...DEFAULT_RENUMBER_CONFIG, staticSourceLabels: {} },
    isSimulating: false,
    simulationSpeed: 1,
    shortCircuit: false,
    shortCircuitMessage: null,
    undoStack: [],
    redoStack: [],
    clipboard: null,
    wireDraft: null,
    recentComponentIds: ["switchNO", "coil", "lamp", "motor3ph", "breaker3p", "sourcePlus", "sourceNegative"],

    currentProjectId: null,
    currentProjectOwnerId: null,
    isCloudSynced: false,
    isReadOnlyViewer: false,
    isHardwareSheetOpen: false,
    isPreferencesOpen: false,
    isControlPanelOpen: false,
    canvasPreferences: DEFAULT_CANVAS_PREFERENCES,

    setCloudProjectId: (id) => {
      set({ currentProjectId: id });
      saveToLocalStorage({ currentProjectId: id }, true);
    },
    setCurrentProjectOwnerId: (ownerId) => set({ currentProjectOwnerId: ownerId }),
    setIsCloudSynced: (synced) => set({ isCloudSynced: synced }),
    setIsReadOnlyViewer: (viewer) =>
      set((state) => ({
        isReadOnlyViewer: viewer,
        ...(viewer
          ? {
              selectedNodeIds: new Set<string | number>(),
              selectedWireIds: new Set<string | number>(),
              clipboard: null,
              wireDraft: null,
            }
          : {}),
      })),
    setIsHardwareSheetOpen: (open) =>
      set({
        isHardwareSheetOpen: open,
        // Mutual exclusion: close preferences sheet if opening hardware sheet
        ...(open ? { isPreferencesOpen: false } : {}),
      }),
    toggleHardwareSheet: () =>
      set((state) => {
        const next = !state.isHardwareSheetOpen;
        return {
          isHardwareSheetOpen: next,
          ...(next ? { isPreferencesOpen: false } : {}),
        };
      }),
    setIsPreferencesOpen: (open) =>
      set({
        isPreferencesOpen: open,
        // Mutual exclusion: close hardware sheet if opening preferences sheet
        ...(open ? { isHardwareSheetOpen: false } : {}),
      }),
    togglePreferences: () =>
      set((state) => {
        const next = !state.isPreferencesOpen;
        return {
          isPreferencesOpen: next,
          ...(next ? { isHardwareSheetOpen: false } : {}),
        };
      }),
    setIsControlPanelOpen: (open) => set({ isControlPanelOpen: open }),
    toggleControlPanel: () =>
      set((state) => ({ isControlPanelOpen: !state.isControlPanelOpen })),
    updateCanvasPreferences: (patch) => {
      set((state) => {
        const sanitizedPatch =
          typeof patch.wireThickness === "number"
            ? { ...patch, wireThickness: Math.max(3, patch.wireThickness) }
            : patch;
        const next = { ...state.canvasPreferences, ...sanitizedPatch };
        try {
          localStorage.setItem(LOCAL_STORAGE_PREFERENCES_KEY, JSON.stringify(next));
        } catch (e) {}

        // Auto-sync to Supabase if user is logged in
        const currentUser = useAuthStore.getState().user;
        if (currentUser?.id) {
          UserPreferencesService.savePreferences(currentUser.id, next, state.theme);
        }

        return { canvasPreferences: next };
      });
    },
    resetCanvasPreferences: () => {
      try {
        localStorage.removeItem(LOCAL_STORAGE_PREFERENCES_KEY);
      } catch (e) {}

      const currentUser = useAuthStore.getState().user;
      if (currentUser?.id) {
        UserPreferencesService.savePreferences(currentUser.id, DEFAULT_CANVAS_PREFERENCES, undefined, true);
      }

      set({ canvasPreferences: DEFAULT_CANVAS_PREFERENCES });
    },

    hydrateFromLocalStorage: () => {
      if (typeof window === "undefined") return;

      let theme: "dark" | "light" | undefined;
      try {
        const savedTheme = localStorage.getItem(LOCAL_STORAGE_THEME_KEY);
        if (savedTheme === "dark" || savedTheme === "light") {
          theme = savedTheme;
        }
      } catch (e) {}

      let locale: "en" | "id" | undefined;
      try {
        const savedLocale = localStorage.getItem(LOCAL_STORAGE_LOCALE_KEY);
        if (savedLocale === "en" || savedLocale === "id") {
          locale = savedLocale;
        }
      } catch (e) {}

      let savedPreferences: Partial<CanvasPreferences> | undefined;
      try {
        const rawPrefs = localStorage.getItem(LOCAL_STORAGE_PREFERENCES_KEY);
        if (rawPrefs) {
          savedPreferences = JSON.parse(rawPrefs);
        }
      } catch (e) {}

      let projectData: {
        projectTitle?: string;
        currentProjectId?: string | null;
        nodes?: CircuitNode[];
        wires?: CircuitWire[];
        sheets?: CircuitSheet[];
        activeSheetId?: string;
        renumberConfig?: WireRenumberConfig;
      } = {};
      try {
        const raw = localStorage.getItem(LOCAL_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw);
          const parsedRenumberConfig = parsed?.settings?.renumberConfig
            ? sanitizeRenumberConfig(parsed.settings.renumberConfig)
            : undefined;
          if (parsed && Array.isArray(parsed.sheets) && parsed.sheets.length > 0) {
            const activeId =
              parsed.activeSheetId && parsed.sheets.some((s: CircuitSheet) => s.id === parsed.activeSheetId)
                ? parsed.activeSheetId
                : parsed.sheets[0].id;
            const activeSheet = parsed.sheets.find((s: CircuitSheet) => s.id === activeId) || parsed.sheets[0];
            projectData = {
              projectTitle: parsed.metadata?.title || "My Circuit",
              currentProjectId: parsed.currentProjectId || parsed.metadata?.id || null,
              nodes: activeSheet.nodes || [],
              wires: activeSheet.wires || [],
              sheets: parsed.sheets,
              activeSheetId: activeId,
              renumberConfig: parsedRenumberConfig,
            };
          } else if (parsed && Array.isArray(parsed.nodes) && Array.isArray(parsed.wires)) {
            projectData = {
              projectTitle: parsed.metadata?.title || "My Circuit",
              currentProjectId: parsed.currentProjectId || parsed.metadata?.id || null,
              nodes: parsed.nodes,
              wires: parsed.wires,
              sheets: [{ id: "sheet_1", name: "Sheet 1", nodes: parsed.nodes, wires: parsed.wires }],
              activeSheetId: "sheet_1",
              renumberConfig: parsedRenumberConfig,
            };
          }
        }
      } catch (e) {}

      const updates: Partial<CircuitStoreState> = {};
      if (theme) {
        updates.theme = theme;
        syncDocumentTheme(theme);
      }
      if (locale) updates.locale = locale;
      if (savedPreferences) {
        // Sanitize numbers in case legacy string values existed in localStorage
        const wireNumberSize = typeof savedPreferences.wireNumberSize === "number" ? savedPreferences.wireNumberSize : DEFAULT_CANVAS_PREFERENCES.wireNumberSize;
        const componentTagSize = typeof savedPreferences.componentTagSize === "number" ? savedPreferences.componentTagSize : DEFAULT_CANVAS_PREFERENCES.componentTagSize;
        const wireThickness = Math.max(
          3,
          typeof savedPreferences.wireThickness === "number"
            ? savedPreferences.wireThickness
            : DEFAULT_CANVAS_PREFERENCES.wireThickness
        );
        const showGrid = typeof savedPreferences.showGrid === "boolean" ? savedPreferences.showGrid : DEFAULT_CANVAS_PREFERENCES.showGrid;
        const showMajorGrid = typeof savedPreferences.showMajorGrid === "boolean" ? savedPreferences.showMajorGrid : DEFAULT_CANVAS_PREFERENCES.showMajorGrid;
        const showSubGrid = typeof savedPreferences.showSubGrid === "boolean" ? savedPreferences.showSubGrid : DEFAULT_CANVAS_PREFERENCES.showSubGrid;
        const blueNeutralWires = typeof savedPreferences.blueNeutralWires === "boolean" ? savedPreferences.blueNeutralWires : DEFAULT_CANVAS_PREFERENCES.blueNeutralWires;
        updates.canvasPreferences = {
          ...DEFAULT_CANVAS_PREFERENCES,
          ...savedPreferences,
          wireNumberSize,
          componentTagSize,
          wireThickness,
          showGrid,
          showMajorGrid,
          showSubGrid,
          blueNeutralWires,
        };
      }
      if (projectData.nodes && projectData.wires) {
        updates.nodes = projectData.nodes;
        updates.wires = projectData.wires;
        if (projectData.sheets) updates.sheets = projectData.sheets;
        if (projectData.activeSheetId) updates.activeSheetId = projectData.activeSheetId;
        if (projectData.projectTitle) updates.projectTitle = projectData.projectTitle;
        if (projectData.currentProjectId) {
          updates.currentProjectId = projectData.currentProjectId;
          updates.isCloudSynced = true;
        }
        if (projectData.renumberConfig) {
          updates.renumberConfig = projectData.renumberConfig;
        }
      }

      if (Object.keys(updates).length > 0) {
        set(updates);
      }
    },

    setProjectTitle: (title) => {
      set({ projectTitle: title, isCloudSynced: false });
      saveToLocalStorage(get());
    },
    setWireRoutingMode: (mode) => set({ wireRoutingMode: mode }),
    setTheme: (theme) => {
      try {
        localStorage.setItem(LOCAL_STORAGE_THEME_KEY, theme);
      } catch (e) {}
      syncDocumentTheme(theme);

      const currentUser = useAuthStore.getState().user;
      if (currentUser?.id) {
        UserPreferencesService.savePreferences(currentUser.id, get().canvasPreferences, theme);
      }

      set({ theme });
    },
    toggleTheme: () =>
      set((state) => {
        const next = state.theme === "dark" ? "light" : "dark";
        try {
          localStorage.setItem(LOCAL_STORAGE_THEME_KEY, next);
        } catch (e) {}
        syncDocumentTheme(next);

        const currentUser = useAuthStore.getState().user;
        if (currentUser?.id) {
          UserPreferencesService.savePreferences(currentUser.id, state.canvasPreferences, next);
        }

        return { theme: next };
      }),
    setLocale: (locale) => {
      try {
        localStorage.setItem(LOCAL_STORAGE_LOCALE_KEY, locale);
      } catch (e) {}
      set({ locale });
    },
    toggleLocale: () =>
      set((state) => {
        const next = state.locale === "en" ? "id" : "en";
        try {
          localStorage.setItem(LOCAL_STORAGE_LOCALE_KEY, next);
        } catch (e) {}
        return { locale: next };
      }),
    toggleGrid: () => {
      const current = get().canvasPreferences.showGrid;
      get().updateCanvasPreferences({ showGrid: !current });
    },
    toggleSubGrid: () => {
      const current = get().canvasPreferences.showSubGrid;
      get().updateCanvasPreferences({ showSubGrid: !current });
    },
    toggleMajorGrid: () => {
      const current = get().canvasPreferences.showMajorGrid;
      get().updateCanvasPreferences({ showMajorGrid: !current });
    },
    togglePageView: () => set((state) => ({ pageViewEnabled: !state.pageViewEnabled })),
    setPageViewEnabled: (enabled: boolean) => set({ pageViewEnabled: enabled }),
    toggleWireLabels: () => set((state) => ({ showWireLabels: !state.showWireLabels })),

    setRenumberConfig: (config: WireRenumberConfig) => {
      const sanitized = sanitizeRenumberConfig(config);
      set({ renumberConfig: sanitized, isCloudSynced: false });
      saveToLocalStorage({ renumberConfig: sanitized });
    },

    renumberWires: (optionsOrExcluded: number[] | RenumberOptions = []) => {
      set((state) => {
        const history = pushHistory(state);
        const renumbered = WireNetResolver.renumberAll(state.wires, state.nodes, optionsOrExcluded);
        saveToLocalStorage({ projectTitle: state.projectTitle, nodes: state.nodes, wires: renumbered });
        return {
          wires: renumbered,
          ...history,
        };
      });
    },

    updateWireLabel: (wireId, label) => {
      set((state) => {
        const wireIndex = state.wires.findIndex((w) => w.id === wireId);
        if (wireIndex === -1) return {};
        const history = pushHistory(state);
        const nextWires = [...state.wires];
        nextWires[wireIndex] = {
          ...nextWires[wireIndex],
          label: label && label.trim() ? label.trim() : null,
        };
        saveToLocalStorage({ projectTitle: state.projectTitle, nodes: state.nodes, wires: nextWires });
        return {
          wires: nextWires,
          ...history,
        };
      });
    },

    bringToFront: (targetId) => {
      set((state) => {
        let changed = false;
        let nextWires = state.wires;
        let nextNodes = state.nodes;

        if (targetId !== undefined) {
          const wireIdx = state.wires.findIndex((w) => w.id === targetId);
          if (wireIdx !== -1 && wireIdx !== state.wires.length - 1) {
            nextWires = [
              ...state.wires.slice(0, wireIdx),
              ...state.wires.slice(wireIdx + 1),
              state.wires[wireIdx],
            ];
            changed = true;
          }

          const nodeIdx = state.nodes.findIndex((n) => n.id === targetId);
          if (nodeIdx !== -1 && nodeIdx !== state.nodes.length - 1) {
            nextNodes = [
              ...state.nodes.slice(0, nodeIdx),
              ...state.nodes.slice(nodeIdx + 1),
              state.nodes[nodeIdx],
            ];
            changed = true;
          }
        } else {
          if (state.selectedWireIds.size > 0) {
            const unselected = state.wires.filter((w) => !state.selectedWireIds.has(w.id));
            const selected = state.wires.filter((w) => state.selectedWireIds.has(w.id));
            if (selected.length > 0 && unselected.length > 0) {
              nextWires = [...unselected, ...selected];
              changed = true;
            }
          }
          if (state.selectedNodeIds.size > 0) {
            const unselected = state.nodes.filter((n) => !state.selectedNodeIds.has(n.id));
            const selected = state.nodes.filter((n) => state.selectedNodeIds.has(n.id));
            if (selected.length > 0 && unselected.length > 0) {
              nextNodes = [...unselected, ...selected];
              changed = true;
            }
          }
        }

        if (!changed) return {};

        const history = pushHistory(state);
        saveToLocalStorage({ projectTitle: state.projectTitle, nodes: nextNodes, wires: nextWires });
        return {
          wires: nextWires,
          nodes: nextNodes,
          ...history,
        };
      });
    },

    sendToBack: (targetId) => {
      set((state) => {
        let changed = false;
        let nextWires = state.wires;
        let nextNodes = state.nodes;

        if (targetId !== undefined) {
          const wireIdx = state.wires.findIndex((w) => w.id === targetId);
          if (wireIdx > 0) {
            nextWires = [
              state.wires[wireIdx],
              ...state.wires.slice(0, wireIdx),
              ...state.wires.slice(wireIdx + 1),
            ];
            changed = true;
          }

          const nodeIdx = state.nodes.findIndex((n) => n.id === targetId);
          if (nodeIdx > 0) {
            nextNodes = [
              state.nodes[nodeIdx],
              ...state.nodes.slice(0, nodeIdx),
              ...state.nodes.slice(nodeIdx + 1),
            ];
            changed = true;
          }
        } else {
          if (state.selectedWireIds.size > 0) {
            const unselected = state.wires.filter((w) => !state.selectedWireIds.has(w.id));
            const selected = state.wires.filter((w) => state.selectedWireIds.has(w.id));
            if (selected.length > 0 && unselected.length > 0) {
              nextWires = [...selected, ...unselected];
              changed = true;
            }
          }
          if (state.selectedNodeIds.size > 0) {
            const unselected = state.nodes.filter((n) => !state.selectedNodeIds.has(n.id));
            const selected = state.nodes.filter((n) => state.selectedNodeIds.has(n.id));
            if (selected.length > 0 && unselected.length > 0) {
              nextNodes = [...selected, ...unselected];
              changed = true;
            }
          }
        }

        if (!changed) return {};

        const history = pushHistory(state);
        saveToLocalStorage({ projectTitle: state.projectTitle, nodes: nextNodes, wires: nextWires });
        return {
          wires: nextWires,
          nodes: nextNodes,
          ...history,
        };
      });
    },

    loadProject: (project, format = "rflow") => {
      const resolvedProjectId = (project.metadata as any)?.id || null;
      sheetHistoryMap.clear();
      const hasSheets = Array.isArray(project.sheets) && project.sheets.length > 0;
      const loadedSheets: CircuitSheet[] = hasSheets
        ? project.sheets!
        : [{ id: "sheet_1", name: "Sheet 1", nodes: project.nodes, wires: project.wires }];
      const resolvedActiveId =
        project.activeSheetId && loadedSheets.some((s) => s.id === project.activeSheetId)
          ? project.activeSheetId
          : loadedSheets[0].id;
      const activeSheet = loadedSheets.find((s) => s.id === resolvedActiveId) || loadedSheets[0];
      const loadedRenumberConfig = sanitizeRenumberConfig(project.settings?.renumberConfig);

      set({
        projectTitle: project.metadata.title,
        currentProjectId: resolvedProjectId,
        isCloudSynced: Boolean(resolvedProjectId),
        fileFormat: format,
        nodes: activeSheet.nodes || [],
        wires: activeSheet.wires || [],
        sheets: loadedSheets,
        activeSheetId: resolvedActiveId,
        renumberConfig: loadedRenumberConfig,
        selectedNodeIds: new Set(),
        selectedWireIds: new Set(),
        undoStack: [],
        redoStack: [],
        isSimulating: false,
        shortCircuit: false,
        shortCircuitMessage: null,
      });
      saveToLocalStorage(
        {
          projectTitle: project.metadata.title,
          nodes: activeSheet.nodes || [],
          wires: activeSheet.wires || [],
          sheets: loadedSheets,
          activeSheetId: resolvedActiveId,
          currentProjectId: resolvedProjectId,
          renumberConfig: loadedRenumberConfig,
        },
        true
      );
    },

    resetCanvas: () => {
      sheetHistoryMap.clear();
      const emptySheets: CircuitSheet[] = [{ id: "sheet_1", name: "Sheet 1", nodes: [], wires: [] }];
      set({
        projectTitle: "My Circuit",
        currentProjectId: null,
        isCloudSynced: false,
        nodes: [],
        wires: [],
        sheets: emptySheets,
        activeSheetId: "sheet_1",
        renumberConfig: { ...DEFAULT_RENUMBER_CONFIG, staticSourceLabels: {} },
        selectedNodeIds: new Set(),
        selectedWireIds: new Set(),
        undoStack: [],
        redoStack: [],
        isSimulating: false,
        shortCircuit: false,
      });
      saveToLocalStorage(
        {
          projectTitle: "My Circuit",
          nodes: [],
          wires: [],
          sheets: emptySheets,
          activeSheetId: "sheet_1",
          currentProjectId: null,
        },
        true
      );
    },

    switchSheet: (sheetId) => {
      set((state) => {
        if (sheetId === state.activeSheetId) return {};
        const targetSheet = state.sheets.find((s) => s.id === sheetId);
        if (!targetSheet) return {};

        sheetHistoryMap.set(state.activeSheetId, {
          undoStack: state.undoStack,
          redoStack: state.redoStack,
        });
        const syncedSheets = syncSheetsWithActive(
          state.sheets,
          state.activeSheetId,
          state.nodes,
          state.wires
        );
        const targetHistory = sheetHistoryMap.get(sheetId) || { undoStack: [], redoStack: [] };

        saveToLocalStorage(
          {
            projectTitle: state.projectTitle,
            nodes: targetSheet.nodes,
            wires: targetSheet.wires,
            sheets: syncedSheets,
            activeSheetId: sheetId,
          },
          true
        );

        return {
          sheets: syncedSheets,
          activeSheetId: sheetId,
          nodes: targetSheet.nodes,
          wires: targetSheet.wires,
          selectedNodeIds: new Set(),
          selectedWireIds: new Set(),
          wireDraft: null,
          undoStack: targetHistory.undoStack,
          redoStack: targetHistory.redoStack,
          isSimulating: false,
          shortCircuit: false,
          shortCircuitMessage: null,
        };
      });
    },

    addSheet: (name) => {
      set((state) => {
        sheetHistoryMap.set(state.activeSheetId, {
          undoStack: state.undoStack,
          redoStack: state.redoStack,
        });
        const syncedSheets = syncSheetsWithActive(
          state.sheets,
          state.activeSheetId,
          state.nodes,
          state.wires
        );
        const newId = `sheet_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        const newSheet: CircuitSheet = {
          id: newId,
          name: (name || "").trim() || `Sheet ${syncedSheets.length + 1}`,
          nodes: [],
          wires: [],
        };
        const nextSheets = [...syncedSheets, newSheet];

        saveToLocalStorage(
          {
            projectTitle: state.projectTitle,
            nodes: [],
            wires: [],
            sheets: nextSheets,
            activeSheetId: newId,
          },
          true
        );

        return {
          sheets: nextSheets,
          activeSheetId: newId,
          nodes: [],
          wires: [],
          selectedNodeIds: new Set(),
          selectedWireIds: new Set(),
          wireDraft: null,
          undoStack: [],
          redoStack: [],
          isSimulating: false,
          shortCircuit: false,
          shortCircuitMessage: null,
          isCloudSynced: false,
        };
      });
    },

    renameSheet: (sheetId, name) => {
      const cleanName = name.trim();
      if (!cleanName) return;
      set((state) => {
        const nextSheets = syncSheetsWithActive(
          state.sheets,
          state.activeSheetId,
          state.nodes,
          state.wires
        ).map((s) => (s.id === sheetId ? { ...s, name: cleanName } : s));

        saveToLocalStorage(
          {
            projectTitle: state.projectTitle,
            nodes: state.nodes,
            wires: state.wires,
            sheets: nextSheets,
            activeSheetId: state.activeSheetId,
          },
          true
        );

        return {
          sheets: nextSheets,
          isCloudSynced: false,
        };
      });
    },

    duplicateSheet: (sheetId) => {
      set((state) => {
        sheetHistoryMap.set(state.activeSheetId, {
          undoStack: state.undoStack,
          redoStack: state.redoStack,
        });
        const syncedSheets = syncSheetsWithActive(
          state.sheets,
          state.activeSheetId,
          state.nodes,
          state.wires
        );
        const idx = syncedSheets.findIndex((s) => s.id === sheetId);
        if (idx === -1) return {};
        const source = syncedSheets[idx];
        const clonedNodes = source.nodes.map((n) => ({
          ...n,
          position: { ...n.position },
          isEnergized: false,
          isPressed: false,
        }));
        const clonedWires = source.wires.map((w) => ({
          ...w,
          margins: w.margins ? { ...w.margins } : { start: 0, center: 0, end: 0 },
          tapPoint: w.tapPoint ? { ...w.tapPoint } : undefined,
          isHot: false,
          potential: null,
        }));
        const newId = `sheet_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`;
        const copySheet: CircuitSheet = {
          id: newId,
          name: `${source.name} Copy`,
          nodes: clonedNodes,
          wires: clonedWires,
        };
        const nextSheets = [
          ...syncedSheets.slice(0, idx + 1),
          copySheet,
          ...syncedSheets.slice(idx + 1),
        ];

        saveToLocalStorage(
          {
            projectTitle: state.projectTitle,
            nodes: clonedNodes,
            wires: clonedWires,
            sheets: nextSheets,
            activeSheetId: newId,
          },
          true
        );

        return {
          sheets: nextSheets,
          activeSheetId: newId,
          nodes: clonedNodes,
          wires: clonedWires,
          selectedNodeIds: new Set(),
          selectedWireIds: new Set(),
          wireDraft: null,
          undoStack: [],
          redoStack: [],
          isSimulating: false,
          shortCircuit: false,
          shortCircuitMessage: null,
          isCloudSynced: false,
        };
      });
    },

    deleteSheet: (sheetId) => {
      set((state) => {
        if (state.sheets.length <= 1) return {};
        const syncedSheets = syncSheetsWithActive(
          state.sheets,
          state.activeSheetId,
          state.nodes,
          state.wires
        );
        const idx = syncedSheets.findIndex((s) => s.id === sheetId);
        if (idx === -1) return {};

        sheetHistoryMap.delete(sheetId);
        const nextSheets = syncedSheets.filter((s) => s.id !== sheetId);
        const isDeletingActive = sheetId === state.activeSheetId;
        const nextActiveSheet = isDeletingActive
          ? nextSheets[Math.max(0, idx - 1)] || nextSheets[0]
          : nextSheets.find((s) => s.id === state.activeSheetId) || nextSheets[0];

        const nextHistory = isDeletingActive
          ? sheetHistoryMap.get(nextActiveSheet.id) || { undoStack: [], redoStack: [] }
          : { undoStack: state.undoStack, redoStack: state.redoStack };

        saveToLocalStorage(
          {
            projectTitle: state.projectTitle,
            nodes: nextActiveSheet.nodes,
            wires: nextActiveSheet.wires,
            sheets: nextSheets,
            activeSheetId: nextActiveSheet.id,
          },
          true
        );

        return {
          sheets: nextSheets,
          activeSheetId: nextActiveSheet.id,
          nodes: nextActiveSheet.nodes,
          wires: nextActiveSheet.wires,
          ...(isDeletingActive
            ? {
                selectedNodeIds: new Set(),
                selectedWireIds: new Set(),
                wireDraft: null,
                isSimulating: false,
                shortCircuit: false,
                shortCircuitMessage: null,
              }
            : {}),
          undoStack: nextHistory.undoStack,
          redoStack: nextHistory.redoStack,
          isCloudSynced: false,
        };
      });
    },

    reorderSheets: (fromId, toId) => {
      if (fromId === toId) return;
      set((state) => {
        const syncedSheets = syncSheetsWithActive(
          state.sheets,
          state.activeSheetId,
          state.nodes,
          state.wires
        );
        const fromIdx = syncedSheets.findIndex((s) => s.id === fromId);
        const toIdx = syncedSheets.findIndex((s) => s.id === toId);
        if (fromIdx === -1 || toIdx === -1) return {};

        const nextSheets = [...syncedSheets];
        const [moved] = nextSheets.splice(fromIdx, 1);
        nextSheets.splice(toIdx, 0, moved);

        saveToLocalStorage(
          {
            projectTitle: state.projectTitle,
            nodes: state.nodes,
            wires: state.wires,
            sheets: nextSheets,
            activeSheetId: state.activeSheetId,
          },
          true
        );

        return {
          sheets: nextSheets,
          isCloudSynced: false,
        };
      });
    },

    autoLayout: () => {
      set((state) => {
        if (state.nodes.length === 0) return {};
        const history = pushHistory(state);
        const { nodes, wires } = AutoLayoutEngine.layout(state.nodes, state.wires);

        // If currently simulating, evaluate circuit with newly aligned positions
        if (state.isSimulating) {
          const simRes = SimulationEngine.step(nodes, wires);
          return {
            nodes: simRes.nodes,
            wires: simRes.wires,
            isSimulating: !simRes.shortCircuit,
            shortCircuit: simRes.shortCircuit,
            shortCircuitMessage: simRes.shortCircuitMessage || null,
            ...history,
          };
        }

        saveToLocalStorage({ projectTitle: state.projectTitle, nodes, wires });
        return {
          nodes,
          wires,
          ...history,
        };
      });
    },

    selectNode: (id, multi = false) => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        const next = multi ? new Set(state.selectedNodeIds) : new Set<string | number>();
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return { selectedNodeIds: next, selectedWireIds: multi ? state.selectedWireIds : new Set<string | number>() };
      });
    },

    selectWire: (id, multi = false) => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        const next = multi ? new Set(state.selectedWireIds) : new Set<string | number>();
        if (next.has(id)) next.delete(id);
        else next.add(id);
        return { selectedWireIds: next, selectedNodeIds: multi ? state.selectedNodeIds : new Set<string | number>() };
      });
    },

    clearSelection: () => set({ selectedNodeIds: new Set(), selectedWireIds: new Set() }),

    selectAll: () => {
      if (get().isReadOnlyViewer) return;
      set((state) => ({
        selectedNodeIds: new Set(state.nodes.map((n) => n.id)),
        selectedWireIds: new Set(state.wires.map((w) => w.id)),
      }));
    },

    addNode: (componentId, position) => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        const history = pushHistory(state);
        const comp = catalog[componentId];
        const newId = Date.now() + Math.floor(Math.random() * 1000);

        // Snap to 30px grid
        const snappedX = Math.round(position.x / 30) * 30;
        const snappedY = Math.round(position.y / 30) * 30;

        // Auto-increment tag index for this component type
        let nodeTag: string | null = null;
        if (comp?.tagType) {
          const prefix = `-${comp.tagType.toUpperCase().slice(0, 2)}`;
          let maxIndex = 0;
          for (const n of state.nodes) {
            if (n.tag && n.tag.startsWith(prefix)) {
              const m = n.tag.match(/(\d+)$/);
              if (m) {
                const num = parseInt(m[1], 10);
                if (num > maxIndex) maxIndex = num;
              }
            }
          }
          nodeTag = `${prefix}${maxIndex + 1}`;
        }

        const newNode: CircuitNode = {
          id: newId,
          componentId,
          name: comp?.name || componentId,
          category: comp?.category || "general",
          tag: nodeTag,
          comment: null,
          position: { x: snappedX, y: snappedY },
          rotation: getDefaultComponentRotation(componentId, comp?.category),
          frameIndex: 0,
          tagVisibility: true,
          lampColor: componentId === "panelLamp" ? "green" : undefined,
          buttonColor:
            componentId === "panelButtonMomentary"
              ? "green"
              : componentId === "panelButtonLatching"
              ? "black"
              : undefined,
        };

        const nextRecents = [
          componentId,
          ...state.recentComponentIds.filter((id) => id !== componentId),
        ].slice(0, 10);

        return {
          nodes: [...state.nodes, newNode],
          selectedNodeIds: new Set([newId]),
          recentComponentIds: nextRecents,
          ...history,
        };
      });
    },

    updateNodeData: (nodeId, data, commitToHistory = true) => {
      set((state) => {
        const history = commitToHistory ? pushHistory(state) : {};
        const updatedNodes = state.nodes.map((n) => {
          if (n.id !== nodeId) return n;
          return {
            ...n,
            tag: data.tag !== undefined ? data.tag : n.tag,
            comment: data.comment !== undefined ? data.comment : n.comment,
            valueTimeOn: data.valueTimeOn !== undefined ? data.valueTimeOn : n.valueTimeOn,
            valueTimeOff: data.valueTimeOff !== undefined ? data.valueTimeOff : n.valueTimeOff,
            lampColor: data.lampColor !== undefined ? data.lampColor : n.lampColor,
            buttonColor: data.buttonColor !== undefined ? data.buttonColor : n.buttonColor,
            locked: data.locked !== undefined ? data.locked : n.locked,
          };
        });
        return { nodes: updatedNodes, ...history };
      });
    },

    moveSelectedNodes: (delta) => {
      set((state) => {
        if (state.selectedNodeIds.size === 0) return {};
        const hasMovable = state.nodes.some((n) => state.selectedNodeIds.has(n.id) && !n.locked);
        if (!hasMovable) return {};
        const history = pushHistory(state);

        const movedIds = new Set<string | number>();
        const updatedNodes = state.nodes.map((n) => {
          if (!state.selectedNodeIds.has(n.id) || n.locked) return n;
          const targetX = Math.round((n.position.x + delta.x) / 30) * 30;
          const targetY = Math.round((n.position.y + delta.y) / 30) * 30;
          if (targetX !== n.position.x || targetY !== n.position.y) {
            movedIds.add(n.id);
          }
          return {
            ...n,
            position: {
              x: targetX,
              y: targetY,
            },
          };
        });

        const nextWires =
          movedIds.size > 0
            ? ManhattanRouter.preserveWiresOnNodeMove(state.wires, state.nodes, updatedNodes, movedIds)
            : state.wires;

        return { nodes: updatedNodes, wires: nextWires, ...history };
      });
    },

    updateNodesPositions: (updates, commitToHistory = false, baseSnapshot) => {
      set((state) => {
        const history = commitToHistory ? pushHistory(state) : {};
        const updateMap = new Map(updates.map((u) => [u.id, u.position]));
        let hasChanged = false;
        const movedIds = new Set<string | number>();
        const updatedNodes = state.nodes.map((n) => {
          if (n.locked) return n;
          const newPos = updateMap.get(n.id);
          if (!newPos) return n;
          const targetX = Math.round(newPos.x / 30) * 30;
          const targetY = Math.round(newPos.y / 30) * 30;
          if (n.position.x === targetX && n.position.y === targetY) {
            return n;
          }
          hasChanged = true;
          movedIds.add(n.id);
          return {
            ...n,
            position: {
              x: targetX,
              y: targetY,
            },
          };
        });

        if (!hasChanged && !commitToHistory) {
          return state;
        }

        const baseNodes = baseSnapshot?.nodes ?? state.nodes;
        const baseWires = baseSnapshot?.wires ?? state.wires;
        const effectiveMovedIds = baseSnapshot
          ? new Set(
              updatedNodes
                .filter((n) => {
                  const orig = baseNodes.find((b) => b.id === n.id);
                  return orig && (orig.position.x !== n.position.x || orig.position.y !== n.position.y);
                })
                .map((n) => n.id)
            )
          : movedIds;

        const nextWires =
          effectiveMovedIds.size > 0
            ? ManhattanRouter.preserveWiresOnNodeMove(baseWires, baseNodes, updatedNodes, effectiveMovedIds)
            : baseWires;

        if (commitToHistory) {
          saveToLocalStorage({ projectTitle: state.projectTitle, nodes: updatedNodes, wires: nextWires });
        }

        if (state.isSimulating) {
          const simRes = SimulationEngine.step(updatedNodes, nextWires);
          return {
            nodes: updatedNodes,
            wires: simRes.wires,
            isSimulating: !simRes.shortCircuit,
            shortCircuit: simRes.shortCircuit,
            shortCircuitMessage: simRes.shortCircuitMessage || null,
            ...history,
          };
        }

        return { nodes: updatedNodes, wires: nextWires, ...history };
      });
    },

    rotateSelectedNodes: (direction = "cw") => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        if (state.selectedNodeIds.size === 0) return {};
        const selectedNodes = state.nodes.filter((n) => state.selectedNodeIds.has(n.id) && !n.locked);
        if (selectedNodes.length === 0) return {};
        const history = pushHistory(state);
        const delta = direction === "ccw" ? 3 : 1;

        if (selectedNodes.length === 1) {
          const targetId = selectedNodes[0].id;
          // Single node: rotate in place
          const updatedNodes = state.nodes.map((n) => {
            if (n.id !== targetId) return n;
            const nextRot = ((n.rotation + delta) % 4) as Rotation;
            return { ...n, rotation: nextRot };
          });
          return { nodes: updatedNodes, ...history };
        }

        // Multi-node block rotation around collective bounding box center
        const minX = Math.min(...selectedNodes.map((n) => n.position.x));
        const maxX = Math.max(...selectedNodes.map((n) => n.position.x));
        const minY = Math.min(...selectedNodes.map((n) => n.position.y));
        const maxY = Math.max(...selectedNodes.map((n) => n.position.y));

        const centerX = Math.round((minX + maxX) / 2 / 30) * 30;
        const centerY = Math.round((minY + maxY) / 2 / 30) * 30;

        const unlockedIds = new Set(selectedNodes.map((n) => n.id));
        const updatedNodes = state.nodes.map((n) => {
          if (!unlockedIds.has(n.id)) return n;
          const nextRot = ((n.rotation + delta) % 4) as Rotation;

          // Rotate position vector around (centerX, centerY)
          const rx = n.position.x - centerX;
          const ry = n.position.y - centerY;

          let newX: number;
          let newY: number;

          if (direction === "ccw") {
            // 90 deg CCW: (x, y) -> (y, -x)
            newX = centerX + ry;
            newY = centerY - rx;
          } else {
            // 90 deg CW: (x, y) -> (-y, x)
            newX = centerX - ry;
            newY = centerY + rx;
          }

          return {
            ...n,
            position: {
              x: Math.round(newX / 30) * 30,
              y: Math.round(newY / 30) * 30,
            },
            rotation: nextRot,
          };
        });

        return { nodes: updatedNodes, ...history };
      });
    },

    rotateNode: (nodeId, direction = "cw") => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        const target = state.nodes.find((n) => n.id === nodeId);
        if (!target || target.locked) return {};
        const history = pushHistory(state);
        const delta = direction === "ccw" ? 3 : 1;

        const updatedNodes = state.nodes.map((n) => {
          if (n.id !== nodeId) return n;
          const nextRot = ((n.rotation + delta) % 4) as Rotation;
          return { ...n, rotation: nextRot };
        });

        return { nodes: updatedNodes, ...history };
      });
    },

    flipSelectedNodes: (axis) => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        if (state.selectedNodeIds.size === 0) return {};
        const hasUnlocked = state.nodes.some((n) => state.selectedNodeIds.has(n.id) && !n.locked);
        if (!hasUnlocked) return {};
        const history = pushHistory(state);
        const updatedNodes = state.nodes.map((n) => {
          if (!state.selectedNodeIds.has(n.id) || n.locked) return n;
          return axis === "x"
            ? { ...n, flipX: !n.flipX }
            : { ...n, flipY: !n.flipY };
        });
        return { nodes: updatedNodes, ...history };
      });
    },
    toggleLockSelectedNodes: () => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        if (state.selectedNodeIds.size === 0) return {};
        const selected = state.nodes.filter((n) => state.selectedNodeIds.has(n.id));
        if (selected.length === 0) return {};
        const allLocked = selected.every((n) => Boolean(n.locked));
        const nextLocked = !allLocked;
        const history = pushHistory(state);
        const updatedNodes = state.nodes.map((n) =>
          state.selectedNodeIds.has(n.id) ? { ...n, locked: nextLocked } : n
        );
        saveToLocalStorage({ projectTitle: state.projectTitle, nodes: updatedNodes, wires: state.wires });
        return { nodes: updatedNodes, ...history };
      });
    },

    flipNode: (nodeId, axis) => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        const target = state.nodes.find((n) => n.id === nodeId);
        if (!target || target.locked) return {};
        const history = pushHistory(state);
        const updatedNodes = state.nodes.map((n) => {
          if (n.id !== nodeId) return n;
          return axis === "x"
            ? { ...n, flipX: !n.flipX }
            : { ...n, flipY: !n.flipY };
        });
        return { nodes: updatedNodes, ...history };
      });
    },

    deleteSelection: () => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        if (state.selectedNodeIds.size === 0 && state.selectedWireIds.size === 0) return {};
        const deletableNodeIds = new Set(
          state.nodes
            .filter((n) => state.selectedNodeIds.has(n.id) && !n.locked)
            .map((n) => n.id)
        );
        if (deletableNodeIds.size === 0 && state.selectedWireIds.size === 0) return {};
        const history = pushHistory(state);

        // Check if any deleted node was a junctionDot and heal split wires back together
        const healedWires: CircuitWire[] = [];
        for (const nodeId of deletableNodeIds) {
          const node = state.nodes.find((n) => n.id === nodeId);
          if (node && node.componentId === "junctionDot") {
            const connectedWires = state.wires.filter(
              (w) => w.fromNodeId === nodeId || w.toNodeId === nodeId
            );
            const wIn = connectedWires.find((w) => w.toNodeId === nodeId && w.toPortId === 0);
            const wOut = connectedWires.find((w) => w.fromNodeId === nodeId && w.fromPortId === 1);
            if (wIn && wOut && wIn.fromNodeId !== nodeId && wOut.toNodeId !== nodeId) {
              healedWires.push({
                id: Date.now() + Math.floor(Math.random() * 1000),
                fromNodeId: wIn.fromNodeId,
                fromPortId: wIn.fromPortId,
                toNodeId: wOut.toNodeId,
                toPortId: wOut.toPortId,
                margins: { start: wIn.margins?.start || 0, center: 0, end: wOut.margins?.end || 0 },
              });
            }
          }
        }

        // Filter out unlocked selected nodes
        const remainingNodes = state.nodes.filter((n) => !deletableNodeIds.has(n.id));

        // Filter out selected wires AND wires connected to deleted nodes OR tapped to deleted wires
        const remainingWires = state.wires.filter(
          (w) =>
            !state.selectedWireIds.has(w.id) &&
            !deletableNodeIds.has(w.fromNodeId) &&
            !deletableNodeIds.has(w.toNodeId) &&
            (!w.toWireId || !state.selectedWireIds.has(w.toWireId))
        );

        remainingWires.push(...healedWires);

        saveToLocalStorage({ projectTitle: state.projectTitle, nodes: remainingNodes, wires: remainingWires });

        return {
          nodes: remainingNodes,
          wires: remainingWires,
          selectedNodeIds: new Set(),
          selectedWireIds: new Set(),
          ...history,
        };
      });
    },

    deleteNode: (nodeId) => {
      set((state) => {
        const history = pushHistory(state);

        const healedWires: CircuitWire[] = [];
        const node = state.nodes.find((n) => n.id === nodeId);
        if (node && node.componentId === "junctionDot") {
          const connectedWires = state.wires.filter(
            (w) => w.fromNodeId === nodeId || w.toNodeId === nodeId
          );
          const wIn = connectedWires.find((w) => w.toNodeId === nodeId && w.toPortId === 0);
          const wOut = connectedWires.find((w) => w.fromNodeId === nodeId && w.fromPortId === 1);
          if (wIn && wOut && wIn.fromNodeId !== nodeId && wOut.toNodeId !== nodeId) {
            healedWires.push({
              id: Date.now() + Math.floor(Math.random() * 1000),
              fromNodeId: wIn.fromNodeId,
              fromPortId: wIn.fromPortId,
              toNodeId: wOut.toNodeId,
              toPortId: wOut.toPortId,
              margins: { start: wIn.margins?.start || 0, center: 0, end: wOut.margins?.end || 0 },
            });
          }
        }

        const remainingNodes = state.nodes.filter((n) => n.id !== nodeId);
        const remainingWires = state.wires.filter(
          (w) => w.fromNodeId !== nodeId && w.toNodeId !== nodeId
        );
        const remainingWireIds = new Set(remainingWires.map((w) => w.id));
        const finalWires = remainingWires.filter((w) => !w.toWireId || remainingWireIds.has(w.toWireId));
        finalWires.push(...healedWires);

        const nextSelected = new Set(state.selectedNodeIds);
        nextSelected.delete(nodeId);

        saveToLocalStorage({ projectTitle: state.projectTitle, nodes: remainingNodes, wires: finalWires });

        return {
          nodes: remainingNodes,
          wires: finalWires,
          selectedNodeIds: nextSelected,
          ...history,
        };
      });
    },

    deleteWire: (wireId) => {
      set((state) => {
        const history = pushHistory(state);
        const remainingWires = state.wires.filter((w) => w.id !== wireId);
        const nextSelectedWires = new Set(state.selectedWireIds);
        nextSelectedWires.delete(wireId);

        return {
          wires: remainingWires,
          selectedWireIds: nextSelectedWires,
          ...history,
        };
      });
    },

    duplicateSelection: () => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        if (state.selectedNodeIds.size === 0) return {};
        const history = pushHistory(state);

        const idMap = new Map<string | number, number>();
        const tagMap = new Map<string, string>();

        // Build smart tag increment mapping for all tags in the selection
        for (const node of state.nodes) {
          if (state.selectedNodeIds.has(node.id) && node.tag && !tagMap.has(node.tag)) {
            const nextTag = getNextTag(node.tag, state.nodes);
            if (nextTag) tagMap.set(node.tag, nextTag);
          }
        }

        const newNodes: CircuitNode[] = [];

        // Clone nodes with +30px offset and smart tag increment
        for (const node of state.nodes) {
          if (state.selectedNodeIds.has(node.id)) {
            const newId = Date.now() + Math.floor(Math.random() * 10000);
            idMap.set(node.id, newId);

            newNodes.push({
              ...node,
              id: newId,
              tag: node.tag ? (tagMap.get(node.tag) || node.tag) : null,
              position: { x: node.position.x + 30, y: node.position.y + 30 },
            });
          }
        }

        // Clone wires that connect between duplicated nodes
        const newWires: CircuitWire[] = [];
        for (const wire of state.wires) {
          if (idMap.has(wire.fromNodeId) && idMap.has(wire.toNodeId)) {
            newWires.push({
              ...wire,
              id: Date.now() + Math.floor(Math.random() * 10000),
              fromNodeId: idMap.get(wire.fromNodeId)!,
              toNodeId: idMap.get(wire.toNodeId)!,
            });
          }
        }

        return {
          nodes: [...state.nodes, ...newNodes],
          wires: [...state.wires, ...newWires],
          selectedNodeIds: new Set(newNodes.map((n) => n.id)),
          ...history,
        };
      });
    },

    copySelection: () => {
      const state = get();
      if (state.isReadOnlyViewer) return;
      if (state.selectedNodeIds.size === 0) return;
      const selectedNodes = state.nodes.filter((n) => state.selectedNodeIds.has(n.id));
      const selectedIds = new Set(selectedNodes.map((n) => n.id));
      const selectedWires = state.wires.filter(
        (w) => selectedIds.has(w.fromNodeId) && selectedIds.has(w.toNodeId)
      );

      const clipboardData = {
        nodes: selectedNodes.map((n) => ({ ...n })),
        wires: selectedWires.map((w) => ({ ...w })),
      };

      set({ clipboard: clipboardData });
    },

    pasteSelection: (targetPos) => {
      if (get().isReadOnlyViewer) return;
      set((state) => {
        if (!state.clipboard || state.clipboard.nodes.length === 0) return {};
        const history = pushHistory(state);

        let deltaX = 30;
        let deltaY = 30;

        if (targetPos && state.clipboard.nodes.length > 0) {
          const avgX =
            state.clipboard.nodes.reduce((acc, n) => acc + n.position.x, 0) /
            state.clipboard.nodes.length;
          const avgY =
            state.clipboard.nodes.reduce((acc, n) => acc + n.position.y, 0) /
            state.clipboard.nodes.length;

          deltaX = Math.round((targetPos.x - avgX) / 30) * 30;
          deltaY = Math.round((targetPos.y - avgY) / 30) * 30;

          if (deltaX === 0 && deltaY === 0) {
            deltaX = 30;
            deltaY = 30;
          }
        }

        const tagMap = new Map<string, string>();
        for (const node of state.clipboard.nodes) {
          if (node.tag && !tagMap.has(node.tag)) {
            const nextTag = getNextTag(node.tag, state.nodes);
            if (nextTag) tagMap.set(node.tag, nextTag);
          }
        }

        const idMap = new Map<string | number, number>();
        const newNodes: CircuitNode[] = state.clipboard.nodes.map((node, index) => {
          const newId = Date.now() + index + Math.floor(Math.random() * 10000);
          idMap.set(node.id, newId);
          return {
            ...node,
            id: newId,
            tag: node.tag ? (tagMap.get(node.tag) || node.tag) : null,
            position: {
              x: Math.round((node.position.x + deltaX) / 30) * 30,
              y: Math.round((node.position.y + deltaY) / 30) * 30,
            },
          };
        });

        const newWires: CircuitWire[] = state.clipboard.wires
          .filter((w) => idMap.has(w.fromNodeId) && idMap.has(w.toNodeId))
          .map((wire, index) => ({
            ...wire,
            id: Date.now() + 20000 + index + Math.floor(Math.random() * 10000),
            fromNodeId: idMap.get(wire.fromNodeId)!,
            toNodeId: idMap.get(wire.toNodeId)!,
          }));

        return {
          nodes: [...state.nodes, ...newNodes],
          wires: [...state.wires, ...newWires],
          selectedNodeIds: new Set(newNodes.map((n) => n.id)),
          selectedWireIds: new Set(),
          ...history,
        };
      });
    },

    startWireDraft: (nodeId, portId, startPos) => {
      set({
        wireDraft: {
          fromNodeId: nodeId,
          fromPortId: portId,
          startPos,
          currentMousePos: startPos,
        },
      });
    },

    updateWireDraft: (mousePos) => {
      set((state) => {
        if (!state.wireDraft) return {};
        return {
          wireDraft: {
            ...state.wireDraft,
            currentMousePos: mousePos,
          },
        };
      });
    },

    completeWireDraft: (toNodeId, toPortId) => {
      set((state) => {
        if (!state.wireDraft) return {};
        if (state.wireDraft.fromNodeId === toNodeId && state.wireDraft.fromPortId === toPortId) {
          return { wireDraft: null };
        }

        // Avoid duplicate wire between same two ports
        const exists = state.wires.some(
          (w) =>
            (w.fromNodeId === state.wireDraft!.fromNodeId &&
              w.fromPortId === state.wireDraft!.fromPortId &&
              w.toNodeId === toNodeId &&
              w.toPortId === toPortId) ||
            (w.fromNodeId === toNodeId &&
              w.fromPortId === toPortId &&
              w.toNodeId === state.wireDraft!.fromNodeId &&
              w.toPortId === state.wireDraft!.fromPortId)
        );

        if (exists) {
          return { wireDraft: null };
        }

        const history = pushHistory(state);
        let newWire: CircuitWire = {
          id: Date.now() + Math.floor(Math.random() * 1000),
          fromNodeId: state.wireDraft.fromNodeId,
          fromPortId: state.wireDraft.fromPortId,
          toNodeId,
          toPortId,
          margins: { start: 0, center: 0, end: 0 },
        };

        // Auto-assign net number using Mazhab 2 Gap Recycling
        const candidateWires = [...state.wires, newWire];
        const nets = WireNetResolver.resolveWireNets(candidateWires, state.nodes);
        const assignedNet = nets.get(newWire.id);
        if (assignedNet) {
          newWire = { ...newWire, label: assignedNet.label };
        }

        const nextWires = [...state.wires, newWire];
        saveToLocalStorage({ projectTitle: state.projectTitle, nodes: state.nodes, wires: nextWires });

        return {
          wires: nextWires,
          wireDraft: null,
          ...history,
        };
      });
    },

    cancelWireDraft: () => set({ wireDraft: null }),

    toggleComponentState: (nodeId) => {
      set((state) => {
        const targetNode = state.nodes.find((n) => n.id === nodeId);
        if (!targetNode) return {};

        const targetComp = catalog[targetNode.componentId];
        const isTargetOverload =
          targetNode.componentId.toLowerCase().startsWith("overload") ||
          targetComp?.name?.toLowerCase().includes("overload");

        const nextFrame = targetNode.frameIndex === 0 ? 1 : 0;

        const updatedNodes = state.nodes.map((n) => {
          if (n.id === nodeId) {
            const isNC = n.componentId.includes("NC") || targetComp?.type === "contactNC";
            const isClosed = isNC ? nextFrame === 0 : nextFrame === 1;
            return { ...n, frameIndex: nextFrame, isClosed };
          }

          // If target is a panel switch/button or circuit switch, couple by tag
          const isTargetPanel = targetNode.componentId.startsWith("panelButton");
          if (targetNode.tag && n.tag === targetNode.tag) {
            const nComp = catalog[n.componentId];
            if (isTargetPanel) {
              const isSwitchOrContact =
                nComp?.type === "switch" ||
                nComp?.type === "button" ||
                nComp?.type === "relayContact" ||
                n.componentId.toLowerCase().startsWith("switch") ||
                n.componentId.toLowerCase().startsWith("button") ||
                n.componentId.toLowerCase().includes("contact");
              if (isSwitchOrContact) {
                const isNC = n.componentId.includes("NC") || nComp?.type === "contactNC";
                const isClosed = isNC ? nextFrame === 0 : nextFrame === 1;
                return { ...n, frameIndex: nextFrame, isClosed };
              }
            } else if (n.componentId.startsWith("panelButton")) {
              // Target is a circuit switch, update matching panel switch
              return { ...n, frameIndex: nextFrame };
            }
          }

          // If target is an overload relay (TOR), couple auxiliary contacts sharing the same tag
          if (isTargetOverload && targetNode.tag && n.tag === targetNode.tag) {
            const nComp = catalog[n.componentId];
            const isContact =
              nComp?.type === "relayContact" ||
              nComp?.category === "auxiliaries" ||
              n.componentId.toLowerCase().includes("contact");
            if (isContact) {
              const contactNC = n.componentId.includes("NC") || nComp?.type === "contactNC";
              const contactClosed = contactNC ? nextFrame === 0 : nextFrame === 1;
              return { ...n, frameIndex: nextFrame, isClosed: contactClosed };
            }
          }

          return n;
        });

        // If simulation is running, evaluate step immediately
        if (state.isSimulating) {
          const simRes = SimulationEngine.step(updatedNodes, state.wires);
          return {
            nodes: simRes.nodes,
            wires: simRes.wires,
            isSimulating: !simRes.shortCircuit,
            shortCircuit: simRes.shortCircuit,
            shortCircuitMessage: simRes.shortCircuitMessage || null,
          };
        }

        return { nodes: updatedNodes };
      });
    },

    setComponentPressed: (nodeId, pressed) => {
      set((state) => {
        const targetNode = state.nodes.find((n) => n.id === nodeId);
        const isTargetPanel = targetNode?.componentId.startsWith("panelButton");

        const updatedNodes = state.nodes.map((n) => {
          const isTarget = n.id === nodeId;
          const isCoupledByTag =
            targetNode?.tag &&
            n.tag === targetNode.tag &&
            (isTargetPanel || n.componentId.startsWith("panelButton"));

          if (!isTarget && !isCoupledByTag) return n;

          const comp = catalog[n.componentId];
          const isNC = n.componentId.includes("NC") || comp?.type === "contactNC";
          const nextFrame = pressed ? 1 : 0;
          const isClosed = isNC ? !pressed : pressed;
          return {
            ...n,
            frameIndex: nextFrame,
            isClosed,
            isPressed: pressed,
          };
        });

        if (state.isSimulating) {
          const simRes = SimulationEngine.step(updatedNodes, state.wires);
          return {
            nodes: simRes.nodes,
            wires: simRes.wires,
            isSimulating: !simRes.shortCircuit,
            shortCircuit: simRes.shortCircuit,
            shortCircuitMessage: simRes.shortCircuitMessage || null,
          };
        }

        return { nodes: updatedNodes };
      });
    },

    startSimulation: () => {
      const state = get();
      const freshNodes = state.nodes.map((n) => ({
        ...n,
        timerElapsed: 0,
      }));
      const simRes = SimulationEngine.step(freshNodes, state.wires);
      set({
        isSimulating: !simRes.shortCircuit,
        nodes: simRes.nodes,
        wires: simRes.wires,
        shortCircuit: simRes.shortCircuit,
        shortCircuitMessage: simRes.shortCircuitMessage || null,
      });
    },

    stopSimulation: () => {
      set((state) => {
        // Reset hot wires and energized components
        const resetNodes = state.nodes.map((n) => ({
          ...n,
          isEnergized: false,
          timerElapsed: 0,
          motorDirection: "off" as const,
          frameIndex: 0,
        }));
        const resetWires = state.wires.map((w) => ({
          ...w,
          potential: null,
          isHot: false,
        }));
        return {
          isSimulating: false,
          simulationSpeed: 1,
          shortCircuit: false,
          shortCircuitMessage: null,
          nodes: resetNodes,
          wires: resetWires,
        };
      });
    },

    resetSimulation: () => {
      set((state) => {
        // Full simulation state reset: clear energized, isClosed, isPressed, timers, motors, wires, shortCircuit, and speed
        const resetNodes = state.nodes.map((n) => ({
          ...n,
          isEnergized: false,
          isClosed: false,
          isPressed: false,
          timerElapsed: 0,
          motorDirection: "off" as const,
          frameIndex: 0,
        }));
        const resetWires = state.wires.map((w) => ({
          ...w,
          potential: null,
          isHot: false,
        }));
        return {
          isSimulating: false,
          simulationSpeed: 1,
          shortCircuit: false,
          shortCircuitMessage: null,
          nodes: resetNodes,
          wires: resetWires,
        };
      });
    },

    cycleSimulationSpeed: () => {
      set((state) => {
        const nextSpeed: 1 | 2 | 4 =
          state.simulationSpeed === 1 ? 2 : state.simulationSpeed === 2 ? 4 : 1;
        return { simulationSpeed: nextSpeed };
      });
    },

    tickTimerSimulation: (deltaSeconds: number) => {
      set((state) => {
        if (!state.isSimulating) return {};

        const advanceElapsed = (
          tType: string,
          energized: boolean,
          currentElapsed: number,
          presetOn: number,
          presetOff: number
        ): number => {
          if (tType === "delayOff") {
            return energized ? presetOff : Math.max(0, currentElapsed - deltaSeconds);
          }
          if (tType === "delayOnOff") {
            if (energized) return Math.min(presetOn, currentElapsed + deltaSeconds);
            if (currentElapsed > 0) {
              const rate = presetOff > 0 ? presetOn / presetOff : 1;
              return Math.max(0, currentElapsed - deltaSeconds * rate);
            }
            return 0;
          }
          if (tType === "flash") {
            return energized ? currentElapsed + deltaSeconds : 0;
          }
          // Default: delayOn
          return energized ? Math.min(presetOn, currentElapsed + deltaSeconds) : 0;
        };

        let hasTimerChange = false;
        const updatedNodes = state.nodes.map((node) => {
          const comp = catalog[node.componentId];
          if (!comp) return node;

          const isTimerNode =
            node.componentId.includes("Delay") ||
            comp.tagType === "timerCoils" ||
            comp.timerType !== undefined;

          if (!isTimerNode) return node;

          const tType = comp.timerType || (node.componentId.includes("DelayOn") ? "delayOn" : "delayOff");
          const presetOn = node.valueTimeOn ?? 3;
          const presetOff = node.valueTimeOff ?? 3;
          const currentElapsed = node.timerElapsed ?? 0;

          let nextElapsed = currentElapsed;

          if (comp.type === "coil") {
            nextElapsed = advanceElapsed(
              tType,
              Boolean(node.isEnergized),
              currentElapsed,
              presetOn,
              presetOff
            );
          } else if (comp.type === "relayContact") {
            // Delay contact paired with a non-timer coil drives its own delay timer
            const drivingCoil = node.tag
              ? state.nodes.find((c) => {
                  if (!c.tag || c.tag !== node.tag) return false;
                  const cComp = catalog[c.componentId];
                  return cComp?.type === "coil";
                })
              : undefined;
            const drivingComp = drivingCoil ? catalog[drivingCoil.componentId] : undefined;
            const drivingIsTimerCoil = Boolean(
              drivingCoil &&
                drivingComp &&
                (drivingCoil.componentId.includes("Delay") ||
                  drivingComp.tagType === "timerCoils" ||
                  drivingComp.timerType !== undefined)
            );

            if (drivingCoil && !drivingIsTimerCoil) {
              nextElapsed = advanceElapsed(
                tType,
                Boolean(drivingCoil.isEnergized),
                currentElapsed,
                presetOn,
                presetOff
              );
            } else {
              nextElapsed = 0;
            }
          }

          if (nextElapsed !== currentElapsed) {
            hasTimerChange = true;
            return { ...node, timerElapsed: nextElapsed };
          }
          return node;
        });

        if (hasTimerChange) {
          const simRes = SimulationEngine.step(updatedNodes, state.wires);
          return {
            nodes: simRes.nodes,
            wires: simRes.wires,
            isSimulating: !simRes.shortCircuit,
            shortCircuit: simRes.shortCircuit,
            shortCircuitMessage: simRes.shortCircuitMessage || null,
          };
        }

        return {};
      });
    },

    splitWireAtJunction: (wireId, clickPoint, startDraft = false) => {
      set((state) => {
        const wireToSplit = state.wires.find((w) => w.id === wireId);
        if (!wireToSplit) return {};

        const history = pushHistory(state);
        const snappedX = Math.round(clickPoint.x / 30) * 30;
        const snappedY = Math.round(clickPoint.y / 30) * 30;

        const junctionId = Date.now() + Math.floor(Math.random() * 1000);
        const junctionNode: CircuitNode = {
          id: junctionId,
          componentId: "junctionDot",
          name: "Connection Point",
          category: "others",
          tag: null,
          comment: null,
          position: { x: snappedX, y: snappedY },
          rotation: 0,
          frameIndex: 0,
          tagVisibility: false,
        };

        // Wire 1: from wireToSplit.fromNode -> junction (port 0)
        const wire1: CircuitWire = {
          id: Date.now() + 1,
          fromNodeId: wireToSplit.fromNodeId,
          fromPortId: wireToSplit.fromPortId,
          toNodeId: junctionId,
          toPortId: 0,
          margins: { start: wireToSplit.margins?.start || 0, center: 0, end: 0 },
        };

        // Wire 2: from junction (port 1) -> wireToSplit.toNode
        const wire2: CircuitWire = {
          id: Date.now() + 2,
          fromNodeId: junctionId,
          fromPortId: 1,
          toNodeId: wireToSplit.toNodeId,
          toPortId: wireToSplit.toPortId,
          margins: { start: 0, center: 0, end: wireToSplit.margins?.end || 0 },
        };

        const newWires = state.wires.filter((w) => w.id !== wireId);
        let nextWireDraft = state.wireDraft;

        if (state.wireDraft) {
          const branchWire: CircuitWire = {
            id: Date.now() + 3,
            fromNodeId: state.wireDraft.fromNodeId,
            fromPortId: state.wireDraft.fromPortId,
            toNodeId: junctionId,
            toPortId: 2,
            margins: { start: 0, center: 0, end: 0 },
          };
          newWires.push(wire1, wire2, branchWire);
          nextWireDraft = null;
        } else if (startDraft) {
          newWires.push(wire1, wire2);
          nextWireDraft = {
            fromNodeId: junctionId,
            fromPortId: 2,
            startPos: { x: snappedX, y: snappedY },
            currentMousePos: { x: snappedX, y: snappedY },
          };
        } else {
          newWires.push(wire1, wire2);
        }

        saveToLocalStorage({ projectTitle: state.projectTitle, nodes: [...state.nodes, junctionNode], wires: newWires });

        if (state.isSimulating) {
          const simRes = SimulationEngine.step([...state.nodes, junctionNode], newWires);
          return {
            nodes: simRes.nodes,
            wires: simRes.wires,
            wireDraft: nextWireDraft,
            isSimulating: !simRes.shortCircuit,
            shortCircuit: simRes.shortCircuit,
            shortCircuitMessage: simRes.shortCircuitMessage || null,
            ...history,
          };
        }

        return {
          nodes: [...state.nodes, junctionNode],
          wires: newWires,
          wireDraft: nextWireDraft,
          ...history,
        };
      });
    },

    connectWireToWire: (targetWireId, tapPoint) => {
      set((state) => {
        if (!state.wireDraft) return {};
        const targetWire = state.wires.find((w) => w.id === targetWireId);
        if (!targetWire) return {};

        const { fromNodeId, fromPortId } = state.wireDraft;

        // Prevent connecting wire to itself or same terminal
        if (
          (targetWire.fromNodeId === fromNodeId && targetWire.fromPortId === fromPortId) ||
          (targetWire.toNodeId === fromNodeId && targetWire.toPortId === fromPortId)
        ) {
          return { wireDraft: null };
        }

        const history = pushHistory(state);

        let branchWire: CircuitWire = {
          id: Date.now() + Math.floor(Math.random() * 1000),
          fromNodeId,
          fromPortId,
          toNodeId: targetWire.fromNodeId,
          toPortId: targetWire.fromPortId,
          toWireId: targetWire.id,
          tapPoint: { x: tapPoint.x, y: tapPoint.y },
          margins: { start: 0, center: 0, end: 0 },
        };

        // Branch wires inherit the net label of the tapped wire or resolved net
        const candidateWires = [...state.wires, branchWire];
        const nets = WireNetResolver.resolveWireNets(candidateWires, state.nodes);
        const assignedNet = nets.get(branchWire.id);
        if (assignedNet) {
          branchWire = { ...branchWire, label: assignedNet.label };
        }

        const newWires = [...state.wires, branchWire];
        saveToLocalStorage({ projectTitle: state.projectTitle, nodes: state.nodes, wires: newWires });

        if (state.isSimulating) {
          const simRes = SimulationEngine.step(state.nodes, newWires);
          return {
            wires: simRes.wires,
            wireDraft: null,
            isSimulating: !simRes.shortCircuit,
            shortCircuit: simRes.shortCircuit,
            shortCircuitMessage: simRes.shortCircuitMessage || null,
            ...history,
          };
        }

        return {
          wires: newWires,
          wireDraft: null,
          ...history,
        };
      });
    },

    updateWireMargins: (wireId, margins, commit = true) => {
      set((state) => {
        const wireIndex = state.wires.findIndex((w) => w.id === wireId);
        if (wireIndex === -1) return {};

        let history = {};
        if (commit) {
          history = pushHistory(state);
        }

        const nextWires = [...state.wires];
        nextWires[wireIndex] = {
          ...nextWires[wireIndex],
          margins: { ...nextWires[wireIndex].margins, ...margins },
        };

        if (commit) {
          saveToLocalStorage({ projectTitle: state.projectTitle, nodes: state.nodes, wires: nextWires });
        }

        return {
          wires: nextWires,
          ...history,
        };
      });
    },

    updateWireWaypoints: (wireId, waypoints, commit = true) => {
      set((state) => {
        const wireIndex = state.wires.findIndex((w) => w.id === wireId);
        if (wireIndex === -1) return {};

        let history = {};
        if (commit) {
          history = pushHistory(state);
        }

        const nextWires = [...state.wires];
        nextWires[wireIndex] = {
          ...nextWires[wireIndex],
          waypoints,
        };

        if (commit) {
          saveToLocalStorage({ projectTitle: state.projectTitle, nodes: state.nodes, wires: nextWires });
        }

        return {
          wires: nextWires,
          ...history,
        };
      });
    },

    updateWireTapPoint: (wireId, tapPoint, commit = true) => {
      set((state) => {
        const wireIndex = state.wires.findIndex((w) => w.id === wireId);
        if (wireIndex === -1) return {};

        let history = {};
        if (commit) {
          history = pushHistory(state);
        }

        const nextWires = [...state.wires];
        nextWires[wireIndex] = {
          ...nextWires[wireIndex],
          tapPoint: {
            x: Math.round(tapPoint.x / 30) * 30,
            y: Math.round(tapPoint.y / 30) * 30,
          },
        };

        if (commit) {
          saveToLocalStorage({ projectTitle: state.projectTitle, nodes: state.nodes, wires: nextWires });
        }

        if (state.isSimulating) {
          const simRes = SimulationEngine.step(state.nodes, nextWires);
          return {
            nodes: simRes.nodes,
            wires: simRes.wires,
            isSimulating: !simRes.shortCircuit,
            shortCircuit: simRes.shortCircuit,
            shortCircuitMessage: simRes.shortCircuitMessage || null,
            ...history,
          };
        }

        return {
          wires: nextWires,
          ...history,
        };
      });
    },

    stepSimulation: () => {
      const state = get();
      if (state.isSimulating) {
        const prevNodes = state.nodes;
        get().tickTimerSimulation(0.5 * state.simulationSpeed);
        if (get().nodes !== prevNodes) {
          return;
        }
      }
      const currentState = get();
      const simRes = SimulationEngine.step(currentState.nodes, currentState.wires);
      set({
        nodes: simRes.nodes,
        wires: simRes.wires,
        shortCircuit: simRes.shortCircuit,
        shortCircuitMessage: simRes.shortCircuitMessage || null,
      });
    },

    undo: () => {
      set((state) => {
        if (state.undoStack.length === 0) return {};
        const previous = state.undoStack[state.undoStack.length - 1];
        const newUndo = state.undoStack.slice(0, -1);
        const currentSnapshot: HistorySnapshot = {
          nodes: state.nodes.map((n) => ({ ...n })),
          wires: state.wires.map((w) => ({ ...w })),
        };
        return {
          nodes: previous.nodes,
          wires: previous.wires,
          undoStack: newUndo,
          redoStack: [currentSnapshot, ...state.redoStack],
          isCloudSynced: false,
        };
      });
    },

    redo: () => {
      set((state) => {
        if (state.redoStack.length === 0) return {};
        const next = state.redoStack[0];
        const newRedo = state.redoStack.slice(1);
        const currentSnapshot: HistorySnapshot = {
          nodes: state.nodes.map((n) => ({ ...n })),
          wires: state.wires.map((w) => ({ ...w })),
        };
        return {
          nodes: next.nodes,
          wires: next.wires,
          undoStack: [...state.undoStack, currentSnapshot],
          redoStack: newRedo,
          isCloudSynced: false,
        };
      });
    },
  };
});

// Subscribe to store mutations to trigger debounced autosave
useCircuitStore.subscribe((state, prevState) => {
  if (state.nodes !== prevState.nodes || state.wires !== prevState.wires || state.projectTitle !== prevState.projectTitle) {
    saveToLocalStorage({
      projectTitle: state.projectTitle,
      nodes: state.nodes,
      wires: state.wires,
    });
  }
});
