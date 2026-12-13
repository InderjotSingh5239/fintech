import React from "react";
import type { NavRoute, UserProfile } from "../types/investment";

interface SidebarProps {
  activeRoute: NavRoute;
  profile: UserProfile;
  onNavigate: (route: NavRoute) => void;
  onSignOut: () => void;
}

const NAV_ITEMS: { id: NavRoute; label: string; icon: string }[] = [
  { id: "dashboard", label: "Dashboard", icon: "dashboard" },
  { id: "portfolio", label: "Portfolio", icon: "pie_chart" },
  { id: "markets", label: "Markets", icon: "candlestick_chart" },
  { id: "risk", label: "Risk Analytics", icon: "shield" },
  { id: "ai-assistant", label: "AI Intelligence", icon: "auto_awesome" },
  { id: "watchlist", label: "Watchlist", icon: "bookmark" },
  { id: "reports", label: "Reports", icon: "description" },
  { id: "settings", label: "Settings", icon: "settings" },
];

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return "AM";
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeRoute,
  profile,
  onNavigate,
  onSignOut,
}) => {
  return (
    <aside className="w-full lg:w-60 shrink-0 bg-light-surface-container-lowest dark:bg-dark-surface-container-lowest border-b lg:border-b-0 lg:border-r border-light-outline-variant dark:border-dark-outline-variant flex flex-col justify-between lg:min-h-screen">
      <div className="p-gutter-lg flex flex-col gap-gutter-xl">
        {/* Brand Mark */}
        <div className="flex items-center justify-between gap-gutter-sm px-gutter-sm">
          <button
            type="button"
            onClick={() => onNavigate("dashboard")}
            className="flex items-center gap-gutter-sm text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary rounded cursor-pointer"
          >
            <div className="w-8 h-8 rounded bg-light-primary-container dark:bg-dark-primary-container text-light-on-primary-container dark:text-dark-on-primary-container flex items-center justify-center shrink-0">
              <span className="material-symbols-outlined text-[20px]" aria-hidden="true">
                insights
              </span>
            </div>
            <div>
              <p className="font-title text-title-md text-light-on-surface dark:text-dark-on-surface whitespace-nowrap">
                FinSight AI
              </p>
              <p className="font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant whitespace-nowrap">
                Intelligence
              </p>
            </div>
          </button>

          {/* Mobile Sign Out / Switch Account */}
          <button
            type="button"
            onClick={onSignOut}
            aria-label="Sign out or switch account"
            className="lg:hidden inline-flex items-center gap-gutter-xs px-gutter-sm py-gutter-xs rounded border border-light-outline-variant dark:border-dark-outline-variant font-label text-label-sm text-light-on-surface-variant dark:text-dark-on-surface-variant cursor-pointer"
          >
            <span className="material-symbols-outlined text-[16px]" aria-hidden="true">
              logout
            </span>
            <span>Account</span>
          </button>
        </div>

        {/* Primary Navigation */}
        <nav
          aria-label="Primary navigation"
          className="flex lg:flex-col gap-gutter-xs overflow-x-auto lg:overflow-visible pb-1 lg:pb-0"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeRoute === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onNavigate(item.id)}
                aria-current={isActive ? "page" : undefined}
                className={`flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded font-label text-label-lg transition-colors duration-state-change shrink-0 whitespace-nowrap text-left cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-light-primary dark:focus-visible:outline-dark-primary ${
                  isActive
                    ? "bg-light-surface-container-high dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                    : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface"
                }`}
              >
                <span
                  className={`material-symbols-outlined text-[20px] ${
                    isActive ? "material-symbols-filled" : ""
                  }`}
                  aria-hidden="true"
                >
                  {item.icon}
                </span>
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </div>

      {/* User Identity Footer */}
      <div className="hidden lg:flex items-center justify-between gap-gutter-sm p-gutter-lg border-t border-light-outline-variant dark:border-dark-outline-variant">
        <button
          type="button"
          onClick={() => onNavigate("settings")}
          className="flex items-center gap-gutter-md min-w-0 text-left hover:opacity-85 cursor-pointer"
        >
          <div className="w-8 h-8 rounded-full bg-light-surface-container-high dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant flex items-center justify-center shrink-0">
            <span className="font-label text-label-md text-light-primary dark:text-dark-primary">
              {getInitials(profile.name)}
            </span>
          </div>
          <div className="min-w-0">
            <p className="font-label text-label-lg text-light-on-surface dark:text-dark-on-surface truncate">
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
          className="w-8 h-8 rounded flex items-center justify-center text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface cursor-pointer shrink-0"
        >
          <span className="material-symbols-outlined text-[18px]" aria-hidden="true">
            logout
          </span>
        </button>
      </div>
    </aside>
  );
};
