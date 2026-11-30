"use client";

import React from "react";
import { Sparkles } from "lucide-react";
import { useCircuitStore } from "@/store/useCircuitStore";
import {
  CHANGELOG_RELEASES,
  CURRENT_CHANGELOG_VERSION,
  ChangelogItemType,
} from "@/constants/changelog";
import { Modal, ModalHeader, ModalFooter, Button, Badge } from "@/components/ui";

interface ChangelogModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const ITEM_TYPE_META: Record<
  ChangelogItemType,
  { en: string; id: string; pillClass: string }
> = {
  added: {
    en: "Added",
    id: "Baru",
    pillClass:
      "bg-zinc-900/5 text-zinc-900 border-zinc-300/90 dark:bg-white/10 dark:text-zinc-100 dark:border-white/20",
  },
  improved: {
    en: "Improved",
    id: "Peningkatan",
    pillClass:
      "bg-zinc-100/80 text-zinc-700 border-zinc-200/80 dark:bg-white/[0.05] dark:text-zinc-300 dark:border-white/10",
  },
  fixed: {
    en: "Fixed",
    id: "Perbaikan",
    pillClass:
      "bg-transparent text-zinc-500 border-zinc-200/80 dark:text-zinc-400 dark:border-white/10",
  },
};

export const ChangelogModal: React.FC<ChangelogModalProps> = ({ isOpen, onClose }) => {
  const locale = useCircuitStore((s) => s.locale);
  const isId = locale === "id";

  return (
    <Modal isOpen={isOpen} onClose={onClose} maxWidthClassName="max-w-lg">
      <ModalHeader
        title={isId ? "Apa yang Baru di RelayFlow" : "What's New in RelayFlow"}
        subtitle={
          isId
            ? `Catatan pembaruan terbaru — v${CURRENT_CHANGELOG_VERSION}`
            : `Latest updates and improvements — v${CURRENT_CHANGELOG_VERSION}`
        }
        icon={<Sparkles className="w-4 h-4 text-zinc-500 dark:text-zinc-400" />}
        onClose={onClose}
      />

      {/* Scrollable Monochrome Release Timeline */}
      <div className="max-h-[58vh] overflow-y-auto pr-1 space-y-5">
        {CHANGELOG_RELEASES.map((release, releaseIdx) => (
          <section
            key={release.version}
            className={releaseIdx > 0 ? "pt-4 border-t border-border" : undefined}
          >
            <div className="flex items-center justify-between gap-2 mb-3">
              <div className="flex items-center gap-2 min-w-0">
                <Badge
                  variant="neutral"
                  className={
                    releaseIdx === 0
                      ? "font-mono text-[10px] rounded-md bg-primary text-primary-foreground border-primary shrink-0"
                      : "font-mono text-[10px] rounded-md shrink-0"
                  }
                >
                  v{release.version}
                </Badge>
                <h4 className="font-display text-[13px] font-semibold tracking-tight text-foreground truncate">
                  {isId ? release.title.id : release.title.en}
                </h4>
              </div>
              <span className="text-[10.5px] font-mono text-subtle-foreground shrink-0 tabular-nums">
                {release.date}
              </span>
            </div>

            <ul className="space-y-2.5">
              {release.items.map((item, idx) => {
                const meta = ITEM_TYPE_META[item.type];
                return (
                  <li
                    key={`${release.version}-${idx}`}
                    className="flex items-start gap-2.5 text-xs leading-relaxed text-muted-foreground"
                  >
                    <Badge
                      variant="neutral"
                      className={`mt-0.5 shrink-0 font-mono text-[9.5px] font-medium uppercase tracking-[0.06em] px-1.5 py-0.5 rounded ${meta.pillClass}`}
                    >
                      {isId ? meta.id : meta.en}
                    </Badge>
                    <span className="flex-1 text-foreground/90">{isId ? item.id : item.en}</span>
                  </li>
                );
              })}
            </ul>
          </section>
        ))}
      </div>

      <ModalFooter className="justify-between">
        <span className="text-[11px] text-subtle-foreground">
          {isId
            ? "Dapat dibuka kembali lewat menu Help"
            : "Reopen anytime from the Help menu"}
        </span>
        <Button variant="primary" size="md" onClick={onClose} className="font-semibold">
          {isId ? "Mengerti" : "Got it"}
        </Button>
      </ModalFooter>
    </Modal>
  );
};
