"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { HelpCircle, LogOut, Menu, User, X } from "lucide-react";
import { useState } from "react";

interface AppHeaderProps {
  userEmail?: string;
  displayName?: string;
  userRole?: string;
  userRoles?: string[];
  currentView?: string;
}

interface NavItem {
  href: string;
  label: string;
  matchPath: string;
  matchView?: string;
}

function isPatientUser(role?: string, roles: string[] = []): boolean {
  const normalized = (role ?? roles[0] ?? "").toUpperCase();
  if (
    roles.includes("RESEARCHER") ||
    roles.includes("ADMIN") ||
    roles.includes("CAREGIVER") ||
    normalized === "RESEARCHER" ||
    normalized === "ADMIN" ||
    normalized === "CAREGIVER"
  ) {
    return false;
  }
  return Boolean(role || roles.length > 0);
}

function getProfessionalNav(role?: string, roles: string[] = []): NavItem[] {
  const normalized = (role ?? roles[0] ?? "").toUpperCase();
  const hasResearch =
    roles.includes("RESEARCHER") ||
    roles.includes("ADMIN") ||
    normalized === "RESEARCHER" ||
    normalized === "ADMIN";

  if (hasResearch) {
    return [
      { href: "/research", label: "Overview", matchPath: "/research", matchView: "overview" },
      { href: "/research?view=explorer", label: "Export", matchPath: "/research", matchView: "explorer" },
      { href: "/research?view=evaluation", label: "AI Evaluation", matchPath: "/research", matchView: "evaluation" },
      { href: "/research?view=diagnostics", label: "Diagnostics", matchPath: "/research", matchView: "diagnostics" },
      { href: "/research?view=settings", label: "Settings", matchPath: "/research", matchView: "settings" },
    ];
  }

  return [
    { href: "/caregiver", label: "Overview", matchPath: "/caregiver", matchView: "overview" },
    { href: "/caregiver?view=verification", label: "Verification", matchPath: "/caregiver", matchView: "verification" },
    { href: "/caregiver?view=progress", label: "Progress", matchPath: "/caregiver", matchView: "progress" },
    { href: "/caregiver?view=safety", label: "Safety & Consent", matchPath: "/caregiver", matchView: "safety" },
    { href: "/games", label: "Cognitive Games", matchPath: "/games" },
    { href: "/caregiver?view=settings", label: "Settings", matchPath: "/caregiver", matchView: "settings" },
  ];
}

