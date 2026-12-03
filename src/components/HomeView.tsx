import React, { useEffect, useState } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { collection, getDocs } from "firebase/firestore";
import { db } from "../lib/firebase";

interface HomeViewProps {
  onNavigate: (tab: string) => void;
  isAuthenticated: boolean;
  onOpenAuth: () => void;
}

const imagesGlob = import.meta.glob("/pics/*.{png,jpg,jpeg,webp}", { eager: true });
const SLIDESHOW_IMAGES = Object.values(imagesGlob).map((mod: any) => mod.default || mod);

export default function HomeView({ onNavigate, isAuthenticated }: HomeViewProps) {
  const [stats, setStats] = useState({ students: 0, projects: 0, events: 0 });
  const [currentSlideIdx, setCurrentSlideIdx] = useState<number>(0);
  const [isFading, setIsFading] = useState<boolean>(false);
  const [tilt, setTilt] = useState<{ rx: number; ry: number; gx: number; gy: number }>({
    rx: 0,
    ry: 0,
    gx: 50,
    gy: 50,
  });
  const [isHoveringCard, setIsHoveringCard] = useState<boolean>(false);
  const [isHoveringStack, setIsHoveringStack] = useState<boolean>(false);
  const touchStartXRef = React.useRef<number | null>(null);

  const activeImages = SLIDESHOW_IMAGES.length > 0 ? SLIDESHOW_IMAGES : [];

  useEffect(() => {
    async function fetchStats() {
      try {
        const [usersSnap, projectsSnap, eventsSnap] = await Promise.all([
          getDocs(collection(db, "users")),
          getDocs(collection(db, "projects")),
          getDocs(collection(db, "events")),
        ]);
        setStats({ students: usersSnap.size, projects: projectsSnap.size, events: eventsSnap.size });
      } catch (err: any) {
        if (err?.code !== "permission-denied") {
          console.error("Error fetching homepage stats:", err);
        }
      }
    }
    fetchStats();
  }, [isAuthenticated]);

  useEffect(() => {
    if (activeImages.length <= 1) return;
    const rotationInterval = setInterval(() => {
      triggerSlideTransition((prev) => (prev + 1) % activeImages.length);
    }, 6500);
    return () => clearInterval(rotationInterval);
  }, [activeImages.length]);

  const triggerSlideTransition = (nextIndexValue: number | ((prev: number) => number)) => {
    setIsFading(true);
    setTimeout(() => {
      setCurrentSlideIdx(nextIndexValue);
      setIsFading(false);
    }, 180);
  };

  const handleManualPrev = () => {
    if (isFading || activeImages.length <= 1) return;
    triggerSlideTransition((prev) => (prev - 1 + activeImages.length) % activeImages.length);
  };

  const handleManualNext = () => {
    if (isFading || activeImages.length <= 1) return;
    triggerSlideTransition((prev) => (prev + 1) % activeImages.length);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType !== "mouse") return;
    const rect = e.currentTarget.getBoundingClientRect();
    const nx = (e.clientX - rect.left) / rect.width;
    const ny = (e.clientY - rect.top) / rect.height;
    setTilt({
      rx: Number((-(ny - 0.5) * 9).toFixed(2)),
      ry: Number(((nx - 0.5) * 9).toFixed(2)),
      gx: Number((nx * 100).toFixed(1)),
      gy: Number((ny * 100).toFixed(1)),
    });
  };

  const handlePointerLeave = () => {
    setIsHoveringCard(false);
    setTilt({ rx: 0, ry: 0, gx: 50, gy: 50 });
  };

  const directorySections = [
    {
      num: "01",
      tab: "profiles",
      title: "Student Directory",
      description: "Browse classmates, skills, and personal HTML/CSS pages.",
    },
    {
      num: "02",
      tab: "explore",
      title: "Project Showcase",
      description: "Explore ranked builds, write-ups, and source links.",
    },
    {
      num: "03",
      tab: "events",
      title: "Class Events",
      description: "Upcoming exams, exhibitions, workshops, and photo logs.",
    },
  ];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-8 sm:py-14 text-[var(--text-primary)] animate-view-enter">
      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-8 sm:gap-10 lg:gap-12 items-stretch pb-10 sm:pb-14 border-b border-[var(--border-hairline)]">
        {/* Left Column: Editorial Intro & Directory Links */}
        <div className="lg:col-span-7 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-[var(--text-muted)] tracking-wide mb-4">
              Tribhuvan University · Institute of Engineering · Pulchowk Campus
            </p>
            <h1 className="font-serif text-4xl sm:text-5xl lg:text-[3.75rem] font-semibold tracking-tight leading-[1.08] text-[var(--text-primary)] mb-6">
              Computer Engineering,{" "}
              <span className="italic font-medium relative inline-block">
                Batch 082.
                <span
                  aria-hidden="true"
                  className="block h-[3px] w-full bg-[var(--accent)] mt-1"
                />
              </span>
            </h1>
            <p className="text-base sm:text-lg text-[var(--text-secondary)] leading-relaxed max-w-xl mb-10">
              A shared digital home for BCT AB students at Pulchowk Campus—built to document class projects, share personal websites, archive events, and collaborate across the semester.
            </p>
          </div>

          <div className="pt-8 border-t border-[var(--border-hairline)]">
            <div className="flex items-center justify-between mb-4">
              <h2 className="font-sans text-xs font-semibold tracking-wide text-[var(--text-muted)]">
                Explore the Portal
              </h2>
              <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                BCT · 2082 B.S.
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              {directorySections.map((item) => (
                <button
                  key={item.tab}
                  type="button"
                  onClick={() => onNavigate(item.tab)}
                  className="group text-left p-4 bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] rounded-md transition-all duration-150 hover:-translate-y-0.5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between mb-2.5">
                      <span className="font-mono text-xs font-medium text-[var(--text-muted)] tabular-nums">
                        {item.num}
                      </span>
                      <ArrowRight className="w-3.5 h-3.5 text-[var(--text-muted)] group-hover:text-[var(--text-primary)] group-hover:translate-x-0.5 transition-all duration-150" />
                    </div>
                    <h3 className="font-sans text-sm font-semibold text-[var(--text-primary)] mb-1">
                      {item.title}
                    </h3>
                    <p className="text-xs text-[var(--text-muted)] leading-relaxed">
                      {item.description}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Multi-plane 3D Layered Campus Photo Diorama */}
        <div className="lg:col-span-5 flex flex-col justify-between">
          <div
            className="relative h-full min-h-0 sm:min-h-[360px] flex flex-col justify-center"
            style={{ perspective: "1100px" }}
            onPointerEnter={() => setIsHoveringCard(true)}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            onTouchStart={(e) => {
              touchStartXRef.current = e.touches[0]?.clientX ?? null;
            }}
            onTouchEnd={(e) => {
              if (touchStartXRef.current === null) return;
              const endX = e.changedTouches[0]?.clientX ?? touchStartXRef.current;
              const delta = endX - touchStartXRef.current;
              touchStartXRef.current = null;
              if (Math.abs(delta) > 40) {
                if (delta < 0) handleManualNext();
                else handleManualPrev();
              }
            }}
          >
            {/* Plane 1: Blueprint grid backplate */}
            <div
              aria-hidden="true"
              className="hidden sm:block absolute inset-2 translate-x-3.5 translate-y-3.5 rounded-lg border border-[var(--border-hairline)] bg-engineering-grid bg-[var(--bg-subtle)] transition-transform duration-200 ease-out"
              style={{
                transform: `rotateX(${tilt.rx * 0.45}deg) rotateY(${tilt.ry * 0.45}deg) translateZ(-28px)`,
              }}
            />

            {/* Plane 2: Neutral intermediate framing plate */}
            <div
              aria-hidden="true"
              className="hidden sm:block absolute inset-1.5 translate-x-1.5 translate-y-1.5 rounded-lg border border-[var(--border-hairline)] bg-[var(--bg-surface)] transition-transform duration-200 ease-out"
              style={{
                transform: `rotateX(${tilt.rx * 0.72}deg) rotateY(${tilt.ry * 0.72}deg) translateZ(-12px)`,
              }}
            />

            {/* Plane 3: Primary Photo Plate */}
            <div
              className="relative bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-lg p-3 shadow-[var(--card-shadow)] transition-transform duration-200 ease-out"
              style={{
                transform: `rotateX(${tilt.rx}deg) rotateY(${tilt.ry}deg)`,
                transformStyle: "preserve-3d",
              }}
            >
              {/* Subtle specular sheen tracking pointer */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-lg transition-opacity duration-200"
                style={{
                  opacity: isHoveringCard ? 1 : 0,
                  background: `radial-gradient(circle at ${tilt.gx}% ${tilt.gy}%, rgba(255,255,255,0.12), transparent 55%)`,
                }}
              />

              <div
                className="flex items-center justify-between pb-2.5 mb-2.5 border-b border-[var(--border-hairline)]"
                style={{ transform: "translateZ(10px)" }}
              >
                <span className="text-xs font-medium text-[var(--text-secondary)]">
                  Campus Gallery
                </span>
                <span className="font-mono text-[11px] text-[var(--text-muted)] tabular-nums">
                  {activeImages.length > 0
                    ? `${String(currentSlideIdx + 1).padStart(2, "0")} / ${String(activeImages.length).padStart(2, "0")}`
                    : "00 / 00"}
                </span>
              </div>

              <div className="relative w-full h-[240px] sm:h-[340px] lg:h-[360px] bg-[#141413] rounded-[4px] overflow-hidden">
                {activeImages.length > 0 ? (
                  <img
                    src={activeImages[currentSlideIdx]}
                    alt={`Pulchowk Campus BCT 082 photo ${currentSlideIdx + 1}`}
                    className={`w-full h-full object-cover transition-opacity duration-200 ${
                      isFading ? "opacity-40" : "opacity-100"
                    }`}
                  />
                ) : (
                  <div className="w-full h-full flex items-center justify-center bg-engineering-grid bg-[var(--bg-subtle)] text-xs text-[var(--text-muted)]">
                    Campus photography archive
                  </div>
                )}

                <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-black/75 via-black/30 to-transparent pointer-events-none" />

                {activeImages.length > 1 && (
                  <div
                    className={`absolute inset-x-3 bottom-3 flex items-center justify-between transition-opacity duration-150 ${
                      isHoveringCard ? "opacity-100" : "opacity-95 sm:opacity-80"
                    }`}
                    style={{ transform: "translateZ(18px)" }}
                  >
                    <span className="text-[11px] font-medium text-white/95">
                      Pulchowk Campus · BCT AB
                    </span>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={handleManualPrev}
                        aria-label="Previous campus photo"
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center p-1.5 rounded bg-black/60 hover:bg-black/85 text-white border border-white/25 transition-colors"
                      >
                        <ChevronLeft className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleManualNext}
                        aria-label="Next campus photo"
                        className="min-h-[38px] min-w-[38px] inline-flex items-center justify-center p-1.5 rounded bg-black/60 hover:bg-black/85 text-white border border-white/25 transition-colors"
                      >
                        <ChevronRight className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Metrics Strip */}
      <section className="py-8 sm:py-10 border-b border-[var(--border-hairline)] grid grid-cols-3 gap-3 sm:gap-0">
        <div className="pr-2 sm:pr-6">
          <div className="font-serif text-2xl sm:text-4xl font-semibold text-[var(--text-primary)] tabular-nums mb-1">
            {stats.students > 0 ? stats.students : "—"}
          </div>
          <div className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)] leading-snug">
            Registered Classmates
          </div>
        </div>
        <div className="px-3 sm:px-8 border-x border-[var(--border-hairline)]">
          <div className="font-serif text-2xl sm:text-4xl font-semibold text-[var(--text-primary)] tabular-nums mb-1">
            {stats.projects > 0 ? stats.projects : "—"}
          </div>
          <div className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)] leading-snug">
            Projects Published
          </div>
        </div>
        <div className="pl-2 sm:pl-8">
          <div className="font-serif text-2xl sm:text-4xl font-semibold text-[var(--text-primary)] tabular-nums mb-1">
            {stats.events > 0 ? stats.events : "—"}
          </div>
          <div className="text-[11px] sm:text-xs font-medium text-[var(--text-muted)] leading-snug">
            Events & Milestones
          </div>
        </div>
      </section>

      {/* Editorial Note & Interactive Isometric Layered Stack */}
      <section className="pt-10 sm:pt-12 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center">
        <div className="lg:col-span-8">
          <h2 className="font-sans text-xs font-semibold tracking-wide text-[var(--text-muted)] mb-3">
            About This Portal
          </h2>
          <p className="font-serif text-xl sm:text-2xl text-[var(--text-primary)] leading-relaxed">
            Built so our class has one reliable place to share work, organize academic milestones, read each other's code, and keep conversations going beyond the lecture hall.
          </p>
        </div>

        <div
          onPointerEnter={() => setIsHoveringStack(true)}
          onPointerLeave={() => setIsHoveringStack(false)}
          onClick={() => setIsHoveringStack((v) => !v)}
          className="lg:col-span-4 bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] rounded-lg p-5 sm:p-6 flex items-center justify-between gap-4 sm:gap-5 transition-colors cursor-pointer sm:cursor-default"
        >
          <div>
            <p className="font-mono text-[11px] text-[var(--text-muted)] mb-1">
              IOE · Pulchowk
            </p>
            <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)] leading-snug">
              Dept. of Electronics & Computer Engineering
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-1.5">
              Bachelor in Computer Engineering · 082
            </p>
          </div>

          {/* Exploded Isometric Architecture Stack (CSS 3D engineering motif) */}
          <div
            aria-hidden="true"
            className="relative w-20 h-24 shrink-0 flex items-center justify-center"
            style={{ perspective: "460px" }}
          >
            <div
              className="relative w-12 h-12 transition-transform duration-300 ease-out"
              style={{
                transform: isHoveringStack
                  ? "rotateX(60deg) rotateZ(-40deg) scale(1.05)"
                  : "rotateX(58deg) rotateZ(-45deg)",
                transformStyle: "preserve-3d",
              }}
            >
              {/* Layer 1: Base Substrate */}
              <div
                className="absolute inset-0 rounded-[3px] border border-[var(--text-muted)]/50 bg-[var(--bg-subtle)] transition-transform duration-300 ease-out"
                style={{
                  transform: isHoveringStack ? "translateZ(-22px)" : "translateZ(-14px)",
                }}
              />
              {/* Layer 2: Bus Trace Plane */}
              <div
                className="absolute inset-0 rounded-[3px] border border-[var(--text-secondary)]/60 bg-[var(--bg-surface)] transition-transform duration-300 ease-out flex items-center justify-center"
                style={{
                  transform: isHoveringStack ? "translateZ(-4px)" : "translateZ(-3px)",
                }}
              >
                <span className="w-6 h-[1px] bg-[var(--border-hairline)]" />
              </div>
              {/* Layer 3: Logic Core Die */}
              <div
                className="absolute inset-0 rounded-[3px] border border-[#141413] bg-[var(--accent)] transition-transform duration-300 ease-out flex items-center justify-center shadow-sm"
                style={{
                  transform: isHoveringStack ? "translateZ(15px)" : "translateZ(8px)",
                }}
              >
                <span className="w-4 h-4 border border-[#141413]/75 rounded-[1px]" />
              </div>
            </div>
          </div>
        </div>
      </section>
    </div>
  );
}