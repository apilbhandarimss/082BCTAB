import React, { useEffect, useState } from "react";
import {
  Star,
  TrendingUp,
  Calendar,
  Search,
  RefreshCw,
  ExternalLink,
  Github,
  ArrowUpRight,
  Layers,
} from "lucide-react";
import { collection, getDocs, doc, updateDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { Project, UserProfile } from "../types";
import { calculateProjectScore } from "../utils/helpers";
import { extractMarkdownImages, stripMarkdownSyntax } from "./MarkdownContent";
import ProjectDetailModal from "./ProjectDetailModal";

interface ExploreViewProps {
  currentUserUid: string;
  isAuthenticated?: boolean;
  onOpenAuth?: () => void;
}

type SortType = "weighted" | "stars" | "recent";

export default function ExploreView({
  currentUserUid,
  isAuthenticated = true,
  onOpenAuth,
}: ExploreViewProps) {
  const [projects, setProjects] = useState<Project[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, UserProfile>>({});
  const [loading, setLoading] = useState(true);
  const [sortMethod, setSortMethod] = useState<SortType>("weighted");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedTag, setSelectedTag] = useState<string | null>(null);
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(null);
  const [featuredTilt, setFeaturedTilt] = useState<{ rx: number; ry: number }>({ rx: 0, ry: 0 });

  const loadProjects = async () => {
    try {
      setLoading(true);
      const [projSnap, usersSnap] = await Promise.all([
        getDocs(collection(db, "projects")),
        getDocs(collection(db, "users")).catch(() => null),
      ]);

      const list: Project[] = [];
      projSnap.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as Project);
      });
      setProjects(list);

      if (usersSnap) {
        const map: Record<string, UserProfile> = {};
        usersSnap.forEach((uDoc) => {
          map[uDoc.id] = { uid: uDoc.id, ...uDoc.data() } as UserProfile;
        });
        setProfilesMap(map);
      }
    } catch (err: any) {
      if (err?.code !== "permission-denied") {
        console.error("Error loading explore projects:", err);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProjects();
  }, []);

  const handleToggleStar = async (project: Project) => {
    if (!isAuthenticated || !currentUserUid) {
      onOpenAuth?.();
      return;
    }
    try {
      const isStarred = (project.starredBy || []).includes(currentUserUid);
      const nextStarredBy = isStarred
        ? (project.starredBy || []).filter((uid) => uid !== currentUserUid)
        : [...(project.starredBy || []), currentUserUid];

      const nextStars = nextStarredBy.length;

      setProjects((prev) =>
        prev.map((p) =>
          p.id === project.id
            ? { ...p, starredBy: nextStarredBy, stars: nextStars }
            : p
        )
      );

      const projRef = doc(db, "projects", project.id);
      await updateDoc(projRef, {
        starredBy: nextStarredBy,
        stars: nextStars,
      });
    } catch (err) {
      console.error("Error toggling star:", err);
      loadProjects();
    }
  };

  const allTags = Array.from(
    new Set<string>(projects.flatMap((p) => p.tags || []))
  ).filter((tag) => tag.length > 0);

  const filteredProjects = projects
    .filter((p) => {
      const q = searchQuery.toLowerCase();
      const matchesSearch =
        (p.title || "").toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q) ||
        (p.ownerName || "").toLowerCase().includes(q) ||
        (p.tags || []).some((t) => t.toLowerCase().includes(q));
      const matchesTag = !selectedTag || (p.tags || []).includes(selectedTag);
      return matchesSearch && matchesTag;
    })
    .sort((a, b) => {
      if (sortMethod === "stars") {
        return (b.stars || 0) - (a.stars || 0);
      }
      if (sortMethod === "recent") {
        return new Date(b.date).getTime() - new Date(a.date).getTime();
      }
      const scoreA = calculateProjectScore(a.stars || 0, a.createdAt);
      const scoreB = calculateProjectScore(b.stars || 0, b.createdAt);
      return scoreB - scoreA;
    });

  const activeProject = selectedProjectId
    ? projects.find((p) => p.id === selectedProjectId) || null
    : null;

  const featuredProject = filteredProjects[0] || null;
  const remainingProjects = filteredProjects.slice(1);

  return (
    <div className="max-w-6xl mx-auto py-8 sm:py-12 px-4 sm:px-6 text-[var(--text-primary)] animate-view-enter">
      {/* Header */}
      <div className="border-b border-[var(--border-hairline)] pb-6 mb-6 sm:mb-8 flex flex-wrap gap-4 items-end justify-between">
        <div>
          <span className="block text-xs font-medium uppercase tracking-[0.14em] text-[var(--text-muted)] mb-2">
            Project showcase
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[var(--text-primary)] tracking-tight">
            Student builds and research
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-1.5 max-w-2xl">
            Browse coursework, side projects, and experiments submitted by the batch. Click any entry to read the full write-up.
          </p>
        </div>

        <button
          type="button"
          onClick={loadProjects}
          className="inline-flex items-center gap-2 px-3 py-2 border border-[var(--border-hairline)] hover:border-[var(--text-primary)] bg-[var(--bg-surface)] rounded-md text-xs font-medium text-[var(--text-primary)] transition-colors"
          title="Refresh submissions"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {/* Controls */}
      <div className="mb-10 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-md p-4 sm:p-5 space-y-4">
        <div className="flex flex-col lg:flex-row gap-3">
          <div className="flex-1 relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-[var(--text-muted)]" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by project title, author, or topic..."
              className="w-full pl-9 pr-3 py-2 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-md text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--text-primary)] focus:bg-[var(--bg-surface)] transition-colors"
            />
          </div>

          <div className="grid grid-cols-3 sm:inline-flex w-full sm:w-auto rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] p-1 self-start">
            <button
              type="button"
              onClick={() => setSortMethod("weighted")}
              className={`min-h-[38px] px-2 sm:px-3 py-1.5 rounded text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                sortMethod === "weighted"
                  ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <TrendingUp className="w-3.5 h-3.5 shrink-0" />
              <span>Trending</span>
            </button>
            <button
              type="button"
              onClick={() => setSortMethod("stars")}
              className={`min-h-[38px] px-2 sm:px-3 py-1.5 rounded text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                sortMethod === "stars"
                  ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Star className="w-3.5 h-3.5 shrink-0" />
              <span className="sm:hidden">Starred</span>
              <span className="hidden sm:inline">Most starred</span>
            </button>
            <button
              type="button"
              onClick={() => setSortMethod("recent")}
              className={`min-h-[38px] px-2 sm:px-3 py-1.5 rounded text-xs font-medium transition-colors inline-flex items-center justify-center gap-1.5 whitespace-nowrap ${
                sortMethod === "recent"
                  ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Calendar className="w-3.5 h-3.5 shrink-0" />
              <span>Recent</span>
            </button>
          </div>
        </div>

        {allTags.length > 0 && (
          <div className="border-t border-[var(--border-hairline)] pt-3 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs">
            <span className="text-[var(--text-muted)] font-medium">Filter:</span>
            <button
              type="button"
              onClick={() => setSelectedTag(null)}
              className={`transition-colors ${
                !selectedTag
                  ? "font-semibold text-[var(--text-primary)] underline decoration-[var(--accent)] underline-offset-4"
                  : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              }`}
            >
              All topics
            </button>
            {allTags.map((tag) => (
              <button
                key={tag}
                type="button"
                onClick={() => setSelectedTag(tag === selectedTag ? null : tag)}
                className={`font-mono transition-colors ${
                  selectedTag === tag
                    ? "font-semibold text-[var(--text-primary)] underline decoration-[var(--accent)] underline-offset-4"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                #{tag}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Feed */}
      {loading ? (
        <div className="py-16 text-center text-sm text-[var(--text-muted)]">
          Loading project submissions...
        </div>
      ) : filteredProjects.length === 0 ? (
        <div className="py-16 text-center text-sm text-[var(--text-muted)] border border-dashed border-[var(--border-hairline)] rounded-md bg-[var(--bg-surface)]">
          No projects match your current filter.
        </div>
      ) : (
        <div className="space-y-6">
          {/* Lead Featured Submission with subtle 3D tilt */}
          {featuredProject && (() => {
            const images = extractMarkdownImages(featuredProject.description || "");
            const leadImage = images[0]?.url || null;
            const summaryText = stripMarkdownSyntax(featuredProject.description || "");
            const sourceUrl = featuredProject.githubUrl || featuredProject.githubLink;
            const ownerProfile = profilesMap[featuredProject.ownerUid];
            const collaborators = (featuredProject.collaborators || [])
              .map((uid) => profilesMap[uid])
              .filter(Boolean);
            const isStarred = (featuredProject.starredBy || []).includes(currentUserUid);

            return (
              <div style={{ perspective: "1200px" }}>
                <article
                  onClick={() => setSelectedProjectId(featuredProject.id)}
                  onPointerMove={(e) => {
                    if (e.pointerType !== "mouse") return;
                    const r = e.currentTarget.getBoundingClientRect();
                    const x = (e.clientX - r.left) / r.width - 0.5;
                    const y = (e.clientY - r.top) / r.height - 0.5;
                    setFeaturedTilt({
                      rx: Number((-y * 2.5).toFixed(2)),
                      ry: Number((x * 2.5).toFixed(2)),
                    });
                  }}
                  onPointerLeave={() => setFeaturedTilt({ rx: 0, ry: 0 })}
                  style={{
                    transform: `rotateX(${featuredTilt.rx}deg) rotateY(${featuredTilt.ry}deg)`,
                  }}
                  className="group cursor-pointer bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] rounded-md overflow-hidden transition-all duration-200 hover:shadow-[var(--card-shadow)]"
                >
                  <div className={`grid grid-cols-1 ${leadImage ? "lg:grid-cols-12" : ""}`}>
                    {leadImage && (
                      <div className="lg:col-span-5 aspect-[16/10] lg:aspect-auto bg-[var(--bg-subtle)] border-b lg:border-b-0 lg:border-r border-[var(--border-hairline)] overflow-hidden">
                        <img
                          src={leadImage}
                          alt={featuredProject.title}
                          referrerPolicy="no-referrer"
                          className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                        />
                      </div>
                    )}

                    <div
                      className={`${
                        leadImage ? "lg:col-span-7" : ""
                      } p-6 sm:p-8 flex flex-col justify-between gap-6`}
                    >
                      <div>
                        <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                          <div className="flex items-center gap-2.5 text-xs text-[var(--text-muted)]">
                            <span className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                              01
                            </span>
                            <span>·</span>
                            <span className="font-medium text-[var(--text-primary)]">
                              {sortMethod === "stars"
                                ? "Top starred"
                                : sortMethod === "recent"
                                ? "Latest submission"
                                : "Featured rank"}
                            </span>
                            {featuredProject.displayMode === "deep-dive" && (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1 text-[var(--text-primary)] font-medium">
                                  <Layers className="w-3 h-3 text-[var(--accent)]" />
                                  Deep dive
                                </span>
                              </>
                            )}
                          </div>

                          <div className="flex items-center gap-3">
                            <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
                              {featuredProject.date}
                            </span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleStar(featuredProject);
                              }}
                              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md border text-xs font-medium tabular-nums transition-colors ${
                                isStarred
                                  ? "bg-[var(--bg-accent-soft)] border-[var(--accent)] text-[var(--text-primary)]"
                                  : "bg-[var(--bg-canvas)] border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)]"
                              }`}
                            >
                              <Star
                                className={`w-3.5 h-3.5 ${
                                  isStarred
                                    ? "fill-[var(--accent)] text-[var(--accent)]"
                                    : "text-[var(--text-muted)]"
                                }`}
                              />
                              <span>{featuredProject.stars || 0}</span>
                            </button>
                          </div>
                        </div>

                        <h3 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight group-hover:underline decoration-[var(--accent)] underline-offset-4">
                          {featuredProject.title}
                        </h3>

                        <p className="mt-3 text-sm sm:text-[15px] text-[var(--text-secondary)] leading-relaxed line-clamp-3">
                          {summaryText}
                        </p>
                      </div>

                      <div className="pt-4 border-t border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-4">
                        <div className="flex items-center gap-2.5">
                          <img
                            src={
                              ownerProfile?.photoURL ||
                              `https://api.dicebear.com/7.x/identicon/svg?seed=${featuredProject.ownerUid || featuredProject.ownerName}`
                            }
                            alt={featuredProject.ownerName}
                            referrerPolicy="no-referrer"
                            className="w-7 h-7 rounded-md border border-[var(--border-hairline)] object-cover bg-[var(--bg-subtle)]"
                          />
                          <span className="text-xs font-medium text-[var(--text-primary)]">
                            {featuredProject.ownerName}
                          </span>
                          {collaborators.length > 0 && (
                            <span className="text-xs text-[var(--text-muted)]">
                              +{collaborators.length} collaborator
                              {collaborators.length > 1 ? "s" : ""}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-4 text-xs">
                          {sourceUrl && (
                            <a
                              href={sourceUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                            >
                              <Github className="w-3.5 h-3.5" />
                              <span>Source</span>
                            </a>
                          )}
                          {featuredProject.liveUrl && (
                            <a
                              href={featuredProject.liveUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              onClick={(e) => e.stopPropagation()}
                              className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                            >
                              <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" />
                              <span>Demo</span>
                            </a>
                          )}
                          <span className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)]">
                            <span>Read details</span>
                            <ArrowUpRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:translate-x-0.5 group-hover:-translate-y-0.5 transition-transform" />
                          </span>
                        </div>
                      </div>
                    </div>
                  </div>
                </article>
              </div>
            );
          })()}

          {/* Remaining Projects 2-Column Editorial Grid */}
          {remainingProjects.length > 0 && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              {remainingProjects.map((project, idx) => {
                const rank = idx + 2;
                const images = extractMarkdownImages(project.description || "");
                const previewImage = images[0]?.url || null;
                const summaryText = stripMarkdownSyntax(project.description || "");
                const sourceUrl = project.githubUrl || project.githubLink;
                const ownerProfile = profilesMap[project.ownerUid];
                const isStarred = (project.starredBy || []).includes(currentUserUid);

                return (
                  <article
                    key={project.id}
                    onClick={() => setSelectedProjectId(project.id)}
                    className="group cursor-pointer bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] rounded-md overflow-hidden flex flex-col justify-between transition-all duration-200 hover:-translate-y-0.5 hover:shadow-sm"
                  >
                    <div>
                      {previewImage && (
                        <div className="aspect-[16/9] bg-[var(--bg-subtle)] border-b border-[var(--border-hairline)] overflow-hidden">
                          <img
                            src={previewImage}
                            alt={project.title}
                            referrerPolicy="no-referrer"
                            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
                          />
                        </div>
                      )}

                      <div className="p-5 sm:p-6">
                        <div className="flex items-center justify-between gap-2 mb-3">
                          <div className="flex items-center gap-2 text-xs text-[var(--text-muted)]">
                            <span className="font-mono font-medium text-[var(--text-primary)] tabular-nums">
                              {String(rank).padStart(2, "0")}
                            </span>
                            <span>·</span>
                            <span className="font-mono tabular-nums">{project.date}</span>
                            {project.displayMode === "deep-dive" && (
                              <>
                                <span>·</span>
                                <span className="inline-flex items-center gap-1 text-[var(--text-primary)] font-medium">
                                  <Layers className="w-3 h-3 text-[var(--accent)]" />
                                  Deep dive
                                </span>
                              </>
                            )}
                          </div>

                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleStar(project);
                            }}
                            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border text-xs font-medium tabular-nums transition-colors ${
                              isStarred
                                ? "bg-[var(--bg-accent-soft)] border-[var(--accent)] text-[var(--text-primary)]"
                                : "bg-[var(--bg-canvas)] border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)]"
                            }`}
                          >
                            <Star
                              className={`w-3.5 h-3.5 ${
                                isStarred
                                  ? "fill-[var(--accent)] text-[var(--accent)]"
                                  : "text-[var(--text-muted)]"
                              }`}
                            />
                            <span>{project.stars || 0}</span>
                          </button>
                        </div>

                        <h3 className="font-serif text-xl font-semibold text-[var(--text-primary)] leading-snug group-hover:underline decoration-[var(--accent)] underline-offset-4">
                          {project.title}
                        </h3>

                        <p className="mt-2.5 text-sm text-[var(--text-secondary)] leading-relaxed line-clamp-3">
                          {summaryText}
                        </p>

                        {project.tags && project.tags.length > 0 && (
                          <div className="mt-4 flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-mono text-[var(--text-muted)]">
                            {project.tags.slice(0, 4).map((tag) => (
                              <span key={tag}>#{tag}</span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="px-6 py-3.5 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)]/70 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <img
                          src={
                            ownerProfile?.photoURL ||
                            `https://api.dicebear.com/7.x/identicon/svg?seed=${project.ownerUid || project.ownerName}`
                          }
                          alt={project.ownerName}
                          referrerPolicy="no-referrer"
                          className="w-6 h-6 rounded-sm border border-[var(--border-hairline)] object-cover bg-[var(--bg-subtle)] shrink-0"
                        />
                        <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                          {project.ownerName}
                        </span>
                      </div>

                      <div className="flex items-center gap-3 text-xs shrink-0">
                        {sourceUrl && (
                          <a
                            href={sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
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
                            onClick={(e) => e.stopPropagation()}
                            className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                          >
                            <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" />
                            <span>Demo</span>
                          </a>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>
      )}

      {activeProject && (
        <ProjectDetailModal
          project={activeProject}
          profilesMap={profilesMap}
          currentUserUid={currentUserUid}
          onToggleStar={handleToggleStar}
          onClose={() => setSelectedProjectId(null)}
        />
      )}
    </div>
  );
}