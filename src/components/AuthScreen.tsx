import React, { useState } from "react";
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  signInWithPopup,
  GoogleAuthProvider,
  signOut,
  sendPasswordResetEmail,
  sendEmailVerification,
  User,
} from "firebase/auth";
import { doc, getDoc, collection, query, where, getDocs } from "firebase/firestore";
import { auth, db } from "../lib/firebase";
import { validatePcampusEmail } from "../utils/helpers";
import { Key, Mail, User as UserIcon, ShieldAlert, MailCheck, ArrowLeft } from "lucide-react";

interface AuthScreenProps {
  onSuccess: () => void;
  onBack?: () => void;
}

interface AccessCheckResult {
  allowed: boolean;
  permissionBlocked?: boolean;
}

export default function AuthScreen({ onSuccess, onBack }: AuthScreenProps) {
  const [isRegister, setIsRegister] = useState(false);
  const [isReset, setIsReset] = useState(false);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [name, setName] = useState("");
  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");
  const [loading, setLoading] = useState(false);
  const [pendingUser, setPendingUser] = useState<User | null>(null);

  const validateAccess = async (userEmail: string): Promise<AccessCheckResult> => {
    const trimmed = userEmail.trim();
    const lowered = trimmed.toLowerCase();

    if (validatePcampusEmail(trimmed)) {
      return { allowed: true };
    }

    try {
      const lowerSnap = await getDoc(doc(db, "exceptionEmails", lowered));
      if (lowerSnap.exists()) {
        return { allowed: true };
      }
      if (trimmed !== lowered) {
        const rawSnap = await getDoc(doc(db, "exceptionEmails", trimmed));
        if (rawSnap.exists()) {
          return { allowed: true };
        }
      }

      // Fallback check if exception was stored with random doc id and email field
      try {
        const q = query(collection(db, "exceptionEmails"), where("email", "==", lowered));
        const qSnap = await getDocs(q);
        if (!qSnap.empty) {
          return { allowed: true };
        }
      } catch {
        // Ignore list query permission errors when unauthenticated
      }

      return { allowed: false };
    } catch (err: any) {
      if (err?.code === "permission-denied") {
        return { allowed: false, permissionBlocked: true };
      }
      console.error("Error reading exceptions list:", err);
      return { allowed: false };
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setLoading(true);

    const targetEmail = email.trim().toLowerCase();

    try {
      if (isRegister) {
        const access = await validateAccess(targetEmail);
        if (!access.allowed && !access.permissionBlocked) {
          throw new Error(
            "Only Pulchowk Campus BCT emails (rolls 001–048) or approved exception addresses can register."
          );
        }

        const credential = await createUserWithEmailAndPassword(auth, targetEmail, password);
        const user = credential.user;

        try {
          await sendEmailVerification(user);
        } catch (verifErr) {
          console.error("Failed to send verification email:", verifErr);
        }

        onSuccess();
        return;
      }

      // Sign in first so authenticated context exists when checking exceptionEmails
      const credential = await signInWithEmailAndPassword(auth, targetEmail, password);
      const signedInUser = credential.user;

      if (signedInUser.emailVerified) {
        const access = await validateAccess(signedInUser.email || targetEmail);
        if (!access.allowed && !access.permissionBlocked) {
          await signOut(auth);
          throw new Error(
            "Only Pulchowk Campus BCT emails (rolls 001–048) or approved exception addresses can sign in."
          );
        }
      }

      onSuccess();
    } catch (err: any) {
      console.error("Auth error:", err);
      let errMsg = err.message || "Authentication failed.";
      if (err.code === "auth/email-already-in-use") {
        errMsg = "This email is already registered. Try signing in instead.";
      } else if (err.code === "auth/invalid-credential") {
        errMsg = "Incorrect email or password.";
      } else if (err.code === "auth/weak-password") {
        errMsg = "Password must be at least 6 characters long.";
      } else if (err.code === "auth/operation-not-allowed") {
        errMsg = "Email/password sign-in is not enabled in Firebase Authentication.";
      }
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleResendVerification = async () => {
    if (!pendingUser) return;
    setLoading(true);
    setError("");
    try {
      await sendEmailVerification(pendingUser);
      setSuccessMsg("Verification email resent. Check your inbox and spam folder.");
    } catch (err: any) {
      console.error("Resend verification error:", err);
      setError("Could not resend the verification email right now. Please try again shortly.");
    } finally {
      setLoading(false);
    }
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setError("");
    setSuccessMsg("");
    setLoading(true);

    const targetEmail = email.trim().toLowerCase();

    if (!targetEmail) {
      setError("Please enter your campus email address first.");
      setLoading(false);
      return;
    }

    try {
      const access = await validateAccess(targetEmail);
      if (!access.allowed && !access.permissionBlocked) {
        throw new Error(
          "Only Pulchowk Campus BCT emails (rolls 001–048) or approved exception addresses are allowed."
        );
      }

      await sendPasswordResetEmail(auth, targetEmail);
      setSuccessMsg("Password reset link sent. Check your inbox and spam folder.");
    } catch (err: any) {
      console.error("Password reset error:", err);
      let errMsg = err.message || "Could not send password reset email.";
      if (err.code === "auth/user-not-found") {
        errMsg = "No account found with this email address.";
      } else if (err.code === "auth/invalid-email") {
        errMsg = "Please enter a valid email address.";
      }
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  const handleGoogleAuth = async () => {
    setError("");
    setSuccessMsg("");
    setLoading(true);
    const provider = new GoogleAuthProvider();

    try {
      const result = await signInWithPopup(auth, provider);
      const user = result.user;
      const userEmail = user.email || "";

      const access = await validateAccess(userEmail);
      if (!access.allowed && !access.permissionBlocked) {
        await signOut(auth);
        throw new Error(
          "Access restricted to Pulchowk Campus BCT emails (rolls 001–048) or approved exception addresses."
        );
      }

      // Profile & role creation is handled in one place by App.tsx onAuthStateChanged
      // to avoid concurrent writes racing on roles/{uid}.
      onSuccess();
    } catch (err: any) {
      console.error("Google Auth error:", err);
      let errMsg = err.message || "Failed to sign in with Google.";
      if (err.code === "auth/popup-closed-by-user") {
        errMsg = "Google Sign-In was closed before completing.";
      } else if (err.code === "auth/operation-not-allowed") {
        errMsg = "Google Sign-In is not enabled in Firebase Authentication.";
      }
      setError(errMsg);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-[100dvh] bg-[var(--bg-canvas)] flex flex-col items-center justify-center p-4 sm:p-6 animate-view-enter">
      <div className="w-full max-w-md border border-[var(--border-hairline)] rounded-lg p-5 sm:p-8 bg-[var(--bg-surface)] shadow-[var(--card-shadow)]">
        {onBack && (
          <button
            type="button"
            onClick={onBack}
            className="mb-5 min-h-[36px] inline-flex items-center gap-1.5 text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Home
          </button>
        )}

        <div className="mb-6 pb-5 border-b border-[var(--border-hairline)]">
          <p className="font-mono text-[11px] font-medium text-[var(--text-muted)] mb-2">
            Pulchowk Campus · BCT 082
          </p>
          <h1 className="font-serif text-2xl sm:text-3xl font-semibold text-[var(--text-primary)] tracking-tight">
            {isReset ? "Reset password" : isRegister ? "Create student account" : "Sign in to Portal"}
          </h1>
          <p className="text-sm text-[var(--text-muted)] mt-1.5">
            {isReset
              ? "We will send a recovery link to your campus inbox."
              : "For verified BCT students and approved guests."}
          </p>
        </div>

        {error && (
          <div className="border border-red-300 dark:border-red-900/70 bg-red-50 dark:bg-red-950/40 text-red-800 dark:text-red-200 rounded-md p-3.5 mb-5 text-xs leading-relaxed flex items-start gap-2.5">
            <ShieldAlert className="w-4 h-4 shrink-0 text-red-600 dark:text-red-400 mt-0.5" />
            <div className="flex-1">
              <p className="font-medium">{error}</p>
              {pendingUser && (
                <button
                  type="button"
                  onClick={handleResendVerification}
                  disabled={loading}
                  className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline hover:no-underline disabled:opacity-50"
                >
                  <MailCheck className="w-3.5 h-3.5" />
                  Resend verification email
                </button>
              )}
            </div>
          </div>
        )}

        {successMsg && (
          <div className="border border-emerald-300 dark:border-emerald-900/70 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-900 dark:text-emerald-200 rounded-md p-3.5 mb-5 text-xs leading-relaxed">
            <p className="font-medium">{successMsg}</p>
            {pendingUser && (
              <button
                type="button"
                onClick={handleResendVerification}
                disabled={loading}
                className="mt-2 inline-flex items-center gap-1 text-xs font-semibold underline hover:no-underline disabled:opacity-50"
              >
                <MailCheck className="w-3.5 h-3.5" />
                Resend verification email
              </button>
            )}
          </div>
        )}

        {isReset ? (
          <form onSubmit={handlePasswordReset} className="space-y-4">
            <div>
              <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                Campus or Exception Email
              </label>
              <div className="relative">
                <Mail className="absolute left-3 top-2.5 w-4 h-4 text-[var(--text-muted)]" />
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="082bct013.apil@pcampus.edu.np"
                  className="w-full pl-9 pr-3 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--text-primary)] transition-colors"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] py-2.5 text-sm font-medium rounded-md transition-colors disabled:opacity-50"
            >
              {loading ? "Sending link..." : "Send reset link"}
            </button>

            <div className="pt-2 text-center">
              <button
                type="button"
                onClick={() => {
                  setIsReset(false);
                  setError("");
                  setSuccessMsg("");
                }}
                className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
              >
                Back to sign in
              </button>
            </div>
          </form>
        ) : (
          <>
            <form onSubmit={handleEmailAuth} className="space-y-4">
              {isRegister && (
                <div>
                  <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <UserIcon className="absolute left-3 top-2.5 w-4 h-4 text-[var(--text-muted)]" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Apil Bhandari"
                      className="w-full pl-9 pr-3 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--text-primary)] transition-colors"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-[var(--text-secondary)] mb-1.5">
                  Campus or Exception Email
                </label>
                <div className="relative">
                  <Mail className="absolute left-3 top-2.5 w-4 h-4 text-[var(--text-muted)]" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="082bct013.apil@pcampus.edu.np"
                    className="w-full pl-9 pr-3 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--text-primary)] transition-colors"
                  />
                </div>
                <p className="text-[11px] text-[var(--text-muted)] mt-1 font-mono">
                  Format: {"{batch}bct{roll}.{name}@pcampus.edu.np"} (001–048)
                </p>
              </div>

              <div>
                <div className="flex justify-between items-center mb-1.5">
                  <label className="block text-xs font-medium text-[var(--text-secondary)]">
                    Password
                  </label>
                  {!isRegister && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsReset(true);
                        setError("");
                        setSuccessMsg("");
                      }}
                      className="text-xs text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
                    >
                      Forgot password?
                    </button>
                  )}
                </div>
                <div className="relative">
                  <Key className="absolute left-3 top-2.5 w-4 h-4 text-[var(--text-muted)]" />
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-9 pr-3 py-2 border border-[var(--border-hairline)] rounded-md bg-[var(--bg-canvas)] focus:bg-[var(--bg-surface)] text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none focus:border-[var(--text-primary)] transition-colors"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] py-2.5 text-sm font-medium rounded-md transition-colors disabled:opacity-50"
              >
                {loading ? "Signing in..." : isRegister ? "Create account" : "Sign in"}
              </button>
            </form>

            <div className="relative flex py-5 items-center">
              <div className="flex-grow border-t border-[var(--border-hairline)]" />
              <span className="flex-shrink mx-3 text-xs text-[var(--text-muted)]">or</span>
              <div className="flex-grow border-t border-[var(--border-hairline)]" />
            </div>

            <button
              type="button"
              onClick={handleGoogleAuth}
              disabled={loading}
              className="w-full bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] py-2.5 text-sm font-medium rounded-md hover:bg-[var(--bg-canvas)] transition-colors flex items-center justify-center gap-2.5 disabled:opacity-50"
            >
              <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                <path
                  fill="#EA4335"
                  d="M12 5.04c1.62 0 3.08.56 4.22 1.65l3.16-3.16C17.43 1.68 14.9 1 12 1 7.35 1 3.39 3.65 1.5 7.5l3.61 2.8C6.01 7.02 8.78 5.04 12 5.04z"
                />
                <path
                  fill="#4285F4"
                  d="M23.49 12.27c0-.81-.07-1.59-.2-2.36H12v4.51h6.46c-.29 1.48-1.14 2.73-2.4 3.58l3.61 2.8c2.11-1.95 3.82-5.32 3.82-8.53z"
                />
                <path
                  fill="#FBBC05"
                  d="M5.11 14.7c-.24-.73-.38-1.52-.38-2.33s.14-1.6.38-2.33L1.5 7.24C.54 9.12 0 11.24 0 13.5s.54 4.38 1.5 6.26l3.61-2.8z"
                />
                <path
                  fill="#34A853"
                  d="M12 23c3.24 0 5.97-1.08 7.96-2.91l-3.61-2.8c-1.11.75-2.52 1.2-4.35 1.2-3.22 0-5.99-1.98-6.89-5.26l-3.61 2.8C3.39 20.35 7.35 23 12 23z"
                />
              </svg>
              <span>Continue with Google</span>
            </button>

            <div className="mt-6 text-center">
              <button
                type="button"
                onClick={() => {
                  setIsRegister(!isRegister);
                  setError("");
                  setSuccessMsg("");
                  setPendingUser(null);
                }}
                className="text-xs font-medium text-[var(--text-muted)] hover:text-[var(--text-primary)] transition-colors"
              >
                {isRegister
                  ? "Already have an account? Sign in"
                  : "New BCT student? Create an account"}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}