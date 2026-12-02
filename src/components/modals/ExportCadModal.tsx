"use client";

import React, { useState, useEffect, useMemo, useRef } from "react";
import {
  X,
  Download,
  Printer,
  Copy,
  Check,
  Image as ImageIcon,
  Layers,
  Settings,
  Eye,
  Palette,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";
import { useCircuitStore } from "@/store/useCircuitStore";
import { useAuthStore } from "@/store/useAuthStore";
import { getTranslation } from "@/i18n/translations";
import { CadSvgGenerator, CadExportOptions } from "@/engine/export/CadSvgGenerator";
import { svgCache } from "@/components/canvas/SymbolRenderer";
import catalogData from "@/constants/components-catalog.json";
import {
  Modal,
  Button,
  Input,
  Label,
  Tabs,
  TabsList,
  TabsTrigger,
} from "@/components/ui";

const catalog = catalogData as Record<string, any>;
const globalCadSymbolCache = new Map<string, string>();

interface ExportCadModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ExportCadModal: React.FC<ExportCadModalProps> = ({ isOpen, onClose }) => {
  const { nodes, wires, projectTitle, locale, canvasPreferences, showWireLabels } = useCircuitStore();
  const { user } = useAuthStore();
  const t = getTranslation(locale).cadModal;

  // Options state (Drawing Style: Color as in Canvas by default or Monochrome CAD Standard)
  const [drawingStyle, setDrawingStyle] = useState<"color" | "monochrome">("color");
  const [paperSize, setPaperSize] = useState<"A4" | "A3">("A4");
  const [orientation, setOrientation] = useState<"landscape" | "portrait">("landscape");
  const [title, setTitle] = useState(projectTitle || "RelayFlow Circuit");
  const [author, setAuthor] = useState(user?.email?.split("@")[0] || "RelayFlow Web");
  const [organization, setOrganization] = useState("RelayFlow Industrial CAD Studio");
  const [revision, setRevision] = useState("REV 1.0");
  const [date, setDate] = useState(() => new Date().toISOString().slice(0, 10));

  const [copied, setCopied] = useState(false);
  const [previewPageIdx, setPreviewPageIdx] = useState(0);
  const [symbolSvgMap, setSymbolSvgMap] = useState<Map<string, string>>(() => {
    const initial = new Map<string, string>(globalCadSymbolCache);
    for (const [k, v] of svgCache.entries()) {
      if (!initial.has(k)) initial.set(k, v);
    }
    return initial;
  });
  const printFrameRef = useRef<HTMLIFrameElement>(null);

  // Sync title with projectTitle when modal opens
  useEffect(() => {
    if (isOpen) {
      setTitle(projectTitle || "RelayFlow Circuit");
    }
  }, [isOpen, projectTitle]);

  // Pre-fetch symbol SVGs (caching them for instant vector rendering)
  useEffect(() => {
    if (!isOpen) return;

    let isMounted = true;
    const uniquePaths = new Set<string>();

    for (const node of nodes) {
      const c = catalog[node.componentId];
      const svgPath = c?.svgPath || `/symbols/${node.componentId}.svg`;
      uniquePaths.add(svgPath);
    }

    // Immediately incorporate any SVGs cached from canvas rendering
    const current = new Map(symbolSvgMap);
    let updated = false;
    for (const p of uniquePaths) {
      if (!current.has(p)) {
        const cached = svgCache.get(p) || globalCadSymbolCache.get(p);
        if (cached) {
          current.set(p, cached);
          updated = true;
        }
      }
    }
    if (updated) {
      setSymbolSvgMap(new Map(current));
    }

    const pathsToFetch = Array.from(uniquePaths).filter(
      (p) => !current.has(p) && !svgCache.has(p) && !globalCadSymbolCache.has(p)
    );

    if (pathsToFetch.length > 0) {
      Promise.all(
        pathsToFetch.map(async (path) => {
          try {
            const res = await fetch(path);
            if (!res.ok) return [path, ""] as const;
            const text = await res.text();
            return [path, text] as const;
          } catch {
            return [path, ""] as const;
          }
        })
      ).then((results) => {
        if (!isMounted) return;
        setSymbolSvgMap((prev) => {
          const next = new Map(prev);
          for (const [path, svgText] of results) {
            if (svgText) {
              globalCadSymbolCache.set(path, svgText);
              next.set(path, svgText);
            }
          }
          return next;
        });
      });
    }

    return () => {
      isMounted = false;
    };
  }, [isOpen, nodes]);

  // Generate Multi-Page CAD SVG Output (Full-width, non-cutting components, off-sheet wire connectors)
  const multiPageResult = useMemo(() => {
    if (!isOpen) return { pages: [""], slices: [], effectiveScale: 1 };
    const options: CadExportOptions = {
      paperSize,
      orientation,
      theme: drawingStyle,
      projectTitle: title,
      author,
      organization,
      revision,
      date,
      preferences: canvasPreferences,
      showWireLabels,
    };
    return CadSvgGenerator.generateMultiPage(nodes, wires, options, symbolSvgMap);
  }, [
    isOpen,
    nodes,
    wires,
    paperSize,
    orientation,
    drawingStyle,
    title,
    author,
    organization,
    revision,
    date,
    canvasPreferences,
    showWireLabels,
    symbolSvgMap,
  ]);

  const svgPages = multiPageResult.pages;
  const totalPages = svgPages.length;
  const safePageIdx = Math.min(previewPageIdx, Math.max(0, totalPages - 1));
  const svgOutput = svgPages[safePageIdx] || "";

  useEffect(() => {
    if (previewPageIdx >= totalPages) {
      setPreviewPageIdx(Math.max(0, totalPages - 1));
    }
  }, [previewPageIdx, totalPages]);

  if (!isOpen) return null;

  const baseFileName = (title || "circuit").toLowerCase().replace(/[^a-z0-9_-]/g, "_");

  // Download Standalone SVG
  const handleDownloadSvg = () => {
    const blob = new Blob([svgOutput], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    const pageSuffix = totalPages > 1 ? `_p${safePageIdx + 1}` : "";
    link.download = `${baseFileName}_cad_${paperSize.toLowerCase()}${pageSuffix}.svg`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  // Copy SVG to Clipboard
  const handleCopySvg = () => {
    navigator.clipboard.writeText(svgOutput);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  // Print / Save as PDF (supports multi-page full-width continuation with off-sheet connectors)
  const handlePrintPdf = () => {
    const iframe = printFrameRef.current;
    if (!iframe) return;

    const frameDoc = iframe.contentDocument || iframe.contentWindow?.document;
    if (!frameDoc) return;

    const pagesHtml = svgPages
      .map(
        (pageSvg, idx) =>
          `<div class="print-page${idx === svgPages.length - 1 ? " print-page-last" : ""}">${pageSvg}</div>`
      )
      .join("\n");

    const htmlContent = `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <title>${title} - CAD Blueprint</title>
  <style>
    @page {
      size: ${paperSize.toLowerCase()} ${orientation};
      margin: 0;
    }
    @media print {
      html, body {
        margin: 0;
        padding: 0;
        background: #ffffff !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }
      .print-page {
        width: 100vw;
        height: 100vh;
        display: flex;
        align-items: center;
        justify-content: center;
        page-break-after: always;
        break-after: page;
        overflow: hidden;
      }
      .print-page-last {
        page-break-after: auto;
        break-after: auto;
      }
      svg {
        width: 100%;
        height: 100%;
        display: block;
      }
    }
    body {
      margin: 0;
      padding: 0;
      background: #ffffff;
    }
    .print-page {
      width: 100vw;
      height: 100vh;
      display: flex;
      align-items: center;
      justify-content: center;
    }
    svg {
      width: 100%;
      height: 100%;
      display: block;
    }
  </style>
</head>
<body>
  ${pagesHtml}
  <script>
    window.onload = function() {
      setTimeout(function() {
        window.focus();
        window.print();
      }, 250);
    };
  </script>
</body>
</html>`;

    frameDoc.open();
    frameDoc.write(htmlContent);
    frameDoc.close();
  };

  // Download PNG
  const handleDownloadPng = () => {
    const img = new Image();
    const svgBlob = new Blob([svgOutput], { type: "image/svg+xml;charset=utf-8" });
    const url = URL.createObjectURL(svgBlob);

    img.onload = () => {
      const scale = 2;
      const canvas = document.createElement("canvas");
      canvas.width = img.width * scale;
      canvas.height = img.height * scale;
      const ctx = canvas.getContext("2d");
      if (ctx) {
        ctx.fillStyle = "#ffffff";
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        canvas.toBlob((blob) => {
          if (!blob) return;
          const pngUrl = URL.createObjectURL(blob);
          const link = document.createElement("a");
          link.href = pngUrl;
          link.download = `${baseFileName}_cad_${paperSize.toLowerCase()}.png`;
          document.body.appendChild(link);
          link.click();
          document.body.removeChild(link);
          URL.revokeObjectURL(pngUrl);
        }, "image/png");
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  return (
    <>
      <Modal
        isOpen={isOpen}
        onClose={onClose}
        maxWidthClassName="max-w-4xl"
        className="max-h-[90vh] p-0 flex flex-col overflow-hidden"
      >
        {/* DialogHeader */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border shrink-0">
          <div className="flex items-center gap-3">
            <div className="p-1.5 rounded-md border border-border bg-muted text-muted-foreground">
              <Printer className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-sm font-semibold tracking-tight text-foreground">
                {t.title}
              </h2>
              <p className="text-xs text-muted-foreground mt-0.5 truncate max-w-[280px] sm:max-w-md">
                {title || "RelayFlow Circuit"} • {paperSize} {orientation} • {drawingStyle === "color" ? t.color : t.monochrome}
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="icon-sm"
            onClick={onClose}
            title="Close"
          >
            <X className="w-4 h-4" />
          </Button>
        </div>

        {/* Content Area: Left Settings + Right Blueprint Preview */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Left Configuration Panel */}
          <div className="w-full md:w-[320px] lg:w-[340px] shrink-0 p-5 border-b md:border-b-0 md:border-r border-border overflow-y-auto space-y-5">
            {/* 1. Drawing Style (Canvas Color vs CAD Monochrome) */}
            <div className="space-y-3">
              <Label variant="mono" className="flex items-center gap-1.5 text-[10px]">
                <Palette className="w-3.5 h-3.5" />
                <span>{t.style}</span>
              </Label>

              <Tabs
                value={drawingStyle}
                onValueChange={(v) => setDrawingStyle(v as "color" | "monochrome")}
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="color">{t.color}</TabsTrigger>
                  <TabsTrigger value="monochrome">{t.monochrome}</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            {/* 2. Paper Size & Orientation */}
            <div className="space-y-3 pt-3 border-t border-border">
              <Label variant="mono" className="flex items-center gap-1.5 text-[10px]">
                <Layers className="w-3.5 h-3.5" />
                <span>{t.paperSize} & {t.orientation}</span>
              </Label>

              <Tabs
                value={paperSize}
                onValueChange={(v) => setPaperSize(v as "A4" | "A3")}
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="A4">A4 (297×210)</TabsTrigger>
                  <TabsTrigger value="A3">A3 (420×297)</TabsTrigger>
                </TabsList>
              </Tabs>

              <Tabs
                value={orientation}
                onValueChange={(v) => setOrientation(v as "landscape" | "portrait")}
              >
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="landscape">{t.landscape}</TabsTrigger>
                  <TabsTrigger value="portrait">{t.portrait}</TabsTrigger>
                </TabsList>
              </Tabs>
            </div>

            {/* 3. Title Block Metadata Form */}
            <div className="space-y-3 pt-3 border-t border-border">
              <Label variant="mono" className="flex items-center gap-1.5 text-[10px]">
                <Settings className="w-3.5 h-3.5" />
                <span>{t.titleBlock} (ISO 7200)</span>
              </Label>

              <div className="space-y-3">
                <div className="space-y-1">
                  <Label htmlFor="cad-title" className="text-xs font-medium text-foreground">
                    {t.projectTitle}
                  </Label>
                  <Input
                    id="cad-title"
                    type="text"
                    size="sm"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="cad-author" className="text-xs font-medium text-foreground">
                      {t.drafter}
                    </Label>
                    <Input
                      id="cad-author"
                      type="text"
                      size="sm"
                      value={author}
                      onChange={(e) => setAuthor(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="cad-revision" className="text-xs font-medium text-foreground">
                      {t.revision}
                    </Label>
                    <Input
                      id="cad-revision"
                      type="text"
                      size="sm"
                      value={revision}
                      onChange={(e) => setRevision(e.target.value)}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-2.5">
                  <div className="space-y-1">
                    <Label htmlFor="cad-org" className="text-xs font-medium text-foreground">
                      {t.organization}
                    </Label>
                    <Input
                      id="cad-org"
                      type="text"
                      size="sm"
                      value={organization}
                      onChange={(e) => setOrganization(e.target.value)}
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="cad-date" className="text-xs font-medium text-foreground">
                      {t.date}
                    </Label>
                    <Input
                      id="cad-date"
                      type="date"
                      size="sm"
                      value={date}
                      onChange={(e) => setDate(e.target.value)}
                    />
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Right Blueprint Sheet Preview */}
          <div className="flex-1 min-w-0 p-5 bg-muted flex flex-col items-center justify-center overflow-hidden">
            <div className="w-full flex items-center justify-between text-muted-foreground text-xs mb-3 px-1">
              <span className="flex items-center gap-1.5 font-medium">
                <Eye className="w-3.5 h-3.5" />
                <span>{t.preview}</span>
              </span>
              <div className="flex items-center gap-2">
                {totalPages > 1 && (
                  <div className="flex items-center gap-1">
                    <Button
                      variant="outline"
                      size="icon-sm"
                      disabled={safePageIdx <= 0}
                      onClick={() => setPreviewPageIdx((p) => Math.max(0, p - 1))}
                      className="h-6 w-6"
                      aria-label="Previous page"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" />
                    </Button>
                    <span className="font-mono text-[10.5px] text-foreground tabular-nums px-1">
                      {safePageIdx + 1} / {totalPages}
                    </span>
                    <Button
                      variant="outline"
                      size="icon-sm"
                      disabled={safePageIdx >= totalPages - 1}
                      onClick={() => setPreviewPageIdx((p) => Math.min(totalPages - 1, p + 1))}
                      className="h-6 w-6"
                      aria-label="Next page"
                    >
                      <ChevronRight className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                )}
                <span className="font-mono text-[10px] text-subtle-foreground uppercase">
                  {paperSize} {orientation} • ISO 7200
                </span>
              </div>
            </div>

            {/* Drawing Sheet Container with Soft Shadow */}
            <div className="w-full h-full max-h-[460px] flex items-center justify-center p-4 rounded-lg border border-border bg-white shadow-flat overflow-hidden">
              <div
                className="w-full h-full flex items-center justify-center bg-white shadow-md rounded-[2px] overflow-hidden [&>svg]:w-full [&>svg]:h-full [&>svg]:max-h-full [&>svg]:object-contain"
                dangerouslySetInnerHTML={{ __html: svgOutput }}
              />
            </div>
          </div>
        </div>

        {/* DialogFooter */}
        <div className="flex items-center justify-between px-6 py-3.5 border-t border-border bg-muted/60 shrink-0">
          {/* Left Action: Copy SVG */}
          <Button
            variant="outline"
            size="sm"
            onClick={handleCopySvg}
          >
            {copied ? <Check className="w-3.5 h-3.5 text-success" /> : <Copy className="w-3.5 h-3.5 text-muted-foreground" />}
            <span>{copied ? t.copied : t.copySvg}</span>
          </Button>

          {/* Right Actions: PNG, Print/PDF, SVG */}
          <div className="flex items-center gap-2">
            <Button
              variant="outline"
              size="sm"
              onClick={handleDownloadPng}
            >
              <ImageIcon className="w-3.5 h-3.5 text-muted-foreground" />
              <span>PNG</span>
            </Button>

            <Button
              variant="secondary"
              size="sm"
              onClick={handlePrintPdf}
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{t.downloadPdf}</span>
            </Button>

            <Button
              variant="primary"
              size="sm"
              onClick={handleDownloadSvg}
            >
              <Download className="w-3.5 h-3.5" />
              <span>{t.downloadSvg}</span>
            </Button>
          </div>
        </div>
      </Modal>

      {/* Hidden print iframe for razor-sharp vector PDF rendering */}
      <iframe ref={printFrameRef} className="hidden w-0 h-0 border-0" title="CAD Print Engine" />
    </>
  );
};
