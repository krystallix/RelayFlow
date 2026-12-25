"use client";

import React, { useState, useRef, useEffect } from "react";
import {
  Play,
  Square,
  RotateCcw,
  StepForward,
  Download,
  FolderOpen,
  FilePlus,
  Undo2,
  Redo2,
  ZoomIn,
  ZoomOut,
  Sparkles,
  FileCode,
  Sun,
  Moon,
  HelpCircle,
  Grid,
  Grid3x3,
  Check,
  ChevronDown,
  ChevronRight,
  Menu,
  X,
  Plus,
  SlidersHorizontal,
  Languages,
  Share2,
  LogIn,
  LogOut,
  CloudUpload,
  Loader2,
  Cpu,
  Printer,
  PanelLeftClose,
  PanelLeftOpen,
  Pencil,
  Upload,
} from "lucide-react";
import { useCircuitStore } from "@/store/useCircuitStore";
import { useAuthStore } from "@/store/useAuthStore";
import { ProjectsService, CloudProjectRecord } from "@/lib/projectsService";
import { AuthModal } from "@/components/modals/AuthModal";
import { ProjectsModal } from "@/components/modals/ProjectsModal";
import { ShareModal } from "@/components/modals/ShareModal";
import { Dropdown, DropdownItem, DropdownSeparator } from "@/components/ui";
import { ExportCadModal } from "@/components/modals/ExportCadModal";
import { BomExporter } from "@/engine/export/BomExporter";
import { getTranslation } from "@/i18n/translations";
import { FileAdapter } from "@/engine/serializer/FileAdapter";
import { useIsMac, useModifierKey } from "@/utils/platform";

interface TopNavbarProps {
  onZoomIn: () => void;
  onZoomOut: () => void;
  onResetZoom: () => void;
  zoomScale: number;
  isPaletteOpen?: boolean;
  onTogglePalette?: () => void;
  onOpenChangelog?: () => void;
}

const CloudCheckIcon: React.FC<{ className?: string }> = ({ className = "w-4 h-4" }) => (
  <svg
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="2"
    strokeLinecap="round"
    strokeLinejoin="round"
    className={className}
  >
    <path
      d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 0 1 4.5 4.5c0 .35-.04.7-.12 1.03"
      stroke="currentColor"
    />
    <polyline
      points="14 16.5 17 19.5 22 13.5"
      className="stroke-[2.5]"
      stroke="currentColor"
    />
  </svg>
);

