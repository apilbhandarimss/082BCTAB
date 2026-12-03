import React, { useState, useEffect } from "react";
import {
  Github,
  Linkedin,
  Globe,
  MessageSquare,
  Plus,
  Trash2,
  Code,
  UserX,
  X,
  Heading,
  Type,
  Columns,
  List,
  Minus,
  Link,
  Image,
  FileText,
  Users,
  Search,
  ArrowDownAZ,
  Check,
} from "lucide-react";
import {
  collection,
  getDocs,
  doc,
  setDoc,
  deleteDoc,
  query,
  where,
  getDoc,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { UserProfile, UserRole, Project } from "../types";
import ChatModal from "./ChatModal";
import ShowcaseModal from "./ShowcaseModal";
import MarkdownContent from "./MarkdownContent";

interface ProfilesViewProps {
  currentUserUid: string;
  currentUserProfile: UserProfile | null;
  currentUserRole: UserRole;
  onRefreshProfile: () => void;
  isAuthenticated?: boolean;
  onUnreadChange?: (count: number) => void;
}

function slugify(name: string) {
  return name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

const ROLE_LABELS: Record<UserRole, string> = {
  admin: "Admin",
  moderator: "Moderator",
  cr: "Class Representative",
  locus_cr: "LOCUS Representative",
  student: "Student",
};

export default function ProfilesView({
  currentUserUid,
  currentUserProfile,
  currentUserRole,
  onRefreshProfile,
  isAuthenticated = true,
  onUnreadChange,
}: ProfilesViewProps) {
  const [profiles, setProfiles] = useState<UserProfile[]>([]);
  const [roles, setRoles] = useState<Record<string, UserRole>>({});
  const [myProjects, setMyProjects] = useState<Project[]>([]);
  const [loading, setLoading] = useState(true);
  const [permissionDenied, setPermissionDenied] = useState(false);
  const [removingUid, setRemovingUid] = useState<string | null>(null);
  const [confirmRemoveUid, setConfirmRemoveUid] = useState<string | null>(null);
  const [confirmDeleteProjId, setConfirmDeleteProjId] = useState<string | null>(null);

  const [viewMode, setViewMode] = useState<"clan" | "my-profile">("clan");
  const [searchQuery, setSearchQuery] = useState("");
  const [sortAlpha, setSortAlpha] = useState(false);

  const [editName, setEditName] = useState("");
  const [editRoll, setEditRoll] = useState("");
  const [editBatch, setEditBatch] = useState("");
  const [editSkills, setEditSkills] = useState("");
  const [editGithub, setEditGithub] = useState("");
  const [editLinkedin, setEditLinkedin] = useState("");
  const [editWebsite, setEditWebsite] = useState("");
  const [editPhotoURL, setEditPhotoURL] = useState("");
  const [profileSavedMsg, setProfileSavedMsg] = useState("");

  const [addingProj, setAddingProj] = useState(false);
  const [newProjTitle, setNewProjTitle] = useState("");
  const [newProjDesc, setNewProjDesc] = useState("");
  const [newProjTags, setNewProjTags] = useState("");
  const [newProjDate, setNewProjDate] = useState("");
  const [newProjGithub, setNewProjGithub] = useState("");
  const [selectedCollaborators, setSelectedCollaborators] = useState<string[]>([]);
  const [projectEditorTab, setProjectEditorTab] = useState<"edit" | "preview">("edit");

  const [activeSandbox, setActiveSandbox] = useState<{ uid: string; name: string } | null>(null);
  const [fullscreenWebsite, setFullscreenWebsite] = useState<{ uid: string; name: string } | null>(null);
  const [htmlCode, setHtmlCode] = useState<string>("");
  const [cssCode, setCssCode] = useState<string>("");

  const [chatTarget, setChatTarget] = useState<{ uid: string; name: string } | null>(null);

  // Lock background scroll when modal is open in ProfilesView
  useEffect(() => {
    if (!addingProj && !fullscreenWebsite) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [addingProj, fullscreenWebsite]);

  const getDefaultHtml = (name: string, roll: string, batch: string) => `
<div class="hero">
  <div class="badge">Pulchowk Campus · BCT</div>
  <h1>${name}</h1>
  <p class="sub">${batch ? batch + " Batch" : "Bachelor of Computer Engineering"} ${roll ? "· Roll " + roll : ""}</p>
  <p class="desc">Student at IOE Pulchowk Campus, Department of Electronics and Computer Engineering.</p>
  <div class="links">
    <a href="#" class="btn">GitHub</a>
    <a href="#" class="btn">LinkedIn</a>
  </div>
</div>`;

  const getDefaultCss = () => `
* { box-sizing: border-box; margin: 0; padding: 0; }
body {
  font-family: 'Segoe UI', sans-serif;
  background: #0f0f0f;
  color: #f0f0f0;
  min-height: 100vh;
  display: flex;
  align-items: center;
  justify-content: center;
}
.hero {
  text-align: center;
  padding: 60px 40px;
  max-width: 600px;
}
.badge {
  display: inline-block;
  background: #1a1a1a;
  border: 1px solid #333;
  color: #888;
  font-size: 11px;
  letter-spacing: 0.15em;
  text-transform: uppercase;
  padding: 6px 16px;
  border-radius: 20px;
  margin-bottom: 24px;
}
h1 {
  font-size: 48px;
  font-weight: 700;
  letter-spacing: -1px;
  margin-bottom: 12px;
  background: linear-gradient(135deg, #fff 0%, #888 100%);
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
}
.sub {
  font-size: 14px;
  color: #666;
  margin-bottom: 20px;
  letter-spacing: 0.05em;
}
.desc {
  font-size: 15px;
  color: #999;
  line-height: 1.7;
  margin-bottom: 36px;
}
.links { display: flex; gap: 12px; justify-content: center; }
.btn {
  padding: 10px 28px;
  border: 1px solid #333;
  color: #ccc;
  text-decoration: none;
  font-size: 13px;
  border-radius: 4px;
  transition: all 0.2s;
}
.btn:hover { background: #1a1a1a; border-color: #555; color: #fff; }`;

  const loadProfiles = async () => {
    try {
      setLoading(true);
      setPermissionDenied(false);

      const usersSnap = await getDocs(collection(db, "users"));
      const usersList: UserProfile[] = [];
      usersSnap.forEach((docSnap) => {
        usersList.push({ uid: docSnap.id, ...docSnap.data() } as UserProfile);
      });
      setProfiles(usersList);

      try {
        const rolesSnap = await getDocs(collection(db, "roles"));
        const rolesMap: Record<string, UserRole> = {};
        rolesSnap.forEach((docSnap) => {
          rolesMap[docSnap.id] = docSnap.data().role as UserRole;
        });
        setRoles(rolesMap);
      } catch (roleErr: any) {
        if (roleErr?.code !== "permission-denied") {
          console.warn("Could not load roles:", roleErr);
        }
      }

      if (isAuthenticated && currentUserUid) {
        const projectsSnap = await getDocs(
          query(collection(db, "projects"), where("ownerUid", "==", currentUserUid))
        );
        const projs: Project[] = [];
        projectsSnap.forEach((docSnap) => {
          projs.push({ id: docSnap.id, ...docSnap.data() } as Project);
        });
        setMyProjects(projs);
      } else {
        setMyProjects([]);
      }
    } catch (err: any) {
      if (err?.code === "permission-denied") {
        setPermissionDenied(true);
      } else {
        console.error("Error loading profile elements:", err);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadProfiles();
    if (currentUserProfile) {
      setEditName(currentUserProfile.name || "");
      setEditRoll(currentUserProfile.rollNumber || "");
      setEditBatch(currentUserProfile.batchYear || "");
      setEditSkills((currentUserProfile.skills || []).join(", "));
      setEditGithub(currentUserProfile.socials?.github || "");
      setEditLinkedin(currentUserProfile.socials?.linkedin || "");
      setEditWebsite(currentUserProfile.socials?.website || "");
      setEditPhotoURL(currentUserProfile.photoURL || "");
    }
  }, [currentUserUid, currentUserProfile]);

  const handleToggleCollaborator = (uid: string) => {
    setSelectedCollaborators((prev) =>
      prev.includes(uid) ? prev.filter((id) => id !== uid) : [...prev, uid]
    );
  };

  const injectSyntax = (
    type: "heading" | "bold" | "list" | "table" | "rule" | "link" | "image"
  ) => {
    const textarea = document.getElementById("projectRichEditor") as HTMLTextAreaElement;
    if (!textarea) return;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    const selection = newProjDesc.substring(start, end);
    let result = "";
    switch (type) {
      case "heading":
        result = `## ${selection || "Section Heading"}\n`;
        break;
      case "bold":
        result = `**${selection || "Highlighted text"}**`;
        break;
      case "list":
        result = `\n* ${selection || "Key point"}\n* Second item\n`;
        break;
      case "table":
        result = `\n| Component | Details |\n| :--- | :--- |\n| Core | ${selection || "Description"} |\n`;
        break;
      case "rule":
        result = `\n---\n`;
        break;
      case "link":
        result = `[${selection || "Link text"}](https://github.com/)`;
        break;
      case "image":
        result = `![${selection || "Screenshot caption"}](https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe)`;
        break;
    }
    const output = newProjDesc.substring(0, start) + result + newProjDesc.substring(end);
    setNewProjDesc(output);
    setTimeout(() => {
      textarea.focus();
      textarea.setSelectionRange(start + result.length, start + result.length);
    }, 50);
  };

  const handleOpenShowcase = async (
    uid: string,
    name: string,
    openAsOwner: boolean,
    profile?: UserProfile
  ) => {
    if (openAsOwner) {
      setActiveSandbox({ uid, name });
      return;
    }
    try {
      const showcaseDoc = await getDoc(doc(db, "showcases", uid));
      let currentHtml = getDefaultHtml(
        profile?.name || name,
        profile?.rollNumber || "",
        profile?.batchYear || ""
      );
      let currentCss = getDefaultCss();

      if (showcaseDoc.exists()) {
        const data = showcaseDoc.data();
        currentHtml = data.html || currentHtml;
        currentCss = data.css || currentCss;
      }

      setHtmlCode(currentHtml);
      setCssCode(currentCss);
      setFullscreenWebsite({ uid, name });
    } catch (err) {
      console.error("Error getting showcase source data:", err);
    }
  };

  const handleVisitWebsite = (profile: UserProfile) => {
    window.open(`/${slugify(profile.name)}`, "_blank");
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setProfileSavedMsg("");
      const userRef = doc(db, "users", currentUserUid);
      const skillsArray = editSkills
        .split(",")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      const updatedProfile = {
        uid: currentUserUid,
        name: editName.trim(),
        email: currentUserProfile?.email || "",
        skills: skillsArray,
        rollNumber: editRoll.trim(),
        batchYear: editBatch.trim(),
        photoURL:
          editPhotoURL.trim() ||
          `https://api.dicebear.com/7.x/identicon/svg?seed=${currentUserUid}`,
        socials: {
          github: editGithub.trim(),
          linkedin: editLinkedin.trim(),
          website: editWebsite.trim(),
        },
      };
      await setDoc(userRef, updatedProfile, { merge: true });
      onRefreshProfile();
      await loadProfiles();
      setProfileSavedMsg("Profile updated.");
      setViewMode("clan");
    } catch (err) {
      console.error("Error saving profile details:", err);
    }
  };

  const handleAddProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProjTitle.trim() || !newProjDesc.trim()) return;
    try {
      const projId = `proj_${Date.now()}`;
      const tagsArray = newProjTags
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length > 0);
      await setDoc(doc(db, "projects", projId), {
        ownerUid: currentUserUid,
        ownerName: currentUserProfile?.name || "Student",
        ownerEmail: currentUserProfile?.email || "",
        title: newProjTitle.trim(),
        description: newProjDesc.trim(),
        tags: tagsArray,
        date: newProjDate || new Date().toISOString().split("T")[0],
        githubLink: newProjGithub.trim(),
        collaborators: selectedCollaborators,
        stars: 0,
        starredBy: [],
        createdAt: new Date(),
      });
      setNewProjTitle("");
      setNewProjDesc("");
      setNewProjTags("");
      setNewProjDate("");
      setNewProjGithub("");
      setSelectedCollaborators([]);
      setAddingProj(false);
      loadProfiles();
    } catch (err) {
      console.error("Error creating project:", err);
    }
  };

  const handleDeleteProject = async (projId: string) => {
    try {
      await deleteDoc(doc(db, "projects", projId));
      setConfirmDeleteProjId(null);
      loadProfiles();
    } catch (err) {
      console.error("Error deleting project reference:", err);
    }
  };

  const handleRemoveProfile = async (uid: string, email: string) => {
    setRemovingUid(uid);
    try {
      await setDoc(doc(db, "bannedEmails", email.toLowerCase()), {
        bannedBy: currentUserUid,
        bannedAt: new Date(),
      });
      await deleteDoc(doc(db, "users", uid));
      await deleteDoc(doc(db, "roles", uid));
      setConfirmRemoveUid(null);
      loadProfiles();
    } catch (err) {
      console.error("Error executing admin cleanup:", err);
    } finally {
      setRemovingUid(null);
    }
  };

  const getCombinedSrcDoc = () => {
    const anchorFixScript = `
<script>
  document.addEventListener("click", function (e) {
    var link = e.target.closest && e.target.closest("a[href]");
    if (!link) return;
    var href = (link.getAttribute("href") || "").trim();
    if (href.startsWith("#")) {
      e.preventDefault();
      var id = href.slice(1);
      if (id) {
        var target = document.getElementById(id);
        if (target) {
          target.scrollIntoView({ behavior: "smooth", block: "start" });
        }
      }
      return;
    }
    if (!href.startsWith("mailto:") && !href.startsWith("tel:") && !href.startsWith("javascript:")) {
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    }
  }, true);
</script>`;
    return `<!DOCTYPE html><html><head><style>${cssCode}</style></head><body>${htmlCode}${anchorFixScript}</body></html>`;
  };

  const displayedProfiles = profiles
    .filter((p) => {
      const q = searchQuery.toLowerCase();
      return (
        (p.name || "").toLowerCase().includes(q) ||
        (`${p.batchYear || ""}bct${p.rollNumber || ""}`).toLowerCase().includes(q) ||
        (p.skills || []).some((s) => s.toLowerCase().includes(q))
      );
    })
    .sort((a, b) => (sortAlpha ? (a.name || "").localeCompare(b.name || "") : 0));

  return (
    <div className="max-w-7xl mx-auto py-8 sm:py-12 px-4 sm:px-6 text-[var(--text-primary)] animate-view-enter">
      {/* Fullscreen Student Showcase Viewer */}
      {fullscreenWebsite && (
        <div className="fixed inset-0 z-50 h-[100dvh] bg-white flex flex-col">
          <div className="bg-[#141413] text-[#FAF9F6] px-4 sm:px-6 py-3 flex items-center justify-between gap-3 border-b border-[#2A2A28]">
            <p className="text-xs font-mono text-[#A6A39B] min-w-0 truncate">
              Personal page:{" "}
              <span className="text-[#FAF9F6] font-semibold">{fullscreenWebsite.name}</span>
            </p>
            <button
              type="button"
              onClick={() => setFullscreenWebsite(null)}
              className="min-h-[38px] shrink-0 bg-[#2A2A28] hover:bg-[#3A3A37] text-[#FAF9F6] px-3 py-1.5 rounded-md inline-flex items-center gap-1.5 text-xs font-medium"
            >
              <X className="w-3.5 h-3.5" />
              <span>Close</span>
            </button>
          </div>
          <iframe
            title="Student personal page"
            srcDoc={getCombinedSrcDoc()}
            sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
            className="w-full flex-1 border-none bg-white"
          />
        </div>
      )}

      {/* Add Project Modal */}
      {addingProj && (
        <div
          className="fixed inset-0 z-50 bg-[#141413]/60 backdrop-blur-xs flex items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setAddingProj(false);
          }}
        >
          <div className="bg-[var(--bg-canvas)] border-0 sm:border border-[var(--border-hairline)] w-full max-w-5xl shadow-2xl flex flex-col h-[100dvh] sm:h-auto sm:max-h-[90vh] rounded-none sm:rounded-lg overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] px-4 sm:px-6 py-3.5 sm:py-4 shrink-0">
              <div className="min-w-0">
                <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)]">
                  Add a project
                </h3>
                <p className="text-xs text-[var(--text-muted)] hidden sm:block">
                  Supports Markdown headings, lists, links, tables, and image URLs.
                </p>
              </div>
              <div className="flex items-center gap-2.5 ml-auto">
                <div className="inline-flex bg-[var(--bg-subtle)] p-0.5 rounded-md border border-[var(--border-hairline)] text-xs">
                  <button
                    type="button"
                    onClick={() => setProjectEditorTab("edit")}
                    className={`min-h-[34px] px-3 py-1 rounded font-medium transition-colors ${
                      projectEditorTab === "edit"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    Write
                  </button>
                  <button
                    type="button"
                    onClick={() => setProjectEditorTab("preview")}
                    className={`min-h-[34px] px-3 py-1 rounded font-medium transition-colors ${
                      projectEditorTab === "preview"
                        ? "bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-xs"
                        : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    }`}
                  >
                    Preview
                  </button>
                </div>
                <button
                  type="button"
                  onClick={() => setAddingProj(false)}
                  className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 border border-[var(--border-hairline)] rounded-md text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-primary)]"
                  aria-label="Close project editor"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            <form
              onSubmit={handleAddProject}
              className="flex-1 overflow-y-auto p-4 sm:p-6 pb-[max(1rem,env(safe-area-inset-bottom))] grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6"
            >
              <div
                className={`lg:col-span-2 space-y-4 ${
                  projectEditorTab === "preview" ? "hidden lg:block" : ""
                }`}
              >
                <div>
                  <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                    Project title
                  </label>
                  <input
                    type="text"
                    required
                    value={newProjTitle}
                    onChange={(e) => setNewProjTitle(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-[var(--border-hairline)] rounded-md focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none bg-[var(--bg-surface)]"
                    placeholder="e.g., Distributed File Sync CLI"
                  />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                      GitHub repository URL
                    </label>
                    <input
                      type="url"
                      value={newProjGithub}
                      onChange={(e) => setNewProjGithub(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-[var(--border-hairline)] rounded-md focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none bg-[var(--bg-surface)]"
                      placeholder="https://github.com/user/repo"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                      Completion date
                    </label>
                    <input
                      type="date"
                      value={newProjDate}
                      onChange={(e) => setNewProjDate(e.target.value)}
                      className="w-full px-3.5 py-2.5 border border-[var(--border-hairline)] rounded-md focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] outline-none bg-[var(--bg-surface)]"
                    />
                  </div>
                </div>

                <div>
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                    <label className="block text-xs font-medium text-[var(--text-secondary)]">
                      Description (Markdown)
                    </label>
                    <div className="flex flex-wrap gap-0.5 bg-[var(--bg-surface)] p-0.5 border border-[var(--border-hairline)] rounded-md">
                      <button
                        type="button"
                        onClick={() => injectSyntax("heading")}
                        title="Heading"
                        className="p-2 sm:p-1.5 hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] rounded"
                      >
                        <Heading className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => injectSyntax("bold")}
                        title="Bold"
                        className="p-2 sm:p-1.5 hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] rounded"
                      >
                        <Type className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => injectSyntax("list")}
                        title="Bullet list"
                        className="p-2 sm:p-1.5 hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] rounded"
                      >
                        <List className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => injectSyntax("table")}
                        title="Table"
                        className="p-2 sm:p-1.5 hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] rounded"
                      >
                        <Columns className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => injectSyntax("link")}
                        title="Link"
                        className="p-2 sm:p-1.5 hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] rounded"
                      >
                        <Link className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => injectSyntax("image")}
                        title="Image"
                        className="p-2 sm:p-1.5 hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] rounded"
                      >
                        <Image className="w-3.5 h-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => injectSyntax("rule")}
                        title="Divider"
                        className="p-2 sm:p-1.5 hover:bg-[var(--bg-subtle)] text-[var(--text-secondary)] rounded"
                      >
                        <Minus className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                  <textarea
                    id="projectRichEditor"
                    required
                    value={newProjDesc}
                    onChange={(e) => setNewProjDesc(e.target.value)}
                    className="w-full p-3.5 border border-[var(--border-hairline)] rounded-md focus:border-[var(--text-primary)] text-xs text-[var(--text-primary)] placeholder:text-[var(--text-muted)] h-48 resize-none outline-none bg-[var(--bg-surface)] font-mono leading-relaxed"
                    placeholder="Describe what you built, how it works, and any screenshots or links..."
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                    Technologies & tags (comma-separated)
                  </label>
                  <input
                    type="text"
                    value={newProjTags}
                    onChange={(e) => setNewProjTags(e.target.value)}
                    className="w-full px-3.5 py-2.5 border border-[var(--border-hairline)] rounded-md focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none bg-[var(--bg-surface)]"
                    placeholder="react, rust, embedded, python"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-4">
                <div className="border border-[var(--border-hairline)] rounded-md p-4 bg-[var(--bg-surface)] flex flex-col h-48">
                  <div className="flex items-center gap-1.5 border-b border-[var(--border-hairline)] pb-2 mb-2 shrink-0">
                    <Users className="w-3.5 h-3.5 text-[var(--text-muted)]" />
                    <span className="text-xs font-medium text-[var(--text-primary)]">
                      Tag collaborators
                    </span>
                  </div>
                  <div className="flex-1 overflow-y-auto space-y-1.5 pr-1">
                    {profiles
                      .filter((p) => p.uid !== currentUserUid)
                      .map((member) => {
                        const isChecked = selectedCollaborators.includes(member.uid);
                        return (
                          <label
                            key={member.uid}
                            className={`flex items-center justify-between p-2 rounded border transition-colors cursor-pointer ${
                              isChecked
                                ? "bg-[var(--bg-accent-soft)] border-[var(--accent)]"
                                : "bg-[var(--bg-canvas)] border-[var(--border-hairline)] hover:bg-[var(--bg-surface)]"
                            }`}
                          >
                            <div className="flex items-center gap-2 min-w-0">
                              <img
                                src={
                                  member.photoURL ||
                                  `https://api.dicebear.com/7.x/identicon/svg?seed=${member.uid}`
                                }
                                alt=""
                                referrerPolicy="no-referrer"
                                className="w-5 h-5 rounded-sm object-cover"
                              />
                              <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                                {member.name}
                              </span>
                            </div>
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleCollaborator(member.uid)}
                              className="accent-[var(--accent)] rounded w-3.5 h-3.5"
                            />
                          </label>
                        );
                      })}
                    {profiles.filter((p) => p.uid !== currentUserUid).length === 0 && (
                      <p className="text-xs text-[var(--text-muted)] text-center pt-6">
                        No other students found.
                      </p>
                    )}
                  </div>
                </div>

                <div className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex-1 flex flex-col rounded-md p-4 overflow-hidden min-h-[200px]">
                  {projectEditorTab === "edit" ? (
                    <div className="flex-1 flex flex-col justify-center items-center text-center text-[var(--text-muted)] p-4">
                      <FileText className="w-6 h-6 text-[var(--text-muted)] mb-2" />
                      <span className="text-xs font-medium">
                        Switch to Preview to inspect formatted Markdown
                      </span>
                    </div>
                  ) : (
                    <div className="flex-1 overflow-y-auto space-y-2">
                      <h4 className="font-serif text-base font-semibold text-[var(--text-primary)] border-b border-[var(--border-hairline)] pb-1.5">
                        {newProjTitle || "Untitled project"}
                      </h4>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        By {currentUserProfile?.name || "You"}
                        {selectedCollaborators.map(
                          (uid) =>
                            `, ${profiles.find((p) => p.uid === uid)?.name || ""}`
                        )}
                      </div>
                      <MarkdownContent content={newProjDesc || "Nothing written yet."} />
                    </div>
                  )}
                </div>
              </div>

              <div className="lg:col-span-3 flex justify-end gap-3 pt-4 border-t border-[var(--border-hairline)] shrink-0">
                <button
                  type="button"
                  onClick={() => setAddingProj(false)}
                  className="px-4 py-2 border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] text-xs font-medium rounded-md hover:border-[var(--text-primary)]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-6 py-2 bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] text-xs font-medium rounded-md"
                >
                  Publish project
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Page Header */}
      <div className="mb-8 flex flex-wrap gap-4 items-end justify-between border-b border-[var(--border-hairline)] pb-6">
        <div>
          <span className="block text-xs font-medium uppercase tracking-[0.14em] text-[var(--text-muted)] mb-2">
            Class directory
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[var(--text-primary)] tracking-tight">
            {viewMode === "clan" ? "Students & personal pages" : "My profile & projects"}
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-1.5">
            {viewMode === "clan"
              ? "Browse BCT 082 student profiles, open their custom HTML/CSS pages, or send a direct message."
              : "Update your directory details, manage your projects, and edit your custom showcase page."}
          </p>
        </div>

        {isAuthenticated && (
          <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-1">
            <button
              type="button"
              onClick={() => {
                setViewMode("clan");
                setActiveSandbox(null);
              }}
              className={`px-4 py-1.5 text-xs font-medium rounded transition-colors ${
                viewMode === "clan" && !activeSandbox
                  ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              Directory
            </button>
            <button
              type="button"
              onClick={() => setViewMode("my-profile")}
              className={`px-4 py-1.5 text-xs font-medium rounded transition-colors ${
                viewMode === "my-profile"
                  ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              My profile
            </button>
          </div>
        )}
      </div>

      {profileSavedMsg && viewMode === "clan" && (
        <div className="mb-6 px-4 py-2.5 bg-[var(--bg-surface)] border border-[var(--accent)] rounded-md flex items-center justify-between text-xs text-[var(--text-primary)]">
          <span className="inline-flex items-center gap-1.5 font-medium">
            <Check className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
            {profileSavedMsg}
          </span>
          <button
            type="button"
            onClick={() => setProfileSavedMsg("")}
            className="text-[var(--text-muted)] hover:text-[var(--text-primary)]"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Search & Sort Controls */}
      {viewMode === "clan" && (
        <div className="mb-6 sm:mb-8 flex flex-col sm:flex-row gap-3 items-stretch sm:items-center">
          <div className="relative flex-1 min-w-0">
            <Search className="w-4 h-4 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search classmates by name, roll number, or skill..."
              className="w-full pl-9 pr-3 py-2.5 border border-[var(--border-hairline)] rounded-md focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none bg-[var(--bg-surface)]"
            />
          </div>
          <button
            type="button"
            onClick={() => setSortAlpha((prev) => !prev)}
            className={`min-h-[42px] shrink-0 px-3.5 py-2.5 text-xs font-medium border rounded-md inline-flex items-center justify-center gap-1.5 transition-colors ${
              sortAlpha
                ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] border-[var(--btn-primary-bg)]"
                : "bg-[var(--bg-surface)] border-[var(--border-hairline)] text-[var(--text-primary)] hover:border-[var(--text-primary)]"
            }`}
          >
            <ArrowDownAZ className="w-4 h-4" />
            <span>{sortAlpha ? "Sorted A–Z" : "Sort A–Z"}</span>
          </button>
        </div>
      )}

      {/* Student Directory Grid */}
      {viewMode === "clan" && (
        <>
          {loading ? (
            <div className="text-center text-sm py-16 text-[var(--text-muted)]">
              Loading student directory...
            </div>
          ) : permissionDenied ? (
            <div className="text-center py-12 text-sm text-[var(--text-muted)] border border-dashed border-[var(--border-hairline)] rounded-md bg-[var(--bg-surface)] px-6">
              Public directory reads are blocked by Firestore security rules. Update{" "}
              <code className="font-mono text-xs text-[var(--text-primary)]">firestore.rules</code>{" "}
              to allow public reads on{" "}
              <code className="font-mono text-xs text-[var(--text-primary)]">users</code>,{" "}
              <code className="font-mono text-xs text-[var(--text-primary)]">roles</code>, and{" "}
              <code className="font-mono text-xs text-[var(--text-primary)]">showcases</code>.
            </div>
          ) : profiles.length === 0 ? (
            <div className="text-center py-12 text-sm text-[var(--text-muted)] border border-dashed border-[var(--border-hairline)] rounded-md bg-[var(--bg-surface)]">
              No student profiles found yet.
            </div>
          ) : displayedProfiles.length === 0 ? (
            <div className="text-center py-12 text-sm text-[var(--text-muted)] border border-dashed border-[var(--border-hairline)] rounded-md bg-[var(--bg-surface)]">
              No classmates match "{searchQuery}".
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {displayedProfiles.map((profile) => {
                const role = roles[profile.uid] || "student";
                const isMe = profile.uid === currentUserUid;
                const canRemove = currentUserRole === "admin" && !isMe;
                const isConfirmingRemove = confirmRemoveUid === profile.uid;

                return (
                  <div
                    key={profile.uid}
                    className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] rounded-md p-6 hover:border-[var(--text-primary)] transition-colors flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start gap-4 mb-4">
                        <img
                          src={
                            profile.photoURL ||
                            `https://api.dicebear.com/7.x/identicon/svg?seed=${profile.uid}`
                          }
                          alt={profile.name}
                          referrerPolicy="no-referrer"
                          className="w-12 h-12 rounded-md border border-[var(--border-hairline)] object-cover bg-[var(--bg-subtle)] shrink-0"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex items-baseline justify-between gap-2">
                            <h3 className="font-serif font-semibold text-lg text-[var(--text-primary)] leading-snug truncate">
                              {profile.name}
                            </h3>
                          </div>
                          <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-[var(--text-muted)]">
                            {profile.rollNumber && profile.batchYear ? (
                              <span className="font-mono tabular-nums">
                                {profile.batchYear}BCT{profile.rollNumber}
                              </span>
                            ) : (
                              <span>Profile incomplete</span>
                            )}
                            {role !== "student" && (
                              <>
                                <span aria-hidden="true">·</span>
                                <span className="font-medium text-[var(--accent-ink)]">
                                  {ROLE_LABELS[role] || role}
                                </span>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                      {profile.skills && profile.skills.length > 0 ? (
                        <p className="text-xs text-[var(--text-secondary)] leading-relaxed mb-5">
                          {profile.skills.join(" · ")}
                        </p>
                      ) : (
                        <p className="text-xs text-[var(--text-muted)] italic mb-5">
                          No skills listed yet.
                        </p>
                      )}
                    </div>

                    <div>
                      {(profile.socials?.github || profile.socials?.linkedin) && (
                        <div className="flex items-center gap-3 mb-4 border-t border-[var(--border-soft)] pt-3.5">
                          {profile.socials?.github && (
                            <a
                              href={`https://github.com/${profile.socials.github}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                            >
                              <Github className="w-3.5 h-3.5" />
                              <span>GitHub</span>
                            </a>
                          )}
                          {profile.socials?.linkedin && (
                            <a
                              href={`https://linkedin.com/in/${profile.socials.linkedin}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                            >
                              <Linkedin className="w-3.5 h-3.5" />
                              <span>LinkedIn</span>
                            </a>
                          )}
                        </div>
                      )}

                      <div
                        className={`grid gap-2 ${
                          isAuthenticated ? "grid-cols-2" : "grid-cols-1"
                        }`}
                      >
                        <button
                          type="button"
                          onClick={() => handleVisitWebsite(profile)}
                          className="min-h-[40px] bg-[var(--bg-canvas)] hover:bg-[var(--bg-subtle)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] py-2 px-3 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 rounded-md"
                        >
                          <Globe className="w-3.5 h-3.5 text-[var(--text-muted)] shrink-0" />
                          <span>Personal site</span>
                        </button>

                        {isAuthenticated &&
                          (!isMe ? (
                            <button
                              type="button"
                              onClick={() =>
                                setChatTarget({ uid: profile.uid, name: profile.name })
                              }
                              className="min-h-[40px] bg-[var(--btn-primary-bg)] hover:bg-[var(--btn-primary-hover)] text-[var(--btn-primary-text)] py-2 px-3 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 rounded-md"
                            >
                              <MessageSquare className="w-3.5 h-3.5 shrink-0" />
                              <span>Message</span>
                            </button>
                          ) : (
                            <button
                              type="button"
                              onClick={() => setViewMode("my-profile")}
                              className="min-h-[40px] border border-[var(--accent)] bg-[var(--bg-accent-soft)] hover:bg-[var(--bg-accent-hover)] text-[var(--text-primary)] flex items-center justify-center py-2 px-3 text-xs font-medium transition-colors rounded-md"
                            >
                              Edit profile
                            </button>
                          ))}
                      </div>

                      {isAuthenticated && canRemove && (
                        isConfirmingRemove ? (
                          <div className="mt-2 p-2.5 border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 rounded-md flex items-center justify-between gap-2 text-xs">
                            <span className="text-red-800 dark:text-red-200 font-medium truncate">
                              Remove {profile.name}?
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => setConfirmRemoveUid(null)}
                                className="px-2 py-1 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded text-[var(--text-secondary)]"
                              >
                                Cancel
                              </button>
                              <button
                                type="button"
                                disabled={removingUid === profile.uid}
                                onClick={() => handleRemoveProfile(profile.uid, profile.email)}
                                className="px-2 py-1 bg-red-700 text-white rounded font-medium"
                              >
                                Confirm
                              </button>
                            </div>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveUid(profile.uid)}
                            className="w-full mt-2 border border-red-300 dark:border-red-900/70 text-red-700 dark:text-red-300 hover:bg-red-50 dark:hover:bg-red-950/30 py-1.5 text-xs font-medium transition-colors flex items-center justify-center gap-1.5 rounded-md"
                          >
                            <UserX className="w-3.5 h-3.5" />
                            <span>Remove member</span>
                          </button>
                        )
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* My Profile Workspace */}
      {isAuthenticated && viewMode === "my-profile" && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8 bg-[var(--bg-surface)] p-4 sm:p-8 border border-[var(--border-hairline)] rounded-md animate-view-enter">
          <div className="lg:col-span-2">
            <div className="flex flex-wrap justify-between items-center gap-3 border-b border-[var(--border-hairline)] pb-4 mb-6">
              <div>
                <h3 className="font-serif text-xl font-semibold text-[var(--text-primary)]">
                  Profile details
                </h3>
                <p className="text-xs text-[var(--text-muted)] mt-0.5">
                  Visible in the class directory and on your projects.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  handleOpenShowcase(
                    currentUserUid,
                    currentUserProfile?.name || "My Space",
                    true,
                    currentUserProfile || undefined
                  )
                }
                className="w-full sm:w-auto min-h-[40px] bg-[var(--bg-accent-soft)] border border-[var(--accent)] text-[var(--text-primary)] text-xs font-medium px-3.5 py-2 inline-flex items-center justify-center gap-1.5 hover:bg-[var(--bg-accent-hover)] transition-colors rounded-md"
              >
                <Code className="w-3.5 h-3.5 text-[var(--accent-ink)]" />
                <span>Customize HTML/CSS Space</span>
              </button>
            </div>

            <form onSubmit={handleSaveProfile} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                    Full name
                  </label>
                  <input
                    type="text"
                    required
                    value={editName}
                    onChange={(e) => setEditName(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                    Profile photo URL
                  </label>
                  <input
                    type="text"
                    value={editPhotoURL}
                    onChange={(e) => setEditPhotoURL(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                    Roll number
                  </label>
                  <input
                    type="text"
                    value={editRoll}
                    onChange={(e) => setEditRoll(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] font-mono outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                    Batch year
                  </label>
                  <input
                    type="text"
                    value={editBatch}
                    onChange={(e) => setEditBatch(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] font-mono outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                  Skills & interests (comma-separated)
                </label>
                <input
                  type="text"
                  value={editSkills}
                  onChange={(e) => setEditSkills(e.target.value)}
                  className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] outline-none"
                  placeholder="C++, Embedded Systems, TypeScript, ML"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                    GitHub username
                  </label>
                  <input
                    type="text"
                    value={editGithub}
                    onChange={(e) => setEditGithub(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                    LinkedIn handle
                  </label>
                  <input
                    type="text"
                    value={editLinkedin}
                    onChange={(e) => setEditLinkedin(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] outline-none"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                    Website
                  </label>
                  <input
                    type="text"
                    value={editWebsite}
                    onChange={(e) => setEditWebsite(e.target.value)}
                    className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] focus:border-[var(--text-primary)] text-sm text-[var(--text-primary)] outline-none"
                  />
                </div>
              </div>

              <button
                type="submit"
                className="w-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] py-2.5 text-sm font-medium transition-colors rounded-md"
              >
                Save profile
              </button>
            </form>
          </div>

          <div className="flex flex-col border-t lg:border-t-0 lg:border-l border-[var(--border-hairline)] pt-6 lg:pt-0 lg:pl-8">
            <div className="flex justify-between items-center mb-5">
              <h3 className="font-serif text-xl font-semibold text-[var(--text-primary)]">
                My projects
              </h3>
              <button
                type="button"
                onClick={() => setAddingProj(true)}
                className="border border-[var(--text-primary)] bg-[var(--bg-surface)] text-[var(--text-primary)] px-3 py-1.5 text-xs font-medium rounded-md hover:bg-[var(--bg-canvas)] transition-colors inline-flex items-center gap-1"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>Add project</span>
              </button>
            </div>

            <div className="flex-1 overflow-y-auto max-h-[340px] space-y-2.5 pr-1">
              {myProjects.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] text-center py-10 border border-dashed border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)]">
                  No projects submitted yet.
                </div>
              ) : (
                myProjects.map((proj) => (
                  <div
                    key={proj.id}
                    className="p-3.5 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] rounded-md text-xs space-y-2"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-semibold text-[var(--text-primary)] truncate">
                          {proj.title}
                        </div>
                        <div className="text-[11px] font-mono text-[var(--text-muted)] mt-0.5 tabular-nums">
                          {proj.date}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmDeleteProjId(
                            confirmDeleteProjId === proj.id ? null : proj.id
                          )
                        }
                        className="text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 p-1.5 rounded transition-colors shrink-0"
                        title="Delete project"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>

                    {confirmDeleteProjId === proj.id && (
                      <div className="pt-2 border-t border-[var(--border-hairline)] flex items-center justify-between gap-2">
                        <span className="text-red-800 dark:text-red-300 font-medium">
                          Delete this project?
                        </span>
                        <div className="flex gap-1.5">
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteProjId(null)}
                            className="px-2 py-1 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded text-[var(--text-secondary)]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleDeleteProject(proj.id)}
                            className="px-2 py-1 bg-red-700 text-white rounded font-medium"
                          >
                            Delete
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {isAuthenticated && activeSandbox && (
        <ShowcaseModal
          uid={activeSandbox.uid}
          studentName={activeSandbox.name}
          isOwner={true}
          onClose={() => setActiveSandbox(null)}
        />
      )}

      {chatTarget && currentUserProfile && (
        <ChatModal
          currentUid={currentUserUid}
          currentName={currentUserProfile.name}
          currentUserRole={currentUserRole}
          targetUid={chatTarget.uid}
          targetName={chatTarget.name}
          onClose={() => setChatTarget(null)}
          onUnreadChange={onUnreadChange}
        />
      )}
    </div>
  );
}