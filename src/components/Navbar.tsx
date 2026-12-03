import React, { useState } from "react";
import { LogOut, LogIn, Mail, Menu, X, Sun, Moon } from "lucide-react";
import { UserProfile, UserRole } from "../types";
import { ThemeMode } from "../utils/theme";

interface NavbarProps {
  currentTab: string;
  onNavigate: (tab: string) => void;
  userProfile: UserProfile | null;
  userRole: UserRole;
  onSignOut: () => void;
  isAuthenticated?: boolean;
  onOpenAuth?: () => void;
  onOpenInbox?: () => void;
  unreadCount?: number;
  theme?: ThemeMode;
  onToggleTheme?: () => void;
}

export default function Navbar({
  currentTab,
  onNavigate,
  userRole,
  onSignOut,
  isAuthenticated = true,
  onOpenAuth,
  onOpenInbox,
  unreadCount = 0,
  theme = "light",
  onToggleTheme,
}: NavbarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const showAdmin = isAuthenticated && ["admin", "moderator"].includes(userRole);

  const navItems = [
    { id: "home", label: "Home" },
    { id: "about", label: "About" },
    { id: "profiles", label: "Nerds" },
    { id: "events", label: "Events" },
    { id: "explore", label: "Explore" },
  ];

  const handleSelectTab = (id: string) => {
    onNavigate(id);
    setMobileMenuOpen(false);
  };

  return (
    <header className="sticky top-0 z-40 border-b border-[var(--border-hairline)] bg-[var(--header-glass)] backdrop-blur-sm transition-colors">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-14 sm:h-16 flex items-center justify-between gap-2 sm:gap-8">
        {/* Zone 1: Brand wordmark */}
        <button
          type="button"
          onClick={() => handleSelectTab("home")}
          className="flex items-baseline gap-1.5 text-left whitespace-nowrap shrink-0 min-h-[40px] items-center group"
        >
          <span className="font-serif text-lg sm:text-xl font-bold tracking-tight text-[var(--text-primary)]">
            BCTAB
          </span>
          <span className="font-mono text-[11px] font-medium text-[var(--text-muted)] tabular-nums">
            082
          </span>
        </button>

        {/* Zone 2: Clean single-line navigation links (Desktop) */}
        <nav className="hidden md:flex items-center gap-7" aria-label="Primary">
          {navItems.map((item) => {
            const isActive = currentTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectTab(item.id)}
                className={`relative py-1.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                  isActive
                    ? "text-[var(--text-primary)]"
                    : "text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                }`}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[var(--accent)]"
                  />
                )}
              </button>
            );
          })}

          {showAdmin && (
            <button
              type="button"
              onClick={() => handleSelectTab("admin")}
              className={`relative py-1.5 text-sm font-medium transition-colors duration-150 whitespace-nowrap shrink-0 ${
                currentTab === "admin"
                  ? "text-[#DC2626] dark:text-[#F87171]"
                  : "text-[var(--text-muted)] hover:text-[#DC2626] dark:hover:text-[#F87171]"
              }`}
            >
              Admin
              {currentTab === "admin" && (
                <span
                  aria-hidden="true"
                  className="absolute inset-x-0 -bottom-[17px] h-[2px] bg-[#DC2626] dark:bg-[#F87171]"
                />
              )}
            </button>
          )}
        </nav>

        {/* Zone 3: Theme Toggle + Actions + Mobile Toggle */}
        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          {onToggleTheme && (
            <button
              type="button"
              onClick={onToggleTheme}
              className="min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 text-[var(--text-secondary)] hover:text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] rounded-md transition-colors duration-150"
              aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
              title={theme === "dark" ? "Light mode" : "Dark mode"}
            >
              {theme === "dark" ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          )}

          {isAuthenticated ? (
            <>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onOpenInbox?.();
                }}
                className="relative min-h-[40px] inline-flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3 py-2 text-xs font-medium text-[var(--text-primary)] bg-[var(--bg-surface)] border border-[var(--border-hairline)] hover:border-[var(--text-primary)] rounded-md transition-colors duration-150 whitespace-nowrap shrink-0"
                title="Open messages inbox"
              >
                <Mail className="w-3.5 h-3.5 text-[var(--text-secondary)]" />
                <span>Inbox</span>
                {unreadCount > 0 && (
                  <span className="inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 text-[10px] font-mono font-semibold bg-[var(--accent)] text-[#141413] rounded-sm tabular-nums">
                    {unreadCount}
                  </span>
                )}
              </button>
              <button
                type="button"
                onClick={onSignOut}
                className="hidden sm:inline-flex min-h-[40px] items-center gap-1.5 px-3.5 py-2 text-xs font-medium bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] rounded-md transition-colors duration-150 whitespace-nowrap shrink-0"
                title="Sign out of Class Portal"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign out</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              onClick={onOpenAuth}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-medium bg-[var(--btn-primary-bg)] text-[var(--btn-primary-text)] hover:bg-[var(--btn-primary-hover)] rounded-md transition-colors duration-150 whitespace-nowrap shrink-0"
              title="Sign in to Class Portal"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>Sign in</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            className="md:hidden min-h-[40px] min-w-[40px] inline-flex items-center justify-center p-2 text-[var(--text-primary)] border border-[var(--border-hairline)] bg-[var(--bg-surface)] rounded-md hover:border-[var(--text-primary)] transition-colors"
            aria-label={mobileMenuOpen ? "Close navigation menu" : "Open navigation menu"}
            aria-expanded={mobileMenuOpen}
          >
            {mobileMenuOpen ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Drawer */}
      {mobileMenuOpen && (
        <>
          <div
            aria-hidden="true"
            onClick={() => setMobileMenuOpen(false)}
            className="md:hidden fixed inset-0 top-14 bg-[#141413]/30 z-30"
          />
          <div className="md:hidden relative z-40 border-t border-[var(--border-hairline)] bg-[var(--bg-canvas)] px-4 py-3 space-y-1 shadow-lg">
            {navItems.map((item) => {
              const isActive = currentTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleSelectTab(item.id)}
                  className={`w-full min-h-[44px] text-left px-3.5 py-2.5 text-sm font-medium rounded-md transition-colors flex items-center justify-between ${
                    isActive
                      ? "bg-[var(--bg-accent-soft)] text-[var(--text-primary)] font-semibold"
                      : "text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span className="w-1.5 h-1.5 rounded-full bg-[var(--accent)]" aria-hidden="true" />
                  )}
                </button>
              );
            })}
            {showAdmin && (
              <button
                type="button"
                onClick={() => handleSelectTab("admin")}
                className={`w-full min-h-[44px] text-left px-3.5 py-2.5 text-sm font-medium rounded-md transition-colors ${
                  currentTab === "admin"
                    ? "bg-red-50 dark:bg-red-950/40 text-red-700 dark:text-red-300 font-semibold"
                    : "text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
                }`}
              >
                Admin
              </button>
            )}
            {isAuthenticated && (
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  onSignOut();
                }}
                className="sm:hidden w-full min-h-[44px] text-left px-3.5 py-2.5 text-sm font-medium text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] rounded-md flex items-center gap-2 border-t border-[var(--border-hairline)] mt-2 pt-3"
              >
                <LogOut className="w-4 h-4" />
                <span>Sign out</span>
              </button>
            )}
          </div>
        </>
      )}
    </header>
  );
}