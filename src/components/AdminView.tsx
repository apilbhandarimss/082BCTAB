import React, { useEffect, useState } from "react";
import { ShieldAlert, Trash2, Mail, ShieldCheck, RefreshCw, Pencil, Check, X } from "lucide-react";
import { collection, getDocs, doc, setDoc, updateDoc, deleteDoc } from "firebase/firestore";
import { db } from "../lib/firebase";
import { UserProfile, ExceptionEmail, UserRole } from "../types";

interface AdminViewProps {
  currentUserUid: string;
  currentUserRole: UserRole;
  onRefreshProfile?: () => void;
}

export default function AdminView({
  currentUserUid,
  currentUserRole,
  onRefreshProfile,
}: AdminViewProps) {
  const [users, setUsers] = useState<UserProfile[]>([]);
  const [roles, setRoles] = useState<Record<string, UserRole>>({});
  const [exceptions, setExceptions] = useState<ExceptionEmail[]>([]);
  const [newExceptionEmail, setNewExceptionEmail] = useState("");
  const [confirmRemoveEmail, setConfirmRemoveEmail] = useState<string | null>(null);
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [editingName, setEditingName] = useState("");
  const [savingNameUid, setSavingNameUid] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const loadData = async () => {
    try {
      setLoading(true);
      setError("");

      const [usersSnap, rolesSnap, exceptionsSnap] = await Promise.all([
        getDocs(collection(db, "users")),
        getDocs(collection(db, "roles")),
        getDocs(collection(db, "exceptionEmails")),
      ]);

      const usersList: UserProfile[] = [];
      usersSnap.forEach((docSnap) => {
        usersList.push({ uid: docSnap.id, ...docSnap.data() } as UserProfile);
      });
      setUsers(usersList);

      const rolesMap: Record<string, UserRole> = {};
      rolesSnap.forEach((docSnap) => {
        rolesMap[docSnap.id] = docSnap.data().role as UserRole;
      });
      setRoles(rolesMap);

      const exceptionsList: ExceptionEmail[] = [];
      exceptionsSnap.forEach((docSnap) => {
        exceptionsList.push({ email: docSnap.id, ...docSnap.data() } as ExceptionEmail);
      });
      setExceptions(exceptionsList);
    } catch (err) {
      console.error("Error loading admin lists:", err);
      setError("Failed to fetch admin lists. Check Firestore permissions.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleAddException = async (e: React.FormEvent) => {
    e.preventDefault();
    const email = newExceptionEmail.trim().toLowerCase();
    if (!email) return;

    try {
      setError("");
      setSuccess("");
      const exceptionRef = doc(db, "exceptionEmails", email);
      await setDoc(exceptionRef, {
        email,
        addedBy: currentUserUid,
        addedAt: new Date(),
      });
      setNewExceptionEmail("");
      setSuccess(`Authorized ${email}.`);
      loadData();
    } catch (err) {
      console.error("Error adding exception email:", err);
      setError("Could not write to exceptions list. Admin permissions required.");
    }
  };

  const handleRemoveException = async (email: string) => {
    try {
      setError("");
      setSuccess("");
      await deleteDoc(doc(db, "exceptionEmails", email));
      setConfirmRemoveEmail(null);
      setSuccess(`Removed ${email} from exceptions.`);
      loadData();
    } catch (err) {
      console.error("Error removing exception:", err);
      setError("Failed to remove exception email.");
    }
  };

  const handleUpdateRole = async (
    targetUid: string,
    targetEmail: string,
    newRole: UserRole
  ) => {
    try {
      setError("");
      setSuccess("");
      const roleRef = doc(db, "roles", targetUid);
      await setDoc(
        roleRef,
        {
          uid: targetUid,
          email: targetEmail,
          role: newRole,
          grantedBy: currentUserUid,
          grantedAt: new Date(),
        },
        { merge: true }
      );

      setSuccess(`Updated role for ${targetEmail} to ${newRole}.`);
      setRoles((prev) => ({ ...prev, [targetUid]: newRole }));
    } catch (err) {
      console.error("Error changing role:", err);
      setError("Permission denied. Only Admins can re-assign roles.");
    }
  };

  const handleStartEditName = (user: UserProfile) => {
    setError("");
    setSuccess("");
    setEditingUid(user.uid);
    setEditingName(user.name || "");
  };

  const handleCancelEditName = () => {
    setEditingUid(null);
    setEditingName("");
  };

  const handleSaveName = async (targetUid: string) => {
    const trimmed = editingName.trim().slice(0, 80);
    if (!trimmed) {
      setError("Student name cannot be empty.");
      return;
    }

    try {
      setSavingNameUid(targetUid);
      setError("");
      setSuccess("");
      await updateDoc(doc(db, "users", targetUid), { name: trimmed });
      setUsers((prev) =>
        prev.map((u) => (u.uid === targetUid ? { ...u, name: trimmed } : u))
      );
      setEditingUid(null);
      setEditingName("");
      setSuccess(`Updated name to ${trimmed}.`);
      if (targetUid === currentUserUid) {
        onRefreshProfile?.();
      }
    } catch (err) {
      console.error("Error updating student name:", err);
      setError("Could not update student name. Ensure admin Firestore rules are deployed.");
    } finally {
      setSavingNameUid(null);
    }
  };

  if (currentUserRole !== "admin" && currentUserRole !== "moderator") {
    return (
      <div className="max-w-4xl mx-auto py-16 px-4 text-center">
        <ShieldAlert className="w-10 h-10 text-red-700 dark:text-red-400 mx-auto mb-3" />
        <h2 className="font-serif text-2xl font-semibold text-[var(--text-primary)] mb-2">
          Access restricted
        </h2>
        <p className="text-sm text-[var(--text-secondary)] max-w-sm mx-auto">
          This area is limited to portal administrators and moderators.
        </p>
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto py-8 sm:py-12 px-4 sm:px-6 text-[var(--text-primary)] animate-view-enter">
      {/* Header */}
      <div className="border-b border-[var(--border-hairline)] pb-6 mb-6 sm:mb-8 flex flex-wrap gap-4 justify-between items-end">
        <div>
          <span className="block text-xs font-medium uppercase tracking-[0.14em] text-[var(--text-muted)] mb-2">
            Administration
          </span>
          <h2 className="font-serif text-3xl font-semibold text-[var(--text-primary)]">
            Portal settings & roles
          </h2>
          <p className="text-sm text-[var(--text-secondary)] mt-1">
            Signed in as <span className="font-medium">{currentUserRole}</span>. Manage student roles and non-campus exception emails.
          </p>
        </div>

        <button
          type="button"
          onClick={loadData}
          className="inline-flex items-center gap-1.5 px-3 py-2 border border-[var(--border-hairline)] hover:border-[var(--text-primary)] bg-[var(--bg-surface)] rounded-md text-xs font-medium"
        >
          <RefreshCw className="w-3.5 h-3.5" />
          <span>Refresh</span>
        </button>
      </div>

      {error && (
        <div className="border border-red-300 dark:border-red-900 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 px-4 py-3 rounded-md mb-6 text-xs font-medium">
          {error}
        </div>
      )}

      {success && (
        <div className="border border-emerald-300 dark:border-emerald-900 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-200 px-4 py-3 rounded-md mb-6 text-xs font-medium">
          {success}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Exception Emails */}
        <div className="lg:col-span-1">
          <div className="border border-[var(--border-hairline)] rounded-md p-6 bg-[var(--bg-surface)]">
            <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)] border-b border-[var(--border-hairline)] pb-3 mb-4 flex items-center gap-2">
              <Mail className="w-4 h-4 text-[var(--accent)]" />
              <span>Exception emails</span>
            </h3>

            {currentUserRole === "admin" && (
              <form onSubmit={handleAddException} className="space-y-3 mb-6">
                <div>
                  <label className="block text-xs font-medium mb-1.5 text-[var(--text-secondary)]">
                    Allow-list email address
                  </label>
                  <input
                    type="email"
                    required
                    value={newExceptionEmail}
                    onChange={(e) => setNewExceptionEmail(e.target.value)}
                    placeholder="professor@ioe.edu.np"
                    className="w-full px-3 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--text-primary)]"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] py-2 text-xs font-medium rounded-md transition-colors"
                >
                  Authorize email
                </button>
              </form>
            )}

            <div className="space-y-2 max-h-[280px] overflow-y-auto pr-1">
              {exceptions.length === 0 ? (
                <div className="text-xs text-[var(--text-muted)] text-center py-4">
                  No exception emails added.
                </div>
              ) : (
                exceptions.map((exc) => (
                  <div
                    key={exc.email}
                    className="flex items-center justify-between gap-2 p-2.5 border border-[var(--border-hairline)] bg-[var(--bg-canvas)] rounded-md text-xs"
                  >
                    <span className="font-mono truncate text-[var(--text-primary)]" title={exc.email}>
                      {exc.email}
                    </span>
                    {currentUserRole === "admin" &&
                      (confirmRemoveEmail === exc.email ? (
                        <div className="flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            onClick={() => setConfirmRemoveEmail(null)}
                            className="px-2 py-0.5 bg-[var(--bg-surface)] border border-[var(--border-hairline)] text-[var(--text-secondary)] rounded text-[11px]"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() => handleRemoveException(exc.email)}
                            className="px-2 py-0.5 bg-red-700 text-white rounded text-[11px]"
                          >
                            Remove
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => setConfirmRemoveEmail(exc.email)}
                          className="text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30 p-1 rounded transition-colors shrink-0"
                          title="Remove exception"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      ))}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>

        {/* Roles Table / Mobile Cards */}
        <div className="lg:col-span-2">
          <div className="border border-[var(--border-hairline)] rounded-md p-4 sm:p-6 bg-[var(--bg-surface)]">
            <h3 className="font-serif text-lg font-semibold text-[var(--text-primary)] border-b border-[var(--border-hairline)] pb-3 mb-4 flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-[var(--accent)]" />
              <span>Registered students & roles</span>
            </h3>

            {loading ? (
              <div className="text-center text-sm text-[var(--text-muted)] py-8">
                Loading directory records...
              </div>
            ) : users.length === 0 ? (
              <div className="text-center text-sm text-[var(--text-muted)] py-8">
                No users registered yet.
              </div>
            ) : (
              <>
                {/* Mobile Stacked Role Cards */}
                <div className="sm:hidden divide-y divide-[var(--border-soft)]">
                  {users.map((user) => {
                    const userRole = roles[user.uid] || "student";
                    const isEditing = editingUid === user.uid;
                    return (
                      <div key={user.uid} className="py-3.5 space-y-2">
                        <div className="flex items-center justify-between gap-3">
                          <div className="min-w-0 flex-1">
                            {isEditing ? (
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="text"
                                  value={editingName}
                                  maxLength={80}
                                  autoFocus
                                  onChange={(e) => setEditingName(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === "Enter") {
                                      e.preventDefault();
                                      handleSaveName(user.uid);
                                    } else if (e.key === "Escape") {
                                      handleCancelEditName();
                                    }
                                  }}
                                  className="min-w-0 flex-1 px-2.5 py-1.5 border border-[var(--text-primary)] rounded bg-[var(--bg-canvas)] text-sm text-[var(--text-primary)] outline-none"
                                />
                                <button
                                  type="button"
                                  disabled={savingNameUid === user.uid}
                                  onClick={() => handleSaveName(user.uid)}
                                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)]"
                                  aria-label="Save name"
                                >
                                  <Check className="w-3.5 h-3.5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={handleCancelEditName}
                                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded border border-[var(--border-hairline)] text-[var(--text-secondary)]"
                                  aria-label="Cancel edit"
                                >
                                  <X className="w-3.5 h-3.5" />
                                </button>
                              </div>
                            ) : (
                              <div className="flex items-center gap-1.5 min-w-0">
                                <span className="text-sm font-medium text-[var(--text-primary)] truncate">
                                  {user.name}
                                </span>
                                {currentUserRole === "admin" && (
                                  <button
                                    type="button"
                                    onClick={() => handleStartEditName(user)}
                                    className="p-1.5 text-[var(--text-muted)] hover:text-[var(--text-primary)] rounded shrink-0"
                                    title="Edit student name"
                                    aria-label={`Edit name for ${user.name}`}
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </div>
                            )}
                            <div className="font-mono text-[11px] text-[var(--text-muted)] truncate">
                              {user.email}
                            </div>
                          </div>
                          {!isEditing && (
                            <div className="shrink-0">
                              {currentUserRole === "admin" ? (
                                <select
                                  value={userRole}
                                  onChange={(e) =>
                                    handleUpdateRole(
                                      user.uid,
                                      user.email,
                                      e.target.value as UserRole
                                    )
                                  }
                                  className="min-h-[38px] border border-[var(--border-hairline)] focus:border-[var(--text-primary)] bg-[var(--bg-canvas)] text-[var(--text-primary)] px-2.5 py-1.5 rounded text-xs font-medium outline-none cursor-pointer"
                                >
                                  <option value="admin">Admin</option>
                                  <option value="moderator">Moderator</option>
                                  <option value="cr">CR</option>
                                  <option value="locus_cr">Locus CR</option>
                                  <option value="student">Student</option>
                                </select>
                              ) : (
                                <span className="text-xs text-[var(--text-secondary)] capitalize">
                                  {userRole}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Desktop Table */}
                <div className="hidden sm:block overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead>
                      <tr className="border-b border-[var(--border-hairline)] text-[var(--text-muted)]">
                        <th className="py-2.5 pr-3 font-medium">Student</th>
                        <th className="py-2.5 pr-3 font-medium">Email</th>
                        <th className="py-2.5 text-right font-medium">Role</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--border-soft)]">
                      {users.map((user) => {
                        const userRole = roles[user.uid] || "student";
                        const isEditing = editingUid === user.uid;
                        return (
                          <tr key={user.uid} className="hover:bg-[var(--bg-canvas)]">
                            <td className="py-3 pr-3 font-medium text-[var(--text-primary)]">
                              {isEditing ? (
                                <div className="flex items-center gap-1.5 max-w-xs">
                                  <input
                                    type="text"
                                    value={editingName}
                                    maxLength={80}
                                    autoFocus
                                    onChange={(e) => setEditingName(e.target.value)}
                                    onKeyDown={(e) => {
                                      if (e.key === "Enter") {
                                        e.preventDefault();
                                        handleSaveName(user.uid);
                                      } else if (e.key === "Escape") {
                                        handleCancelEditName();
                                      }
                                    }}
                                    className="min-w-0 flex-1 px-2.5 py-1 border border-[var(--text-primary)] rounded bg-[var(--bg-surface)] text-xs text-[var(--text-primary)] outline-none"
                                  />
                                  <button
                                    type="button"
                                    disabled={savingNameUid === user.uid}
                                    onClick={() => handleSaveName(user.uid)}
                                    className="p-1 rounded bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] disabled:opacity-50"
                                    title="Save name"
                                    aria-label="Save name"
                                  >
                                    <Check className="w-3.5 h-3.5" />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={handleCancelEditName}
                                    className="p-1 rounded border border-[var(--border-hairline)] text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                                    title="Cancel"
                                    aria-label="Cancel edit"
                                  >
                                    <X className="w-3.5 h-3.5" />
                                  </button>
                                </div>
                              ) : (
                                <div className="inline-flex items-center gap-1.5 group">
                                  <span>{user.name}</span>
                                  {currentUserRole === "admin" && (
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditName(user)}
                                      className="p-1 rounded text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] transition-colors"
                                      title="Edit student name"
                                      aria-label={`Edit name for ${user.name}`}
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                  )}
                                </div>
                              )}
                            </td>
                            <td className="py-3 pr-3 font-mono text-[11px] text-[var(--text-muted)]">
                              {user.email}
                            </td>
                            <td className="py-3 text-right">
                              {currentUserRole === "admin" ? (
                                <select
                                  value={userRole}
                                  onChange={(e) =>
                                    handleUpdateRole(
                                      user.uid,
                                      user.email,
                                      e.target.value as UserRole
                                    )
                                  }
                                  className="border border-[var(--border-hairline)] focus:border-[var(--text-primary)] bg-[var(--bg-surface)] text-[var(--text-primary)] px-2.5 py-1 rounded text-xs font-medium outline-none cursor-pointer"
                                >
                                  <option value="admin">Admin</option>
                                  <option value="moderator">Moderator</option>
                                  <option value="cr">CR</option>
                                  <option value="locus_cr">Locus CR</option>
                                  <option value="student">Student</option>
                                </select>
                              ) : (
                                <span className="text-xs text-[var(--text-secondary)] capitalize">
                                  {userRole}
                                </span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
