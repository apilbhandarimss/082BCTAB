import React, { useEffect, useState } from "react";
import { Calendar, Github, ExternalLink, ChevronDown, ChevronUp, ArrowUpRight, Layers } from "lucide-react";
import { collection, getDocs, query, orderBy } from "firebase/firestore";
import { db } from "../lib/firebase";
import { Project, UserProfile } from "../types";
import MarkdownContent, { stripMarkdownSyntax } from "./MarkdownContent";
import ProjectDetailModal from "./ProjectDetailModal";

export default function AboutView() {
  const [projects, setProjects] = useState<Project[]>([]);
  const [profilesMap, setProfilesMap] = useState<Record<string, UserProfile>>({});
  const [loading, setLoading] = useState<boolean>(true);
  const [expandedLogs, setExpandedLogs] = useState<Record<string, boolean>>({});
  const [selectedProject, setSelectedProject] = useState<Project | null>(null);

  useEffect(() => {
    async function loadTimelineData() {
      try {
        setLoading(true);

        const usersSnap = await getDocs(collection(db, "users")).catch(() => null);
        if (usersSnap) {
          const usersDictionary: Record<string, UserProfile> = {};
          usersSnap.forEach((uDoc) => {
            usersDictionary[uDoc.id] = { uid: uDoc.id, ...uDoc.data() } as UserProfile;
          });
          setProfilesMap(usersDictionary);
        }

        const projectsRef = collection(db, "projects");
        const q = query(projectsRef, orderBy("date", "desc"));
        const snapshot = await getDocs(q);
        const list: Project[] = [];
        snapshot.forEach((docSnap) => {
          list.push({ id: docSnap.id, ...docSnap.data() } as Project);
        });
        setProjects(list);
      } catch (err: any) {
        if (err?.code !== "permission-denied") {
          console.error("Error loading timeline metrics:", err);
        }
      } finally {
        setLoading(false);
      }
    }
    loadTimelineData();
  }, []);

  const toggleLog = (id: string) => {
    setExpandedLogs((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  return (
    <div className="max-w-6xl mx-auto py-8 sm:py-12 px-4 sm:px-6 text-[var(--text-primary)] animate-view-enter">
      {/* Institutional Overview */}
      <section className="bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-md p-5 sm:p-10 mb-10 sm:mb-14">
        <span className="block text-xs font-medium uppercase tracking-[0.14em] text-[var(--text-muted)] mb-3">
          Department archive
        </span>

        <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[var(--text-primary)] leading-tight tracking-tight mb-5">
          Department of Computer Engineering{" "}
          <span className="text-[var(--accent-ink)] font-normal italic">(BCT)</span>
        </h2>

        <p className="text-sm sm:text-base text-[var(--text-secondary)] leading-relaxed max-w-3xl mb-8">
          Pulchowk Campus, the central engineering hub of Tribhuvan University, hosts the Bachelor of Computer Engineering program. This portal serves as our batch record—bringing student work, coursework timelines, and campus milestones into one organized space.
        </p>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6 sm:gap-10 border-t border-[var(--border-hairline)] pt-6">
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)] mb-2">
              Focus areas
            </h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Alongside core computer science theory and systems engineering, students in the batch build across embedded hardware, machine learning, distributed backends, and interactive web applications.
            </p>
          </div>
          <div>
            <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--text-primary)] mb-2">
              Living yearbook
            </h3>
            <p className="text-sm text-[var(--text-secondary)] leading-relaxed">
              Every project listed below is linked directly to its author and collaborators, making it straightforward to explore how work across the class has evolved semester by semester.
            </p>
          </div>
        </div>
      </section>

      {/* Project Timeline Header */}
      <div className="border-b border-[var(--border-hairline)] pb-3 mb-10 flex flex-wrap justify-between items-end gap-3">
        <div>
          <span className="block text-xs font-medium uppercase tracking-[0.14em] text-[var(--text-muted)] mb-1">
            Batch log
          </span>
          <h3 className="font-serif text-2xl font-semibold text-[var(--text-primary)]">
            Chronological project timeline
          </h3>
        </div>
        <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums">
          {projects.length} {projects.length === 1 ? "project" : "projects"} logged
        </span>
      </div>

      {/* Timeline */}
      {loading ? (
        <div className="py-16 text-center text-sm text-[var(--text-muted)]">
          Loading project timeline...
        </div>
      ) : projects.length === 0 ? (
        <div className="py-14 border border-dashed border-[var(--border-hairline)] rounded-md text-center text-sm text-[var(--text-muted)] bg-[var(--bg-surface)]">
          No projects have been submitted yet.
        </div>
      ) : (
        <div className="relative border-l border-[var(--border-hairline)] pl-5 sm:pl-8 ml-1.5 sm:ml-2 space-y-6">
          {projects.map((project) => {
            const isDeepDiveMode = project.displayMode === "deep-dive";
            const isExpanded = !!expandedLogs[project.id];
            const sourceUrl = project.githubUrl || project.githubLink;
            const ownerProfile = profilesMap[project.ownerUid];

            const associatedCollaborators =
              project.collaborators
                ?.map((uid) => profilesMap[uid])
                .filter(Boolean) || [];

            return (
              <div key={project.id} className="relative group min-w-0">
                <div
                  className={`absolute -left-[25px] sm:-left-[37px] top-6 w-2.5 h-2.5 rounded-full border-2 transition-colors ${
                    isDeepDiveMode
                      ? "border-[var(--accent)] bg-[var(--accent)]"
                      : "border-[var(--text-primary)] bg-[var(--bg-canvas)] group-hover:bg-[var(--text-primary)]"
                  }`}
                />

                <div className="border border-[var(--border-hairline)] hover:border-[var(--text-primary)] bg-[var(--bg-surface)] rounded-md p-4 sm:p-6 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pb-3 border-b border-[var(--border-soft)] mb-3">
                    <div className="flex flex-wrap items-center gap-2.5">
                      <button
                        type="button"
                        onClick={() => setSelectedProject(project)}
                        className="font-serif text-lg font-semibold text-[var(--text-primary)] hover:underline decoration-[var(--accent)] underline-offset-4 text-left"
                      >
                        {project.title}
                      </button>
                      {isDeepDiveMode && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-[var(--text-secondary)]">
                          <Layers className="w-3 h-3 text-[var(--accent)]" />
                          Deep dive
                        </span>
                      )}
                    </div>

                    <div className="flex items-center gap-1.5 text-xs font-mono text-[var(--text-muted)] tabular-nums">
                      <Calendar className="w-3.5 h-3.5" />
                      <span>{project.date}</span>
                    </div>
                  </div>

                  <div className="mb-4">
                    {isExpanded ? (
                      <MarkdownContent content={project.description || ""} />
                    ) : (
                      <p className="text-sm text-[var(--text-secondary)] leading-relaxed line-clamp-2">
                        {stripMarkdownSyntax(project.description || "")}
                      </p>
                    )}

                    {project.description && project.description.length > 120 && (
                      <button
                        type="button"
                        onClick={() => toggleLog(project.id)}
                        className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-[var(--text-primary)] hover:text-[var(--accent-ink)] transition-colors"
                      >
                        {isExpanded ? (
                          <>
                            <span>Show less</span>
                            <ChevronUp className="w-3.5 h-3.5" />
                          </>
                        ) : (
                          <>
                            <span>Expand notes</span>
                            <ChevronDown className="w-3.5 h-3.5" />
                          </>
                        )}
                      </button>
                    )}
                  </div>

                  {associatedCollaborators.length > 0 && (
                    <div className="mb-4 flex flex-wrap items-center gap-2">
                      <span className="text-xs text-[var(--text-muted)]">Contributors:</span>
                      {associatedCollaborators.map((member) => (
                        <div
                          key={member.uid}
                          className="inline-flex items-center gap-1.5 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] px-2 py-0.5 rounded text-xs text-[var(--text-primary)]"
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

                  {isDeepDiveMode &&
                    project.keyFeatures &&
                    project.keyFeatures.length > 0 &&
                    isExpanded && (
                      <div className="mb-4 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-md p-4">
                        <span className="block text-xs font-semibold text-[var(--text-muted)] mb-2">
                          Key highlights
                        </span>
                        <ul className="grid grid-cols-1 md:grid-cols-2 gap-x-6 gap-y-1.5 text-xs text-[var(--text-secondary)]">
                          {project.keyFeatures.map((feat: string, i: number) => (
                            <li key={i} className="flex items-start gap-2">
                              <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)] mt-1.5 shrink-0" />
                              <span>{feat}</span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}

                  <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[var(--border-soft)] pt-3 text-xs">
                    <div className="flex items-center gap-2">
                      <img
                        src={
                          ownerProfile?.photoURL ||
                          `https://api.dicebear.com/7.x/identicon/svg?seed=${project.ownerUid || project.ownerName}`
                        }
                        alt={project.ownerName}
                        referrerPolicy="no-referrer"
                        className="w-5 h-5 rounded-sm border border-[var(--border-hairline)] object-cover"
                      />
                      <span className="font-medium text-[var(--text-primary)]">{project.ownerName}</span>
                    </div>

                    <div className="flex flex-wrap items-center gap-4">
                      {sourceUrl && (
                        <a
                          href={sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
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
                          className="inline-flex items-center gap-1 font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)] transition-colors"
                        >
                          <ExternalLink className="w-3.5 h-3.5 text-[var(--accent)]" />
                          <span>Demo</span>
                        </a>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedProject(project)}
                        className="inline-flex items-center gap-1 font-medium text-[var(--text-primary)] hover:text-[var(--accent-ink)] transition-colors"
                      >
                        <span>Details</span>
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {selectedProject && (
        <ProjectDetailModal
          project={selectedProject}
          profilesMap={profilesMap}
          onClose={() => setSelectedProject(null)}
        />
      )}
    </div>
  );
}