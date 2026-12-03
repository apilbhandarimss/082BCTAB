import React, { useState, useEffect, useRef, useMemo } from "react";
import {
  X,
  Send,
  VolumeX,
  Volume2,
  ShieldAlert,
  Search,
  ArrowLeft,
  MessageSquare,
  Check,
  ImagePlus,
  Mic,
  Square,
  Trash2,
  Users,
  Bell,
  BellOff,
} from "lucide-react";
import {
  collection,
  addDoc,
  setDoc,
  doc,
  getDocs,
  query,
  orderBy,
  limit,
  onSnapshot,
} from "firebase/firestore";
import { db } from "../lib/firebase";
import { Message, UserProfile, UserRole } from "../types";
import {
  CLASS_CHANNEL_ID,
  canUseBrowserNotifications,
  formatDayLabel,
  formatInboxRelativeTime,
  formatMessageTime,
  getNotificationPref,
  getReadTimestamps,
  markConversationRead,
  setNotificationPref,
  toMillis,
} from "../utils/inboxState";

interface ChatModalProps {
  currentUid: string;
  currentName: string;
  currentUserRole?: UserRole;
  targetUid?: string | null;
  targetName?: string | null;
  onClose: () => void;
  onUnreadChange?: (count: number) => void;
}

interface ConversationSummary {
  peer: UserProfile;
  chatId: string;
  lastMessage: string;
  lastType?: "text" | "image" | "audio";
  lastSenderUid: string;
  lastTimestampMs: number;
  lastTimestampRaw: any;
  unread: boolean;
}

interface ClassChannelSummary {
  lastMessage: string;
  lastType?: "text" | "image" | "audio";
  lastSenderUid: string;
  lastSenderName: string;
  lastTimestampMs: number;
  lastTimestampRaw: any;
  unread: boolean;
}

const ROLE_LABEL_MAP: Partial<Record<UserRole, string>> = {
  admin: "Admin",
  cr: "CR",
  locus_cr: "LOCUS CR",
};

const PROFANITY_LIST = ["spam", "scam", "abuse", "shshit", "fuck", "asshole", "bitch"];
const MAX_VOICE_SECONDS = 45;
const MAX_DATA_URL_LENGTH = 420_000;

function makeChatId(uidA: string, uidB: string): string {
  return uidA < uidB ? `${uidA}_${uidB}` : `${uidB}_${uidA}`;
}

function formatDuration(sec: number): string {
  const s = Math.max(0, Math.round(sec));
  const mins = Math.floor(s / 60);
  const rem = s % 60;
  return `${mins}:${String(rem).padStart(2, "0")}`;
}

