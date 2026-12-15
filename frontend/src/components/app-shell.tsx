
"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";

import Link from "next/link";
import Image from "next/image";
import { usePathname, useRouter } from "next/navigation";

import {
  Activity,
  ClipboardList,
  Bell,
  Camera,
  ChevronDown,
  Clock3,
  LayoutDashboard,
  MapPin,
  Menu,
  Moon,
  Settings,
  ShieldCheck,
  Sun,
  X,
} from "lucide-react";

type AppShellProps = {
  children: ReactNode;
};

type Theme = "light" | "dark";

const THEME_KEY = "roadsight-theme";

const NAVIGATION = [
  {
    label: "Overview",
    href: "/dashboard",
    icon: LayoutDashboard,
  },
  {
    label: "Road inspections",
    href: "/inspections",
    icon: Camera,
  },
  {
    label: "Inspection history",
    href: "/history",
    icon: Clock3,
  },
  {
    label: "Complaint analysis",
    href: "/complaints",
    icon: ClipboardList,
  },
  {
    label: "Priority overview",
    href: "/priority-map",
    icon: MapPin,
  },
  {
    label: "Model monitoring",
    href: "/dashboard#monitoring",
    icon: Activity,
  },
  {
    label: "Settings",
    href: "/settings",
    icon: Settings,
  },
];

function getPageTitle(pathname: string) {
  if (pathname.startsWith("/history/")) {
    return "Inspection details";
  }

  return (
    NAVIGATION.find((item) => {
      if (item.href === "/dashboard#monitoring") return false;
      return pathname === item.href ||
        (item.href !== "/dashboard" &&
          pathname.startsWith(`${item.href}/`));
    })?.label ?? "RoadSight AI"
  );
}

function subscribeTheme(onStoreChange: () => void) {
  const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
  const onSystemThemeChange = () => {
    try {
      const stored = localStorage.getItem(THEME_KEY);
      if (stored !== "dark" && stored !== "light") onStoreChange();
    } catch {
      onStoreChange();
    }
  };
  window.addEventListener("storage", onStoreChange);
  window.addEventListener("roadsight-theme-change", onStoreChange);
  systemTheme.addEventListener("change", onSystemThemeChange);

  return () => {
    window.removeEventListener("storage", onStoreChange);
    window.removeEventListener("roadsight-theme-change", onStoreChange);
    systemTheme.removeEventListener("change", onSystemThemeChange);
  };
}

function getThemeSnapshot(): Theme {
  try {
    const stored = localStorage.getItem(THEME_KEY);
    if (stored === "dark" || stored === "light") {
      return stored;
    }
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  } catch {
    // Follow the system theme if storage is unavailable.
    return window.matchMedia("(prefers-color-scheme: dark)").matches
      ? "dark"
      : "light";
  }
}

function getServerThemeSnapshot(): Theme {
  return "light";
}