export function AppHeader({
  userEmail,
  displayName,
  userRole,
  userRoles = [],
  currentView,
}: AppHeaderProps) {
  const pathname = usePathname();
  const router = useRouter();
  const [signingOut, setSigningOut] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [profileMenuOpen, setProfileMenuOpen] = useState(false);

  const patientMode = Boolean(userEmail) && isPatientUser(userRole, userRoles);
  const firstName = (displayName ?? "Friend").split(/\s+/)[0];
  const proNavItems =
    userEmail && !patientMode ? getProfessionalNav(userRole, userRoles) : [];

  function isItemActive(item: NavItem): boolean {
    if (pathname !== item.matchPath) return false;
    if (!item.matchView) return true;
    const activeView = currentView ?? "overview";
    return activeView === item.matchView;
  }

  async function handleLogout() {
    setSigningOut(true);
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      setMobileOpen(false);
      setProfileMenuOpen(false);
      router.push("/login");
      router.refresh();
    } finally {
      setSigningOut(false);
    }
  }

  // Dedicated Patient-First Header: Logo, simple greeting, small Help button, minimal Profile menu
  if (patientMode) {
    return (
      <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-sm">
        <div className="container flex min-h-[72px] items-center justify-between gap-3 py-2">
          <div className="flex items-center gap-3">
            <Link
              href="/elder"
              className="flex shrink-0 items-center gap-2.5 rounded-xl py-1"
            >
              <span
                aria-hidden="true"
                className="flex h-11 w-11 items-center justify-center rounded-xl bg-primary text-sm font-bold tracking-tight text-primary-foreground"
              >
                MB
              </span>
              <span className="text-lg font-semibold tracking-tight text-foreground">
                MindBridge
              </span>
            </Link>
            <span className="hidden text-sm font-medium text-muted-foreground sm:inline-block">
              &middot; Hello, {firstName}
            </span>
          </div>

          <div className="relative flex items-center gap-2">
            <Link
              href="/elder?view=help"
              aria-current={currentView === "help" ? "page" : undefined}
              className={`inline-flex min-h-touch-base items-center gap-1.5 rounded-xl border px-3.5 text-sm font-semibold transition ${
                currentView === "help"
                  ? "border-primary bg-secondary text-foreground"
                  : "border-border bg-background text-foreground hover:bg-muted"
              }`}
            >
              <HelpCircle className="h-4 w-4 text-primary" aria-hidden="true" />
              <span>Help</span>
            </Link>

            <button
              type="button"
              aria-expanded={profileMenuOpen}
              aria-haspopup="menu"
              aria-label="Profile and comfort menu"
              onClick={() => setProfileMenuOpen((prev) => !prev)}
              className="inline-flex min-h-touch-base min-w-touch-base items-center justify-center gap-1.5 rounded-xl border border-border bg-background px-3 text-sm font-semibold text-foreground transition hover:bg-muted"
            >
              <User className="h-4 w-4 text-primary" aria-hidden="true" />
              <span className="hidden sm:inline">{firstName}</span>
            </button>

            {profileMenuOpen && (
              <div
                role="menu"
                aria-label="Profile options"
                className="absolute right-0 top-[calc(100%+8px)] w-56 rounded-xl border border-border bg-card p-2 shadow-md"
              >
                <Link
                  role="menuitem"
                  href="/elder"
                  onClick={() => setProfileMenuOpen(false)}
                  className="flex min-h-touch-base items-center rounded-lg px-3 text-sm font-medium text-foreground hover:bg-muted"
                >
                  Home
                </Link>
                <Link
                  role="menuitem"
                  href="/elder?view=settings"
                  onClick={() => setProfileMenuOpen(false)}
                  className="flex min-h-touch-base items-center rounded-lg px-3 text-sm font-medium text-foreground hover:bg-muted"
                >
                  Comfort &amp; Settings
                </Link>
                <div className="my-1 border-t border-border" />
                <button
                  role="menuitem"
                  type="button"
                  onClick={handleLogout}
                  disabled={signingOut}
                  className="flex min-h-touch-base w-full items-center gap-2 rounded-lg px-3 text-left text-sm font-medium text-muted-foreground hover:bg-muted hover:text-foreground disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  {signingOut ? "Signing out..." : "Sign Out"}
                </button>
              </div>
            )}
          </div>
        </div>
      </header>
    );
  }

  // Caregiver / Researcher / Public Header
  return (
    <header className="sticky top-0 z-40 border-b border-border bg-card/95 backdrop-blur-sm">
      <div className="container flex min-h-[68px] items-center justify-between gap-4 py-2">
        <Link
          href="/"
          onClick={() => setMobileOpen(false)}
          className="flex shrink-0 items-center gap-3 rounded-lg py-1"
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary text-sm font-bold tracking-tight text-primary-foreground"
          >
            MB
          </span>
          <span className="text-lg font-semibold tracking-tight text-foreground">
            MindBridge
          </span>
        </Link>

        {proNavItems.length > 0 && (
          <nav
            aria-label="Primary navigation"
            className="hidden items-center gap-1 lg:flex"
          >
            {proNavItems.map((item) => {
              const active = isItemActive(item);
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`inline-flex min-h-touch-base items-center whitespace-nowrap rounded-lg px-3 text-sm font-medium transition ${
                    active
                      ? "bg-secondary font-semibold text-foreground"
                      : "text-muted-foreground hover:bg-muted/70 hover:text-foreground"
                  }`}
                >
                  {item.label}
                </Link>
              );
            })}
          </nav>
        )}

        <div className="hidden items-center gap-2.5 lg:flex">
          {userEmail ? (
            <>
              <span className="max-w-[200px] truncate text-xs font-medium text-muted-foreground">
                {userEmail}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                disabled={signingOut}
                className="inline-flex min-h-touch-base items-center gap-2 whitespace-nowrap rounded-lg border border-border bg-card px-3.5 text-sm font-medium text-foreground transition hover:bg-muted disabled:opacity-50"
              >
                <LogOut className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                {signingOut ? "Signing out..." : "Sign Out"}
              </button>
            </>
          ) : (
            <>
              <Link
                href="/login"
                className="inline-flex min-h-touch-base items-center rounded-lg border border-border bg-card px-4 text-sm font-semibold text-foreground transition hover:bg-muted"
              >
                Sign In
              </Link>
              <Link
                href="/register"
                className="inline-flex min-h-touch-base items-center rounded-lg bg-primary px-4 text-sm font-semibold text-primary-foreground transition hover:opacity-95"
              >
                Get Started
              </Link>
            </>
          )}
        </div>

        <button
          type="button"
          onClick={() => setMobileOpen((prev) => !prev)}
          aria-expanded={mobileOpen}
          aria-controls="mobile-nav"
          aria-label={mobileOpen ? "Close navigation menu" : "Open navigation menu"}
          className="inline-flex min-h-touch-elder min-w-touch-elder items-center justify-center rounded-lg border border-border bg-card px-3 text-sm font-semibold text-foreground hover:bg-muted lg:hidden"
        >
          {mobileOpen ? (
            <X className="h-5 w-5" aria-hidden="true" />
          ) : (
            <Menu className="h-5 w-5" aria-hidden="true" />
          )}
          <span className="ml-2 hidden sm:inline">Menu</span>
        </button>
      </div>

      {mobileOpen && (
        <div
          id="mobile-nav"
          className="border-t border-border bg-card px-4 py-4 lg:hidden"
        >
          {proNavItems.length > 0 && (
            <nav aria-label="Mobile navigation" className="flex flex-col gap-1.5">
              {proNavItems.map((item) => {
                const active = isItemActive(item);
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    onClick={() => setMobileOpen(false)}
                    aria-current={active ? "page" : undefined}
                    className={`inline-flex min-h-touch-elder items-center rounded-lg px-4 text-base font-medium ${
                      active
                        ? "bg-secondary font-semibold text-foreground"
                        : "text-foreground hover:bg-muted"
                    }`}
                  >
                    {item.label}
                  </Link>
                );
              })}
            </nav>
          )}

          <div className={proNavItems.length > 0 ? "mt-4 border-t border-border pt-4" : ""}>
            {userEmail ? (
              <div className="flex flex-col gap-3">
                <p className="truncate px-1 text-sm text-muted-foreground">
                  Signed in as <strong className="text-foreground">{userEmail}</strong>
                </p>
                <button
                  type="button"
                  onClick={handleLogout}
                  disabled={signingOut}
                  className="inline-flex min-h-touch-elder w-full items-center justify-center gap-2 rounded-lg border border-border bg-background px-4 text-base font-semibold text-foreground hover:bg-muted disabled:opacity-50"
                >
                  <LogOut className="h-4 w-4" aria-hidden="true" />
                  {signingOut ? "Signing out..." : "Sign Out"}
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 gap-2.5">
                <Link
                  href="/login"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-touch-elder items-center justify-center rounded-lg border border-border bg-background px-4 text-base font-semibold text-foreground"
                >
                  Sign In
                </Link>
                <Link
                  href="/register"
                  onClick={() => setMobileOpen(false)}
                  className="inline-flex min-h-touch-elder items-center justify-center rounded-lg bg-primary px-4 text-base font-semibold text-primary-foreground"
                >
                  Get Started
                </Link>
              </div>
            )}
          </div>
        </div>
      )}
    </header>
  );
}