export const TopNavbar: React.FC<TopNavbarProps> = ({
  onZoomIn,
  onZoomOut,
  onResetZoom,
  zoomScale,
  isPaletteOpen,
  onTogglePalette,
  onOpenChangelog,
}) => {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [fileMenuOpen, setFileMenuOpen] = useState(false);
  const [helpMenuOpen, setHelpMenuOpen] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Cloud & Auth Modals state
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [authCustomMessage, setAuthCustomMessage] = useState<string | undefined>(undefined);
  const [pendingAction, setPendingAction] = useState<"share" | "fork" | "save" | "projects" | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  const [showProjectsModal, setShowProjectsModal] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareTargetProject, setShareTargetProject] = useState<{ id: string; title: string } | null>(null);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const userMenuRef = useRef<HTMLDivElement>(null);
  const [exportMenuOpen, setExportMenuOpen] = useState(false);
  const exportMenuRef = useRef<HTMLDivElement>(null);
  const [showExportCadModal, setShowExportCadModal] = useState(false);

  const { user, signOut } = useAuthStore();

  const {
    projectTitle,
    fileFormat,
    isSimulating,
    wireRoutingMode,
    theme,
    locale,
    canvasPreferences,
    undoStack,
    redoStack,
    setProjectTitle,
    toggleTheme,
    toggleLocale,
    toggleGrid,
    toggleSubGrid,
    toggleMajorGrid,
    startSimulation,
    stopSimulation,
    stepSimulation,
    undo,
    redo,
    loadProject,
    resetCanvas,
    autoLayout,
    nodes,
    wires,
    currentProjectId,
    currentProjectOwnerId,
    isCloudSynced,
    isReadOnlyViewer,
    isHardwareSheetOpen,
    toggleHardwareSheet,
    setIsHardwareSheetOpen,
    isPreferencesOpen,
    togglePreferences,
    setIsPreferencesOpen,
    setCloudProjectId,
    setIsCloudSynced,
    setIsReadOnlyViewer,
  } = useCircuitStore();

  const { showGrid, showSubGrid, showMajorGrid } = canvasPreferences;

  const isDark = theme === "dark";
  const isMac = useIsMac();
  const modKey = useModifierKey();
  const t = getTranslation(locale);

  // Close right-side menus on click outside (capture phase so canvas stopPropagation can't block it)
  useEffect(() => {
    const handleClickOutside = (e: PointerEvent | MouseEvent) => {
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
      if (exportMenuRef.current && !exportMenuRef.current.contains(e.target as Node)) {
        setExportMenuOpen(false);
      }
    };
    window.addEventListener("pointerdown", handleClickOutside, true);
    return () => window.removeEventListener("pointerdown", handleClickOutside, true);
  }, []);

  const saveErrorCooldownRef = useRef(false);

  // Reset save error cooldown whenever the circuit actually changes
  useEffect(() => {
    saveErrorCooldownRef.current = false;
  }, [nodes, wires, projectTitle]);

  const handleSaveProject = async (silent = false) => {
    if (isReadOnlyViewer) return;

    if (!user) {
      if (!silent) {
        setAuthCustomMessage(t.auth.loginSubtitle || "Log in to save your projects and share them with others");
        setPendingAction("save");
        setShowAuthModal(true);
      }
      return;
    }

    const storeState = useCircuitStore.getState();
    const effectiveProjectId = storeState.currentProjectId;
    const effectiveTitle = storeState.projectTitle;
    const effectiveNodes = storeState.nodes;
    const effectiveWires = storeState.wires;
    const effectiveSheets = storeState.sheets.map((s) =>
      s.id === storeState.activeSheetId ? { ...s, nodes: effectiveNodes, wires: effectiveWires } : s
    );
    const effectiveActiveSheetId = storeState.activeSheetId;

    try {
      setIsSaving(true);
      const record = await ProjectsService.saveProject(
        user.id,
        effectiveTitle,
        effectiveNodes,
        effectiveWires,
        effectiveProjectId,
        effectiveSheets,
        effectiveActiveSheetId,
        { renumberConfig: storeState.renumberConfig }
      );
      setCloudProjectId(record.id);
      setIsCloudSynced(true);
      setIsSaving(false);
      setJustSaved(true);
      saveErrorCooldownRef.current = false;
      setTimeout(() => setJustSaved(false), 2500);
    } catch (e: any) {
      setIsSaving(false);
      saveErrorCooldownRef.current = true;
      console.error("Save error:", e);
      if (!silent) {
        alert("Failed to save project: " + (e?.message || "Unknown error"));
      }
    }
  };

  // Autosave to cloud every 3 seconds after changes (debounced with error cooldown)
  useEffect(() => {
    if (!user || isReadOnlyViewer || isCloudSynced || isSaving || saveErrorCooldownRef.current) return;

    const timer = setTimeout(() => {
      handleSaveProject(true);
    }, 3000);

    return () => clearTimeout(timer);
  }, [user, isReadOnlyViewer, isCloudSynced, isSaving, nodes, wires, projectTitle]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "s") {
        e.preventDefault();
        handleSaveProject();
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [user, projectTitle, nodes, wires, currentProjectId, isReadOnlyViewer]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (showHelpModal) {
          setShowHelpModal(false);
          return;
        }
        if (mobileMenuOpen) {
          setMobileMenuOpen(false);
          return;
        }
        if (fileMenuOpen) {
          setFileMenuOpen(false);
        }
        if (helpMenuOpen) {
          setHelpMenuOpen(false);
        }
        if (userMenuOpen) {
          setUserMenuOpen(false);
        }
        if (exportMenuOpen) {
          setExportMenuOpen(false);
        }
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [showHelpModal, mobileMenuOpen, fileMenuOpen, helpMenuOpen, userMenuOpen, exportMenuOpen]);

  const handleOpenShare = async () => {
    if (!user) {
      setAuthCustomMessage(t.auth.loginToFork || "Please sign in to save and generate a share link.");
      setPendingAction("share");
      setShowAuthModal(true);
      return;
    }

    const storeState = useCircuitStore.getState();
    const effectiveProjectId = storeState.currentProjectId;
    const effectiveTitle = storeState.projectTitle;
    const effectiveNodes = storeState.nodes;
    const effectiveWires = storeState.wires;
    const effectiveSheets = storeState.sheets.map((s) =>
      s.id === storeState.activeSheetId ? { ...s, nodes: effectiveNodes, wires: effectiveWires } : s
    );
    const effectiveActiveSheetId = storeState.activeSheetId;

    if (!effectiveProjectId) {
      try {
        const record = await ProjectsService.saveProject(
          user.id,
          effectiveTitle,
          effectiveNodes,
          effectiveWires,
          null,
          effectiveSheets,
          effectiveActiveSheetId,
          { renumberConfig: storeState.renumberConfig }
        );
        setCloudProjectId(record.id);
        setIsCloudSynced(true);
        setShareTargetProject({ id: record.id, title: record.title });
        setShowShareModal(true);
      } catch (e) {
        console.error("Save error:", e);
      }
    } else {
      setShareTargetProject({ id: effectiveProjectId, title: effectiveTitle });
      setShowShareModal(true);
    }
  };

  const isProjectOwner = Boolean(
    user && currentProjectOwnerId && user.id === currentProjectOwnerId
  );

  const handleOpenInEditor = () => {
    if (!isProjectOwner) return;
    setIsReadOnlyViewer(false);
    if (typeof window !== "undefined") {
      if (window.innerWidth >= 768 && !isPaletteOpen && onTogglePalette) {
        onTogglePalette();
      }
      if (window.location.pathname.startsWith("/c/")) {
        window.history.pushState({}, "", "/");
      }
    }
  };

  const handleAuthSuccess = async () => {
    const currentUser = useAuthStore.getState().user;
    const storeState = useCircuitStore.getState();
    const effectiveProjectId = storeState.currentProjectId;
    const effectiveTitle = storeState.projectTitle;
    const effectiveNodes = storeState.nodes;
    const effectiveWires = storeState.wires;
    const effectiveSheets = storeState.sheets.map((s) =>
      s.id === storeState.activeSheetId ? { ...s, nodes: effectiveNodes, wires: effectiveWires } : s
    );
    const effectiveActiveSheetId = storeState.activeSheetId;

    if (pendingAction === "save" && currentUser) {
      try {
        setIsSaving(true);
        const record = await ProjectsService.saveProject(
          currentUser.id,
          effectiveTitle,
          effectiveNodes,
          effectiveWires,
          effectiveProjectId,
          effectiveSheets,
          effectiveActiveSheetId,
          { renumberConfig: storeState.renumberConfig }
        );
        setCloudProjectId(record.id);
        setIsCloudSynced(true);
        setIsSaving(false);
        setJustSaved(true);
        setTimeout(() => setJustSaved(false), 2500);
      } catch (e: any) {
        setIsSaving(false);
        console.error("Auth success save error:", e);
      }
    } else if (pendingAction === "share" && currentUser) {
      try {
        const record = await ProjectsService.saveProject(
          currentUser.id,
          effectiveTitle,
          effectiveNodes,
          effectiveWires,
          effectiveProjectId,
          effectiveSheets,
          effectiveActiveSheetId,
          { renumberConfig: storeState.renumberConfig }
        );
        setCloudProjectId(record.id);
        setIsCloudSynced(true);
        setShareTargetProject({ id: record.id, title: record.title });
        setShowShareModal(true);
      } catch (e) {
        console.error("Auth success save error:", e);
      }
    } else if (pendingAction === "projects" && currentUser) {
      setShowProjectsModal(true);
    } else if (pendingAction === "fork") {
      setCloudProjectId(null);
      setIsCloudSynced(false);
      setIsReadOnlyViewer(false);
      setProjectTitle(`${effectiveTitle} (Fork)`);
      if (typeof window !== "undefined" && window.location.pathname.startsWith("/c/")) {
        window.history.pushState({}, "", "/");
      }
    }
    setPendingAction(null);
  };

  const handleOpenProjectsModal = () => {
    setFileMenuOpen(false);
    setMobileMenuOpen(false);
    setIsHardwareSheetOpen(false);
    setIsPreferencesOpen(false);
    if (!user) {
      setAuthCustomMessage(t.auth.loginSubtitle || "Log in to view and open your saved projects");
      setPendingAction("projects");
      setShowAuthModal(true);
      return;
    }
    setShowProjectsModal(true);
  };

  const handleOpenCloudProject = (proj: CloudProjectRecord) => {
    if (proj.data?.nodes && proj.data?.wires) {
      loadProject({
        format: "relayflow",
        version: "1.0.0",
        metadata: {
          id: proj.id,
          title: proj.title,
          createdAt: proj.created_at,
          updatedAt: proj.updated_at,
        } as any,
        settings: {
          gridSize: 30,
          wireRouting: "orthogonal",
          theme,
          renumberConfig: proj.data.settings?.renumberConfig,
        },
        nodes: proj.data.nodes,
        wires: proj.data.wires,
        sheets: proj.data.sheets,
        activeSheetId: proj.data.activeSheetId,
      });
      setCloudProjectId(proj.id);
      setIsCloudSynced(true);
      setIsReadOnlyViewer(false);
    }
  };

  const handleShareFromProjects = (proj: CloudProjectRecord) => {
    setShareTargetProject({ id: proj.id, title: proj.title });
    setShowShareModal(true);
  };

  const handleNewBlankProject = () => {
    resetCanvas();
    setCloudProjectId(null);
    setIsCloudSynced(false);
    setIsReadOnlyViewer(false);
  };

  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = (event) => {
      try {
        const content = event.target?.result as string;
        const project = FileAdapter.parse(content, file.name);
        loadProject(project, "rflow");
      } catch (err: any) {
        alert("Failed to load file: " + err.message);
      }
    };
    reader.readAsText(file);
    e.target.value = "";
    setFileMenuOpen(false);
  };

  const handleExportRflow = () => {
    if (isReadOnlyViewer) return;
    const storeState = useCircuitStore.getState();
    const syncedSheets = storeState.sheets.map((s) =>
      s.id === storeState.activeSheetId ? { ...s, nodes, wires } : s
    );
    const project = {
      format: "relayflow" as const,
      version: "1.0.0" as const,
      metadata: {
        title: projectTitle,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        author: "RelayFlow Web",
      },
      settings: {
        gridSize: 30,
        wireRouting: wireRoutingMode,
        theme,
        renumberConfig: storeState.renumberConfig,
      },
      nodes,
      wires,
      sheets: syncedSheets,
      activeSheetId: storeState.activeSheetId,
    };
    const jsonStr = FileAdapter.toRflow(project);
    downloadFile(jsonStr, `${projectTitle.toLowerCase().replace(/\s+/g, "_")}.rflow`, "application/json");
    setFileMenuOpen(false);
  };

  const handleNewCircuit = () => {
    if (confirm("Create a new blank circuit? Any unsaved changes will be lost.")) {
      resetCanvas();
      setProjectTitle("Untitled Circuit");
    }
    setFileMenuOpen(false);
  };

  const loadDolExample = async () => {
    try {
      const resp = await fetch("/examples/dol-starter.rflow");
      const text = await resp.text();
      const project = FileAdapter.parse(text, "DOL Starter Example.rflow");
      loadProject(project, "rflow");
    } catch (e: any) {
      alert("Failed to load example: " + e.message);
    }
    setFileMenuOpen(false);
  };

  const downloadFile = (content: string, filename: string, type: string) => {
    const blob = new Blob([content], { type });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportBom = () => {
    const summary = BomExporter.generateBomSummary(nodes, wires);
    const csvContent = BomExporter.toCsv(summary, projectTitle);
    downloadFile(
      csvContent,
      `${(projectTitle || "circuit").toLowerCase().replace(/\s+/g, "_")}_BOM.csv`,
      "text/csv;charset=utf-8;"
    );
  };

  return (
    <>
      <header
        className={`h-14 border-b px-4 flex items-center z-50 select-none backdrop-blur-md transition-colors duration-150 ${
          isDark
            ? "border-white/[0.08] bg-[#0a0a0a]/95 text-white"
            : "border-slate-200/90 bg-white/95 text-slate-900"
        }`}
      >
      <input
        type="file"
        ref={fileInputRef}
        onChange={handleFileUpload}
        accept=".rflow,.smrl,.json"
        className="hidden"
      />

      {/* DESKTOP NAVBAR (Left: Logo + File + Help + Editable Title | Right: Tools & Account) */}
      <div className="hidden md:flex items-center justify-between w-full gap-4">
        {/* LEFT ZONE: Logo + File Menu + Help Menu + Editable Project Title */}
        <div className="flex items-center gap-2 min-w-0">
          {/* Branding Logo */}
          <div className="flex items-center gap-2 shrink-0">
            <div
              className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 overflow-hidden transition-colors ${
                isDark
                  ? "bg-zinc-900 border-white/15 shadow-xs"
                  : "bg-slate-50 border-slate-200/90 shadow-2xs"
              }`}
            >
              <img src="/favicon.ico" alt="RelayFlow" className="w-4 h-4 object-contain" />
            </div>
            <span
              className={`font-display font-semibold tracking-tight text-[15px] leading-none hidden lg:inline ${
                isDark ? "text-white" : "text-slate-900"
              }`}
            >
              RelayFlow
            </span>
          </div>

          <div className={`h-4 w-px mx-1 shrink-0 ${isDark ? "bg-white/12" : "bg-slate-200"}`} />

          {/* Menus: File & Help */}
          <nav className="flex items-center gap-0.5 shrink-0">
            {/* File Menu */}
            <Dropdown
              isOpen={fileMenuOpen}
              onClose={() => setFileMenuOpen(false)}
              align="left"
              widthClassName="w-64"
              trigger={
                <button
                  type="button"
                  onClick={() => {
                    const next = !fileMenuOpen;
                    setFileMenuOpen(next);
                    if (next) {
                      setHelpMenuOpen(false);
                      setExportMenuOpen(false);
                      setUserMenuOpen(false);
                    }
                  }}
                  className={`h-8 px-2.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer border ${
                    fileMenuOpen
                      ? isDark
                        ? "bg-white/12 border-white/15 text-white"
                        : "bg-slate-100 border-slate-200 text-slate-900"
                      : isDark
                      ? "border-transparent text-zinc-300 hover:text-white hover:bg-white/[0.07]"
                      : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/90"
                  }`}
                >
                  <span>{t.navbar.file}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 opacity-60 transition-transform duration-150 ${
                      fileMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
              }
            >
              {/* Project Actions */}
              {!isReadOnlyViewer && (
                <>
                  <div className="px-2.5 pt-1.5 pb-1 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                    {locale === "id" ? "Proyek" : "Project"}
                  </div>

                  <DropdownItem
                    icon={<FilePlus className="w-4 h-4" />}
                    shortcut={`${modKey}+N`}
                    onClick={handleNewCircuit}
                  >
                    {t.navbar.newProject}
                  </DropdownItem>

                  <DropdownItem
                    icon={<FolderOpen className="w-4 h-4" />}
                    onClick={handleOpenProjectsModal}
                  >
                    {t.navbar.openProject}
                  </DropdownItem>

                  <DropdownItem
                    icon={<Upload className="w-4 h-4" />}
                    shortcut=".rflow / .smrl"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    {locale === "id" ? "Impor Berkas..." : "Import File..."}
                  </DropdownItem>

                  <DropdownItem
                    icon={<CloudUpload className="w-4 h-4" />}
                    shortcut={`${modKey}+S`}
                    disabled={isReadOnlyViewer}
                    onClick={() => {
                      setFileMenuOpen(false);
                      handleSaveProject();
                    }}
                  >
                    {t.navbar.saveProject}
                  </DropdownItem>

                  <DropdownItem
                    icon={<Sparkles className="w-4 h-4" />}
                    onClick={loadDolExample}
                  >
                    {t.navbar.loadDolExample}
                  </DropdownItem>

                  <DropdownSeparator />
                </>
              )}

              {/* Export Section */}
              <div className="px-2.5 pt-1 pb-1 font-mono text-[10px] font-medium uppercase tracking-[0.12em] text-zinc-500">
                {locale === "id" ? "Ekspor" : "Export"}
              </div>

              {!isReadOnlyViewer && (
                <DropdownItem
                  icon={<Download className="w-4 h-4" />}
                  shortcut="Native"
                  onClick={handleExportRflow}
                >
                  {t.navbar.saveRflow}
                </DropdownItem>
              )}

              <DropdownItem
                icon={<FileCode className="w-4 h-4" />}
                shortcut="CSV"
                onClick={() => {
                  setFileMenuOpen(false);
                  handleExportBom();
                }}
              >
                {t.navbar.exportBom}
              </DropdownItem>

              <DropdownItem
                icon={<Printer className="w-4 h-4" />}
                shortcut="PDF/SVG"
                onClick={() => {
                  setFileMenuOpen(false);
                  setShowExportCadModal(true);
                }}
              >
                {t.navbar.exportCad}
              </DropdownItem>

              {!isReadOnlyViewer && onTogglePalette && (
                <>
                  <DropdownSeparator />
                  <DropdownItem
                    icon={
                      isPaletteOpen ? (
                        <PanelLeftClose className="w-4 h-4" />
                      ) : (
                        <PanelLeftOpen className="w-4 h-4" />
                      )
                    }
                    shortcut={`${modKey}+B`}
                    onClick={() => {
                      onTogglePalette();
                      setFileMenuOpen(false);
                    }}
                  >
                    {locale === "id" ? "Library Komponen" : "Component Library"}
                  </DropdownItem>
                </>
              )}
            </Dropdown>

            {/* Help Menu */}
            <Dropdown
              isOpen={helpMenuOpen}
              onClose={() => setHelpMenuOpen(false)}
              align="left"
              widthClassName="w-56"
              trigger={
                <button
                  type="button"
                  onClick={() => {
                    const next = !helpMenuOpen;
                    setHelpMenuOpen(next);
                    if (next) {
                      setFileMenuOpen(false);
                      setExportMenuOpen(false);
                      setUserMenuOpen(false);
                    }
                  }}
                  className={`h-8 px-2.5 rounded-lg text-xs font-medium transition-all flex items-center gap-1.5 cursor-pointer border ${
                    helpMenuOpen
                      ? isDark
                        ? "bg-white/12 border-white/15 text-white"
                        : "bg-slate-100 border-slate-200 text-slate-900"
                      : isDark
                      ? "border-transparent text-zinc-300 hover:text-white hover:bg-white/[0.07]"
                      : "border-transparent text-slate-600 hover:text-slate-900 hover:bg-slate-100/90"
                  }`}
                >
                  <span>{t.navbar.help}</span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 opacity-60 transition-transform duration-150 ${
                      helpMenuOpen ? "rotate-180" : ""
                    }`}
                  />
                </button>
              }
            >
              <DropdownItem
                icon={<HelpCircle className="w-4 h-4" />}
                onClick={() => {
                  setShowHelpModal(true);
                  setHelpMenuOpen(false);
                }}
              >
                {t.navbar.keyboardShortcuts}
              </DropdownItem>

              {onOpenChangelog && (
                <DropdownItem
                  icon={<Sparkles className="w-4 h-4" />}
                  onClick={() => {
                    onOpenChangelog();
                    setHelpMenuOpen(false);
                  }}
                >
                  {locale === "id" ? "Pembaruan (Changelog)" : "What's New"}
                </DropdownItem>
              )}

              <DropdownSeparator />

              <div className="px-2.5 py-1.5 flex items-center justify-between text-[10px] font-mono text-zinc-500">
                <span>RelayFlow v1.3.0</span>
                <span>.rflow</span>
              </div>
            </Dropdown>
          </nav>

          <div className={`h-4 w-px mx-1 shrink-0 ${isDark ? "bg-white/12" : "bg-slate-200"}`} />

          {/* Editable Project Title (Left) */}
          <div
            className={`group flex items-center gap-2 h-8 rounded-xl border px-2.5 transition-all duration-150 min-w-0 ${
              isDark
                ? "bg-white/[0.03] border-white/[0.08] hover:border-white/20 hover:bg-white/[0.05] focus-within:border-white/30 focus-within:bg-[#121212] focus-within:ring-2 focus-within:ring-white/5 text-zinc-100"
                : "bg-slate-50/80 border-slate-200/80 hover:border-slate-300 hover:bg-white focus-within:border-slate-400 focus-within:bg-white focus-within:ring-2 focus-within:ring-slate-900/5 text-slate-900"
            }`}
          >
            <FileCode className="w-3.5 h-3.5 text-zinc-400 shrink-0" />
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              disabled={isReadOnlyViewer}
              placeholder="Untitled Circuit"
              aria-label="Project title"
              className="bg-transparent border-none focus:outline-none w-32 sm:w-40 lg:w-48 text-xs font-semibold text-left truncate disabled:opacity-75 disabled:cursor-not-allowed"
              title={isReadOnlyViewer ? "Circuit Title (Read-Only)" : "Click to rename project"}
            />
            {!isReadOnlyViewer && (
              <Pencil className="w-3 h-3 text-zinc-400 shrink-0 opacity-0 group-hover:opacity-70 group-focus-within:opacity-0 transition-opacity pointer-events-none" />
            )}
            <span
              className={`font-mono text-[10px] px-1.5 py-0.5 rounded-md uppercase font-semibold tracking-wide shrink-0 ${
                isDark
                  ? "bg-white/10 text-zinc-300"
                  : "bg-slate-200/70 text-slate-700"
              }`}
            >
              .{fileFormat}
            </span>
          </div>
        </div>

        {/* RIGHT ZONE: Language, Theme, Hardware, Preferences, Cloud Sync, Share & Export, Auth */}
        <div className="flex items-center gap-1.5 shrink-0">
        {/* 1. Language Switcher (Icon-Only, Borderless, Shadowless) */}
        <button
          onClick={toggleLocale}
          className={`p-2 rounded-xl transition-colors cursor-pointer ${
            isDark
              ? "text-zinc-400 hover:text-white hover:bg-white/10 border border-transparent"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent"
          }`}
          title={locale === "id" ? "Switch to English" : "Ganti ke Bahasa Indonesia"}
        >
          <Languages className="w-4 h-4" />
        </button>

        {/* 3. Theme Toggle (Icon-Only, Borderless, Shadowless) */}
        <button
          onClick={toggleTheme}
          className={`p-2 rounded-xl transition-colors cursor-pointer ${
            isDark
              ? "text-zinc-400 hover:text-white hover:bg-white/10 border border-transparent"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent"
          }`}
          title={`Switch to ${isDark ? "Light" : "Dark"} Mode`}
        >
          {isDark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>

        {/* Hardware Inspector & BOM Side Sheet Toggle Button */}
        <button
          onClick={() => {
            setExportMenuOpen(false);
            setUserMenuOpen(false);
            toggleHardwareSheet();
          }}
          className={`p-2 rounded-xl transition-colors cursor-pointer ${
            isHardwareSheetOpen
              ? isDark
                ? "bg-white text-black"
                : "bg-slate-900 text-white"
              : isDark
              ? "text-zinc-400 hover:text-white hover:bg-white/10 border border-transparent"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent"
          }`}
          title={locale === "id" ? "Inspeksi Perangkat & BOM" : "Hardware Inspector & BOM"}
        >
          <Cpu className="w-4 h-4" />
        </button>

        {/* View Preferences Side Sheet Toggle Button */}
        <button
          onClick={() => {
            setExportMenuOpen(false);
            setUserMenuOpen(false);
            togglePreferences();
          }}
          className={`p-2 rounded-xl transition-colors cursor-pointer ${
            isPreferencesOpen
              ? isDark
                ? "bg-white text-black"
                : "bg-slate-900 text-white"
              : isDark
              ? "text-zinc-400 hover:text-white hover:bg-white/10 border border-transparent"
              : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent"
          }`}
          title={locale === "id" ? "Preferensi Tampilan (Tebal Kawat, Label, Grid)" : "View Preferences (Wire Width, Labels, Grid)"}
        >
          <SlidersHorizontal className="w-4 h-4" />
        </button>

        {/* 4. Cloud Autosave & Sync Indicator Button (Icon-Only, Borderless, Shadowless) */}
        {!isReadOnlyViewer && (
          <button
            onClick={() => handleSaveProject(false)}
            disabled={isSaving}
            className={`p-2 rounded-xl transition-all cursor-pointer flex items-center justify-center ${
              isDark
                ? "text-zinc-400 hover:text-white hover:bg-white/10 border border-transparent"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent"
            }`}
            title={
              !user
                ? t.auth.loginSubtitle || "Sign in to sync with Cloud"
                : isSaving
                ? "Saving to Cloud..."
                : isCloudSynced
                ? "Cloud Synced (All changes saved)"
                : `Unsaved changes • Click to save now (${modKey}+S)`
            }
          >
            {isSaving ? (
              <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
            ) : isCloudSynced ? (
              <CloudCheckIcon className="w-4 h-4" />
            ) : (
              <CloudUpload className="w-4 h-4" />
            )}
          </button>
        )}

        {/* 5. Unified Share & Export Popover (Icon-Only Solid Button, Borderless, Shadowless) */}
        <div className="relative" ref={exportMenuRef}>
          <button
            onClick={() => {
              const next = !exportMenuOpen;
              setExportMenuOpen(next);
              if (next) {
                setUserMenuOpen(false);
                setIsHardwareSheetOpen(false);
                setIsPreferencesOpen(false);
              }
            }}
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              exportMenuOpen
                ? isDark
                  ? "bg-[#171717] text-white"
                  : "bg-slate-100 text-slate-900"
                : isDark
                ? "text-zinc-400 hover:text-white hover:bg-white/10 border border-transparent"
                : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent"
            }`}
            title="Share & Export"
          >
            <Share2 className="w-4 h-4" />
          </button>

          {exportMenuOpen && (
            <div
              className={`absolute right-0 top-full mt-2 w-56 rounded-xl border p-1.5 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-100 select-none ${
                isDark
                  ? "bg-[#0f0f0f] border-white/15 text-zinc-200 shadow-black/80"
                  : "bg-white border-slate-300 text-slate-800 shadow-slate-900/15"
              }`}
            >
              {/* Save Project Option */}
              {!isReadOnlyViewer && (
                <button
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleSaveProject();
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between text-xs font-medium transition-colors ${
                    isDark ? "hover:bg-white/10 text-zinc-200" : "hover:bg-slate-100 text-slate-800"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <CloudUpload className="w-4 h-4 text-zinc-400" />
                    <span>{t.navbar.saveProject}</span>
                  </div>
                  <span
                    className={`text-[10px] font-mono px-1.5 py-0.2 rounded border ${
                      isDark
                        ? "bg-white/10 text-zinc-300 border-white/10"
                        : "bg-slate-100 text-slate-600 border-slate-200"
                    }`}
                  >
                    {modKey}+S
                  </span>
                </button>
              )}

              {/* Share Circuit Link Option */}
              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  handleOpenShare();
                }}
                className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between text-xs font-medium transition-colors ${
                  isDark ? "hover:bg-white/10 text-zinc-200" : "hover:bg-slate-100 text-slate-800"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Share2 className="w-4 h-4 text-zinc-400" />
                  <span>{t.share.title}</span>
                </div>
                <span
                  className={`text-[10px] font-mono px-1.5 py-0.2 rounded border ${
                    isDark
                      ? "bg-white/10 text-zinc-300 border-white/10"
                      : "bg-slate-100 text-slate-600 border-slate-200"
                  }`}
                >
                  Link
                </span>
              </button>

              <div className={`my-1 h-[1px] ${isDark ? "bg-white/10" : "bg-slate-200"}`} />

              {!isReadOnlyViewer && (
                /* Export .rflow */
                <button
                  onClick={() => {
                    setExportMenuOpen(false);
                    handleExportRflow();
                  }}
                  className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between text-xs transition-colors ${
                    isDark ? "hover:bg-white/10 text-zinc-200" : "hover:bg-slate-100 text-slate-800"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Download className="w-4 h-4 text-zinc-400" />
                    <span>{t.navbar.saveRflow}</span>
                  </div>
                  <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/10 text-zinc-300 border border-white/10">
                    .rflow
                  </span>
                </button>
              )}

              {/* Export BOM */}
              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  handleExportBom();
                }}
                className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between text-xs transition-colors ${
                  isDark ? "hover:bg-white/10 text-zinc-200" : "hover:bg-slate-100 text-slate-800"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <FileCode className="w-4 h-4 text-zinc-400" />
                  <span>{t.navbar.exportBom}</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/10 text-zinc-300 border border-white/10">
                  BOM
                </span>
              </button>

              {/* Export CAD Blueprint */}
              <button
                onClick={() => {
                  setExportMenuOpen(false);
                  setShowExportCadModal(true);
                }}
                className={`w-full text-left px-3 py-2 rounded-lg flex items-center justify-between text-xs transition-colors ${
                  isDark ? "hover:bg-white/10 text-zinc-200" : "hover:bg-slate-100 text-slate-800"
                }`}
              >
                <div className="flex items-center gap-2.5">
                  <Printer className="w-4 h-4 text-zinc-400" />
                  <span>{t.navbar.exportCad}</span>
                </div>
                <span className="text-[10px] font-mono px-1.5 py-0.2 rounded bg-white/10 text-zinc-300 border border-white/10">
                  CAD
                </span>
              </button>
            </div>
          )}
        </div>

        {/* 6. Open in Editor (Owner Only, when opening own shared link) */}
        {isReadOnlyViewer && isProjectOwner && (
          <button
            onClick={handleOpenInEditor}
            className="px-2.5 py-1.5 rounded-xl transition-all bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
            title={locale === "id" ? "Buka di Editor" : "Open in Editor"}
          >
            <Pencil className="w-3.5 h-3.5" />
            <span>{locale === "id" ? "Buka di Editor" : "Open in Editor"}</span>
          </button>
        )}

        {/* Viewer Mode Pill (if in Viewer Mode) */}
        {isReadOnlyViewer && (
          <div className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl text-[11px] font-mono font-medium bg-[#0d0d0d] text-sky-300">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
            <span>{locale === "id" ? "View Only" : "View Only"}</span>
          </div>
        )}

        {/* 8. Login / User Profile (Borderless, Shadowless, Paling Kanan) */}
        {!user ? (
          <button
            onClick={() => {
              setIsHardwareSheetOpen(false);
              setIsPreferencesOpen(false);
              setAuthCustomMessage(undefined);
              setPendingAction(null);
              setShowAuthModal(true);
            }}
            className={`px-3 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer flex items-center gap-1.5 ${
              isDark
                ? "bg-white text-black hover:bg-zinc-200"
                : "bg-slate-900 text-white hover:bg-slate-800"
            }`}
            title={t.cloudNavbar.login}
          >
            <LogIn className="w-3.5 h-3.5" />
            <span>{t.auth.signIn}</span>
          </button>
        ) : (
          <div className="relative" ref={userMenuRef}>
            <button
              onClick={() => {
                const next = !userMenuOpen;
                setUserMenuOpen(next);
                if (next) {
                  setExportMenuOpen(false);
                  setIsHardwareSheetOpen(false);
                  setIsPreferencesOpen(false);
                }
              }}
              className={`p-1 rounded-xl text-xs transition-colors cursor-pointer flex items-center gap-1.5 ${
                isDark
                  ? "bg-[#0f0f0f] hover:bg-[#171717] text-zinc-200"
                  : "text-slate-600 hover:text-slate-900 hover:bg-slate-100 border border-transparent"
              }`}
              title={user.email || "Account"}
            >
              <div className="w-6 h-6 rounded-lg bg-zinc-800 flex items-center justify-center text-[10px] font-bold text-white uppercase">
                {user.email ? user.email[0] : "U"}
              </div>
              <ChevronDown className="w-3 h-3 text-zinc-400 pr-0.5" />
            </button>

            {userMenuOpen && (
              <div
                className={`absolute right-0 top-full mt-2 w-52 rounded-xl border p-1.5 shadow-2xl z-50 animate-in fade-in zoom-in-95 duration-100 select-none ${
                  isDark
                    ? "bg-[#0f0f0f] border-white/15 text-zinc-200 shadow-black/80"
                    : "bg-white border-slate-300 text-slate-800 shadow-slate-900/15"
                }`}
              >
                <div className="px-3 py-2 border-b border-white/10 text-[11px]">
                  <div className="font-semibold text-zinc-200 truncate">{user.user_metadata?.full_name || "Account"}</div>
                  <div className="text-[10px] text-zinc-500 truncate">{user.email}</div>
                </div>

                <button
                  onClick={() => {
                    setShowProjectsModal(true);
                    setUserMenuOpen(false);
                  }}
                  className={`w-full text-left px-3 py-1.5 rounded-lg flex items-center gap-2 text-xs transition-colors ${
                    isDark ? "hover:bg-white/10 text-zinc-200" : "hover:bg-slate-100 text-slate-800"
                  }`}
                >
                  <FolderOpen className="w-3.5 h-3.5 text-zinc-400" />
                  <span>{t.cloudNavbar.myProjects}</span>
                </button>

                <button
                  onClick={() => {
                    signOut();
                    setUserMenuOpen(false);
                  }}
                  className="w-full text-left px-3 py-1.5 rounded-lg flex items-center gap-2 text-xs text-red-400 hover:bg-red-500/10 transition-colors"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  <span>{t.cloudNavbar.logout}</span>
                </button>
              </div>
            )}
          </div>
        )}
        </div>
      </div>

      {/* MOBILE COMPACT HEADER (Visible only on screens < md) */}
      <div className="flex md:hidden items-center justify-between w-full">
        {/* Left: Brand + Project Title */}
        <div className="flex items-center gap-2 min-w-0">
          <div className={`w-8 h-8 rounded-lg border flex items-center justify-center shrink-0 overflow-hidden ${
            isDark ? "bg-zinc-800 border-zinc-700" : "bg-slate-100 border-slate-200"
          }`}>
            <img src="/favicon.ico" alt="RelayFlow" className="w-5 h-5 object-contain" />
          </div>
          <div
            className={`min-w-0 flex items-center gap-1.5 px-2 py-1 rounded-lg border text-xs shadow-xs transition-colors ${
              isDark
                ? "bg-[#0f0f0f] border-white/10 hover:border-white/20 focus-within:border-white/30 text-zinc-200"
                : "bg-white border-slate-200 hover:border-slate-300 focus-within:border-slate-400 text-slate-800"
            }`}
          >
            <input
              type="text"
              value={projectTitle}
              onChange={(e) => setProjectTitle(e.target.value)}
              className="bg-transparent border-none focus:outline-none w-24 text-xs font-bold truncate"
            />
            <span className={`font-mono text-[9px] px-1 py-0.2 rounded uppercase font-semibold shrink-0 border ${
              isDark ? "bg-white/10 text-zinc-300 border-white/10" : "bg-slate-200 text-slate-700 border-slate-300"
            }`}>
              .{fileFormat}
            </span>
          </div>
        </div>

        {/* Right: Quick Action Buttons on Mobile */}
        <div className="flex items-center gap-1.5">
          {/* Mobile Simulate Toggle Button */}
          {isSimulating ? (
            <button
              onClick={stopSimulation}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                isDark 
                  ? "bg-red-600/90 hover:bg-red-500 text-white" 
                  : "bg-red-600 hover:bg-red-700 text-white"
              }`}
              title="Stop Simulation"
            >
              <Square className="w-3.5 h-3.5 fill-current text-white" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              onClick={startSimulation}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white text-black text-xs font-bold cursor-pointer"
              title="Run Simulation"
            >
              <Play className="w-3.5 h-3.5 fill-current" />
              <span>Run</span>
            </button>
          )}

          {/* Mobile Hardware Inspector Button */}
          <button
            onClick={toggleHardwareSheet}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isHardwareSheetOpen
                ? isDark ? "bg-white text-black" : "bg-slate-900 text-white"
                : isDark
                ? "bg-[#101010] text-zinc-300"
                : "bg-slate-100 text-slate-700"
            }`}
            title="Toggle Hardware Inspector & BOM"
          >
            <Cpu className="w-4 h-4" />
          </button>

          {/* Mobile Add Component Palette Button */}
          <button
            onClick={onTogglePalette}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isPaletteOpen
                ? isDark ? "bg-white text-black" : "bg-slate-900 text-white"
                : isDark
                ? "bg-[#101010] text-zinc-300"
                : "bg-slate-100 text-slate-700"
            }`}
            title="Toggle Components Palette"
          >
            <Plus className="w-4 h-4" />
          </button>

          {/* Mobile Menu Hamburger Button */}
          <button
            onClick={() => setMobileMenuOpen(true)}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isDark
                ? "bg-[#101010] text-zinc-300"
                : "bg-slate-100 text-slate-700"
            }`}
            title="Open Menu"
          >
            <Menu className="w-4 h-4" />
          </button>
        </div>
      </div>
      </header>

      {/* MOBILE FULL DRAWER NAVIGATION PANEL */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 flex md:hidden animate-in fade-in duration-200">
          {/* Backdrop */}
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/60 backdrop-blur-sm"
          />

          {/* Drawer Content */}
          <div
            className={`relative ml-auto w-[85vw] max-w-sm h-full flex flex-col p-4 shadow-2xl overflow-y-auto transition-transform z-10 ${
              isDark ? "bg-[#0c0c0c] text-white border-l border-white/10" : "bg-white text-slate-900 border-l border-slate-200"
            }`}
          >
            {/* Drawer Header */}
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-3">
              <div className="flex items-center gap-2">
                <div className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 overflow-hidden ${
                  isDark ? "bg-zinc-800 border-zinc-700" : "bg-slate-100 border-slate-200"
                }`}>
                  <img src="/favicon.ico" alt="RelayFlow" className="w-4 h-4 object-contain" />
                </div>
                <span className="font-bold text-sm tracking-tight">RelayFlow Menu</span>
              </div>
              <button
                onClick={() => setMobileMenuOpen(false)}
                className={`p-1.5 rounded-lg border ${
                  isDark ? "border-white/10 hover:bg-white/5" : "border-slate-200 hover:bg-slate-100"
                }`}
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {/* Simulation Controls Section */}
            <div className="mb-4">
              <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500 mb-2">Simulation</div>
              <div className="grid grid-cols-3 gap-2">
                {isSimulating ? (
                  <button
                    onClick={() => { stopSimulation(); setMobileMenuOpen(false); }}
                    className={`col-span-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl font-bold text-xs border ${
                      isDark 
                        ? "bg-zinc-800 text-zinc-200 border-zinc-600" 
                        : "bg-slate-200 text-slate-800 border-slate-300"
                    }`}
                  >
                    <Square className="w-3.5 h-3.5 fill-current" />
                    <span>Stop</span>
                  </button>
                ) : (
                  <button
                    onClick={() => { startSimulation(); setMobileMenuOpen(false); }}
                    className="col-span-1 flex items-center justify-center gap-1.5 py-2.5 rounded-xl bg-white text-black font-bold text-xs"
                  >
                    <Play className="w-3.5 h-3.5 fill-current" />
                    <span>Simulate</span>
                  </button>
                )}
                <button
                  onClick={stepSimulation}
                  disabled={!isSimulating}
                  className={`flex items-center justify-center gap-1 py-2.5 rounded-xl border text-xs font-semibold disabled:opacity-40 ${
                    isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"
                  }`}
                >
                  <StepForward className="w-3.5 h-3.5" />
                  <span>Step</span>
                </button>
                <button
                  onClick={() => { stopSimulation(); setMobileMenuOpen(false); }}
                  className={`flex items-center justify-center gap-1 py-2.5 rounded-xl border text-xs font-semibold ${
                    isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"
                  }`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Reset</span>
                </button>
              </div>
            </div>

            {/* Quick Actions (Auto layout, Undo, Redo) - Editor Only */}
            {!isReadOnlyViewer && (
            <div className="mb-4">
              <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500 mb-2">Circuit Actions</div>
              <div className="space-y-1.5">
                <button
                  onClick={() => { autoLayout(); setMobileMenuOpen(false); }}
                  disabled={nodes.length === 0}
                  className={`w-full flex items-center justify-between p-2.5 rounded-xl border text-xs font-semibold disabled:opacity-40 transition-colors ${
                    isDark
                      ? "bg-white/5 border-white/10 text-zinc-200 hover:bg-white/10"
                      : "bg-slate-100 border-slate-200 text-slate-800 hover:bg-slate-200"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Sparkles className="w-4 h-4 text-zinc-400" />
                    <span>{t.navbar.autoLayout}</span>
                  </div>
                  <span className="text-[10px] opacity-70">Clean Ladder</span>
                </button>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    onClick={() => undo()}
                    disabled={undoStack.length === 0}
                    className={`flex items-center justify-center gap-2 p-2 rounded-xl border text-xs disabled:opacity-40 ${
                      isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"
                    }`}
                  >
                    <Undo2 className="w-3.5 h-3.5" />
                    <span>{t.navbar.undoAction}</span>
                  </button>
                  <button
                    onClick={() => redo()}
                    disabled={redoStack.length === 0}
                    className={`flex items-center justify-center gap-2 p-2 rounded-xl border text-xs disabled:opacity-40 ${
                      isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"
                    }`}
                  >
                    <Redo2 className="w-3.5 h-3.5" />
                    <span>{t.navbar.redoAction}</span>
                  </button>
                </div>
              </div>
            </div>
            )}

            {/* Cloud & Sharing Mobile Section */}
            <div className="mb-4">
              <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500 mb-2">Cloud & Sharing</div>
              <div className="space-y-1.5 text-xs">
                {isReadOnlyViewer ? (
                  isProjectOwner ? (
                    <button
                      onClick={() => { setMobileMenuOpen(false); handleOpenInEditor(); }}
                      className="w-full flex items-center justify-center gap-2 p-2 rounded-xl font-bold bg-blue-600 text-white"
                    >
                      <Pencil className="w-4 h-4" />
                      <span>{locale === "id" ? "Buka di Editor" : "Open in Editor"}</span>
                    </button>
                  ) : (
                    <div className="w-full flex items-center justify-center gap-1.5 p-2 rounded-xl text-[11px] font-mono bg-[#0d0d0d] text-sky-300">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-400 animate-pulse" />
                      <span>View Only</span>
                    </div>
                  )
                ) : (
                  <>
                    <button
                      onClick={() => { setMobileMenuOpen(false); handleSaveProject(); }}
                      className={`w-full flex items-center gap-2 p-2 rounded-xl border ${
                        isDark
                          ? "bg-white/5 border-white/10 text-zinc-200"
                          : "bg-slate-100 border-slate-200 text-slate-800"
                      }`}
                    >
                      {isSaving ? (
                        <Loader2 className="w-4 h-4 animate-spin text-zinc-400" />
                      ) : justSaved ? (
                        <Check className="w-4 h-4 text-zinc-400" />
                      ) : (
                        <CloudUpload className="w-4 h-4 text-zinc-400" />
                      )}
                      <span>
                        {isSaving
                          ? "Saving..."
                          : justSaved
                          ? "Saved to Cloud!"
                          : t.navbar.saveProject || "Save Project"}
                      </span>
                    </button>

                    <button
                      onClick={() => { setMobileMenuOpen(false); handleOpenShare(); }}
                      className={`w-full flex items-center gap-2 p-2 rounded-xl border ${
                        isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"
                      }`}
                    >
                      <Share2 className="w-4 h-4 text-zinc-400" />
                      <span>{t.share.title}</span>
                    </button>

                    {!user ? (
                      <button
                        onClick={() => { setMobileMenuOpen(false); setAuthCustomMessage(undefined); setShowAuthModal(true); }}
                        className={`w-full flex items-center gap-2 p-2 rounded-xl border font-semibold ${
                          isDark ? "bg-white/10 border-white/15" : "bg-slate-900 text-white border-slate-900"
                        }`}
                      >
                        <LogIn className="w-4 h-4" />
                        <span>{t.cloudNavbar.login}</span>
                      </button>
                    ) : (
                      <>
                        <button
                          onClick={() => { setMobileMenuOpen(false); setShowProjectsModal(true); }}
                          className={`w-full flex items-center gap-2 p-2 rounded-xl border ${
                            isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"
                          }`}
                        >
                          <FolderOpen className="w-4 h-4 text-zinc-400" />
                          <span>{t.cloudNavbar.myProjects}</span>
                        </button>
                        <button
                          onClick={() => { setMobileMenuOpen(false); signOut(); }}
                          className="w-full flex items-center gap-2 p-2 rounded-xl text-red-400 border border-red-500/20 bg-red-500/5"
                        >
                          <LogOut className="w-4 h-4" />
                          <span>{t.cloudNavbar.logout} ({user.email?.split("@")[0]})</span>
                        </button>
                      </>
                    )}
                  </>
                )}
              </div>
            </div>

            {/* File Operations */}
            <div className="mb-4">
              <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500 mb-2">{t.navbar.file}</div>
              <div className="space-y-1 text-xs">
                {!isReadOnlyViewer && (
                  <>
                <button
                  onClick={handleNewCircuit}
                  className={`w-full text-left p-2 rounded-xl flex items-center gap-2.5 ${
                    isDark ? "hover:bg-white/10" : "hover:bg-slate-100"
                  }`}
                >
                  <FilePlus className="w-4 h-4 text-zinc-400" />
                  <span>{t.navbar.newProject}</span>
                </button>
                <button
                  onClick={handleOpenProjectsModal}
                  className={`w-full text-left p-2 rounded-xl flex items-center gap-2.5 ${
                    isDark ? "hover:bg-white/10" : "hover:bg-slate-100"
                  }`}
                >
                  <FolderOpen className="w-4 h-4 text-zinc-400" />
                  <span>{t.navbar.openProject}</span>
                </button>
                <button
                  onClick={() => { fileInputRef.current?.click(); setMobileMenuOpen(false); }}
                  className={`w-full text-left p-2 rounded-xl flex items-center gap-2.5 ${
                    isDark ? "hover:bg-white/10" : "hover:bg-slate-100"
                  }`}
                >
                  <Upload className="w-4 h-4 text-zinc-400" />
                  <span>{locale === "id" ? "Impor Berkas..." : "Import File..."}</span>
                </button>
                <button
                  onClick={() => { loadDolExample(); setMobileMenuOpen(false); }}
                  className={`w-full text-left p-2 rounded-xl flex items-center gap-2.5 ${
                    isDark ? "hover:bg-white/10" : "hover:bg-slate-100"
                  }`}
                >
                  <Sparkles className="w-4 h-4 text-zinc-400" />
                  <span>{t.navbar.loadDolExample}</span>
                </button>
                <button
                  onClick={() => { handleExportRflow(); setMobileMenuOpen(false); }}
                  className={`w-full text-left p-2 rounded-xl flex items-center justify-between ${
                    isDark ? "hover:bg-white/10" : "hover:bg-slate-100"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Download className="w-4 h-4 text-zinc-400" />
                    <span>{t.navbar.saveRflow}</span>
                  </div>
                  <span className="text-[10px] font-mono bg-white/10 px-1.5 py-0.5 rounded">Native</span>
                </button>
                  </>
                )}
                <button
                  onClick={() => { handleExportBom(); setMobileMenuOpen(false); }}
                  className={`w-full text-left p-2 rounded-xl flex items-center justify-between ${
                    isDark ? "hover:bg-white/10" : "hover:bg-slate-100"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <FileCode className="w-4 h-4 text-zinc-400" />
                    <span>{t.navbar.exportBom}</span>
                  </div>
                  <span className="text-[10px] font-mono bg-white/10 px-1.5 py-0.5 rounded">Parts List</span>
                </button>
                <button
                  onClick={() => { setShowExportCadModal(true); setMobileMenuOpen(false); }}
                  className={`w-full text-left p-2 rounded-xl flex items-center justify-between ${
                    isDark ? "hover:bg-white/10" : "hover:bg-slate-100"
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <Printer className="w-4 h-4 text-zinc-400" />
                    <span>{t.navbar.exportCad}</span>
                  </div>
                  <span className="text-[10px] font-mono bg-white/10 px-1.5 py-0.5 rounded">PDF/SVG</span>
                </button>
              </div>
            </div>

            {/* View & Appearance Settings */}
            <div className="mb-4">
              <div className="font-mono text-[10px] font-medium uppercase tracking-[0.14em] text-zinc-500 mb-2">{t.navbar.view}</div>
              <div className="space-y-1.5 text-xs">
                {/* View Preferences Drawer Trigger Mobile */}
                <button
                  onClick={() => {
                    setMobileMenuOpen(false);
                    setIsPreferencesOpen(true);
                  }}
                  className={`w-full flex items-center justify-between p-2 rounded-xl border ${
                    isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <SlidersHorizontal className="w-4 h-4 text-zinc-300" />
                    <span>{locale === "id" ? "Preferensi Tampilan" : "View Preferences"}</span>
                  </div>
                  <ChevronRight className="w-3.5 h-3.5 opacity-60" />
                </button>
                {/* Language Switcher Mobile */}
                <button
                  onClick={() => toggleLocale()}
                  className={`w-full flex items-center justify-between p-2 rounded-xl border ${
                    isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    <Languages className="w-4 h-4 text-zinc-300" />
                    <span>{t.common.language}</span>
                  </div>
                  <span className="font-semibold uppercase">{locale}</span>
                </button>
                <button
                  onClick={() => toggleTheme()}
                  className={`w-full flex items-center justify-between p-2 rounded-xl border ${
                    isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"
                  }`}
                >
                  <div className="flex items-center gap-2">
                    {isDark ? <Sun className="w-4 h-4 text-zinc-300" /> : <Moon className="w-4 h-4 text-zinc-600" />}
                    <span>{t.common.theme}</span>
                  </div>
                  <span className="font-semibold">{isDark ? t.common.darkMode : t.common.lightMode}</span>
                </button>
                <div className={`rounded-xl border overflow-hidden ${isDark ? "bg-white/5 border-white/10" : "bg-slate-100 border-slate-200"}`}>
                  <button
                    onClick={() => toggleGrid()}
                    className="w-full flex items-center justify-between p-2"
                  >
                    <div className="flex items-center gap-2">
                      <Grid className="w-4 h-4 text-zinc-400" />
                      <span>{t.navbar.dottedGrid}</span>
                    </div>
                    {showGrid ? <Check className="w-4 h-4 text-zinc-200" /> : <span className="text-zinc-500">Off</span>}
                  </button>
                  <div className={`border-t pl-5 pr-2 py-1 space-y-1 ${isDark ? "border-white/10 bg-black/20" : "border-slate-200 bg-white/50"}`}>
                    <button
                      onClick={() => showGrid && toggleMajorGrid()}
                      disabled={!showGrid}
                      className={`w-full flex items-center justify-between py-1.5 text-xs ${!showGrid ? "opacity-40 cursor-not-allowed" : ""}`}
                    >
                      <div className="flex items-center gap-2">
                        <Grid className="w-3.5 h-3.5 text-zinc-300" />
                        <span>{t.navbar.majorGrid}</span>
                      </div>
                      {showGrid && showMajorGrid ? <Check className="w-3.5 h-3.5 text-zinc-200" /> : <span className="text-zinc-500">Off</span>}
                    </button>
                    <button
                      onClick={() => showGrid && toggleSubGrid()}
                      disabled={!showGrid}
                      className={`w-full flex items-center justify-between py-1.5 text-xs ${!showGrid ? "opacity-40 cursor-not-allowed" : ""}`}
                    >
                      <div className="flex items-center gap-2">
                        <Grid3x3 className="w-3.5 h-3.5 text-zinc-400 opacity-75" />
                        <span>{t.navbar.subGrid}</span>
                      </div>
                      {showGrid && showSubGrid ? <Check className="w-3.5 h-3.5 text-zinc-200" /> : <span className="text-zinc-500">Off</span>}
                    </button>
                  </div>
                </div>
              </div>
            </div>

            {/* Help / Shortcuts Button */}
            <div className="mt-auto pt-3 border-t border-white/10">
              <button
                onClick={() => { setShowHelpModal(true); setMobileMenuOpen(false); }}
                className={`w-full p-2.5 rounded-xl border flex items-center justify-center gap-2 text-xs font-semibold ${
                  isDark ? "bg-white/5 border-white/10 text-zinc-300" : "bg-slate-100 border-slate-200 text-slate-700"
                }`}
              >
                <HelpCircle className="w-4 h-4 text-zinc-400" />
                <span>{t.navbar.keyboardShortcuts}</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Cloud & Auth Modals */}
      <AuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        customMessage={authCustomMessage}
        onSuccess={handleAuthSuccess}
      />

      <ProjectsModal
        isOpen={showProjectsModal}
        onClose={() => setShowProjectsModal(false)}
        onOpenProject={handleOpenCloudProject}
        onShareProject={handleShareFromProjects}
        onNewProject={handleNewBlankProject}
      />

      {showShareModal && (
        <ShareModal
          isOpen={showShareModal}
          onClose={() => setShowShareModal(false)}
          projectId={shareTargetProject?.id || currentProjectId || "demo"}
          projectTitle={shareTargetProject?.title || projectTitle}
        />
      )}

      {showExportCadModal && (
        <ExportCadModal
          isOpen={showExportCadModal}
          onClose={() => setShowExportCadModal(false)}
        />
      )}

      {/* Keyboard Shortcuts Help Modal */}
      {showHelpModal && (
        <div
          className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-in fade-in duration-150"
          onClick={() => setShowHelpModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`w-full max-w-md rounded-2xl border p-5 shadow-2xl animate-in zoom-in-95 duration-150 ${
              isDark ? "bg-[#0f0f0f] border-white/15 text-white" : "bg-white border-slate-200 text-slate-800"
            }`}
          >
            <div className="flex items-center justify-between pb-3 border-b border-white/10 mb-4">
              <div className="flex items-center gap-2">
                <HelpCircle className="w-5 h-5 text-zinc-400" />
                <h3 className="font-bold text-sm">Keyboard Shortcuts</h3>
              </div>
              <button
                onClick={() => setShowHelpModal(false)}
                className="p-1 rounded-lg text-zinc-400 hover:text-white transition-colors"
                title="Close"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Pan Canvas</span>
                <span className="font-mono bg-white/10 px-2 py-0.5 rounded">Scroll / Space + Drag</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Zoom In / Out</span>
                <span className="font-mono bg-white/10 px-2 py-0.5 rounded">{modKey} + Scroll / Pinch</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Rotate Selected Component</span>
                <span className="font-mono bg-white/10 px-2 py-0.5 rounded text-[11px]">Popover / Toolbar</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Copy / Paste</span>
                <span className="font-mono bg-white/10 px-2 py-0.5 rounded">{modKey}+C / {modKey}+V</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Duplicate Selection</span>
                <span className="font-mono bg-white/10 px-2 py-0.5 rounded">{modKey} + D</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Delete Component / Wire</span>
                <span className="font-mono bg-white/10 px-2 py-0.5 rounded">Delete / Backspace</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Undo / Redo</span>
                <span className="font-mono bg-white/10 px-2 py-0.5 rounded">{modKey}+Z / {modKey}+Y</span>
              </div>
              <div className="flex justify-between py-1 border-b border-white/5">
                <span className="text-zinc-400">Auto Layout Circuit</span>
                <span className="font-mono bg-white/10 px-2 py-0.5 rounded">{isMac ? "⌥ + L" : "Alt + L"}</span>
              </div>
              <div className="flex justify-between py-1">
                <span className="text-zinc-400">Select All</span>
                <span className="font-mono bg-white/10 px-2 py-0.5 rounded">{modKey} + A</span>
              </div>
            </div>

            <div className="mt-5 flex justify-end">
              <button
                onClick={() => setShowHelpModal(false)}
                className={`px-4 py-1.5 rounded-xl font-semibold text-xs transition-colors border ${
                  isDark
                    ? "bg-white text-black hover:bg-zinc-200 border-white"
                    : "bg-slate-900 text-white hover:bg-slate-800 border-slate-900"
                }`}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
