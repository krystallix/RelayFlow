"use client";

import React, { useState, useEffect } from "react";
import {
  X,
  FolderOpen,
  Plus,
  Share2,
  Trash2,
  Clock,
  Layers,
} from "lucide-react";
import { useAuthStore } from "@/store/useAuthStore";
import { useCircuitStore } from "@/store/useCircuitStore";
import { ProjectsService, CloudProjectRecord } from "@/lib/projectsService";
import { getTranslation } from "@/i18n/translations";
import { Modal, Button, Card, Badge } from "@/components/ui";

interface ProjectsModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenProject: (project: CloudProjectRecord) => void;
  onShareProject: (project: CloudProjectRecord) => void;
  onNewProject: () => void;
}

export const ProjectsModal: React.FC<ProjectsModalProps> = ({
  isOpen,
  onClose,
  onOpenProject,
  onShareProject,
  onNewProject,
}) => {
  const [projects, setProjects] = useState<CloudProjectRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const { user } = useAuthStore();
  const { theme, locale } = useCircuitStore();
  const isDark = theme === "dark";
  const t = getTranslation(locale).projects;

  const loadProjects = async () => {
    if (!user) return;
    setLoading(true);
    try {
      const list = await ProjectsService.listUserProjects(user.id);
      setProjects(list);
    } catch (e) {
      console.error(e);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (isOpen && user) {
      loadProjects();
    }
  }, [isOpen, user]);

  const handleDelete = async (e: React.MouseEvent, id: string) => {
    e.stopPropagation();
    if (!confirm(t.confirmDelete)) return;
    setDeletingId(id);
    await ProjectsService.deleteProject(id);
    setProjects((prev) => prev.filter((p) => p.id !== id));
    setDeletingId(null);
  };

  const formatDate = (dateStr: string) => {
    try {
      const d = new Date(dateStr);
      return d.toLocaleDateString(locale === "id" ? "id-ID" : "en-US", {
        month: "short",
        day: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      maxWidthClassName="max-w-2xl"
      className="max-h-[85vh] p-0 flex flex-col overflow-hidden"
    >
      {/* Header */}
      <div className="p-4 border-b border-border flex items-center justify-between">
        <div className="flex items-center gap-2.5">
          <div className="p-1.5 rounded-lg border border-border bg-muted text-muted-foreground">
            <FolderOpen className="w-4 h-4" />
          </div>
          <div>
            <h3 className="font-semibold text-sm tracking-tight text-foreground">{t.title}</h3>
            <p className="text-[11px] text-muted-foreground font-normal">
              {user?.email} • {projects.length} {projects.length === 1 ? "circuit" : "circuits"}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              onNewProject();
              onClose();
            }}
            className="rounded-xl font-semibold"
          >
            <Plus className="w-3.5 h-3.5" />
            <span>{t.newProject}</span>
          </Button>
          <Button variant="ghost" size="icon-sm" onClick={onClose} title="Close">
            <X className="w-4 h-4" />
          </Button>
        </div>
      </div>

      {/* Project List / Grid */}
      <div className="flex-1 overflow-y-auto p-4">
        {loading ? (
          <div className="py-12 flex flex-col items-center justify-center text-muted-foreground text-xs">
            <span className="animate-spin text-lg mb-2">◷</span>
            <span>Loading projects...</span>
          </div>
        ) : projects.length === 0 ? (
          <div className="py-14 flex flex-col items-center justify-center text-center">
            <div className="w-12 h-12 rounded-2xl border border-border bg-muted text-muted-foreground flex items-center justify-center mb-3">
              <Layers className="w-6 h-6" />
            </div>
            <h4 className="text-sm font-semibold mb-1 text-foreground">{t.noProjects}</h4>
            <p className="text-xs text-muted-foreground max-w-sm mb-4">{t.noProjectsDesc}</p>
            <Button
              variant="primary"
              size="sm"
              onClick={() => {
                onNewProject();
                onClose();
              }}
              className="rounded-xl font-semibold"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{t.newProject}</span>
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {projects.map((proj) => (
              <Card
                key={proj.id}
                elevation="flat"
                onClick={() => {
                  onOpenProject(proj);
                  onClose();
                }}
                className="group p-3.5 rounded-xl bg-muted hover:bg-secondary/60 border-border hover:border-border-strong cursor-pointer transition-all flex flex-col justify-between"
              >
                <div>
                  <div className="flex items-start justify-between gap-2 mb-1.5">
                    <h4 className="font-semibold text-xs leading-snug truncate text-foreground group-hover:text-info transition-colors">
                      {proj.title}
                    </h4>
                    <Badge variant="neutral" className="font-mono text-[10px] uppercase shrink-0 rounded-md px-1.5 py-0">
                      #{proj.id.slice(0, 8)}
                    </Badge>
                  </div>

                  <div className="flex items-center gap-3 text-[11px] text-muted-foreground mb-3">
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" />
                      {formatDate(proj.updated_at)}
                    </span>
                    <span>•</span>
                    <span>
                      {proj.node_count ?? proj.data?.nodes?.length ?? 0} {t.symbols}
                    </span>
                    <span>•</span>
                    <span>
                      {proj.wire_count ?? proj.data?.wires?.length ?? 0} {t.wires}
                    </span>
                  </div>
                </div>

                {/* Actions footer */}
                <div className="flex items-center justify-between pt-2 border-t border-border">
                  <Button
                    variant="outline"
                    size="xs"
                    onClick={(e) => {
                      e.stopPropagation();
                      onShareProject(proj);
                    }}
                    title={t.share}
                  >
                    <Share2 className="w-3 h-3" />
                    <span>{t.share}</span>
                  </Button>

                  <div className="flex items-center gap-1.5">
                    <Button
                      variant="ghost"
                      size="icon-sm"
                      onClick={(e) => handleDelete(e, proj.id)}
                      disabled={deletingId === proj.id}
                      className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      title={t.delete}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  </div>
                </div>
              </Card>
            ))}
          </div>
        )}
      </div>
    </Modal>
  );
};
