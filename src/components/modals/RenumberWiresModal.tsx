"use client";

import React, { useState, useMemo, useEffect, useRef } from "react";
import { GitCommit } from "lucide-react";
import { useCircuitStore } from "@/store/useCircuitStore";
import { WireNetResolver } from "@/engine/router/WireNetResolver";
import {
  Modal,
  ModalHeader,
  ModalBody,
  ModalFooter,
  Button,
  Input,
  Label,
  Badge,
} from "@/components/ui";

interface RenumberWiresModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const RenumberWiresModal: React.FC<RenumberWiresModalProps> = ({
  isOpen,
  onClose,
}) => {
  const locale = useCircuitStore((s) => s.locale);
  const wireCount = useCircuitStore((s) => s.wires.length);
  const renumberWires = useCircuitStore((s) => s.renumberWires);

  const [excludeInput, setExcludeInput] = useState("");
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

  const excludedNumbers = useMemo(
    () => WireNetResolver.parseExcludedNumbers(excludeInput),
    [excludeInput]
  );

  const firstStartNumber = useMemo(() => {
    let candidate = 1;
    let guard = 0;
    while (
      guard < 10000 &&
      WireNetResolver.isNumberExcluded(candidate, excludedNumbers)
    ) {
      candidate++;
      guard++;
    }
    return candidate;
  }, [excludedNumbers]);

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

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    renumberWires(excludedNumbers);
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
        <ModalBody>
          <div className="space-y-1.5">
            <Label htmlFor="exclude-wire-numbers">
              {isId
                ? "Kecualikan Nomor Label (opsional)"
                : "Exclude Label Numbers (optional)"}
            </Label>
            <Input
              ref={inputRef}
              id="exclude-wire-numbers"
              type="text"
              size="md"
              placeholder={isId ? "Contoh: 6, 9" : "e.g. 6, 9"}
              value={excludeInput}
              onChange={(e) => setExcludeInput(e.target.value)}
              className="font-mono"
            />
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              {isId
                ? "Masukkan angka yang ingin dilewati (pisah koma). Semua nomor yang mengandung angka tersebut akan dilewati (mis. 6, 9 → melewati 6, 9, 16, 19, 26, 29, dst.)."
                : "Enter digits/numbers to skip (comma-separated). Any number containing them will be skipped (e.g. 6, 9 → skips 6, 9, 16, 19, 26, 29, ...)."}
            </p>
          </div>

          <div className="rounded-lg border border-border bg-muted/50 px-3 py-2.5 text-xs space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-muted-foreground">
                {isId ? "Label dimulai dari" : "Numbering starts at"}
              </span>
              <Badge variant="neutral" className="font-mono text-[11px] font-bold">
                #{firstStartNumber}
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
          </div>
        </ModalBody>

        <ModalFooter>
          <Button variant="outline" size="sm" onClick={onClose}>
            {isId ? "Batal" : "Cancel"}
          </Button>
          <Button variant="primary" size="sm" type="submit" disabled={wireCount === 0}>
            {isId ? "Terapkan Penomoran" : "Renumber Wires"}
          </Button>
        </ModalFooter>
      </form>
    </Modal>
  );
};
