import React, { useState, useEffect, useRef } from "react";
import { X, Upload, Check, AlertCircle, Edit, Play, ExternalLink } from "lucide-react";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { Showcase } from "../types";

interface ShowcaseModalProps {
  uid: string;
  studentName: string;
  isOwner: boolean;
  onClose: () => void;
}

export default function ShowcaseModal({
  uid,
  studentName,
  isOwner,
  onClose,
}: ShowcaseModalProps) {
  const [html, setHtml] = useState<string>("");
  const [css, setCss] = useState<string>("");
  const [loading, setLoading] = useState<boolean>(true);
  const [saving, setSaving] = useState<boolean>(false);
  const [tab, setTab] = useState<"preview" | "edit">(isOwner ? "edit" : "preview");
  const [mobileCodeLang, setMobileCodeLang] = useState<"html" | "css">("html");
  const [uploadError, setUploadError] = useState<string>("");
  const [successMsg, setSuccessMsg] = useState<string>("");

  const fileInputHtmlRef = useRef<HTMLInputElement>(null);
  const fileInputCssRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  useEffect(() => {
    async function loadShowcase() {
      try {
        setLoading(true);
        const docRef = doc(db, "showcases", uid);
        const docSnap = await getDoc(docRef);
        if (docSnap.exists()) {
          const data = docSnap.data() as Showcase;
          setHtml(data.html || "");
          setCss(data.css || "");
        } else {
          setHtml(`<!-- Custom Showcase for ${studentName} -->
<div class="card">
  <h1>Welcome to my space</h1>
  <p>Modify this HTML and CSS or upload your files!</p>
  <button id="click-btn">Click me</button>
</div>

<script>
  document.getElementById('click-btn').addEventListener('click', () => {
    alert('Hello from ${studentName}\\'s custom script!');
  });
</script>`);
          setCss(`body {
  font-family: 'Times New Roman', serif;
  background-color: #FFFFFF;
  color: #111111;
  display: flex;
  justify-content: center;
  align-items: center;
  min-height: 100vh;
  margin: 0;
}
.card {
  border: 1px solid #111111;
  padding: 40px;
  background: #F4C430;
  box-shadow: 4px 4px 0px 0px #111111;
  max-width: 400px;
  text-align: center;
}
h1 {
  margin-top: 0;
  font-size: 28px;
}
button {
  background: #111111;
  color: #FFFFFF;
  border: none;
  padding: 10px 20px;
  cursor: pointer;
  font-weight: bold;
}
button:hover {
  background: #8A8A8A;
}`);
        }
      } catch (err) {
        console.error("Error loading showcase:", err);
      } finally {
        setLoading(false);
      }
    }
    loadShowcase();
  }, [uid, studentName]);

  const handleSave = async () => {
    try {
      setSaving(true);
      setUploadError("");
      setSuccessMsg("");

      const htmlSize = new Blob([html]).size;
      const cssSize = new Blob([css]).size;
      if (htmlSize > 500 * 1024 || cssSize > 500 * 1024) {
        throw new Error("File sizes must be under 500KB to ensure performance.");
      }

      await setDoc(doc(db, "showcases", uid), {
        uid,
        html,
        css,
        updatedAt: new Date(),
      });
      setSuccessMsg("Showcase saved.");
      setTab("preview");
    } catch (err: any) {
      setUploadError(err.message || "Failed to save showcase.");
    } finally {
      setSaving(false);
    }
  };

  const handleFileUpload = (
    e: React.ChangeEvent<HTMLInputElement>,
    type: "html" | "css"
  ) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (
      type === "html" &&
      !file.name.endsWith(".html") &&
      file.type !== "text/html"
    ) {
      setUploadError("Please upload a valid .html file.");
      return;
    }
    if (
      type === "css" &&
      !file.name.endsWith(".css") &&
      file.type !== "text/css"
    ) {
      setUploadError("Please upload a valid .css file.");
      return;
    }
    if (file.size > 500 * 1024) {
      setUploadError("File exceeds 500KB limit.");
      return;
    }

    const reader = new FileReader();
    reader.onload = (event) => {
      const text = event.target?.result as string;
      if (type === "html") {
        setHtml(text);
      } else {
        setCss(text);
      }
      setUploadError("");
      setSuccessMsg(`${type.toUpperCase()} file loaded. Save to publish.`);
    };
    reader.readAsText(file);
  };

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

  const srcDoc = `
    <!DOCTYPE html>
    <html>
      <head>
        <style>${css}</style>
      </head>
      <body>
        ${html}
        ${anchorFixScript}
      </body>
    </html>
  `;

  return (
    <div
      className="fixed inset-0 bg-[#141413]/60 backdrop-blur-xs z-50 flex items-center justify-center p-0 sm:p-6"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[var(--bg-canvas)] w-full max-w-5xl h-[100dvh] sm:h-[88vh] border-0 sm:border border-[var(--border-hairline)] rounded-none sm:rounded-lg shadow-2xl flex flex-col overflow-hidden">
        {/* Header */}
        <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-surface)] px-4 sm:px-5 py-3 sm:py-4 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <span className="block text-[11px] font-medium uppercase tracking-[0.14em] text-[var(--text-muted)] mb-0.5 truncate">
              Personal HTML & CSS space
            </span>
            <h2 className="font-serif text-lg sm:text-2xl font-semibold text-[var(--text-primary)] truncate">
              {studentName}
            </h2>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <a
              href={`/showcase/${uid}`}
              target="_blank"
              rel="noopener noreferrer"
              className="min-h-[38px] inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 text-xs font-medium border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] rounded-md transition-colors"
            >
              <ExternalLink className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Open page</span>
              <span className="sm:hidden">Open</span>
            </a>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 border border-[var(--border-hairline)] hover:border-[var(--text-primary)] bg-[var(--bg-surface)] rounded-md transition-colors"
              aria-label="Close showcase editor"
            >
              <X className="w-4 h-4 text-[var(--text-primary)]" />
            </button>
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className="border-b border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 sm:px-5 py-2.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
            <button
              type="button"
              onClick={() => setTab("preview")}
              className={`min-h-[34px] px-3 sm:px-3.5 py-1.5 text-xs font-medium rounded inline-flex items-center gap-1.5 transition-colors ${
                tab === "preview"
                  ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                  : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Play className="w-3 h-3" />
              <span>Live preview</span>
            </button>
            {isOwner && (
              <button
                type="button"
                onClick={() => setTab("edit")}
                className={`min-h-[34px] px-3 sm:px-3.5 py-1.5 text-xs font-medium rounded inline-flex items-center gap-1.5 transition-colors ${
                  tab === "edit"
                    ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                    : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                }`}
              >
                <Edit className="w-3 h-3" />
                <span>Edit source</span>
              </button>
            )}
          </div>

          {tab === "edit" && (
            <div className="md:hidden inline-flex rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] p-0.5">
              <button
                type="button"
                onClick={() => setMobileCodeLang("html")}
                className={`min-h-[34px] px-3 py-1 text-xs font-mono font-medium rounded transition-colors ${
                  mobileCodeLang === "html"
                    ? "bg-[var(--bg-accent-soft)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                HTML
              </button>
              <button
                type="button"
                onClick={() => setMobileCodeLang("css")}
                className={`min-h-[34px] px-3 py-1 text-xs font-mono font-medium rounded transition-colors ${
                  mobileCodeLang === "css"
                    ? "bg-[var(--bg-accent-soft)] text-[var(--text-primary)]"
                    : "text-[var(--text-muted)]"
                }`}
              >
                CSS
              </button>
            </div>
          )}

          <span className="hidden sm:inline text-xs text-[var(--text-muted)] font-medium">
            {isOwner ? "Owner mode" : "Viewer mode"}
          </span>
        </div>

        {/* Content Body */}
        <div className="flex-1 flex overflow-hidden min-h-0">
          {loading ? (
            <div className="flex-1 flex items-center justify-center text-sm text-[var(--text-muted)]">
              Loading showcase...
            </div>
          ) : tab === "preview" ? (
            <div className="flex-1 bg-white relative">
              <iframe
                title="Student Showcase"
                srcDoc={srcDoc}
                sandbox="allow-scripts allow-popups allow-popups-to-escape-sandbox"
                className="w-full h-full border-0 bg-white"
              />
            </div>
          ) : (
            <div className="flex-1 flex flex-col md:flex-row overflow-hidden min-h-0">
              {/* HTML Editor */}
              <div
                className={`flex-1 flex-col border-b md:border-b-0 md:border-r border-[var(--border-hairline)] overflow-hidden min-h-0 ${
                  mobileCodeLang === "html" ? "flex" : "hidden md:flex"
                }`}
              >
                <div className="px-4 py-2.5 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">HTML</span>
                  <label className="min-h-[32px] text-xs font-medium bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] px-2.5 py-1 rounded cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                    <Upload className="w-3 h-3" />
                    <span>Upload .html</span>
                    <input
                      type="file"
                      ref={fileInputHtmlRef}
                      onChange={(e) => handleFileUpload(e, "html")}
                      accept=".html"
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  value={html}
                  onChange={(e) => setHtml(e.target.value)}
                  className="flex-1 p-4 font-mono text-xs bg-[#141413] text-[#FAF9F6] outline-none resize-none overflow-y-auto leading-relaxed"
                  placeholder="<!-- Write custom HTML here -->"
                />
              </div>

              {/* CSS Editor */}
              <div
                className={`flex-1 flex-col overflow-hidden min-h-0 ${
                  mobileCodeLang === "css" ? "flex" : "hidden md:flex"
                }`}
              >
                <div className="px-4 py-2.5 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex items-center justify-between shrink-0">
                  <span className="text-xs font-medium text-[var(--text-secondary)]">CSS</span>
                  <label className="min-h-[32px] text-xs font-medium bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] px-2.5 py-1 rounded cursor-pointer inline-flex items-center gap-1.5 transition-colors">
                    <Upload className="w-3 h-3" />
                    <span>Upload .css</span>
                    <input
                      type="file"
                      ref={fileInputCssRef}
                      onChange={(e) => handleFileUpload(e, "css")}
                      accept=".css"
                      className="hidden"
                    />
                  </label>
                </div>
                <textarea
                  value={css}
                  onChange={(e) => setCss(e.target.value)}
                  className="flex-1 p-4 font-mono text-xs bg-[#141413] text-[#FAF9F6] outline-none resize-none overflow-y-auto leading-relaxed"
                  placeholder="/* Write custom CSS here */"
                />
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        {(uploadError || successMsg || tab === "edit") && (
          <div className="border-t border-[var(--border-hairline)] px-4 sm:px-5 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex flex-wrap items-center justify-between bg-[var(--bg-surface)] gap-2.5 shrink-0">
            <div className="flex items-center gap-2 min-w-0">
              {uploadError && (
                <div className="text-red-700 dark:text-red-300 text-xs flex items-center gap-1.5 font-medium">
                  <AlertCircle className="w-4 h-4 shrink-0 text-red-700 dark:text-red-400" />
                  <span>{uploadError}</span>
                </div>
              )}
              {successMsg && (
                <div className="text-emerald-700 dark:text-emerald-300 text-xs flex items-center gap-1.5 font-medium">
                  <Check className="w-4 h-4 shrink-0 text-emerald-700 dark:text-emerald-400" />
                  <span>{successMsg}</span>
                </div>
              )}
              {!uploadError && !successMsg && tab === "edit" && (
                <span className="hidden sm:inline text-xs text-[var(--text-muted)]">
                  Edit your HTML and CSS directly or upload static files (500KB max).
                </span>
              )}
            </div>

            {tab === "edit" && (
              <button
                type="button"
                onClick={handleSave}
                disabled={saving}
                className="w-full sm:w-auto min-h-[40px] bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] px-5 py-2 text-xs font-medium disabled:opacity-50 transition-colors rounded-md"
              >
                {saving ? "Saving..." : "Save & preview"}
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}