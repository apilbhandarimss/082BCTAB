import React, { useEffect, useState } from "react";
import { X, Star, Github, ExternalLink, Calendar, Users, Layers } from "lucide-react";
import { Project, UserProfile } from "../types";
import MarkdownContent, { extractMarkdownImages } from "./MarkdownContent";

interface ProjectDetailModalProps {
  project: Project;
  profilesMap: Record<string, UserProfile>;
  currentUserUid?: string;
  onToggleStar?: (project: Project) => void;
  onClose: () => void;
}

export default function ProjectDetailModal({
  project,
  profilesMap,
  currentUserUid = "",
  onToggleStar,
  onClose,
}: ProjectDetailModalProps) {
  const [activeImage, setActiveImage] = useState<string | null>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (activeImage) {
          setActiveImage(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeImage, onClose]);

  const ownerProfile = profilesMap[project.ownerUid];
  const collaborators = (project.collaborators || [])
    .map((uid) => profilesMap[uid])
    .filter(Boolean);

  const images = extractMarkdownImages(project.description || "");
  const sourceUrl = project.githubUrl || project.githubLink;
  const isStarred = !!currentUserUid && (project.starredBy || []).includes(currentUserUid);

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141413]/60 backdrop-blur-xs flex items-center justify-center p-0 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[var(--bg-canvas)] w-full max-w-3xl h-[100dvh] sm:h-auto sm:max-h-[90vh] border-0 sm:border border-[var(--border-hairline)] rounded-none sm:rounded-lg shadow-2xl flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-4 sm:px-6 py-3.5 sm:py-4 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-4 shrink-0">
          <div className="flex items-center gap-3 text-xs text-[var(--text-muted)] min-w-0">
            {project.displayMode === "deep-dive" ? (
              <span className="inline-flex items-center gap-1.5 font-medium text-[var(--text-primary)] shrink-0">
                <Layers className="w-3.5 h-3.5 text-[var(--accent)]" />
                Deep dive
              </span>
            ) : (
              <span className="font-medium text-[var(--text-muted)] shrink-0">Student submission</span>
            )}
            <span aria-hidden="true">·</span>
            <span className="inline-flex items-center gap-1.5 font-mono tabular-nums truncate">
              <Calendar className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
              {project.date}
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-primary)] transition-colors shrink-0"
            aria-label="Close project details"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-8 py-5 sm:py-7 pb-[max(1.5rem,env(safe-area-inset-bottom))] space-y-6 sm:space-y-7">
          {/* Title & Author / Star Row */}
          <div>
            <h2 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight leading-tight">
              {project.title}
            </h2>

            <div className="mt-5 flex flex-wrap items-center justify-between gap-4 pb-5 border-b border-[var(--border-hairline)]">
              <div className="flex items-center gap-3">
                <img
                  src={
                    ownerProfile?.photoURL ||
                    `https://api.dicebear.com/7.x/identicon/svg?seed=${project.ownerUid || project.ownerName}`
                  }
                  alt={project.ownerName}
                  referrerPolicy="no-referrer"
                  className="w-10 h-10 rounded-md border border-[var(--border-hairline)] object-cover bg-[var(--bg-subtle)]"
                />
                <div>
                  <div className="text-sm font-semibold text-[var(--text-primary)]">
                    {project.ownerName}
                  </div>
                  <div className="text-xs text-[var(--text-muted)]">
                    {ownerProfile?.batchYear && ownerProfile?.rollNumber ? (
                      <span className="font-mono tabular-nums">
                        {ownerProfile.batchYear}BCT{ownerProfile.rollNumber}
                      </span>
                    ) : (
                      "BCT Author"
                    )}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2.5">
                {sourceUrl && (
                  <a
                    href={sourceUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--text-primary)] text-[var(--text-primary)] rounded-md transition-colors"
                  >
                    <Github className="w-3.5 h-3.5" />
                    <span>Source</span>
                  </a>
                )}
                {project.liveUrl && (
                  <a
                    href={project.liveUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-surface)] hover:border-[var(--text-primary)] text-[var(--text-primary)] rounded-md transition-colors"
                  >
                    <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" />
                    <span>Live demo</span>
                  </a>
                )}
                {onToggleStar && (
                  <button
                    type="button"
                    onClick={() => onToggleStar(project)}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium border rounded-md transition-colors tabular-nums ${
                      isStarred
                        ? "bg-[var(--bg-accent-soft)] border-[var(--accent)] text-[var(--text-primary)]"
                        : "bg-[var(--bg-surface)] border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)]"
                    }`}
                  >
                    <Star
                      className={`w-3.5 h-3.5 ${
                        isStarred ? "fill-[var(--accent)] text-[var(--accent)]" : "text-[var(--text-muted)]"
                      }`}
                    />
                    <span>{project.stars || 0}</span>
                  </button>
                )}
              </div>
            </div>
          </div>

          {/* Contributors */}
          {collaborators.length > 0 && (
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] mr-1">
                <Users className="w-3.5 h-3.5" />
                Contributors:
              </span>
              {collaborators.map((member) => (
                <div
                  key={member.uid}
                  className="inline-flex items-center gap-2 px-2.5 py-1 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-md text-xs text-[var(--text-primary)]"
                >
                  <img
                    src={
                      member.photoURL ||
                      `https://api.dicebear.com/7.x/identicon/svg?seed=${member.uid}`
                    }
                    alt={member.name}
                    referrerPolicy="no-referrer"
                    className="w-4 h-4 rounded-sm object-cover"
                  />
                  <span className="font-medium">{member.name}</span>
                </div>
              ))}
            </div>
          )}

          {/* Extracted Project Images Gallery */}
          {images.length > 0 && (
            <div className="space-y-2.5">
              <div
                className={`grid gap-3 ${
                  images.length === 1 ? "grid-cols-1" : "grid-cols-1 sm:grid-cols-2"
                }`}
              >
                {images.map((img, idx) => (
                  <button
                    key={idx}
                    type="button"
                    onClick={() => setActiveImage(img.url)}
                    className="group relative aspect-[16/10] border border-[var(--border-hairline)] rounded-md overflow-hidden bg-[var(--bg-surface)] text-left"
                  >
                    <img
                      src={img.url}
                      alt={img.alt || `${project.title} screenshot`}
                      referrerPolicy="no-referrer"
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                    />
                    {img.alt && (
                      <div className="absolute inset-x-0 bottom-0 px-3 py-1.5 bg-black/75 text-white text-[11px] truncate">
                        {img.alt}
                      </div>
                    )}
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Key Features */}
          {project.keyFeatures && project.keyFeatures.length > 0 && (
            <div className="p-5 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-md">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-muted)] mb-3">
                Key highlights
              </h3>
              <ul className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {project.keyFeatures.map((feat, i) => (
                  <li
                    key={i}
                    className="text-sm text-[var(--text-secondary)] flex items-start gap-2 leading-snug"
                  >
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] mt-2 shrink-0" />
                    <span>{feat}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {/* Description Markdown */}
          <div className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-md p-4 sm:p-6">
            <MarkdownContent content={project.description || ""} hideImages={images.length > 0} />
          </div>

          {/* Tags */}
          {project.tags && project.tags.length > 0 && (
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2 pt-2 text-xs text-[var(--text-muted)]">
              {project.tags.map((tag) => (
                <span key={tag} className="font-mono">
                  #{tag}
                </span>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Fullscreen Image Lightbox */}
      {activeImage && (
        <div
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4 cursor-zoom-out"
          onClick={() => setActiveImage(null)}
        >
          <button
            type="button"
            onClick={() => setActiveImage(null)}
            className="absolute top-4 right-4 min-h-[44px] min-w-[44px] inline-flex items-center justify-center p-2 rounded-md bg-white/10 hover:bg-white/20 text-white"
            aria-label="Close image preview"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={activeImage}
            alt="Full preview"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[88vh] rounded-md border border-[var(--border-hairline)] shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
