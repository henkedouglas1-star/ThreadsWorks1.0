import { ArtAlbum } from "./PostArt";
import VisualStudio from "./VisualStudio";
import React from "react";
import { UserProfile } from "../types";
import CalendarView from "./CalendarView";

interface ContentLibraryViewProps {
  profile: UserProfile | null;
  subscriptionStatus?: string;
  onNavigateToTab?: (tab: string) => void;
}

/**
 * Unified Content Library entry point.
 * Delegates to CalendarView's canonical Smart Content Library workspace
 * to keep planning, organization, scheduling, and publishing in one synchronized surface.
 */
export default function ContentLibraryView({
  profile,
  subscriptionStatus,
  onNavigateToTab,
}: ContentLibraryViewProps) {
  const [subView, setSubView] = React.useState<"content" | "album" | "studio">("content");
  return (
    <>
      <div className="flex flex-wrap gap-3 p-3" aria-label="Content Library views">
        <button type="button" aria-pressed={subView === "content"} onClick={() => setSubView("content")}>
          Content
        </button>
        <button type="button" aria-pressed={subView === "album"} onClick={() => setSubView("album")}>
          Album
        </button>
        <button type="button" aria-pressed={subView === "studio"} onClick={() => setSubView("studio")}>
          AI Visual Studio
        </button>
      </div>
      {subView === "album" ? (
        <ArtAlbum />
      ) : subView === "studio" ? (
        <VisualStudio profile={profile} onNavigateToTab={onNavigateToTab} />
      ) : (
        <CalendarView
          profile={profile}
          subscriptionStatus={subscriptionStatus}
          onNavigateToTab={onNavigateToTab}
          initialSubView="library"
        />
      )}
    </>
  );
}
