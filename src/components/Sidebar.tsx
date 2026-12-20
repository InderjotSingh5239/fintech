import React, { useState } from "react";
import type { NavRoute, UserProfile } from "../types/investment";

interface SidebarProps {
  activeRoute: NavRoute;
  profile: UserProfile;
  onNavigate: (route: NavRoute) => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: NavRoute; label: string; icon: string; badge?: string }[] = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard" },
  { id: "portfolio", label: "Portfolio", icon: "pie_chart" },
  { id: "markets", label: "Markets", icon: "candlestick_chart" },
  { id: "risk", label: "Risk Analytics", icon: "shield" },
  { id: "ai-assistant", label: "AI Intelligence", icon: "auto_awesome", badge: "AI" },
  { id: "watchlist", label: "Watchlist & Alerts", icon: "bookmark" },
  { id: "reports", label: "Reports", icon: "description" },
  { id: "settings", label: "Settings", icon: "settings" },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "FS";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeRoute,
  profile,
  onNavigate,
  onSignOut,
}) => {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  return (
    <aside className="w-full lg:w-64 shrink-0 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-b lg:border-b-0 lg:border-r border-light-outline-variant dark:border-white/10 flex flex-col justify-between lg:sticky lg:top-0 lg:h-screen">
      <div className="p-4 flex flex-col gap-5">
        {/* Brand Mark */}
        <div className="flex items-center justify-between gap-2 px-1">
          <button
            type="button"
            onClick={() => {
              onNavigate("dashboard");
              setMobileMenuOpen(false);
            }}
            className="flex items-center gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary rounded-lg cursor-pointer"
          >
            <div className="w-9 h-9 rounded-lg bg-gradient-to-br from-dark-primary to-dark-violet text-dark-on-primary flex items-center justify-center shrink-0 shadow-sm">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                insights
              </span>
            </div>
            <div>
              <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface whitespace-nowrap tracking-tight">
                FinSight AI
              </p>
              <p className="font-mono text-[10px] uppercase tracking-wider text-light-primary dark:text-dark-primary whitespace-nowrap">
                Financial Intelligence
              </p>
            </div>
          </button>

          <div className="flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={onSignOut}
              aria-label="Sign out or switch account"
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-light-outline-variant dark:border-white/10 font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
            >
              <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
                logout
              </span>
              <span>Account</span>
            </button>
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              aria-label="Toggle navigation menu"
              aria-expanded={mobileMenuOpen}
              className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-light-outline-variant dark:border-white/10 text-light-on-surface dark:text-dark-on-surface cursor-pointer"
            >
              <span className="material-symbols-outlined text-[20px]">
                {mobileMenuOpen ? "close" : "menu"}
              </span>
            </button>
          </div>
        </div>

        {/* Primary Navigation */}
        <nav
          aria-label="Primary navigation"
          className={`${
            mobileMenuOpen ? "flex" : "hidden lg:flex"
          } flex-col gap-1`}
        >
          <p className="px-3 pb-1 font-mono text-[10px] uppercase tracking-widest text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Workspace
          </p>
          {NAV_ITEMS.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  onNavigate(item.id);
                  setMobileMenuOpen(false);
                }}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center justify-between gap-3 px-3 py-2.5 rounded-lg font-label text-label-lg transition-all duration-state-change whitespace-nowrap text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary ${
                  isActive
                    ? "bg-light-primary/10 dark:bg-dark-primary/15 text-light-primary dark:text-dark-primary border border-light-primary/25 dark:border-dark-primary/30"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface border border-transparent"
                }`}
              >
                <span className="flex items-center gap-3">
                  <span
                    className={`material-symbols-outlined text-[19px] ${
                      isActive ? "material-symbols-filled" : ""
                    }`}
                    aria-hidden="true"
                  >
                    {item.icon}
                  </span>
                  <span>{item.label}</span>
                </span>
                {item.badge && (
                  <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-dark-violet/20 text-light-violet dark:text-dark-violet border border-dark-violet/30">
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
      </div>

      {/* User Identity Footer */}
      <div className="hidden lg:flex flex-col gap-3 p-4 border-t border-light-outline-variant dark:border-white/10">
        <div className="flex items-center justify-between px-1">
          <span className="font-mono text-[10px] uppercase tracking-wider text-light-on-surface-variant dark:text-dark-on-surface-variant">
            Session
          </span>
          <span className="inline-flex items-center gap-1.5 font-mono text-[10px] text-light-secondary dark:text-dark-secondary">
            <span className="w-1.5 h-1.5 rounded-full bg-light-secondary dark:bg-dark-secondary" />
            {profile.authProvider === "supabase"
              ? "Supabase Auth"
              : profile.authProvider === "local"
              ? "Local Auth"
              : "Demo Mode"}
          </span>
        </div>

        <div className="flex items-center justify-between gap-2 p-2 rounded-lg bg-light-surface-container dark:bg-dark-surface-container border border-light-outline-variant dark:border-white/10">
          <button
            type="button"
            onClick={() => onNavigate("settings")}
            className="flex items-center gap-2.5 min-w-0 text-left hover:opacity-85 cursor-pointer"
          >
            <div className="w-8 h-8 rounded-full bg-light-primary/15 dark:bg-dark-primary/15 border border-light-primary/30 dark:border-dark-primary/30 flex items-center justify-center shrink-0">
              <span className="font-mono text-label-sm text-light-primary dark:text-dark-primary">
                {getInitials(profile.name)}
              </span>
            </div>
            <div className="min-w-0">
              <p className="font-label text-label-md text-light-on-surface dark:text-dark-on-surface truncate">
                {profile.name}
              </p>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant truncate">
                {profile.tier}
              </p>
            </div>
          </button>

          <button
            type="button"
            onClick={onSignOut}
            title="Sign out / Switch account"
            aria-label="Sign out or switch account"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-high dark:hover:bg-dark-surface-container-high hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer shrink-0"
          >
            <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
              logout
            </span>
          </button>
        </div>
      </div>
    </aside>
  );
};