function AppShellContent({ children }: AppShellProps) {
  const pathname = usePathname();
  const router = useRouter();

  const theme = useSyncExternalStore(
    subscribeTheme,
    getThemeSnapshot,
    getServerThemeSnapshot
  );
  const [mobileOpenPath, setMobileOpenPath] = useState<string | null>(null);
  const [profileOpenPath, setProfileOpenPath] = useState<string | null>(null);

  const mobileOpen = mobileOpenPath === pathname;
  const profileOpen = profileOpenPath === pathname;

  const setMobileOpen = useCallback(
    (open: boolean | ((current: boolean) => boolean)) => {
      setMobileOpenPath((currentPath) => {
        const current = currentPath === pathname;
        const next = typeof open === "function" ? open(current) : open;
        return next ? pathname : null;
      });
    },
    [pathname]
  );

  const setProfileOpen = useCallback(
    (open: boolean | ((current: boolean) => boolean)) => {
      setProfileOpenPath((currentPath) => {
        const current = currentPath === pathname;
        const next = typeof open === "function" ? open(current) : open;
        return next ? pathname : null;
      });
    },
    [pathname]
  );

  // Sync the document root class and colorScheme with the current theme.
  useEffect(() => {
    document.documentElement.classList.toggle(
      "dark",
      theme === "dark"
    );

    document.documentElement.style.colorScheme = theme;
  }, [theme]);

  const toggleTheme = useCallback(() => {
    const next: Theme = theme === "dark" ? "light" : "dark";

    document.documentElement.classList.toggle(
      "dark",
      next === "dark"
    );
    document.documentElement.style.colorScheme = next;

    try {
      localStorage.setItem(THEME_KEY, next);
    } catch {
      // Theme still works for the current session.
    }

    window.dispatchEvent(
      new CustomEvent("roadsight-theme-change", {
        detail: { theme: next },
      })
    );
  }, [theme]);

  const isActive = useCallback(
    (href: string) => {
      if (href === "/dashboard#monitoring") {
        return false;
      }

      if (href === "/dashboard") {
        return pathname === "/dashboard";
      }

      if (href === "/history") {
        return (
          pathname === "/history" ||
          pathname.startsWith("/history/")
        );
      }

      return (
        pathname === href ||
        pathname.startsWith(`${href}/`)
      );
    },
    [pathname]
  );

  const sidebar = (
    <div className="flex h-full flex-col bg-sidebar text-sidebar-foreground">
      {/* Brand */}
      <div className="flex h-[78px] shrink-0 items-center justify-between border-b border-sidebar-border px-6">
        <Link
          href="/dashboard"
          className="flex items-center gap-3"
          onClick={() => setMobileOpen(false)}
        >
          <div className="flex size-10 items-center justify-center overflow-hidden rounded-xl bg-sidebar-accent">
            <Image
              src="/Assets/wmremove-transformed.png"
              alt="RoadSight AI logo"
              width={40}
              height={40}
              className="size-full object-contain"
            />
          </div>

          <div>
            <p className="text-[17px] font-bold tracking-tight text-sidebar-foreground">
              RoadSight <span className="text-white">AI</span>
            </p>

            <p className="text-[9px] font-semibold uppercase tracking-[0.2em] text-sidebar-foreground/50">
              Intelligent road analytics
            </p>
          </div>
        </Link>

        <button
          type="button"
          onClick={() => setMobileOpen(false)}
          className="rounded-lg p-2 text-slate-400 transition hover:bg-white/10 md:hidden"
          aria-label="Close navigation"
        >
          <X className="size-5" />
        </button>
      </div>

      {/* Navigation */}
      <div className="min-h-0 flex-1 overflow-y-auto px-4 py-7">
        <p className="mb-4 px-3 text-[10px] font-bold uppercase tracking-[0.2em] text-slate-500">
          Workspace
        </p>

        <nav className="space-y-1.5">
          {NAVIGATION.map((item) => {
            const Icon = item.icon;
            const active = isActive(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                prefetch
                onClick={() => setMobileOpen(false)}
                aria-current={active ? "page" : undefined}
                className={`group relative flex items-center gap-3 rounded-xl px-3.5 py-3 text-[13px] font-semibold transition-colors duration-150 ${
                  active
                    ? "bg-sidebar-primary text-sidebar-primary-foreground shadow-lg shadow-black/20"
                    : "text-sidebar-foreground/70 hover:bg-sidebar-accent hover:text-sidebar-accent-foreground"
                }`}
              >
                <Icon
                  className={`size-[18px] shrink-0 ${
                    active
                      ? "text-sidebar-primary-foreground"
                      : "text-sidebar-foreground/55 group-hover:text-sidebar-foreground"
                  }`}
                />

                <span className="flex-1">{item.label}</span>

                {active && (
                  <span className="size-1.5 rounded-full bg-white" />
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-9 rounded-2xl border border-white/[0.07] bg-white/[0.035] p-4">
          <div className="flex items-center gap-2">
            <span className="size-2 rounded-full bg-emerald-400" />
            <span className="text-xs font-semibold text-slate-200">
              Workspace
            </span>
          </div>

          <p className="mt-2 text-[10px] leading-5 text-slate-500">
            RoadSight AI inspection and maintenance platform.
          </p>
        </div>
      </div>

      {/* Sidebar footer */}
      <div className="shrink-0 border-t border-white/[0.07] p-4">
        <div className="flex items-center gap-3 rounded-xl px-2 py-2">
          <div className="flex size-9 items-center justify-center rounded-full bg-gradient-to-br from-indigo-500 to-blue-600 text-xs font-bold text-white">
            RS
          </div>

          <div className="min-w-0 flex-1">
            <p className="truncate text-xs font-semibold text-white">
              Signed-in user
            </p>
            <p className="text-[10px] text-slate-500">
              RoadSight user account
            </p>
          </div>

          <ShieldCheck className="size-4 text-emerald-400" />
        </div>
      </div>
    </div>
  );

  return (
    <div className="min-h-screen bg-background text-foreground">
      {/* Desktop sidebar */}
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-[252px] border-r border-sidebar-border md:block">
        {sidebar}
      </aside>

      {/* Mobile navigation */}
      {mobileOpen && (
        <div className="fixed inset-0 z-[70] md:hidden">
          <button
            type="button"
            aria-label="Close navigation overlay"
            onClick={() => setMobileOpen(false)}
            className="absolute inset-0 bg-black/60 backdrop-blur-sm"
          />

          <aside className="absolute inset-y-0 left-0 w-[280px] max-w-[85vw] shadow-2xl">
            {sidebar}
          </aside>
        </div>
      )}

      {/* Main application */}
      <div className="min-h-screen md:pl-[252px]">
        <header className="sticky top-0 z-30 flex h-[70px] items-center justify-between border-b border-border/80 bg-background/90 px-4 backdrop-blur-xl sm:px-6 lg:px-8">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              className="rounded-xl border border-border p-2 text-muted-foreground transition hover:bg-muted md:hidden"
              aria-label="Open navigation"
            >
              <Menu className="size-5" />
            </button>

            <div className="min-w-0">
              <p className="truncate text-sm font-bold">
                {getPageTitle(pathname)}
              </p>

              <p className="hidden text-[10px] text-muted-foreground sm:block">
                Road damage detection and maintenance intelligence
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div className="hidden items-center gap-2 rounded-full border border-border bg-card px-3 py-2 sm:flex">
              <span className="size-2 rounded-full bg-emerald-500" />
              <span className="text-[11px] font-semibold text-muted-foreground">
                RoadSight workspace
              </span>
            </div>

            {/* Theme toggle */}
            <button
              type="button"
              onClick={toggleTheme}
              title={
                theme === "dark"
                  ? "Switch to light theme"
                  : "Switch to dark theme"
              }
              aria-label="Toggle theme"
              className="flex size-10 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition-colors hover:border-primary/40 hover:bg-primary/5 hover:text-primary"
            >
              {theme === "dark" ? (
                <Sun className="size-[18px]" />
              ) : (
                <Moon className="size-[18px]" />
              )}
            </button>

            {/* Notifications */}
            <button
              type="button"
              title="Notifications"
              aria-label="Notifications"
              className="relative flex size-10 items-center justify-center rounded-xl border border-border bg-card text-muted-foreground transition-colors hover:border-primary/40 hover:text-primary"
            >
              <Bell className="size-[18px]" />
              <span className="absolute right-2 top-2 size-1.5 rounded-full bg-blue-500" />
            </button>

            {/* Profile */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setProfileOpen((value) => !value)}
                className="flex items-center gap-2 rounded-xl border border-border bg-card p-1.5 pr-2.5 transition-colors hover:border-primary/40"
                aria-expanded={profileOpen}
                aria-label="Open profile menu"
              >
                <div className="flex size-7 items-center justify-center rounded-lg bg-gradient-to-br from-blue-500 to-indigo-600 text-[10px] font-bold text-white">
                  RS
                </div>

                <ChevronDown className="hidden size-3.5 text-muted-foreground sm:block" />
              </button>

              {profileOpen && (
                <>
                  <button
                    type="button"
                    aria-label="Close profile menu"
                    className="fixed inset-0 z-40 cursor-default"
                    onClick={() => setProfileOpen(false)}
                  />

                  <div className="absolute right-0 top-12 z-50 w-48 rounded-xl border border-border bg-card p-2 shadow-xl">
                    <Link
                      href="/settings"
                      onClick={() => setProfileOpen(false)}
                      className="flex items-center gap-2 rounded-lg px-3 py-2.5 text-xs font-medium text-foreground hover:bg-muted"
                    >
                      <Settings className="size-4" />
                      Settings
                    </Link>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await fetch("/api/auth/session", { method: "DELETE" });
                        } finally {
                          router.replace("/login");
                        }
                      }}
                      className="flex w-full items-center gap-2 rounded-lg px-3 py-2.5 text-left text-xs font-medium text-foreground hover:bg-muted"
                    >
                      <ShieldCheck className="size-4" />
                      Sign out
                    </button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        {/* Page content */}
        <main className="min-h-[calc(100vh-70px)] px-4 py-6 sm:px-6 sm:py-8 lg:px-9">
          {children}
        </main>

        <footer className="border-t border-border/70 px-5 py-4 text-center text-[10px] text-muted-foreground">
          RoadSight AI · Intelligent Road Damage Detection and Maintenance Prioritization
        </footer>
      </div>
    </div>
  );
}

export default function AppShell({ children }: AppShellProps) {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-background p-8 text-sm text-muted-foreground">
          Loading RoadSight AI...
        </div>
      }
    >
      <AppShellContent>{children}</AppShellContent>
    </Suspense>
  );
}
