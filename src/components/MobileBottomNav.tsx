import React from "react";
import { Sparkles, Target, LayoutGrid, Calendar, BarChart3, User } from "lucide-react";

interface MobileBottomNavProps {
  activeTab: string;
  setActiveTab: (tab: string) => void;
}

export default function MobileBottomNav({ activeTab, setActiveTab }: MobileBottomNavProps) {
  const isCreate = activeTab === "create" || activeTab === "engine" || activeTab === "responder" || activeTab === "messenger";
  const isGrowth = activeTab === "growth";
  const isWorkspace = activeTab === "apps" || activeTab === "dashboard";
  const isCalendar = activeTab === "calendar";
  const isAnalytics = activeTab === "analytics";
  const isProfile = activeTab === "profile" || activeTab === "identity" || activeTab === "business" || activeTab === "settings" || activeTab === "partner" || activeTab === "share";

  return (
    <div className="fixed bottom-0 left-0 right-0 z-40 tw-surface-glass border-t border-border-primary pb-[max(0.75rem,env(safe-area-inset-bottom))] pt-2 px-1.5 md:hidden select-none shadow-[0_-4px_18px_rgba(15,23,42,0.08)] dark:shadow-[0_-4px_24px_rgba(0,0,0,0.45)]">
      <div className="grid grid-cols-6 items-center gap-0.5 max-w-lg mx-auto">
        {/* Content */}
        <button
          id="mobile-nav-create"
          onClick={() => setActiveTab("engine")}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-xl transition-all duration-150 cursor-pointer ${
            isCreate ? "bg-brand-surface text-brand-text-strong font-bold" : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <Sparkles className={`w-4 h-4 ${isCreate ? "text-brand-text" : ""}`} />
          <span className="text-[10px] tracking-tight whitespace-nowrap">Content</span>
        </button>

        {/* Growth */}
        <button
          id="mobile-nav-growth"
          onClick={() => setActiveTab("growth")}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-xl transition-all duration-150 cursor-pointer ${
            isGrowth ? "bg-brand-surface text-brand-text-strong font-bold" : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <Target className={`w-4 h-4 ${isGrowth ? "text-brand-text" : ""}`} />
          <span className="text-[10px] tracking-tight whitespace-nowrap">Growth</span>
        </button>

        {/* App Hub */}
        <button
          id="mobile-nav-workspace"
          onClick={() => {
            if (typeof window !== "undefined") {
              window.dispatchEvent(new CustomEvent("reset-workspace-root"));
            }
            setActiveTab("apps");
          }}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-xl transition-all duration-150 cursor-pointer ${
            isWorkspace ? "bg-brand-surface text-brand-text-strong font-bold" : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <LayoutGrid className={`w-4 h-4 ${isWorkspace ? "text-brand-text" : ""}`} />
          <span className="text-[10px] tracking-tight whitespace-nowrap">App Hub</span>
        </button>

        {/* Calendar */}
        <button
          id="mobile-nav-calendar"
          onClick={() => setActiveTab("calendar")}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-xl transition-all duration-150 cursor-pointer ${
            isCalendar ? "bg-brand-surface text-brand-text-strong font-bold" : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <Calendar className={`w-4 h-4 ${isCalendar ? "text-brand-text" : ""}`} />
          <span className="text-[10px] tracking-tight whitespace-nowrap">Calendar</span>
        </button>

        {/* Analytics */}
        <button
          id="mobile-nav-analytics"
          onClick={() => setActiveTab("analytics")}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-xl transition-all duration-150 cursor-pointer ${
            isAnalytics ? "bg-brand-surface text-brand-text-strong font-bold" : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <BarChart3 className={`w-4 h-4 ${isAnalytics ? "text-brand-text" : ""}`} />
          <span className="text-[10px] tracking-tight whitespace-nowrap">Analytics</span>
        </button>

        {/* Profile */}
        <button
          id="mobile-nav-profile"
          onClick={() => setActiveTab("profile")}
          className={`flex flex-col items-center justify-center gap-1 py-1.5 px-0.5 rounded-xl transition-all duration-150 cursor-pointer ${
            isProfile ? "bg-brand-surface text-brand-text-strong font-bold" : "text-text-secondary hover:text-text-primary"
          }`}
        >
          <User className={`w-4 h-4 ${isProfile ? "text-brand-text" : ""}`} />
          <span className="text-[10px] tracking-tight whitespace-nowrap">Profile</span>
        </button>
      </div>
    </div>
  );
}