async function compressImageFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read image file."));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Invalid image format."));
      img.onload = () => {
        const maxDim = 720;
        let { width, height } = img;
        if (width > maxDim || height > maxDim) {
          if (width >= height) {
            height = Math.round((height * maxDim) / width);
            width = maxDim;
          } else {
            width = Math.round((width * maxDim) / height);
            height = maxDim;
          }
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) {
          reject(new Error("Canvas unavailable."));
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);

        let quality = 0.76;
        let dataUrl = canvas.toDataURL("image/jpeg", quality);
        while (dataUrl.length > MAX_DATA_URL_LENGTH && quality > 0.35) {
          quality -= 0.12;
          dataUrl = canvas.toDataURL("image/jpeg", quality);
        }

        if (dataUrl.length > MAX_DATA_URL_LENGTH) {
          reject(new Error("Image is still too large after compression. Choose a smaller photo."));
          return;
        }
        resolve(dataUrl);
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

export default function ChatModal({
  currentUid,
  currentName,
  currentUserRole = "student",
  targetUid = null,
  targetName = null,
  onClose,
  onUnreadChange,
}: ChatModalProps) {
  const [peers, setPeers] = useState<UserProfile[]>([]);
  const [summaries, setSummaries] = useState<Record<string, ConversationSummary>>({});
  const [classSummary, setClassSummary] = useState<ClassChannelSummary | null>(null);
  const [loadingInbox, setLoadingInbox] = useState(true);
  const [searchQuery, setSearchQuery] = useState("");

  const [selectedUid, setSelectedUid] = useState<string | null>(targetUid);
  const [messages, setMessages] = useState<Message[]>([]);
  const [loadingThread, setLoadingThread] = useState(false);

  const [notificationsEnabled, setNotificationsEnabled] = useState<boolean>(() => {
    if (!canUseBrowserNotifications()) return false;
    return getNotificationPref() && Notification.permission === "granted";
  });

  const [text, setText] = useState("");
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [pendingAudio, setPendingAudio] = useState<{ dataUrl: string; duration: number } | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [lightboxImage, setLightboxImage] = useState<string | null>(null);

  const [sending, setSending] = useState(false);
  const [sendError, setSendError] = useState("");

  const [mutedChats, setMutedChats] = useState<Record<string, boolean>>({});
  const [reportedChats, setReportedChats] = useState<Record<string, boolean>>({});
  const [confirmAction, setConfirmAction] = useState<"mute" | "report" | null>(null);

  const messagesContainerRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const imageInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const mediaStreamRef = useRef<MediaStream | null>(null);
  const audioChunksRef = useRef<Blob[]>([]);
  const recordingTimerRef = useRef<number | null>(null);
  const recordingSecondsRef = useRef<number>(0);
  const recordingCancelledRef = useRef<boolean>(false);
  const selectedUidRef = useRef<string | null>(selectedUid);
  selectedUidRef.current = selectedUid;

  const isClassChannel = selectedUid === CLASS_CHANNEL_ID;
  const canPostToClass =
    currentUserRole === "admin" ||
    currentUserRole === "cr" ||
    currentUserRole === "locus_cr";

  // Lock background page scroll without altering background scroll position
  useEffect(() => {
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // Cleanup active mic stream/recorder on unmount
  useEffect(() => {
    return () => {
      if (recordingTimerRef.current) window.clearInterval(recordingTimerRef.current);
      if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
        recordingCancelledRef.current = true;
        mediaRecorderRef.current.stop();
      }
      mediaStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const activePeer = useMemo(() => {
    if (!selectedUid || selectedUid === CLASS_CHANNEL_ID) return null;
    const found = peers.find((p) => p.uid === selectedUid);
    if (found) return found;
    if (targetUid === selectedUid && targetName) {
      return {
        uid: targetUid,
        name: targetName,
        email: "",
        skills: [],
        socials: {},
      } as UserProfile;
    }
    return null;
  }, [peers, selectedUid, targetUid, targetName]);

  const peersByUid = useMemo(() => {
    const map: Record<string, UserProfile> = {};
    peers.forEach((p) => {
      map[p.uid] = p;
    });
    return map;
  }, [peers]);

  const activeChatId = !isClassChannel && activePeer ? makeChatId(currentUid, activePeer.uid) : null;
  const isMuted = activeChatId ? !!mutedChats[activeChatId] : false;
  const isReported = activeChatId ? !!reportedChats[activeChatId] : false;

  // Report total unread count (DMs + Class channel) whenever either updates
  useEffect(() => {
    const summaryList = Object.values(summaries) as ConversationSummary[];
    const dmUnread = summaryList.filter((s) => s.unread).length;
    const classUnread = classSummary?.unread ? 1 : 0;
    onUnreadChange?.(dmUnread + classUnread);
  }, [summaries, classSummary, onUnreadChange]);

  // Close on Escape
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (lightboxImage) {
          setLightboxImage(null);
        } else {
          onClose();
        }
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [lightboxImage, onClose]);

  // Load classmate directory and latest message per conversation
  useEffect(() => {
    let cancelled = false;

    async function loadInbox() {
      setLoadingInbox(true);
      try {
        const usersSnap = await getDocs(collection(db, "users"));
        const classmates: UserProfile[] = [];
        usersSnap.forEach((docSnap) => {
          if (docSnap.id !== currentUid) {
            classmates.push({ uid: docSnap.id, ...docSnap.data() } as UserProfile);
          }
        });
        classmates.sort((a, b) => (a.name || "").localeCompare(b.name || ""));
        if (cancelled) return;
        setPeers(classmates);

        const readMap = getReadTimestamps(currentUid);
        const summaryMap: Record<string, ConversationSummary> = {};

        await Promise.all(
          classmates.map(async (peer) => {
            const chatId = makeChatId(currentUid, peer.uid);
            try {
              const latestSnap = await getDocs(
                query(collection(db, "messages", chatId, "thread"), orderBy("timestamp", "desc"), limit(1))
              );
              if (!latestSnap.empty) {
                const msgData = latestSnap.docs[0].data();
                const tsMs = toMillis(msgData.timestamp);
                const lastRead = readMap[chatId] || 0;
                const isUnread =
                  msgData.senderUid !== currentUid &&
                  tsMs > lastRead &&
                  selectedUid !== peer.uid;

                summaryMap[peer.uid] = {
                  peer,
                  chatId,
                  lastMessage: msgData.text || "",
                  lastType: msgData.type || (msgData.imageData ? "image" : msgData.audioData ? "audio" : "text"),
                  lastSenderUid: msgData.senderUid || "",
                  lastTimestampMs: tsMs,
                  lastTimestampRaw: msgData.timestamp,
                  unread: isUnread,
                };
              }
            } catch {
              // Skip conversations without access or messages
            }
          })
        );

        if (cancelled) return;
        setSummaries(summaryMap);

        if (!targetUid && !selectedUid && window.innerWidth >= 768) {
          const sorted = Object.values(summaryMap).sort(
            (a, b) => b.lastTimestampMs - a.lastTimestampMs
          );
          if (sorted.length > 0) {
            setSelectedUid(sorted[0].peer.uid);
          } else {
            setSelectedUid(CLASS_CHANNEL_ID);
          }
        }
      } catch (err) {
        console.error("Error loading inbox:", err);
      } finally {
        if (!cancelled) setLoadingInbox(false);
      }
    }

    loadInbox();
    return () => {
      cancelled = true;
    };
  }, [currentUid]);

  // Listen to latest Class channel message in real time for sidebar preview & unread badge
  useEffect(() => {
    const classLatestQ = query(
      collection(db, "groupChats", "class", "thread"),
      orderBy("timestamp", "desc"),
      limit(1)
    );
    const unsub = onSnapshot(
      classLatestQ,
      (snap) => {
        if (snap.empty) {
          setClassSummary(null);
          return;
        }
        const msgData = snap.docs[0].data();
        const tsMs = toMillis(msgData.timestamp) || Date.now();
        const readMap = getReadTimestamps(currentUid);
        const lastRead = readMap[CLASS_CHANNEL_ID] || 0;
        const viewingClass = selectedUidRef.current === CLASS_CHANNEL_ID;
        if (viewingClass) {
          markConversationRead(currentUid, CLASS_CHANNEL_ID, tsMs);
        }
        setClassSummary({
          lastMessage: msgData.text || "",
          lastType:
            msgData.type || (msgData.imageData ? "image" : msgData.audioData ? "audio" : "text"),
          lastSenderUid: msgData.senderUid || "",
          lastSenderName: msgData.senderName || "Class Representative",
          lastTimestampMs: tsMs,
          lastTimestampRaw: msgData.timestamp,
          unread: !viewingClass && msgData.senderUid !== currentUid && tsMs > lastRead,
        });
      },
      () => {
        // Ignore if rules are not yet deployed or channel is empty
      }
    );
    return () => unsub();
  }, [currentUid]);

  // Listen to active thread (Class channel or 1:1 DM) in real time
  useEffect(() => {
    if (!isClassChannel && (!activeChatId || !activePeer)) {
      setMessages([]);
      return;
    }

    setLoadingThread(true);
    setConfirmAction(null);
    setSendError("");

    const messagesRef = isClassChannel
      ? collection(db, "groupChats", "class", "thread")
      : collection(db, "messages", activeChatId!, "thread");
    const q = query(messagesRef, orderBy("timestamp", "asc"));

    const unsubscribe = onSnapshot(
      q,
      (snapshot) => {
        const msgs: Message[] = [];
        snapshot.forEach((docSnap) => {
          const data = docSnap.data();
          msgs.push({
            id: docSnap.id,
            senderUid: data.senderUid,
            senderName: data.senderName,
            senderRole: data.senderRole,
            text: data.text || "",
            timestamp: data.timestamp,
            type: data.type,
            imageData: data.imageData,
            audioData: data.audioData,
            audioDuration: data.audioDuration,
          });
        });
        msgs.sort((a, b) => {
          const ta = toMillis(a.timestamp) || Date.now();
          const tb = toMillis(b.timestamp) || Date.now();
          return ta - tb;
        });
        setMessages(msgs);
        setLoadingThread(false);

        if (msgs.length > 0) {
          const last = msgs[msgs.length - 1];
          const tsMs = toMillis(last.timestamp) || Date.now();
          if (isClassChannel) {
            markConversationRead(currentUid, CLASS_CHANNEL_ID, tsMs);
            setClassSummary((prev) =>
              prev ? { ...prev, unread: false } : prev
            );
          } else if (activeChatId && activePeer) {
            markConversationRead(currentUid, activeChatId, tsMs);
            setSummaries((prev) => ({
              ...prev,
              [activePeer.uid]: {
                peer: activePeer,
                chatId: activeChatId,
                lastMessage: last.text,
                lastType: last.type || (last.imageData ? "image" : last.audioData ? "audio" : "text"),
                lastSenderUid: last.senderUid,
                lastTimestampMs: tsMs,
                lastTimestampRaw: last.timestamp,
                unread: false,
              },
            }));
          }
        }
      },
      (err) => {
        console.error("Error listening to thread:", err);
        setLoadingThread(false);
      }
    );

    return () => unsubscribe();
  }, [isClassChannel, activeChatId, activePeer?.uid, currentUid]);

  const scrollThreadToBottom = () => {
    const container = messagesContainerRef.current;
    if (container) {
      container.scrollTop = container.scrollHeight;
    }
  };

  // Scroll ONLY the internal messages pane (never scrollIntoView on ancestors)
  useEffect(() => {
    const raf = window.requestAnimationFrame(scrollThreadToBottom);
    return () => window.cancelAnimationFrame(raf);
  }, [messages, loadingThread, selectedUid]);

  const filterText = (input: string): string => {
    let clean = input;
    PROFANITY_LIST.forEach((word) => {
      const regex = new RegExp(`\\b${word}\\b`, "gi");
      clean = clean.replace(regex, "****");
    });
    return clean;
  };

  const handleSelectClassChannel = () => {
    setSelectedUid(CLASS_CHANNEL_ID);
    markConversationRead(currentUid, CLASS_CHANNEL_ID, Date.now());
    setClassSummary((prev) => (prev ? { ...prev, unread: false } : prev));
  };

  const handleSelectPeer = (uid: string) => {
    setSelectedUid(uid);
    const chatId = makeChatId(currentUid, uid);
    markConversationRead(currentUid, chatId, Date.now());
    setSummaries((prev) => {
      if (!prev[uid]) return prev;
      return {
        ...prev,
        [uid]: { ...prev[uid], unread: false },
      };
    });
  };

  const handleToggleNotifications = async () => {
    if (!canUseBrowserNotifications()) return;
    if (notificationsEnabled) {
      setNotificationPref(false);
      setNotificationsEnabled(false);
      return;
    }
    if (Notification.permission === "granted") {
      setNotificationPref(true);
      setNotificationsEnabled(true);
      return;
    }
    if (Notification.permission !== "denied") {
      try {
        const perm = await Notification.requestPermission();
        if (perm === "granted") {
          setNotificationPref(true);
          setNotificationsEnabled(true);
        }
      } catch {
        // Ignore browser permission request failures
      }
    }
  };

  const handlePickImage = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setSendError("Please select an image file.");
      return;
    }

    setSendError("");
    try {
      const compressed = await compressImageFile(file);
      setPendingAudio(null);
      setPendingImage(compressed);
    } catch (err: any) {
      setSendError(err.message || "Could not process image.");
    }
  };

  const stopRecordingInternal = (cancel: boolean) => {
    recordingCancelledRef.current = cancel;
    if (recordingTimerRef.current) {
      window.clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = null;
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== "inactive") {
      mediaRecorderRef.current.stop();
    }
    setIsRecording(false);
  };

  const handleStartRecording = async () => {
    setSendError("");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia || typeof MediaRecorder === "undefined") {
      setSendError("Voice recording is not supported in this browser.");
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      mediaStreamRef.current = stream;
      audioChunksRef.current = [];
      recordingCancelledRef.current = false;
      recordingSecondsRef.current = 0;
      setRecordingSeconds(0);
      setPendingImage(null);
      setPendingAudio(null);

      const mimeType = MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
        ? "audio/webm;codecs=opus"
        : MediaRecorder.isTypeSupported("audio/webm")
        ? "audio/webm"
        : "";

      const recorder = mimeType
        ? new MediaRecorder(stream, { mimeType, audioBitsPerSecond: 24000 })
        : new MediaRecorder(stream, { audioBitsPerSecond: 24000 });

      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data);
        }
      };

      recorder.onstop = () => {
        stream.getTracks().forEach((t) => t.stop());
        mediaStreamRef.current = null;

        if (recordingCancelledRef.current) {
          audioChunksRef.current = [];
          return;
        }

        const duration = Math.max(1, recordingSecondsRef.current);
        const blob = new Blob(audioChunksRef.current, {
          type: recorder.mimeType || "audio/webm",
        });
        audioChunksRef.current = [];

        if (blob.size < 400) {
          setSendError("Voice recording was too short.");
          return;
        }

        const reader = new FileReader();
        reader.onload = () => {
          const dataUrl = reader.result as string;
          if (dataUrl.length > MAX_DATA_URL_LENGTH) {
            setSendError("Voice note exceeded size limit. Please keep voice messages shorter.");
            return;
          }
          setPendingAudio({ dataUrl, duration });
        };
        reader.readAsDataURL(blob);
      };

      mediaRecorderRef.current = recorder;
      recorder.start(250);
      setIsRecording(true);

      recordingTimerRef.current = window.setInterval(() => {
        recordingSecondsRef.current += 1;
        setRecordingSeconds(recordingSecondsRef.current);
        if (recordingSecondsRef.current >= MAX_VOICE_SECONDS) {
          stopRecordingInternal(false);
        }
      }, 1000);
    } catch {
      setSendError("Microphone access was denied or unavailable.");
    }
  };

  const canSubmit =
    !!(text.trim() || pendingImage || pendingAudio) &&
    !isMuted &&
    !sending &&
    (!isClassChannel || canPostToClass);

  const handleSend = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    if (!canSubmit) return;
    if (!isClassChannel && (!activeChatId || !activePeer)) return;

    const cleanText = text.trim() ? filterText(text.trim()) : "";
    const msgType: "text" | "image" | "audio" = pendingImage
      ? "image"
      : pendingAudio
      ? "audio"
      : "text";

    const now = new Date();
    setSending(true);
    setSendError("");

    try {
      const payload: Record<string, any> = {
        senderUid: currentUid,
        senderName: currentName,
        text: cleanText,
        timestamp: now,
        type: msgType,
      };

      if (isClassChannel) {
        payload.senderRole = currentUserRole;
      }
      if (pendingImage) {
        payload.imageData = pendingImage;
      }
      if (pendingAudio) {
        payload.audioData = pendingAudio.dataUrl;
        payload.audioDuration = pendingAudio.duration;
      }

      if (isClassChannel) {
        const classThreadRef = collection(db, "groupChats", "class", "thread");
        await addDoc(classThreadRef, payload);

        setDoc(
          doc(db, "groupChats", "class"),
          {
            name: "Class",
            lastMessage: cleanText || (msgType === "image" ? "Photo" : "Voice message"),
            lastSenderUid: currentUid,
            lastSenderName: currentName,
            lastTimestamp: now,
          },
          { merge: true }
        ).catch(() => {});

        markConversationRead(currentUid, CLASS_CHANNEL_ID, now.getTime());
      } else if (activeChatId && activePeer) {
        const threadRef = collection(db, "messages", activeChatId, "thread");
        await addDoc(threadRef, payload);

        setDoc(
          doc(db, "messages", activeChatId),
          {
            participants: [currentUid, activePeer.uid],
            lastMessage: cleanText || (msgType === "image" ? "Photo" : "Voice message"),
            lastSenderUid: currentUid,
            lastTimestamp: now,
          },
          { merge: true }
        ).catch(() => {});

        markConversationRead(currentUid, activeChatId, now.getTime());
      }

      setText("");
      setPendingImage(null);
      setPendingAudio(null);
      if (textareaRef.current) {
        textareaRef.current.style.height = "auto";
      }
    } catch (err: any) {
      console.error("Error sending message:", err);
      if (err?.code === "permission-denied") {
        setSendError(
          isClassChannel
            ? "Only CR, LOCUS CR, and Admins can post in Class."
            : "Permission denied while sending message."
        );
      } else {
        setSendError("Message could not be delivered. Please try again.");
      }
    } finally {
      setSending(false);
    }
  };

  const handleComposerKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const handleConfirmReport = async () => {
    if (!activePeer || !activeChatId) return;
    try {
      await addDoc(collection(db, "reports"), {
        reporterUid: currentUid,
        reporterName: currentName,
        reportedUid: activePeer.uid,
        reportedName: activePeer.name,
        chatId: activeChatId,
        timestamp: new Date(),
      });
      setReportedChats((prev) => ({ ...prev, [activeChatId]: true }));
      setConfirmAction(null);
    } catch (err) {
      console.error("Error submitting report:", err);
      setConfirmAction(null);
    }
  };

  const handleConfirmMute = () => {
    if (!activeChatId) return;
    setMutedChats((prev) => ({ ...prev, [activeChatId]: !prev[activeChatId] }));
    setConfirmAction(null);
  };

  const activeConversations = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    const list: ConversationSummary[] = Object.values(summaries);
    return list
      .filter((s) => {
        if (!q) return true;
        return (
          (s.peer.name || "").toLowerCase().includes(q) ||
          (s.lastMessage || "").toLowerCase().includes(q) ||
          (`${s.peer.batchYear || ""}bct${s.peer.rollNumber || ""}`).toLowerCase().includes(q)
        );
      })
      .sort((a, b) => b.lastTimestampMs - a.lastTimestampMs);
  }, [summaries, searchQuery]);

  const otherClassmates = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return peers.filter((p) => {
      if (summaries[p.uid]) return false;
      if (!q) return true;
      return (
        (p.name || "").toLowerCase().includes(q) ||
        (`${p.batchYear || ""}bct${p.rollNumber || ""}`).toLowerCase().includes(q)
      );
    });
  }, [peers, summaries, searchQuery]);

  const groupedMessages = useMemo(() => {
    const groups: { day: string; items: Message[] }[] = [];
    messages.forEach((msg) => {
      const day = formatDayLabel(msg.timestamp);
      const lastGroup = groups[groups.length - 1];
      if (!lastGroup || lastGroup.day !== day) {
        groups.push({ day, items: [msg] });
      } else {
        lastGroup.items.push(msg);
      }
    });
    return groups;
  }, [messages]);

  const getSummaryPreviewText = (conv: ConversationSummary): string => {
    const body =
      conv.lastMessage ||
      (conv.lastType === "image"
        ? "Sent a photo"
        : conv.lastType === "audio"
        ? "Voice message"
        : "");
    return conv.lastSenderUid === currentUid ? `You: ${body}` : body;
  };

  const showClassInSidebar = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return true;
    return (
      "class".includes(q) ||
      "group".includes(q) ||
      "announcements".includes(q) ||
      (classSummary?.lastMessage || "").toLowerCase().includes(q)
    );
  }, [searchQuery, classSummary]);

  const classPreviewText = useMemo(() => {
    if (!classSummary) return "CR, LOCUS CR & Admin notices";
    const body =
      classSummary.lastMessage ||
      (classSummary.lastType === "image"
        ? "Sent a photo"
        : classSummary.lastType === "audio"
        ? "Voice message"
        : "");
    const prefix =
      classSummary.lastSenderUid === currentUid
        ? "You"
        : classSummary.lastSenderName.split(" ")[0] || "Notice";
    return `${prefix}: ${body}`;
  }, [classSummary, currentUid]);

  const browserNotifDenied =
    canUseBrowserNotifications() && Notification.permission === "denied";

  return (
    <div
      className="fixed inset-0 z-50 bg-[#141413]/60 backdrop-blur-xs flex items-center justify-center p-0 md:p-5"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-[var(--bg-canvas)] w-full max-w-5xl h-[100dvh] md:h-[82vh] md:max-h-[820px] border-0 md:border border-[var(--border-hairline)] rounded-none md:rounded-lg shadow-2xl overflow-hidden grid grid-cols-1 grid-rows-[minmax(0,1fr)] md:grid-cols-[310px_1fr]">
        {/* Left Pane: Inbox Sidebar */}
        <aside
          className={`bg-[var(--bg-surface)] md:border-r border-[var(--border-hairline)] flex flex-col min-h-0 ${
            selectedUid ? "hidden md:flex" : "flex"
          }`}
        >
          <div className="px-4 py-3.5 sm:p-4 border-b border-[var(--border-hairline)] flex items-center justify-between gap-2">
            <div className="min-w-0">
              <h2 className="font-serif text-lg font-semibold text-[var(--text-primary)] leading-tight">
                Messages
              </h2>
              <p className="text-xs text-[var(--text-muted)] tabular-nums truncate">
                Class channel &middot; {activeConversations.length}{" "}
                {activeConversations.length === 1 ? "DM" : "DMs"}
              </p>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              {canUseBrowserNotifications() && (
                <button
                  type="button"
                  onClick={handleToggleNotifications}
                  disabled={browserNotifDenied}
                  title={
                    browserNotifDenied
                      ? "Browser notifications blocked in site settings"
                      : notificationsEnabled
                      ? "Desktop alerts enabled (click to turn off)"
                      : "Enable desktop notifications"
                  }
                  aria-label={
                    notificationsEnabled
                      ? "Disable desktop notifications"
                      : "Enable desktop notifications"
                  }
                  className={`min-h-[38px] min-w-[38px] inline-flex items-center justify-center p-2 rounded-md border text-xs transition-colors disabled:opacity-40 ${
                    notificationsEnabled
                      ? "border-[var(--accent)] bg-[var(--bg-accent-soft)] text-[var(--accent-ink)]"
                      : "border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-primary)]"
                  }`}
                >
                  {notificationsEnabled ? (
                    <Bell className="w-4 h-4" />
                  ) : (
                    <BellOff className="w-4 h-4" />
                  )}
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="md:hidden min-h-[38px] min-w-[38px] inline-flex items-center justify-center p-2 rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-primary)] transition-colors"
                aria-label="Close messages"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="p-3 border-b border-[var(--border-hairline)]">
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[var(--text-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search Class or classmates..."
                className="w-full pl-8 pr-3 py-2 text-xs bg-[var(--bg-canvas)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] border border-[var(--border-hairline)] rounded-md outline-none focus:border-[var(--text-primary)] focus:bg-[var(--bg-surface)] transition-colors"
              />
            </div>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-[var(--border-soft)]">
            {loadingInbox ? (
              <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                Loading conversations...
              </div>
            ) : (
              <>
                {showClassInSidebar && (
                  <div>
                    <div className="px-4 py-2 text-[11px] font-medium text-[var(--text-muted)] bg-[var(--bg-canvas)]">
                      Channels
                    </div>
                    <button
                      type="button"
                      onClick={handleSelectClassChannel}
                      className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors ${
                        isClassChannel
                          ? "bg-[var(--bg-accent-soft)]"
                          : "hover:bg-[var(--bg-canvas)]"
                      }`}
                    >
                      <div className="w-10 h-10 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center justify-center shrink-0 text-[var(--text-primary)]">
                        <Users className="w-4 h-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-baseline justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <span
                              className={`text-sm truncate ${
                                classSummary?.unread
                                  ? "font-semibold text-[var(--text-primary)]"
                                  : "font-medium text-[var(--text-primary)]"
                              }`}
                            >
                              Class
                            </span>
                            <span className="text-[10px] font-mono text-[var(--text-muted)] shrink-0">
                              Group
                            </span>
                          </div>
                          {classSummary?.lastTimestampRaw && (
                            <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                              {formatInboxRelativeTime(classSummary.lastTimestampRaw)}
                            </span>
                          )}
                        </div>
                        <div className="flex items-center justify-between gap-2 mt-0.5">
                          <p
                            className={`text-xs truncate ${
                              classSummary?.unread
                                ? "font-medium text-[var(--text-primary)]"
                                : "text-[var(--text-muted)]"
                            }`}
                          >
                            {classPreviewText}
                          </p>
                          {classSummary?.unread && (
                            <span
                              aria-label="Unread class notice"
                              className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0"
                            />
                          )}
                        </div>
                      </div>
                    </button>
                  </div>
                )}
                {activeConversations.length > 0 && (
                  <div>
                    <div className="px-4 py-2 text-[11px] font-medium text-[var(--text-muted)] bg-[var(--bg-canvas)]">
                      Recent
                    </div>
                    {activeConversations.map((conv) => {
                      const isSelected = selectedUid === conv.peer.uid;
                      return (
                        <button
                          key={conv.peer.uid}
                          type="button"
                          onClick={() => handleSelectPeer(conv.peer.uid)}
                          className={`w-full text-left px-4 py-3 flex items-start gap-3 transition-colors ${
                            isSelected
                              ? "bg-[var(--bg-accent-soft)]"
                              : "hover:bg-[var(--bg-canvas)]"
                          }`}
                        >
                          <img
                            src={
                              conv.peer.photoURL ||
                              `https://api.dicebear.com/7.x/identicon/svg?seed=${conv.peer.uid}`
                            }
                            alt={conv.peer.name}
                            referrerPolicy="no-referrer"
                            className="w-10 h-10 rounded-md border border-[var(--border-hairline)] object-cover shrink-0 bg-[var(--bg-subtle)]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex items-baseline justify-between gap-2">
                              <span
                                className={`text-sm truncate ${
                                  conv.unread
                                    ? "font-semibold text-[var(--text-primary)]"
                                    : "font-medium text-[var(--text-primary)]"
                                }`}
                              >
                                {conv.peer.name}
                              </span>
                              <span className="text-[11px] text-[var(--text-muted)] tabular-nums shrink-0">
                                {formatInboxRelativeTime(conv.lastTimestampRaw)}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <p
                                className={`text-xs truncate ${
                                  conv.unread
                                    ? "font-medium text-[var(--text-primary)]"
                                    : "text-[var(--text-muted)]"
                                }`}
                              >
                                {getSummaryPreviewText(conv)}
                              </p>
                              {conv.unread && (
                                <span
                                  aria-label="Unread message"
                                  className="w-2 h-2 rounded-full bg-[var(--accent)] shrink-0"
                                />
                              )}
                            </div>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {otherClassmates.length > 0 && (
                  <div>
                    <div className="px-4 py-2 text-[11px] font-medium text-[var(--text-muted)] bg-[var(--bg-canvas)]">
                      Classmates
                    </div>
                    {otherClassmates.map((peer) => {
                      const isSelected = selectedUid === peer.uid;
                      return (
                        <button
                          key={peer.uid}
                          type="button"
                          onClick={() => handleSelectPeer(peer.uid)}
                          className={`w-full text-left px-4 py-2.5 flex items-center gap-3 transition-colors ${
                            isSelected
                              ? "bg-[var(--bg-accent-soft)]"
                              : "hover:bg-[var(--bg-canvas)]"
                          }`}
                        >
                          <img
                            src={
                              peer.photoURL ||
                              `https://api.dicebear.com/7.x/identicon/svg?seed=${peer.uid}`
                            }
                            alt={peer.name}
                            referrerPolicy="no-referrer"
                            className="w-8 h-8 rounded-md border border-[var(--border-hairline)] object-cover shrink-0 bg-[var(--bg-subtle)]"
                          />
                          <div className="min-w-0 flex-1">
                            <div className="text-sm font-medium text-[var(--text-primary)] truncate">
                              {peer.name}
                            </div>
                            {peer.batchYear && peer.rollNumber && (
                              <div className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums">
                                {peer.batchYear}BCT{peer.rollNumber}
                              </div>
                            )}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}

                {!showClassInSidebar &&
                  activeConversations.length === 0 &&
                  otherClassmates.length === 0 && (
                    <div className="p-6 text-center text-xs text-[var(--text-muted)]">
                      No conversations match "{searchQuery}".
                    </div>
                  )}
              </>
            )}
          </div>
        </aside>

        {/* Right Pane: Conversation View */}
        <section
          className={`flex flex-col min-h-0 bg-[var(--bg-canvas)] ${
            !selectedUid ? "hidden md:flex" : "flex"
          }`}
        >
          {!isClassChannel && !activePeer ? (
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center">
              <div className="w-11 h-11 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] flex items-center justify-center mb-4">
                <MessageSquare className="w-5 h-5 text-[var(--text-muted)]" />
              </div>
              <h3 className="font-serif text-xl font-semibold text-[var(--text-primary)]">
                Select a conversation
              </h3>
              <p className="text-sm text-[var(--text-muted)] mt-1.5 max-w-xs">
                Open the Class channel or pick any classmate from the directory to start a direct message.
              </p>
              <button
                type="button"
                onClick={onClose}
                className="mt-6 px-4 py-2 text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-md hover:border-[var(--text-primary)] transition-colors"
              >
                Close Inbox
              </button>
            </div>
          ) : (
            <>
              {/* Thread Header */}
              <div className="px-3 sm:px-5 py-3 bg-[var(--bg-surface)] border-b border-[var(--border-hairline)] flex items-center justify-between gap-2 sm:gap-3 shrink-0">
                <div className="flex items-center gap-2.5 sm:gap-3 min-w-0">
                  <button
                    type="button"
                    onClick={() => setSelectedUid(null)}
                    className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-md border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] hover:border-[var(--text-primary)] shrink-0"
                    aria-label="Back to conversations"
                  >
                    <ArrowLeft className="w-4 h-4" />
                  </button>
                  {isClassChannel ? (
                    <>
                      <div className="w-9 h-9 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-canvas)] flex items-center justify-center shrink-0 text-[var(--text-primary)]">
                        <Users className="w-4 h-4" />
                      </div>
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          Class
                        </h3>
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          Group channel &middot; CR, LOCUS CR &amp; Admin posts
                        </p>
                      </div>
                    </>
                  ) : (
                    <>
                      <img
                        src={
                          activePeer!.photoURL ||
                          `https://api.dicebear.com/7.x/identicon/svg?seed=${activePeer!.uid}`
                        }
                        alt={activePeer!.name}
                        referrerPolicy="no-referrer"
                        className="w-9 h-9 rounded-md border border-[var(--border-hairline)] object-cover shrink-0 bg-[var(--bg-subtle)]"
                      />
                      <div className="min-w-0">
                        <h3 className="text-sm font-semibold text-[var(--text-primary)] truncate">
                          {activePeer!.name}
                        </h3>
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {activePeer!.batchYear && activePeer!.rollNumber ? (
                            <span className="font-mono tabular-nums">
                              {activePeer!.batchYear}BCT{activePeer!.rollNumber}
                            </span>
                          ) : (
                            "Pulchowk Campus · BCT"
                          )}
                        </p>
                      </div>
                    </>
                  )}
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  {!isClassChannel && activePeer && (
                    <>
                      <button
                        type="button"
                        onClick={() =>
                          setConfirmAction(confirmAction === "mute" ? null : "mute")
                        }
                        className={`min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-md border text-xs transition-colors ${
                          isMuted
                            ? "border-amber-400 bg-[var(--bg-accent-soft)] text-[var(--accent-ink)]"
                            : "border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)]"
                        }`}
                        title={isMuted ? "Unmute conversation" : "Mute conversation"}
                        aria-label={isMuted ? "Unmute conversation" : "Mute conversation"}
                      >
                        {isMuted ? (
                          <Volume2 className="w-4 h-4" />
                        ) : (
                          <VolumeX className="w-4 h-4" />
                        )}
                      </button>

                      {!isReported ? (
                        <button
                          type="button"
                          onClick={() =>
                            setConfirmAction(confirmAction === "report" ? null : "report")
                          }
                          className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-red-400 hover:bg-red-50 dark:hover:bg-red-950/40 hover:text-red-700 dark:hover:text-red-300 transition-colors"
                          title="Report user"
                          aria-label="Report user"
                        >
                          <ShieldAlert className="w-4 h-4" />
                        </button>
                      ) : (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-2.5 py-1 rounded-md">
                          <Check className="w-3 h-3" />
                          <span className="hidden sm:inline">Reported</span>
                        </span>
                      )}
                    </>
                  )}

                  <button
                    type="button"
                    onClick={onClose}
                    className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 rounded-md border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] hover:border-[var(--text-primary)] hover:text-[var(--text-primary)] transition-colors"
                    title="Close Inbox"
                    aria-label="Close Inbox"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Inline Confirmation Bar */}
              {!isClassChannel && activePeer && confirmAction && (
                <div className="px-4 sm:px-5 py-2.5 bg-[var(--bg-accent-soft)] border-b border-[var(--border-hairline)] flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="text-[var(--text-primary)] font-medium">
                    {confirmAction === "mute"
                      ? isMuted
                        ? `Unmute your conversation with ${activePeer.name}?`
                        : `Mute this conversation? You won't be able to send messages until unmuted.`
                      : `Report ${activePeer.name} to moderators for review?`}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setConfirmAction(null)}
                      className="px-2.5 py-1 border border-[var(--border-hairline)] bg-[var(--bg-surface)] rounded text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={
                        confirmAction === "mute" ? handleConfirmMute : handleConfirmReport
                      }
                      className={`px-2.5 py-1 rounded font-medium ${
                        confirmAction === "report"
                          ? "bg-red-700 text-white hover:bg-red-800"
                          : "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)]"
                      }`}
                    >
                      {confirmAction === "mute"
                        ? isMuted
                          ? "Unmute"
                          : "Mute"
                        : "Submit report"}
                    </button>
                  </div>
                </div>
              )}

              {/* Messages Stream */}
              <div
                ref={messagesContainerRef}
                className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-5 py-4"
              >
                {!isClassChannel && isMuted && activePeer ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6">
                    <VolumeX className="w-7 h-7 text-[var(--text-muted)] mb-2" />
                    <p className="text-sm font-semibold text-[var(--text-primary)]">
                      Conversation muted
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-1 max-w-xs">
                      You muted messages with {activePeer.name}. Unmute anytime to resume sending.
                    </p>
                    <button
                      type="button"
                      onClick={handleConfirmMute}
                      className="mt-4 px-4 py-2 text-xs font-medium border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-primary)] rounded-md hover:border-[var(--text-primary)]"
                    >
                      Unmute conversation
                    </button>
                  </div>
                ) : loadingThread ? (
                  <div className="h-full flex items-center justify-center text-xs text-[var(--text-muted)]">
                    Loading messages...
                  </div>
                ) : messages.length === 0 ? (
                  <div className="h-full flex flex-col items-center justify-center text-center p-6">
                    <p className="font-serif text-lg font-medium text-[var(--text-primary)]">
                      {isClassChannel
                        ? "Class announcements"
                        : `Say hello to ${activePeer?.name || "your classmate"}`}
                    </p>
                    <p className="text-xs text-[var(--text-muted)] mt-1 max-w-xs">
                      {isClassChannel
                        ? canPostToClass
                          ? "Share class updates, photos, or voice notes with everyone in Batch 082."
                          : "Updates posted by CR, LOCUS CR, and Admins will appear here."
                        : "Send a text, small photo, or voice note. Press Enter to send."}
                    </p>
                  </div>
                ) : (
                  <div className="min-h-full flex flex-col">
                    <div className="mt-auto space-y-5">
                      {groupedMessages.map((group) => (
                        <div key={group.day}>
                          <div className="flex items-center justify-center my-3">
                            <span className="text-[11px] font-medium text-[var(--text-muted)] px-2.5 py-0.5 bg-[var(--bg-subtle)] rounded-full">
                              {group.day}
                            </span>
                          </div>

                          <div className="flex flex-col">
                            {group.items.map((msg, idx) => {
                              const isMe = msg.senderUid === currentUid;
                              const prevMsg = idx > 0 ? group.items[idx - 1] : null;
                              const nextMsg =
                                idx < group.items.length - 1 ? group.items[idx + 1] : null;
                              const FIVE_MIN = 5 * 60 * 1000;
                              const currMs = toMillis(msg.timestamp);
                              const prevMs = prevMsg ? toMillis(prevMsg.timestamp) : 0;
                              const nextMs = nextMsg ? toMillis(nextMsg.timestamp) : 0;

                              const isFirstInBurst =
                                !prevMsg ||
                                prevMsg.senderUid !== msg.senderUid ||
                                (currMs && prevMs && currMs - prevMs > FIVE_MIN);
                              const isLastInBurst =
                                !nextMsg ||
                                nextMsg.senderUid !== msg.senderUid ||
                                (nextMs && currMs && nextMs - currMs > FIVE_MIN);

                              const roleTag = msg.senderRole
                                ? ROLE_LABEL_MAP[msg.senderRole]
                                : undefined;
                              const senderPhoto = isClassChannel
                                ? peersByUid[msg.senderUid]?.photoURL ||
                                  `https://api.dicebear.com/7.x/identicon/svg?seed=${msg.senderUid}`
                                : activePeer?.photoURL ||
                                  `https://api.dicebear.com/7.x/identicon/svg?seed=${activePeer?.uid || msg.senderUid}`;

                              const bubbleRadiusClass = isMe
                                ? `${isFirstInBurst ? "rounded-tr-2xl" : "rounded-tr-md"} ${
                                    isLastInBurst ? "rounded-br-sm" : "rounded-br-md"
                                  } rounded-l-2xl`
                                : `${isFirstInBurst ? "rounded-tl-2xl" : "rounded-tl-md"} ${
                                    isLastInBurst ? "rounded-bl-sm" : "rounded-bl-md"
                                  } rounded-r-2xl`;

                              const timeText = formatMessageTime(msg.timestamp) || "Sending...";

                              return (
                                <div
                                  key={msg.id}
                                  className={`flex flex-col ${
                                    isMe ? "items-end" : "items-start"
                                  } ${isFirstInBurst ? (idx === 0 ? "mt-0" : "mt-3.5") : "mt-1"}`}
                                >
                                  {isClassChannel && !isMe && isFirstInBurst && (
                                    <div className="flex items-center gap-1.5 mb-1 pl-9 text-[11px]">
                                      <span className="font-medium text-[var(--text-primary)]">
                                        {msg.senderName}
                                      </span>
                                      {roleTag && (
                                        <span className="font-mono text-[10px] text-[var(--accent-ink)]">
                                          · {roleTag}
                                        </span>
                                      )}
                                    </div>
                                  )}

                                  <div
                                    className={`flex items-end gap-2 max-w-[88%] sm:max-w-[76%] ${
                                      isMe ? "flex-row-reverse" : "flex-row"
                                    }`}
                                  >
                                    {!isMe && (
                                      <div className="w-7 shrink-0">
                                        {isLastInBurst && (
                                          <img
                                            src={senderPhoto}
                                            alt={msg.senderName}
                                            referrerPolicy="no-referrer"
                                            className="w-7 h-7 rounded-full border border-[var(--border-hairline)] object-cover bg-[var(--bg-subtle)]"
                                          />
                                        )}
                                      </div>
                                    )}

                                    <div
                                      title={timeText}
                                      className={`px-3.5 py-2 text-sm leading-relaxed break-words whitespace-pre-wrap space-y-2 ${bubbleRadiusClass} ${
                                        isMe
                                          ? "bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                                          : "bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)]"
                                      }`}
                                    >
                                      {msg.imageData && (
                                        <button
                                          type="button"
                                          onClick={() => setLightboxImage(msg.imageData || null)}
                                          className="block rounded-lg overflow-hidden border border-black/10 dark:border-white/10"
                                        >
                                          <img
                                            src={msg.imageData}
                                            alt="Attachment"
                                            onLoad={scrollThreadToBottom}
                                            className="max-w-full sm:max-w-[240px] max-h-[240px] object-cover"
                                          />
                                        </button>
                                      )}

                                      {msg.audioData && (
                                        <div className="space-y-1 max-w-full">
                                          <audio
                                            controls
                                            preload="metadata"
                                            src={msg.audioData}
                                            className="h-9 w-[210px] sm:w-60 max-w-full"
                                          />
                                          {msg.audioDuration && (
                                            <div className="text-[10px] font-mono opacity-75 tabular-nums">
                                              Voice note · {formatDuration(msg.audioDuration)}
                                            </div>
                                          )}
                                        </div>
                                      )}

                                      {msg.text && <div>{msg.text}</div>}
                                    </div>
                                  </div>

                                  {isLastInBurst && (
                                    <span
                                      className={`text-[10px] text-[var(--text-muted)] mt-1 tabular-nums ${
                                        isMe ? "pr-1" : "pl-9"
                                      }`}
                                    >
                                      {timeText}
                                    </span>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Composer or Read-Only Notice */}
              {isClassChannel && !canPostToClass ? (
                <div className="px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[var(--bg-surface)] border-t border-[var(--border-hairline)] text-center text-xs text-[var(--text-muted)] shrink-0">
                  Only Class Representatives, LOCUS Representatives, and Admins can post in Class.
                </div>
              ) : (
                !isMuted && (
                  <form
                    onSubmit={handleSend}
                    className="p-3 sm:p-4 pb-[max(0.75rem,env(safe-area-inset-bottom))] bg-[var(--bg-surface)] border-t border-[var(--border-hairline)] space-y-2.5 shrink-0"
                >
                  {sendError && (
                    <p className="text-xs text-red-700 dark:text-red-300">{sendError}</p>
                  )}

                  {/* Attachment / Recording Preview Strip */}
                  {pendingImage && (
                    <div className="flex items-center justify-between gap-3 p-2 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-md">
                      <div className="flex items-center gap-2.5 min-w-0">
                        <img
                          src={pendingImage}
                          alt="Pending attachment"
                          className="w-11 h-11 rounded object-cover border border-[var(--border-hairline)] shrink-0"
                        />
                        <span className="text-xs text-[var(--text-secondary)] truncate">
                          Compressed photo ready to send
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingImage(null)}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                        aria-label="Remove image"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {pendingAudio && (
                    <div className="flex items-center justify-between gap-2 p-2 bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-md">
                      <div className="flex items-center gap-2 min-w-0 flex-1">
                        <audio
                          controls
                          src={pendingAudio.dataUrl}
                          className="h-9 min-w-0 flex-1 max-w-[230px] sm:max-w-[260px]"
                        />
                        <span className="text-[11px] font-mono text-[var(--text-muted)] tabular-nums shrink-0">
                          {formatDuration(pendingAudio.duration)}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setPendingAudio(null)}
                        className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center p-1.5 text-[var(--text-muted)] hover:text-red-600 shrink-0"
                        aria-label="Discard voice message"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  )}

                  {isRecording ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2.5 bg-[var(--bg-accent-soft)] border border-[var(--accent)] rounded-md">
                      <div className="flex items-center gap-2 min-w-0">
                        <span className="w-2.5 h-2.5 rounded-full bg-red-600 shrink-0" />
                        <span className="text-xs font-medium text-[var(--text-primary)] truncate">
                          Recording
                        </span>
                        <span className="text-xs font-mono text-[var(--text-secondary)] tabular-nums shrink-0">
                          {formatDuration(recordingSeconds)} / {formatDuration(MAX_VOICE_SECONDS)}
                        </span>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => stopRecordingInternal(true)}
                          className="min-h-[36px] px-3 py-1.5 text-xs border border-[var(--border-hairline)] bg-[var(--bg-surface)] text-[var(--text-secondary)] rounded"
                        >
                          Cancel
                        </button>
                        <button
                          type="button"
                          onClick={() => stopRecordingInternal(false)}
                          className="min-h-[36px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] rounded"
                        >
                          <Square className="w-3 h-3 fill-current" />
                          <span>Stop</span>
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="flex items-end gap-1.5 sm:gap-2">
                      <input
                        ref={imageInputRef}
                        type="file"
                        accept="image/*"
                        onChange={handlePickImage}
                        className="hidden"
                      />
                      <button
                        type="button"
                        onClick={() => imageInputRef.current?.click()}
                        className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center p-2.5 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--text-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-md transition-colors shrink-0"
                        title="Attach small photo"
                        aria-label="Attach photo"
                      >
                        <ImagePlus className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={handleStartRecording}
                        className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center p-2.5 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] hover:border-[var(--text-primary)] text-[var(--text-secondary)] hover:text-[var(--text-primary)] rounded-md transition-colors shrink-0"
                        title="Record voice note"
                        aria-label="Record voice note"
                      >
                        <Mic className="w-4 h-4" />
                      </button>

                      <textarea
                        ref={textareaRef}
                        rows={1}
                        value={text}
                        onChange={(e) => {
                          setText(e.target.value);
                          e.target.style.height = "auto";
                          e.target.style.height = `${Math.min(e.target.scrollHeight, 112)}px`;
                        }}
                        onKeyDown={handleComposerKeyDown}
                        placeholder={
                          isClassChannel
                            ? "Post an announcement to Class..."
                            : `Message ${activePeer?.name || ""}...`
                        }
                        className="flex-1 min-w-0 px-3 py-2.5 min-h-[42px] bg-[var(--bg-canvas)] border border-[var(--border-hairline)] rounded-md text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--text-primary)] focus:bg-[var(--bg-surface)] resize-none leading-snug transition-colors"
                      />
                      <button
                        type="submit"
                        disabled={!canSubmit}
                        className="min-h-[42px] min-w-[42px] inline-flex items-center justify-center gap-1.5 px-3 sm:px-4 py-2.5 bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] disabled:opacity-40 rounded-md text-xs font-medium transition-colors shrink-0"
                        aria-label="Send message"
                      >
                        <Send className="w-4 h-4 sm:w-3.5 sm:h-3.5" />
                        <span className="hidden sm:inline">Send</span>
                      </button>
                    </div>
                  )}
                </form>
                )
              )}
            </>
          )}
        </section>
      </div>

      {/* Image Lightbox */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 z-[60] bg-black/90 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 p-2 rounded-md bg-white/10 hover:bg-white/20 text-white"
            aria-label="Close photo"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Chat attachment"
            className="max-w-full max-h-[90vh] rounded-md shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
