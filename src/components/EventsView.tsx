import React, { useState, useEffect, useRef } from "react";
import { Calendar, Trash2, Upload, X, Eye, Plus } from "lucide-react";
import { collection, getDocs, doc, setDoc, deleteDoc, query, orderBy } from "firebase/firestore";
import { db } from "../lib/firebase";
import { ClassEvent, UserRole } from "../types";

interface EventsViewProps {
  currentUserUid: string;
  currentUserEmail: string;
  currentUserRole: UserRole;
}

export default function EventsView({
  currentUserUid,
  currentUserEmail,
  currentUserRole,
}: EventsViewProps) {
  const [events, setEvents] = useState<ClassEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const [title, setTitle] = useState("");
  const [date, setDate] = useState("");
  const [description, setDescription] = useState("");
  const [photos, setPhotos] = useState<string[]>([]);
  const [eventTags, setEventTags] = useState("");
  const [photoInput, setPhotoInput] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [lightboxImage, setLightboxImage] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const canManage = ["admin", "moderator", "cr", "locus_cr"].includes(currentUserRole);

  const loadEvents = async () => {
    try {
      setLoading(true);
      const eventsRef = collection(db, "events");
      const q = query(eventsRef, orderBy("date", "asc"));
      const snapshot = await getDocs(q);
      const list: ClassEvent[] = [];
      snapshot.forEach((docSnap) => {
        list.push({ id: docSnap.id, ...docSnap.data() } as ClassEvent);
      });
      setEvents(list);
    } catch (err: any) {
      if (err?.code !== "permission-denied") {
        console.error("Error loading events:", err);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadEvents();
  }, []);

  useEffect(() => {
    if (!lightboxImage) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setLightboxImage(null);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [lightboxImage]);

  const handleAddPhotoUrl = () => {
    if (photoInput.trim()) {
      setUploadError("");
      setPhotos([...photos, photoInput.trim()]);
      setPhotoInput("");
    }
  };

  const handleImageUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith("image/")) {
      setUploadError("Please select an image file.");
      return;
    }

    if (file.size > 1.5 * 1024 * 1024) {
      setUploadError("Image size must be under 1.5MB.");
      return;
    }

    setUploadError("");
    const reader = new FileReader();
    reader.onload = (event) => {
      const base64 = event.target?.result as string;
      setPhotos([...photos, base64]);
    };
    reader.readAsDataURL(file);
  };

  const handleRemovePhotoIndex = (index: number) => {
    setPhotos(photos.filter((_, i) => i !== index));
  };

  const handleSubmitEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canManage || !title.trim() || !date || !description.trim()) return;

    try {
      const eventId = `event_${Date.now()}`;
      const tagsArray = eventTags
        .split(",")
        .map((t) => t.trim().toLowerCase())
        .filter((t) => t.length > 0);

      const eventRef = doc(db, "events", eventId);
      await setDoc(eventRef, {
        title: title.trim(),
        date,
        description: description.trim(),
        photos,
        tags: tagsArray,
        createdBy: currentUserUid,
        createdByEmail: currentUserEmail,
        createdAt: new Date(),
      });

      setTitle("");
      setDate("");
      setDescription("");
      setPhotos([]);
      setEventTags("");
      setUploadError("");
      setCreating(false);
      loadEvents();
    } catch (err) {
      console.error("Error creating event:", err);
      setUploadError("Failed to save event. Check your permissions.");
    }
  };

  const handleDeleteEvent = async (id: string) => {
    if (!canManage) return;
    try {
      await deleteDoc(doc(db, "events", id));
      setConfirmDeleteId(null);
      loadEvents();
    } catch (err) {
      console.error("Error deleting event:", err);
    }
  };

  const todayStr = new Date().toISOString().split("T")[0];
  const upcomingEvents = events.filter((e) => e.date >= todayStr);
  const pastEvents = events.filter((e) => e.date < todayStr).reverse();

  const renderEventCard = (evt: ClassEvent, isPast = false) => {
    const isConfirmingDelete = confirmDeleteId === evt.id;

    return (
      <article
        key={evt.id}
        className={`border border-[var(--border-hairline)] bg-[var(--bg-surface)] rounded-md p-5 sm:p-6 hover:border-[var(--text-primary)] transition-colors flex flex-col justify-between ${
          isPast ? "opacity-95" : ""
        }`}
      >
        <div>
          <div className="flex justify-between items-center gap-3 mb-4">
            <span className="text-xs font-mono text-[var(--text-muted)] tabular-nums inline-flex items-center gap-1.5">
              <Calendar
                className={`w-3.5 h-3.5 ${
                  isPast ? "text-[var(--text-muted)]" : "text-[var(--accent)]"
                }`}
              />
              {evt.date}
            </span>

            {canManage &&
              (isConfirmingDelete ? (
                <div className="flex items-center gap-1.5 text-xs">
                  <button
                    type="button"
                    onClick={() => setConfirmDeleteId(null)}
                    className="px-2 py-1 border border-[var(--border-hairline)] rounded text-[var(--text-secondary)]"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteEvent(evt.id)}
                    className="px-2 py-1 bg-red-700 text-white rounded font-medium"
                  >
                    Delete
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(evt.id)}
                  className="text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 p-1.5 rounded transition-colors"
                  title="Delete event"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              ))}
          </div>

          <h4 className="font-serif text-xl sm:text-2xl font-semibold text-[var(--text-primary)] mb-2 leading-snug">
            {evt.title}
          </h4>
          <p className="text-sm text-[var(--text-secondary)] leading-relaxed mb-5 whitespace-pre-wrap">
            {evt.description}
          </p>

          {evt.photos && evt.photos.length > 0 && (
            <div className="flex gap-2.5 overflow-x-auto pb-2 mb-4 snap-x">
              {evt.photos.map((photo, i) => (
                <button
                  key={i}
                  type="button"
                  onClick={() => setLightboxImage(photo)}
                  className="w-44 aspect-[4/3] shrink-0 border border-[var(--border-hairline)] hover:border-[var(--text-primary)] rounded-md relative snap-start group overflow-hidden bg-[var(--bg-subtle)]"
                >
                  <img
                    src={photo}
                    alt={`${evt.title} photo ${i + 1}`}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover transition-transform duration-200 group-hover:scale-105"
                  />
                  <div className="absolute inset-0 bg-black/35 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                    <Eye className="w-4 h-4 text-white" />
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>

        {evt.tags && evt.tags.length > 0 && (
          <div className="flex flex-wrap gap-x-3 gap-y-1 border-t border-[var(--border-soft)] pt-3 text-xs font-mono text-[var(--text-muted)]">
            {evt.tags.map((tag) => (
              <span key={tag}>#{tag}</span>
            ))}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="max-w-6xl mx-auto py-8 sm:py-12 px-4 sm:px-6 text-[var(--text-primary)] animate-view-enter">
      {/* Page Header */}
      <div className="mb-8 sm:mb-10 flex flex-wrap gap-4 items-end justify-between border-b border-[var(--border-hairline)] pb-6">
        <div>
          <span className="block text-xs font-medium uppercase tracking-[0.14em] text-[var(--text-muted)] mb-2">
            Class calendar & archive
          </span>
          <h2 className="font-serif text-3xl sm:text-4xl font-semibold text-[var(--text-primary)] tracking-tight">
            Events & milestones
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-1.5">
            Schedules, workshops, field trips, and photo logs from across the batch.
          </p>
        </div>

        {canManage && (
          <button
            type="button"
            onClick={() => setCreating(!creating)}
            className="bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] px-4 py-2 text-xs font-medium rounded-md inline-flex items-center gap-1.5 transition-colors"
          >
            {creating ? (
              <>
                <X className="w-3.5 h-3.5" />
                <span>Cancel</span>
              </>
            ) : (
              <>
                <Plus className="w-3.5 h-3.5" />
                <span>Add event</span>
              </>
            )}
          </button>
        )}
      </div>

      {/* Event Creation Form */}
      {creating && (
        <form
          onSubmit={handleSubmitEvent}
          className="border border-[var(--border-hairline)] rounded-md p-4 sm:p-8 bg-[var(--bg-surface)] mb-10 sm:mb-12 max-w-2xl mx-auto animate-view-enter space-y-5"
        >
          <div className="border-b border-[var(--border-hairline)] pb-3">
            <h3 className="font-serif text-xl font-semibold text-[var(--text-primary)]">
              Schedule an event
            </h3>
            <p className="text-xs text-[var(--text-muted)] mt-0.5">
              Visible to all students and visitors on the class calendar.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                Event title
              </label>
              <input
                type="text"
                required
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g., BCT Project Exhibition"
                className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-primary)]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                Date
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-primary)]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
              Details & venue
            </label>
            <textarea
              required
              rows={4}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Include time, location, and what to prepare..."
              className="w-full p-3 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] resize-none outline-none focus:border-[var(--text-primary)] leading-relaxed"
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                Tags (comma-separated)
              </label>
              <input
                type="text"
                value={eventTags}
                onChange={(e) => setEventTags(e.target.value)}
                placeholder="workshop, exhibition, locus"
                className="w-full px-3.5 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] outline-none focus:border-[var(--text-primary)]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                Photos
              </label>
              <div className="flex gap-2 mb-2">
                <input
                  type="text"
                  value={photoInput}
                  onChange={(e) => setPhotoInput(e.target.value)}
                  placeholder="https://image-url.com"
                  className="flex-1 min-w-0 px-3 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] outline-none focus:border-[var(--text-primary)]"
                />
                <button
                  type="button"
                  onClick={handleAddPhotoUrl}
                  className="shrink-0 bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] px-3 py-2 text-xs font-medium rounded-md"
                >
                  Add URL
                </button>
              </div>

              <label className="inline-flex items-center gap-1.5 text-xs font-medium bg-[var(--bg-canvas)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] text-[var(--text-primary)] px-3 py-1.5 rounded-md cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload image</span>
                <input
                  type="file"
                  ref={fileInputRef}
                  onChange={handleImageUpload}
                  accept="image/*"
                  className="hidden"
                />
              </label>
            </div>
          </div>

          {uploadError && (
            <div className="text-xs text-red-700 dark:text-red-300 bg-red-50 dark:bg-red-950/40 border border-red-200 dark:border-red-900 px-3 py-2 rounded-md">
              {uploadError}
            </div>
          )}

          {photos.length > 0 && (
            <div className="border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] p-3 space-y-2">
              <span className="text-xs font-medium text-[var(--text-muted)] block">
                Attached photos ({photos.length})
              </span>
              <div className="flex flex-wrap gap-2">
                {photos.map((p, idx) => (
                  <div
                    key={idx}
                    className="relative w-16 h-16 border border-[var(--border-hairline)] rounded bg-[var(--bg-surface)]"
                  >
                    <img
                      src={p}
                      alt="Preview"
                      className="w-full h-full object-cover rounded"
                    />
                    <button
                      type="button"
                      onClick={() => handleRemovePhotoIndex(idx)}
                      className="absolute -top-1.5 -right-1.5 bg-red-700 text-white rounded-full p-0.5 hover:bg-red-800"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          <button
            type="submit"
            className="w-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] py-2.5 text-sm font-medium rounded-md transition-colors"
          >
            Publish event
          </button>
        </form>
      )}

      {/* Events Lists */}
      {loading ? (
        <div className="text-center text-sm text-[var(--text-muted)] py-16">
          Loading class calendar...
        </div>
      ) : events.length === 0 ? (
        <div className="text-center py-14 text-sm text-[var(--text-muted)] border border-dashed border-[var(--border-hairline)] rounded-md bg-[var(--bg-surface)]">
          No events or milestones listed yet.
        </div>
      ) : (
        <div className="space-y-12">
          {upcomingEvents.length > 0 && (
            <section>
              <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] pb-2.5 mb-6">
                <span className="w-2 h-2 rounded-full bg-[var(--accent)]" />
                <h3 className="font-serif text-xl font-semibold text-[var(--text-primary)]">
                  Upcoming events
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {upcomingEvents.map((evt) => renderEventCard(evt, false))}
              </div>
            </section>
          )}

          {pastEvents.length > 0 && (
            <section>
              <div className="flex items-center gap-2.5 border-b border-[var(--border-hairline)] pb-2.5 mb-6">
                <span className="w-2 h-2 rounded-full bg-[var(--text-muted)]" />
                <h3 className="font-serif text-xl font-semibold text-[var(--text-secondary)]">
                  Past events & photos
                </h3>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {pastEvents.map((evt) => renderEventCard(evt, true))}
              </div>
            </section>
          )}
        </div>
      )}

      {/* Lightbox */}
      {lightboxImage && (
        <div
          onClick={() => setLightboxImage(null)}
          className="fixed inset-0 bg-black/90 z-50 flex items-center justify-center p-4 cursor-zoom-out"
        >
          <button
            type="button"
            onClick={() => setLightboxImage(null)}
            className="absolute top-4 right-4 p-2 rounded-md bg-white/10 hover:bg-white/20 text-white transition-colors"
            aria-label="Close image preview"
          >
            <X className="w-5 h-5" />
          </button>
          <img
            src={lightboxImage}
            alt="Event photo"
            referrerPolicy="no-referrer"
            className="max-w-full max-h-[90vh] rounded-md border border-[var(--border-hairline)] shadow-2xl"
          />
        </div>
      )}
    </div>
  );
}
