"use client";

import React, { useMemo, useEffect, useRef } from "react";
import { GitCommit } from "lucide-react";
import { useCircuitStore } from "@/store/useCircuitStore";
import {
  WireNetResolver,
  PowerSourceKey,
} from "@/engine/router/WireNetResolver";
import {
  Modal,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Button,
  Input,
  Label,
  Badge,
  Switch,
} from "@/components/ui";

interface RenumberWiresModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const SOURCE_TEXT_COLORS: Record<PowerSourceKey, string> = {
  L1: "text-red-600 dark:text-red-400",
  L2: "text-amber-600 dark:text-amber-400",
  L3: "text-blue-600 dark:text-blue-400",
  N: "text-sky-600 dark:text-sky-400",
  "+DC": "text-rose-600 dark:text-rose-400",
  "-DC": "text-slate-600 dark:text-slate-300",
  PE: "text-emerald-600 dark:text-emerald-400",
};

export const RenumberWiresModal: React.FC<RenumberWiresModalProps> = ({
  isOpen,
  onClose,
}) => {
  const locale = useCircuitStore((s) => s.locale);
  const nodes = useCircuitStore((s) => s.nodes);
  const wireCount = useCircuitStore((s) => s.wires.length);
  const renumberConfig = useCircuitStore((s) => s.renumberConfig);
  const setRenumberConfig = useCircuitStore((s) => s.setRenumberConfig);
  const renumberWires = useCircuitStore((s) => s.renumberWires);

  const { excludeInput, prioritizeMostUsed, enableStaticSources, staticSourceLabels } =
    renumberConfig;
  const inputRef = useRef<HTMLInputElement>(null);

  const isId = locale === "id";

  useEffect(() => {
    if (isOpen) {
      const timer = setTimeout(() => {
        inputRef.current?.focus();
      }, 50);
      return () => clearTimeout(timer);
    }
  }, [isOpen]);

  const detectedSources = useMemo(
    () => WireNetResolver.detectPowerSources(nodes),
    [nodes]
  );

  // Filter static labels only when enabled and only for power sources present on the active sheet
  const activeStaticLabels = useMemo(() => {
    if (!enableStaticSources) return {};
    const result: Partial<Record<PowerSourceKey, string>> = {};
    for (const src of detectedSources) {
      const val = staticSourceLabels[src.key]?.trim();
      if (val) {
        result[src.key] = val;
      }
    }
    return result;
  }, [enableStaticSources, detectedSources, staticSourceLabels]);

  const duplicateStaticLabels = useMemo(() => {
    const seen = new Set<string>();
    const dupes = new Set<string>();
    for (const val of Object.values(activeStaticLabels)) {
      if (!val) continue;
      if (seen.has(val)) dupes.add(val);
      seen.add(val);
    }
    return Array.from(dupes);
  }, [activeStaticLabels]);

  const reservedStaticNumbers = useMemo(() => {
    const set = new Set<number>();
    for (const val of Object.values(activeStaticLabels)) {
      if (val && /^\d+$/.test(val)) {
        set.add(parseInt(val, 10));
      }
    }
    return set;
  }, [activeStaticLabels]);

  const excludedNumbers = useMemo(
    () => WireNetResolver.parseExcludedNumbers(excludeInput),
    [excludeInput]
  );

  const allNumbersExcluded = useMemo(
    () => WireNetResolver.areAllNumbersExcluded(excludedNumbers),
    [excludedNumbers]
  );

  const exceedsMaxExcluded =
    excludedNumbers.length > WireNetResolver.MAX_EXCLUDED_NUMBERS;
  const hasDuplicateStatic = duplicateStaticLabels.length > 0;
  const isInvalidConfig =
    allNumbersExcluded || exceedsMaxExcluded || hasDuplicateStatic;

  const firstStartNumber = useMemo(() => {
    if (allNumbersExcluded || exceedsMaxExcluded) return null;
    let candidate = 1;
    let guard = 0;
    while (
      guard < 10000 &&
      (reservedStaticNumbers.has(candidate) ||
        WireNetResolver.isNumberExcluded(candidate, excludedNumbers))
    ) {
      candidate++;
      guard++;
    }
    return candidate;
  }, [excludedNumbers, allNumbersExcluded, exceedsMaxExcluded, reservedStaticNumbers]);

  const excludedPreview = useMemo(() => {
    if (excludedNumbers.length === 0) return [];
    const sample: number[] = [];
    for (let n = 1; n <= 99 && sample.length < 6; n++) {
      if (WireNetResolver.isNumberExcluded(n, excludedNumbers)) {
        sample.push(n);
      }
    }
    return sample;
  }, [excludedNumbers]);

  const handleStaticSourceChange = (key: PowerSourceKey, raw: string) => {
    // Allow only non-negative digits (e.g. 0, 1, 2, 24, 100) or empty string
    const cleaned = raw.replace(/[^\d]/g, "");
    setRenumberConfig({
      ...renumberConfig,
      staticSourceLabels: {
        ...staticSourceLabels,
        [key]: cleaned,
      },
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (isInvalidConfig) return;
    renumberWires({
      excludedNumbers,
      prioritizeMostUsed,
      staticSourceLabels: activeStaticLabels,
    });
    onClose();
  };

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidthClassName="max-w-md">
      <ModalHeader
        title={isId ? "Rapatkan Penomoran Kawat" : "Renumber All Wires"}
        subtitle={
          isId
            ? `${wireCount} kawat pada sheet aktif`
            : `${wireCount} wire${wireCount === 1 ? "" : "s"} on active sheet`
        }
        icon={<GitCommit className="w-4 h-4" />}
        onClose={onClose}
      />

      <form onSubmit={handleSubmit}>
        <ModalBody className="space-y-4">
          {/* 1. Exclude Numbers */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="exclude-wire-numbers">
                {isId
                  ? "Kecualikan Nomor Label (opsional)"
                  : "Exclude Label Numbers (optional)"}
              </Label>
              <span
                className={`font-mono text-[10.5px] ${
                  exceedsMaxExcluded
                    ? "text-amber-600 dark:text-amber-400 font-semibold"
                    : "text-muted-foreground"
                }`}
              >
                {excludedNumbers.length}/{WireNetResolver.MAX_EXCLUDED_NUMBERS}
              </span>
            </div>
            <Input
              ref={inputRef}
              id="exclude-wire-numbers"
              type="text"
              size="md"
              placeholder={isId ? "Contoh: 6, 9" : "e.g. 6, 9"}
              value={excludeInput}
              onChange={(e) =>
                setRenumberConfig({
                  ...renumberConfig,
                  excludeInput: e.target.value,
                })
              }
              className="font-mono"
            />
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {isId
                ? `Masukkan maksimal ${WireNetResolver.MAX_EXCLUDED_NUMBERS} angka (pisah koma). Semua nomor yang mengandung angka tersebut akan dilewati (mis. 6, 9 → melewati 6, 9, 16, 19, 26, 29, dst.).`
                : `Enter up to ${WireNetResolver.MAX_EXCLUDED_NUMBERS} digits/numbers (comma-separated). Any number containing them will be skipped (e.g. 6, 9 → skips 6, 9, 16, 19, 26, 29, ...).`}
            </p>
          </div>

          {/* 2. Prioritize Most-Used Wires Switch */}
          <div className="flex items-center justify-between gap-3 rounded-lg border border-border bg-muted/30 px-3 py-2.5">
            <div className="space-y-0.5 min-w-0">
              <div className="text-xs font-medium text-foreground">
                {isId
                  ? "Prioritaskan kabel terbanyak"
                  : "Prioritize most-used wires"}
              </div>
              <p className="text-[11px] text-muted-foreground leading-snug">
                {isId
                  ? "Kabel dengan label paling banyak dipakai selalu mendapat angka terkecil."
                  : "Wire nets with the most segments always get the smallest label numbers."}
              </p>
            </div>
            <Switch
              checked={prioritizeMostUsed}
              onChange={(checked) =>
                setRenumberConfig({
                  ...renumberConfig,
                  prioritizeMostUsed: checked,
                })
              }
              label={
                isId
                  ? "Prioritaskan kabel terbanyak"
                  : "Prioritize most-used wires"
              }
            />
          </div>

          {/* 3. Static Power Source Labels (only shows sources present on canvas, toggled by switch) */}
          {detectedSources.length > 0 && (
            <div className="rounded-lg border border-border bg-muted/30 px-3 py-2.5 space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="text-xs font-medium text-foreground">
                    {isId
                      ? "Nomor statis power source"
                      : "Static power source numbers"}
                  </div>
                  <p className="text-[11px] text-muted-foreground leading-snug">
                    {isId
                      ? "Kunci angka label untuk jalur power source agar tidak digeser kabel lain."
                      : "Lock label numbers for power source rails so other wires cannot take them."}
                  </p>
                </div>
                <Switch
                  checked={enableStaticSources}
                  onChange={(checked) =>
                    setRenumberConfig({
                      ...renumberConfig,
                      enableStaticSources: checked,
                    })
                  }
                  label={
                    isId
                      ? "Nomor statis power source"
                      : "Static power source numbers"
                  }
                />
              </div>

              {enableStaticSources && (
                <div className="pt-2 border-t border-border space-y-1.5">
                  {detectedSources.map((src) => (
                    <div
                      key={src.key}
                      className="flex items-center justify-between gap-3"
                    >
                      <span
                        className={`font-mono text-xs font-semibold ${SOURCE_TEXT_COLORS[src.key]}`}
                      >
                        {src.label}
                      </span>
                      <input
                        type="text"
                        inputMode="numeric"
                        aria-label={`${src.label} static wire number`}
                        placeholder="Auto"
                        value={staticSourceLabels[src.key] ?? ""}
                        onChange={(e) =>
                          handleStaticSourceChange(src.key, e.target.value)
                        }
                        className="w-20 px-2 py-1 text-right font-mono text-xs rounded-md border border-border bg-background text-foreground focus:outline-none focus:border-zinc-500"
                      />
                    </div>
                  ))}

                  {hasDuplicateStatic && (
                    <p className="pt-1 text-[11px] font-medium text-amber-600 dark:text-amber-400 leading-snug">
                      {isId
                        ? `Nomor statis duplikat terdeteksi (${duplicateStaticLabels.join(", ")}). Gunakan angka berbeda untuk setiap power source.`
                        : `Duplicate static number detected (${duplicateStaticLabels.join(", ")}). Use distinct numbers per power source.`}
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {/* 4. Live Preview Summary */}
          <div className="rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">
                {isId ? "Label dimulai dari" : "Numbering starts at"}
              </span>
              <Badge
                variant="neutral"
                className={`font-mono text-[11px] font-bold ${
                  isInvalidConfig ? "text-amber-600 dark:text-amber-400" : ""
                }`}
              >
                {firstStartNumber !== null ? `#${firstStartNumber}` : "—"}
              </Badge>
            </div>
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">
                {isId ? "Nomor dilewati" : "Skipped numbers"}
              </span>
              <span className="font-mono text-[11px] text-foreground truncate max-w-[220px]">
                {excludedPreview.length > 0
                  ? `${excludedPreview.join(", ")}, ...`
                  : "—"}
              </span>
            </div>
            {exceedsMaxExcluded && (
              <p className="pt-1.5 border-t border-border text-[11px] font-medium text-amber-600 dark:text-amber-400 leading-snug">
                {isId
                  ? `Maksimal ${WireNetResolver.MAX_EXCLUDED_NUMBERS} angka yang dapat dikecualikan (saat ini ${excludedNumbers.length} angka).`
                  : `Maximum ${WireNetResolver.MAX_EXCLUDED_NUMBERS} excluded numbers allowed (currently ${excludedNumbers.length}).`}
              </p>
            )}
            {!exceedsMaxExcluded && allNumbersExcluded && (
              <p className="pt-1.5 border-t border-border text-[11px] font-medium text-amber-600 dark:text-amber-400 leading-snug">
                {isId
                  ? "Tidak dapat mengecualikan semua angka 1–9 sekaligus karena tidak ada nomor valid yang tersisa."
                  : "Cannot exclude all digits 1–9 at once because no valid wire numbers would remain."}
              </p>
            )}
          </div>
        </ModalBody>

        <ModalFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            {isId ? "Batal" : "Cancel"}
          </Button>
          <Button
            variant="primary"
            size="sm"
            type="submit"
            disabled={wireCount === 0 || isInvalidConfig}
          >
            {isId ? "Terapkan Penomoran" : "Renumber Wires"}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
};
