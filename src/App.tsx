import React, { useState, useEffect, useRef, useCallback } from "react";
import { onAuthStateChanged, signOut, sendEmailVerification } from "firebase/auth";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  setDoc,
  where,
} from "firebase/firestore";
import { MessageSquare, Users, X } from "lucide-react";
import { auth, db } from "./lib/firebase";
import { UserProfile, UserRole } from "./types";
import { parsePcampusEmail } from "./utils/helpers";
import {
  CLASS_CHANNEL_ID,
  getReadTimestamps,
  sendBrowserNotification,
  toMillis,
} from "./utils/inboxState";
import { applyTheme, getInitialTheme, ThemeMode } from "./utils/theme";
const Analytics = () => null;
import AuthScreen from "./components/AuthScreen";
import Navbar from "./components/Navbar";
import HomeView from "./components/HomeView";
import AboutView from "./components/AboutView";
import ProfilesView from "./components/ProfilesView";
import EventsView from "./components/EventsView";
import ExploreView from "./components/ExploreView";
import AdminView from "./components/AdminView";
import ChatModal from "./components/ChatModal";

function makeChatId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

interface InboxToast {
  id: string;
  channelUid: string;
  senderName: string;
  preview: string;
  isClass: boolean;
}

const DEFAULT_PAGE_TITLE = "BCT 082 — Pulchowk Campus Class Portal";

export default function App() {
  const [user, setUser] = useState<any>(null);
  const [userProfile, setUserProfile] = useState<UserProfile | null>(null);
  const [userRole, setUserRole] = useState<UserRole>("student");
  const [currentTab, setCurrentTab] = useState<string>("home");
  const [loading, setLoading] = useState<boolean>(true);
  const [verificationMsg, setVerificationMsg] = useState<string>("");
  const [sendingVerification, setSendingVerification] = useState<boolean>(false);
  const [checkingVerification, setCheckingVerification] = useState<boolean>(false);
  const [isVerified, setIsVerified] = useState<boolean>(false);
  const [inboxOpen, setInboxOpen] = useState<boolean>(false);
  const [inboxTargetUid, setInboxTargetUid] = useState<string | null>(null);
  const [showAuth, setShowAuth] = useState<boolean>(false);
  const [unreadCount, setUnreadCount] = useState<number>(0);
  const [toast, setToast] = useState<InboxToast | null>(null);
  const [theme, setTheme] = useState<ThemeMode>(() => getInitialTheme());

  const activeProfileFetchUidRef = useRef<string | null>(null);
  const inboxOpenRef = useRef<boolean>(inboxOpen);
  inboxOpenRef.current = inboxOpen;
  const sessionStartedAtRef = useRef<number>(Date.now());
  const userNamesRef = useRef<Record<string, string>>({});
  const dmLatestRef = useRef<Record<string, { lastSenderUid: string; tsMs: number }>>({});
  const classLatestRef = useRef<{ senderUid: string; tsMs: number } | null>(null);
  const notifiedKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    applyTheme(theme);
  }, [theme]);

  useEffect(() => {
    document.title =
      unreadCount > 0 ? `(${unreadCount}) ${DEFAULT_PAGE_TITLE}` : DEFAULT_PAGE_TITLE;
  }, [unreadCount]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === "dark" ? "light" : "dark"));
  };

  const handleResendVerification = async () => {
    if (!auth.currentUser) return;
    setSendingVerification(true);
    setVerificationMsg("");
    try {
      await sendEmailVerification(auth.currentUser);
      setVerificationMsg("Verification link sent. Check your inbox and spam folder.");
    } catch (err: any) {
      console.error("Resend error:", err);
      setVerificationMsg("Failed to resend: " + (err.message || "An unexpected error occurred."));
    } finally {
      setSendingVerification(false);
    }
  };

  const handleCheckVerification = async () => {
    if (!auth.currentUser) return;
    setVerificationMsg("");
    setCheckingVerification(true);
    try {
      await auth.currentUser.reload();
      const updatedUser = auth.currentUser;
      setUser(updatedUser);
      setIsVerified(updatedUser.emailVerified);
      if (!updatedUser.emailVerified) {
        setVerificationMsg("Still not verified. Click the link in your inbox first.");
      }
    } catch (err: any) {
      console.error("Check error:", err);
      setVerificationMsg("Failed to refresh: " + (err.message || "An unexpected error occurred."));
    } finally {
      setCheckingVerification(false);
    }
  };

  useEffect(() => {
    if (!user || isVerified) return;
    const onFocus = () => handleCheckVerification();
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [user, isVerified]);

  const recomputeUnreadCount = useCallback((uid: string) => {
    const readMap = getReadTimestamps(uid);
    let total = 0;

    (
      Object.entries(dmLatestRef.current) as [
        string,
        { lastSenderUid: string; tsMs: number }
      ][]
    ).forEach(([chatId, info]) => {
      const lastRead = readMap[chatId] || 0;
      if (info.lastSenderUid !== uid && info.tsMs > lastRead) {
        total += 1;
      }
    });

    if (classLatestRef.current) {
      const classRead = readMap[CLASS_CHANNEL_ID] || 0;
      if (
        classLatestRef.current.senderUid !== uid &&
        classLatestRef.current.tsMs > classRead
      ) {
        total += 1;
      }
    }

    setUnreadCount(total);
  }, []);

  const showIncomingNotification = useCallback(
    (item: InboxToast) => {
      if (inboxOpenRef.current) return;
      if (notifiedKeysRef.current.has(item.id)) return;
      notifiedKeysRef.current.add(item.id);
      setToast(item);
      sendBrowserNotification(
        item.isClass ? `Class · ${item.senderName}` : item.senderName,
        item.preview
      );
    },
    []
  );

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => {
      setToast((prev) => (prev?.id === toast.id ? null : prev));
    }, 6500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  // Real-time Inbox unread & live notification listeners for verified users
  useEffect(() => {
    if (!user?.uid || !isVerified) {
      dmLatestRef.current = {};
      classLatestRef.current = null;
      setUnreadCount(0);
      setToast(null);
      return;
    }

    const uid = user.uid;
    let cancelled = false;
    sessionStartedAtRef.current = Date.now();
    dmLatestRef.current = {};
    classLatestRef.current = null;

    // 1. Seed classmate names + scan legacy DM threads on mount
    async function seedLegacyAndDirectory() {
      try {
        const usersSnap = await getDocs(collection(db, "users"));
        const peerUids: string[] = [];
        usersSnap.forEach((d) => {
          const data = d.data();
          if (data?.name) {
            userNamesRef.current[d.id] = data.name;
          }
          if (d.id !== uid) peerUids.push(d.id);
        });

        await Promise.all(
          peerUids.map(async (peerUid) => {
            const chatId = makeChatId(uid, peerUid);
            try {
              const latestSnap = await getDocs(
                query(
                  collection(db, "messages", chatId, "thread"),
                  orderBy("timestamp", "desc"),
                  limit(1)
                )
              );
              if (!latestSnap.empty) {
                const msg = latestSnap.docs[0].data();
                const tsMs = toMillis(msg.timestamp);
                const prev = dmLatestRef.current[chatId];
                if (!prev || tsMs > prev.tsMs) {
                  dmLatestRef.current[chatId] = {
                    lastSenderUid: msg.senderUid || "",
                    tsMs,
                  };
                }
              }
            } catch {
              // Ignore inaccessible or empty threads
            }
          })
        );

        if (!cancelled) {
          recomputeUnreadCount(uid);
        }
      } catch {
        // Ignore silent background unread check failures
      }
    }

    seedLegacyAndDirectory();

    // 2. Live listener on Class group chat latest message
    const unsubClass = onSnapshot(
      query(
        collection(db, "groupChats", "class", "thread"),
        orderBy("timestamp", "desc"),
        limit(1)
      ),
      (snap) => {
        if (snap.empty) {
          classLatestRef.current = null;
          recomputeUnreadCount(uid);
          return;
        }
        const docSnap = snap.docs[0];
        const msg = docSnap.data();
        const tsMs = toMillis(msg.timestamp) || Date.now();
        const senderUid = msg.senderUid || "";
        classLatestRef.current = { senderUid, tsMs };
        recomputeUnreadCount(uid);

        if (
          senderUid &&
          senderUid !== uid &&
          tsMs > sessionStartedAtRef.current - 1500
        ) {
          const preview =
            msg.text ||
            (msg.type === "image" || msg.imageData
              ? "Sent a photo in Class"
              : msg.type === "audio" || msg.audioData
              ? "Sent a voice note in Class"
              : "New Class announcement");
          showIncomingNotification({
            id: `class_${docSnap.id}`,
            channelUid: CLASS_CHANNEL_ID,
            senderName: msg.senderName || "Class Representative",
            preview,
            isClass: true,
          });
        }
      },
      () => {
        // Ignore if rules are not yet deployed
      }
    );

    // 3. Live listener on DM parent documents for incoming message notifications
    const unsubDMs = onSnapshot(
      query(collection(db, "messages"), where("participants", "array-contains", uid)),
      (snap) => {
        snap.docs.forEach((docSnap) => {
          const data = docSnap.data();
          const tsMs = toMillis(data.lastTimestamp);
          const lastSenderUid = data.lastSenderUid || "";
          if (!tsMs) return;
          const prev = dmLatestRef.current[docSnap.id];
          if (!prev || tsMs >= prev.tsMs) {
            dmLatestRef.current[docSnap.id] = { lastSenderUid, tsMs };
          }
        });

        snap.docChanges().forEach(async (change) => {
          if (change.type !== "added" && change.type !== "modified") return;
          const data = change.doc.data();
          const lastSenderUid = data.lastSenderUid || "";
          const tsMs = toMillis(data.lastTimestamp);
          if (
            !lastSenderUid ||
            lastSenderUid === uid ||
            tsMs <= sessionStartedAtRef.current - 1500
          ) {
            return;
          }

          let senderName = userNamesRef.current[lastSenderUid];
          if (!senderName) {
            try {
              const userDoc = await getDoc(doc(db, "users", lastSenderUid));
              if (userDoc.exists()) {
                senderName = userDoc.data().name || "Classmate";
                userNamesRef.current[lastSenderUid] = senderName;
              }
            } catch {
              senderName = "Classmate";
            }
          }

          showIncomingNotification({
            id: `dm_${change.doc.id}_${tsMs}`,
            channelUid: lastSenderUid,
            senderName: senderName || "Classmate",
            preview: data.lastMessage || "Sent you a message",
            isClass: false,
          });
        });

        recomputeUnreadCount(uid);
      },
      () => {
        // Gracefully skip if composite/list rules aren't deployed yet
      }
    );

    return () => {
      cancelled = true;
      unsubClass();
      unsubDMs();
    };
  }, [user?.uid, isVerified, recomputeUnreadCount, showIncomingNotification]);

  useEffect(() => {
    if (user?.uid && isVerified && !inboxOpen) {
      recomputeUnreadCount(user.uid);
    }
  }, [inboxOpen, user?.uid, isVerified, recomputeUnreadCount]);

  const fetchProfileAndRole = async (uid: string, email: string, displayName?: string | null, photoURL?: string | null) => {
    if (activeProfileFetchUidRef.current === uid) return;
    activeProfileFetchUidRef.current = uid;

    try {
      const profileRef = doc(db, "users", uid);
      const profileSnap = await getDoc(profileRef);
      let profileData: UserProfile;
      if (profileSnap.exists()) {
        profileData = profileSnap.data() as UserProfile;
      } else {
        const parsed = parsePcampusEmail(email);
        profileData = {
          uid,
          name: displayName || parsed?.name || "BCT Student",
          email: email,
          skills: [],
          socials: {},
          rollNumber: parsed?.rollNumber || "",
          batchYear: parsed?.batchYear || "",
          photoURL: photoURL || `https://api.dicebear.com/7.x/identicon/svg?seed=${uid}`,
        };
        try {
          await setDoc(profileRef, profileData);
        } catch (createErr: any) {
          if (createErr?.code !== "permission-denied") {
            console.error("Error creating profile:", createErr);
          }
        }
      }
      setUserProfile(profileData);

      const roleRef = doc(db, "roles", uid);
      const roleSnap = await getDoc(roleRef);
      let role: UserRole = "student";
      if (roleSnap.exists()) {
        role = roleSnap.data().role as UserRole;
      } else {
        role = email.toLowerCase() === "082bct013.apil@pcampus.edu.np" ? "admin" : "student";
        try {
          await setDoc(roleRef, {
            uid,
            email,
            role,
            grantedBy: "system",
            grantedAt: new Date(),
          });
        } catch (roleErr: any) {
          if (roleErr?.code !== "permission-denied") {
            console.error("Error creating role:", roleErr);
          }
        }
      }
      setUserRole(role);
    } catch (err: any) {
      if (err?.code !== "permission-denied") {
        console.error("Error loading user profile & role:", err);
      }
    } finally {
      if (activeProfileFetchUidRef.current === uid) {
        activeProfileFetchUidRef.current = null;
      }
    }
  };

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      setLoading(true);
      if (currentUser) {
        try {
          await currentUser.reload();
        } catch (err) {
          console.error("Failed to reload user:", err);
        }
        const freshUser = auth.currentUser;
        setUser(freshUser);
        setIsVerified(freshUser?.emailVerified ?? false);
        setShowAuth(false);
        if (freshUser?.emailVerified) {
          await fetchProfileAndRole(
            freshUser.uid,
            freshUser.email || "",
            freshUser.displayName,
            freshUser.photoURL
          );
        }
      } else {
        setUser(null);
        setUserProfile(null);
        setUserRole("student");
        setCurrentTab("home");
        setIsVerified(false);
        setInboxOpen(false);
        setUnreadCount(0);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, []);

  const handleSignOut = async () => {
    try {
      setLoading(true);
      setInboxOpen(false);
      await signOut(auth);
    } catch (err) {
      console.error("Error signing out:", err);
    } finally {
      setLoading(false);
    }
  };

  const refreshProfile = () => {
    if (user) {
      fetchProfileAndRole(user.uid, user.email || "", user.displayName, user.photoURL);
    }
  };

  if (loading) {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col items-center justify-center px-6">
        <div className="border border-[var(--border-hairline)] bg-[var(--bg-surface)] px-5 py-3 rounded-md flex items-baseline gap-2">
          <span className="font-serif text-xl font-bold text-[var(--text-primary)]">BCTAB</span>
          <span className="font-mono text-xs text-[var(--accent)] font-semibold">082</span>
        </div>
        <p className="text-xs text-[var(--text-muted)] mt-4">Loading class portal...</p>
        <Analytics />
      </div>
    );
  }

  if (!user) {
    if (showAuth) {
      return (
        <>
          <AuthScreen
            onSuccess={() => setShowAuth(false)}
            onBack={() => setShowAuth(false)}
          />
          <Analytics />
        </>
      );
    }

    const activePublicTab = ["home", "about", "profiles", "events", "explore"].includes(
      currentTab
    )
      ? currentTab
      : "home";

    return (
      <div className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col">
        <Navbar
          currentTab={activePublicTab}
          onNavigate={(tab) => {
            if (["home", "about", "profiles", "events", "explore"].includes(tab)) {
              setCurrentTab(tab);
            } else {
              setShowAuth(true);
            }
          }}
          userProfile={null}
          userRole="student"
          isAuthenticated={false}
          onOpenAuth={() => setShowAuth(true)}
          onSignOut={handleSignOut}
          theme={theme}
          onToggleTheme={toggleTheme}
        />
        <main className="flex-1 pb-10 sm:pb-16 bg-[var(--bg-canvas)]">
          {activePublicTab === "home" && (
            <HomeView
              onNavigate={setCurrentTab}
              isAuthenticated={false}
              onOpenAuth={() => setShowAuth(true)}
            />
          )}
          {activePublicTab === "about" && <AboutView />}
          {activePublicTab === "profiles" && (
            <ProfilesView
              currentUserUid=""
              currentUserProfile={null}
              currentUserRole="student"
              onRefreshProfile={() => {}}
              isAuthenticated={false}
            />
          )}
          {activePublicTab === "events" && (
            <EventsView
              currentUserUid=""
              currentUserEmail=""
              currentUserRole="student"
            />
          )}
          {activePublicTab === "explore" && (
            <ExploreView
              currentUserUid=""
              isAuthenticated={false}
              onOpenAuth={() => setShowAuth(true)}
            />
          )}
        </main>
        <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-6 text-xs text-[var(--text-muted)]">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
            <div>&copy; 2026 Pulchowk Campus, Batch 082 BCT AB.</div>
            <div className="flex items-center gap-3">
              <span className="font-medium text-[var(--text-primary)]">
                Maintained by Apil Bhandari
              </span>
              <span aria-hidden="true">·</span>
              <span className="font-mono tabular-nums">
                {new Date().toLocaleDateString()}
              </span>
            </div>
          </div>
        </footer>
        <Analytics />
      </div>
    );
  }

  if (!isVerified) {
    return (
      <div className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col items-center justify-center p-4 sm:p-6 text-center">
        <div className="w-full max-w-md bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-lg p-8">
          <p className="text-xs font-mono text-[var(--text-muted)] mb-2">{user.email}</p>
          <h1 className="font-serif text-2xl font-semibold text-[var(--text-primary)] mb-3">
            Verify your email
          </h1>
          <p className="text-sm text-[var(--text-secondary)] mb-6">
            Open the verification link sent to your inbox to finish signing in.
          </p>
          <button
            type="button"
            onClick={handleResendVerification}
            disabled={sendingVerification}
            className="w-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] px-5 py-2.5 text-xs font-medium rounded-md transition-colors disabled:opacity-50"
          >
            {sendingVerification ? "Sending..." : "Send verification link"}
          </button>
          {verificationMsg && (
            <p className="text-xs text-[var(--text-secondary)] mt-4">{verificationMsg}</p>
          )}
          <div className="mt-6 pt-5 border-t border-[var(--border-hairline)] flex flex-col gap-2.5">
            <button
              type="button"
              onClick={handleCheckVerification}
              disabled={checkingVerification}
              className="text-xs font-medium text-[var(--text-primary)] hover:underline disabled:opacity-50"
            >
              {checkingVerification ? "Checking..." : "I've verified — continue"}
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)]"
            >
              Sign out
            </button>
          </div>
        </div>
        <Analytics />
      </div>
    );
  }

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col">
      <Navbar
        currentTab={currentTab}
        onNavigate={setCurrentTab}
        userProfile={userProfile}
        userRole={userRole}
        onSignOut={handleSignOut}
        onOpenInbox={() => setInboxOpen(true)}
        unreadCount={unreadCount}
        theme={theme}
        onToggleTheme={toggleTheme}
      />
      <main className="flex-1 pb-10 sm:pb-16 bg-[var(--bg-canvas)]">
        {currentTab === "home" && (
          <HomeView
            onNavigate={setCurrentTab}
            isAuthenticated={!!user}
            onOpenAuth={() => {}}
          />
        )}
        {currentTab === "about" && <AboutView />}
        {currentTab === "profiles" && (
          <ProfilesView
            currentUserUid={user.uid}
            currentUserProfile={userProfile}
            currentUserRole={userRole}
            onRefreshProfile={refreshProfile}
            onUnreadChange={setUnreadCount}
          />
        )}
        {currentTab === "events" && (
          <EventsView
            currentUserUid={user.uid}
            currentUserEmail={user.email || ""}
            currentUserRole={userRole}
          />
        )}
        {currentTab === "explore" && <ExploreView currentUserUid={user.uid} />}
        {currentTab === "admin" && (
          <AdminView
            currentUserUid={user.uid}
            currentUserRole={userRole}
            onRefreshProfile={refreshProfile}
          />
        )}
      </main>
      <footer className="border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] py-6 text-xs text-[var(--text-muted)]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-center justify-between gap-3">
          <div>&copy; 2026 Pulchowk Campus, Batch 082 BCT AB.</div>
          <div className="flex items-center gap-3">
            <span className="font-medium text-[var(--text-primary)]">
              Maintained by Apil Bhandari
            </span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">
              {new Date().toLocaleDateString()}
            </span>
          </div>
        </div>
      </footer>

      {toast && !inboxOpen && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-4 right-4 left-4 sm:left-auto sm:w-96 z-40 bg-[var(--bg-surface)] border border-[var(--border-hairline)] rounded-lg shadow-xl p-3.5 flex items-start gap-3"
        >
          <div className="w-9 h-9 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center justify-center shrink-0 text-[var(--accent-ink)]">
            {toast.isClass ? (
              <Users className="w-4 h-4" />
            ) : (
              <MessageSquare className="w-4 h-4" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-baseline justify-between gap-2">
              <span className="text-xs font-semibold text-[var(--text-primary)] truncate">
                {toast.isClass ? `Class · ${toast.senderName}` : toast.senderName}
              </span>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="text-[var(--text-muted)] hover:text-[var(--text-primary)] p-0.5 shrink-0"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
            <p className="text-xs text-[var(--text-secondary)] line-clamp-2 mt-0.5">
              {toast.preview}
            </p>
            <div className="mt-2 flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setInboxTargetUid(toast.channelUid);
                  setInboxOpen(true);
                  setToast(null);
                }}
                className="px-2.5 py-1 text-[11px] font-medium bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] rounded transition-colors"
              >
                Open in Inbox
              </button>
              <button
                type="button"
                onClick={() => setToast(null)}
                className="px-2 py-1 text-[11px] text-[var(--text-muted)] hover:text-[var(--text-primary)]"
              >
                Dismiss
              </button>
            </div>
          </div>
        </div>
      )}

      {inboxOpen && (
        <ChatModal
          currentUid={user.uid}
          currentName={userProfile?.name || "BCT Student"}
          currentUserRole={userRole}
          targetUid={inboxTargetUid}
          onClose={() => {
            setInboxOpen(false);
            setInboxTargetUid(null);
          }}
          onUnreadChange={setUnreadCount}
        />
      )}

      <Analytics />
    </div>
  );
}