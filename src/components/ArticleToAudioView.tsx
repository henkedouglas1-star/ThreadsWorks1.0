import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Headphones,
  Mic,
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Download,
  Upload,
  Sparkles,
  Plus,
  Trash2,
  Copy,
  Edit3,
  Check,
  Search,
  Volume2,
  VolumeX,
  ChevronDown,
  ChevronUp,
  AlertCircle,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Radio,
  Library,
  FileText,
  X,
  Sliders
} from "lucide-react";
import { auth } from "../firebase";
import type { UserProfile } from "../types";
import {
  ARTICLE_TO_AUDIO_HANDOFF_KEY,
  AUDIO_FORMAT_OPTIONS,
  DEFAULT_VOICE_DELIVERY_SETTINGS,
  EXAMPLE_MR_DOTWORKS_SHOW,
  GEMINI_TTS_VOICES,
  SCRIPT_PREP_OPTIONS,
  SUPPORTED_AUDIO_LANGUAGES,
  VOICE_PERSONALITY_OPTIONS,
  type ArticleToAudioHandoffPayload,
  type AudioAllowanceSnapshot,
  type AudioEpisodeProject,
  type AudioExportFormat,
  type AudioFormatId,
  type AudioProviderCapabilities,
  type AudioShowProfile,
  type AudioSourceType,
  type EmotionalDelivery,
  type EnergyLevel,
  type PauseDurationPreset,
  type ScriptPrepMode,
  type VoiceDeliverySettings,
  type VoicePersonalityId
} from "../types/articleToAudio";

export interface ArticleToAudioViewProps {
  profile: UserProfile | null;
  onNavigateToTab?: (tab: string) => void;
}

type StudioTab = "create" | "shows" | "library";

interface DraftAutosave {
  title: string;
  showId: string;
  showName: string;
  hostName: string;
  episodeNumber: string;
  description: string;
  rawContent: string;
  preparedScript: string;
  scriptPrepMode: ScriptPrepMode;
  customScriptInstructions: string;
  format: AudioFormatId;
  customFormatInstructions: string;
  voiceId: string;
  secondaryVoiceId: string;
  voicePersonality: VoicePersonalityId;
  voiceSettings: VoiceDeliverySettings;
  bitrateKbps: 96 | 128 | 192;
  savedAt: string;
}

const AUTOSAVE_STORAGE_KEY = "tw_article_to_audio_draft_v1";

async function audioApiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new Error("Sign in to use Article to Audio Studio.");
  const token = await user.getIdToken();
  const res = await fetch(`/api/article-to-audio${path}`, {
    ...init,
    headers: {
      ...(init.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}),
      Authorization: `Bearer ${token}`,
      ...(init.headers || {})
    }
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new Error(data?.error || `Request failed (${res.status})`);
  }
  return data as T;
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  return `${mins}:${String(secs).padStart(2, "0")}`;
}

function countWordsClient(text: string): number {
  const trimmed = text.trim();
  return trimmed ? trimmed.split(/\s+/).filter(Boolean).length : 0;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || "");
      const idx = result.indexOf(",");
      resolve(idx >= 0 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error("Could not read file."));
    reader.readAsDataURL(file);
  });
}

// ============================================================================
// BUILT-IN AUDIO PLAYER WITH REAL WAVEFORM & MOBILE DOWNLOADS
// ============================================================================
function EpisodeAudioPlayer({
  episode,
  onDownload,
  onRegenerate,
  onEditScript,
  onDuplicate,
  onRename,
  onDelete,
  onRegenerateSegment,
  busySegmentIndex
}: {
  episode: AudioEpisodeProject;
  onDownload: (ep: AudioEpisodeProject, format: AudioExportFormat) => Promise<void>;
  onRegenerate: (ep: AudioEpisodeProject) => void;
  onEditScript: (ep: AudioEpisodeProject) => void;
  onDuplicate: (ep: AudioEpisodeProject) => Promise<void>;
  onRename: (ep: AudioEpisodeProject, newTitle: string) => Promise<void>;
  onDelete: (ep: AudioEpisodeProject) => Promise<void>;
  onRegenerateSegment: (ep: AudioEpisodeProject, index: number, text: string) => Promise<void>;
  busySegmentIndex: number | null;
}) {
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loadingUrl, setLoadingUrl] = useState(false);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(episode.durationSeconds || 0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [renaming, setRenaming] = useState(false);
  const [renameText, setRenameText] = useState(episode.title);
  const [showSegments, setShowSegments] = useState(false);
  const [segmentEdits, setSegmentEdits] = useState<Record<number, string>>({});
  const [downloadingFormat, setDownloadingFormat] = useState<AudioExportFormat | null>(null);
  const [playerError, setPlayerError] = useState<string | null>(null);

  useEffect(() => {
    setRenameText(episode.title);
    setDuration(episode.durationSeconds || 0);
  }, [episode.id, episode.title, episode.durationSeconds]);

  useEffect(() => {
    let active = true;
    if (episode.status !== "ready" || !episode.audioStorageRef) {
      setSignedUrl(null);
      return;
    }
    setLoadingUrl(true);
    setPlayerError(null);
    audioApiFetch<{ url: string }>(`/episodes/${encodeURIComponent(episode.id)}/signed-url`, {
      method: "POST",
      body: JSON.stringify({ format: "mp3", download: false })
    })
      .then((res) => {
        if (active) setSignedUrl(res.url);
      })
      .catch((err) => {
        if (active) setPlayerError(err?.message || "Could not load audio stream.");
      })
      .finally(() => {
        if (active) setLoadingUrl(false);
      });
    return () => {
      active = false;
    };
  }, [episode.id, episode.version, episode.status, episode.audioStorageRef]);

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !signedUrl) return;
    try {
      if (el.paused) {
        await el.play();
        setIsPlaying(true);
      } else {
        el.pause();
        setIsPlaying(false);
      }
    } catch {
      setPlayerError("Playback could not start. Tap play again or download the MP3.");
    }
  };

  const seekTo = (nextTime: number) => {
    const el = audioRef.current;
    if (!el) return;
    const clamped = Math.max(0, Math.min(duration || episode.durationSeconds || 0, nextTime));
    el.currentTime = clamped;
    setCurrentTime(clamped);
  };

  const handleSpeedChange = (speed: number) => {
    setPlaybackRate(speed);
    if (audioRef.current) audioRef.current.playbackRate = speed;
  };

  const handleVolumeChange = (vol: number) => {
    setVolume(vol);
    setMuted(vol === 0);
    if (audioRef.current) {
      audioRef.current.volume = vol;
      audioRef.current.muted = vol === 0;
    }
  };

  const handleDownloadClick = async (fmt: AudioExportFormat) => {
    setDownloadingFormat(fmt);
    try {
      await onDownload(episode, fmt);
    } finally {
      setDownloadingFormat(null);
    }
  };

  const peaks = episode.waveformPeaks?.length
    ? episode.waveformPeaks
    : Array.from({ length: 64 }, () => 0.25);
  const progressRatio = duration > 0 ? Math.min(1, currentTime / duration) : 0;

  return (
    <div className="rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          {renaming ? (
            <div className="flex items-center gap-2">
              <input
                type="text"
                value={renameText}
                onChange={(e) => setRenameText(e.target.value)}
                className="flex-1 rounded-lg border border-border-primary bg-bg-primary px-3 py-1.5 text-sm text-text-primary"
                aria-label="Episode title"
              />
              <button
                type="button"
                onClick={async () => {
                  await onRename(episode, renameText);
                  setRenaming(false);
                }}
                className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white text-xs font-semibold"
              >
                Save
              </button>
              <button
                type="button"
                onClick={() => setRenaming(false)}
                className="px-2 py-1.5 rounded-lg border border-border-primary text-xs text-text-secondary"
              >
                Cancel
              </button>
            </div>
          ) : (
            <div className="flex items-center gap-2">
              <h3 className="text-base sm:text-lg font-bold text-text-primary truncate">{episode.title}</h3>
              <button
                type="button"
                onClick={() => setRenaming(true)}
                className="p-1 rounded-md text-text-muted hover:text-text-primary"
                title="Rename episode"
              >
                <Edit3 className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2 text-xs text-text-muted mt-1">
            {episode.showName && <span className="font-medium text-indigo-400">{episode.showName}</span>}
            {episode.episodeNumber ? <span>Episode {episode.episodeNumber}</span> : null}
            <span>Voice: {episode.voiceId}</span>
            <span>Duration: {formatTime(duration)}</span>
            <span>v{episode.version}</span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={downloadingFormat !== null}
            onClick={() => handleDownloadClick("mp3")}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-semibold disabled:opacity-50"
          >
            {downloadingFormat === "mp3" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            Download MP3
          </button>
          <button
            type="button"
            disabled={downloadingFormat !== null}
            onClick={() => handleDownloadClick("wav")}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-border-primary bg-bg-primary hover:bg-bg-tertiary text-text-primary text-xs font-semibold disabled:opacity-50"
          >
            {downloadingFormat === "wav" ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Download className="w-3.5 h-3.5" />}
            WAV
          </button>
        </div>
      </div>

      {playerError && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-xs text-amber-300">
          {playerError}
        </div>
      )}

      {signedUrl && (
        <audio
          ref={audioRef}
          src={signedUrl}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const d = e.currentTarget.duration;
            if (Number.isFinite(d) && d > 0) setDuration(d);
          }}
          onTimeUpdate={(e) => setCurrentTime(e.currentTarget.currentTime)}
          onEnded={() => setIsPlaying(false)}
          onPause={() => setIsPlaying(false)}
          onPlay={() => setIsPlaying(true)}
        />
      )}

      {/* Interactive Real Waveform */}
      <div className="space-y-2">
        <div
          className="h-16 flex items-end gap-[2px] px-2 py-2 rounded-xl bg-bg-primary border border-border-primary cursor-pointer select-none"
          role="slider"
          aria-label="Audio waveform seek bar"
          aria-valuemin={0}
          aria-valuemax={Math.round(duration)}
          aria-valuenow={Math.round(currentTime)}
          tabIndex={0}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
            seekTo(ratio * (duration || episode.durationSeconds || 0));
          }}
        >
          {peaks.map((peak, idx) => {
            const barPos = idx / peaks.length;
            const active = barPos <= progressRatio;
            return (
              <div
                key={idx}
                className={`flex-1 rounded-full transition-colors ${active ? "bg-indigo-500" : "bg-zinc-600/50"}`}
                style={{ height: `${Math.max(12, Math.round(peak * 100))}%` }}
              />
            );
          })}
        </div>

        {/* Seek Range + Timestamps */}
        <div className="flex items-center gap-3">
          <span className="text-xs font-mono text-text-muted w-10">{formatTime(currentTime)}</span>
          <input
            type="range"
            min={0}
            max={Math.max(1, duration)}
            step={0.1}
            value={Math.min(currentTime, Math.max(1, duration))}
            onChange={(e) => seekTo(Number(e.target.value))}
            className="flex-1 accent-indigo-500"
            aria-label="Seek audio position"
          />
          <span className="text-xs font-mono text-text-muted w-10 text-right">{formatTime(duration)}</span>
        </div>
      </div>

      {/* Transport Controls */}
      <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => seekTo(0)}
            className="p-2 rounded-xl border border-border-primary bg-bg-primary text-text-secondary hover:text-text-primary"
            title="Restart"
            aria-label="Restart episode"
          >
            <RotateCcw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => seekTo(currentTime - 15)}
            className="px-2.5 py-2 rounded-xl border border-border-primary bg-bg-primary text-xs font-semibold text-text-secondary hover:text-text-primary"
            title="Skip backward 15 seconds"
          >
            -15s
          </button>
          <button
            type="button"
            disabled={loadingUrl || !signedUrl}
            onClick={togglePlay}
            className="w-11 h-11 rounded-full bg-indigo-600 hover:bg-indigo-500 text-white flex items-center justify-center shadow-md disabled:opacity-50"
            aria-label={isPlaying ? "Pause audio" : "Play audio"}
          >
            {loadingUrl ? (
              <Loader2 className="w-5 h-5 animate-spin" />
            ) : isPlaying ? (
              <Pause className="w-5 h-5" />
            ) : (
              <Play className="w-5 h-5 ml-0.5" />
            )}
          </button>
          <button
            type="button"
            onClick={() => seekTo(currentTime + 15)}
            className="px-2.5 py-2 rounded-xl border border-border-primary bg-bg-primary text-xs font-semibold text-text-secondary hover:text-text-primary"
            title="Skip forward 15 seconds"
          >
            +15s
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* Playback Speed */}
          <div className="flex items-center gap-1 rounded-xl border border-border-primary bg-bg-primary p-1">
            {[0.75, 1, 1.25, 1.5, 2].map((spd) => (
              <button
                key={spd}
                type="button"
                onClick={() => handleSpeedChange(spd)}
                className={`px-2 py-1 rounded-lg text-[11px] font-semibold ${
                  playbackRate === spd ? "bg-indigo-600 text-white" : "text-text-muted hover:text-text-primary"
                }`}
              >
                {spd}x
              </button>
            ))}
          </div>

          {/* Volume */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => handleVolumeChange(muted ? 1 : 0)}
              className="p-1.5 text-text-muted hover:text-text-primary"
              aria-label={muted ? "Unmute" : "Mute"}
            >
              {muted || volume === 0 ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.05}
              value={muted ? 0 : volume}
              onChange={(e) => handleVolumeChange(Number(e.target.value))}
              className="w-20 accent-indigo-500"
              aria-label="Volume"
            />
          </div>
        </div>
      </div>

      {/* Episode Actions Row */}
      <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-border-primary text-xs">
        <button
          type="button"
          onClick={() => onEditScript(episode)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-primary hover:bg-bg-primary text-text-secondary"
        >
          <Edit3 className="w-3.5 h-3.5" /> Edit Script
        </button>
        <button
          type="button"
          onClick={() => onRegenerate(episode)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-primary hover:bg-bg-primary text-text-secondary"
        >
          <RefreshCw className="w-3.5 h-3.5" /> Regenerate Audio
        </button>
        <button
          type="button"
          onClick={() => setShowSegments((v) => !v)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-primary hover:bg-bg-primary text-text-secondary"
        >
          <Sliders className="w-3.5 h-3.5" />
          Segments ({episode.segments.length})
          {showSegments ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
        </button>
        <button
          type="button"
          onClick={() => onDuplicate(episode)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-primary hover:bg-bg-primary text-text-secondary"
        >
          <Copy className="w-3.5 h-3.5" /> Duplicate
        </button>
        <button
          type="button"
          onClick={() => onDelete(episode)}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 ml-auto"
        >
          <Trash2 className="w-3.5 h-3.5" /> Delete
        </button>
      </div>

      {/* Per-Segment Regenerator (preserves previous episode audio until replacement completes) */}
      {showSegments && episode.segments.length > 0 && (
        <div className="space-y-2.5 pt-2 border-t border-border-primary">
          <p className="text-xs text-text-muted">
            Edit and regenerate any individual paragraph without regenerating the entire episode. Your previous recording stays intact until the update completes.
          </p>
          {episode.segments.map((seg) => {
            const draftVal = segmentEdits[seg.index] ?? seg.text;
            const isBusy = busySegmentIndex === seg.index;
            return (
              <div
                key={seg.id}
                className="rounded-xl border border-border-primary bg-bg-primary p-3 space-y-2"
              >
                <div className="flex items-center justify-between text-xs text-text-muted">
                  <span className="font-semibold text-text-primary">
                    Segment {seg.index + 1} · {formatTime(seg.durationSeconds)}
                  </span>
                  <button
                    type="button"
                    disabled={busySegmentIndex !== null}
                    onClick={() => onRegenerateSegment(episode, seg.index, draftVal)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-600/20 text-indigo-300 hover:bg-indigo-600/30 font-semibold disabled:opacity-50"
                  >
                    {isBusy ? <Loader2 className="w-3 h-3 animate-spin" /> : <RotateCw className="w-3 h-3" />}
                    Regenerate Segment
                  </button>
                </div>
                <textarea
                  rows={3}
                  value={draftVal}
                  onChange={(e) =>
                    setSegmentEdits((prev) => ({ ...prev, [seg.index]: e.target.value }))
                  }
                  className="w-full rounded-lg border border-border-primary bg-bg-secondary px-3 py-2 text-xs text-text-primary resize-y"
                />
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ============================================================================
// MAIN ARTICLE TO AUDIO STUDIO VIEW
// ============================================================================
export default function ArticleToAudioView({
  profile: _profile
}: ArticleToAudioViewProps) {
  const [activeTab, setActiveTab] = useState<StudioTab>("create");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const [capabilities, setCapabilities] = useState<AudioProviderCapabilities | null>(null);
  const [allowance, setAllowance] = useState<AudioAllowanceSnapshot | null>(null);
  const [shows, setShows] = useState<AudioShowProfile[]>([]);
  const [episodes, setEpisodes] = useState<AudioEpisodeProject[]>([]);

  // Create Audio Form State
  const [editingEpisodeId, setEditingEpisodeId] = useState<string | null>(null);
  const [title, setTitle] = useState("");
  const [showId, setShowId] = useState("");
  const [showName, setShowName] = useState("");
  const [hostName, setHostName] = useState("");
  const [episodeNumber, setEpisodeNumber] = useState("");
  const [description, setDescription] = useState("");
  const [sourceType, setSourceType] = useState<AudioSourceType>("paste");
  const [sourceArticleId, setSourceArticleId] = useState<string | null>(null);
  const [sourceArticleSlug, setSourceArticleSlug] = useState<string | null>(null);
  const [rawContent, setRawContent] = useState("");
  const [preparedScript, setPreparedScript] = useState("");
  const [scriptPrepMode, setScriptPrepMode] = useState<ScriptPrepMode>("exact");
  const [customScriptInstructions, setCustomScriptInstructions] = useState("");
  const [format, setFormat] = useState<AudioFormatId>("article_narration");
  const [customFormatInstructions, setCustomFormatInstructions] = useState("");
  const [voiceId, setVoiceId] = useState("Orus");
  const [secondaryVoiceId, setSecondaryVoiceId] = useState("Aoede");
  const [voicePersonality, setVoicePersonality] = useState<VoicePersonalityId>("warm");
  const [voiceSettings, setVoiceSettings] = useState<VoiceDeliverySettings>({
    ...DEFAULT_VOICE_DELIVERY_SETTINGS
  });
  const [bitrateKbps, setBitrateKbps] = useState<96 | 128 | 192>(128);
  const [voiceGenderFilter, setVoiceGenderFilter] = useState<"all" | "masculine" | "feminine">("all");
  const [showAdvanced, setShowAdvanced] = useState(false);

  // Import modals / loaders
  const [availableArticles, setAvailableArticles] = useState<Array<{ id: string; slug: string; title: string; blocks?: any[]; excerpt?: string; author?: string }>>([]);
  const [showArticlePicker, setShowArticlePicker] = useState(false);
  const [uploadingFile, setUploadingFile] = useState(false);
  const [restorableDraft, setRestorableDraft] = useState<DraftAutosave | null>(null);

  // Voice Preview
  const [previewingVoiceId, setPreviewingVoiceId] = useState<string | null>(null);
  const previewAudioRef = useRef<HTMLAudioElement | null>(null);

  // Script prep & Generation
  const [preparingScript, setPreparingScript] = useState(false);
  const [activeEpisode, setActiveEpisode] = useState<AudioEpisodeProject | null>(null);
  const [startingGen, setStartingGen] = useState(false);
  const [busySegmentIndex, setBusySegmentIndex] = useState<number | null>(null);

  // Show Profile Editor State
  const [editingShow, setEditingShow] = useState<Partial<AudioShowProfile> | null>(null);
  const [savingShow, setSavingShow] = useState(false);

  // Library filters
  const [librarySearch, setLibrarySearch] = useState("");
  const [libraryShowFilter, setLibraryShowFilter] = useState("all");
  const [libraryStatusFilter, setLibraryStatusFilter] = useState("all");

  // Bootstrap studio data
  const loadBootstrap = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const data = await audioApiFetch<{
        capabilities: AudioProviderCapabilities;
        allowance: AudioAllowanceSnapshot;
        shows: AudioShowProfile[];
        episodes: AudioEpisodeProject[];
      }>("/bootstrap");
      setCapabilities(data.capabilities);
      setAllowance(data.allowance);
      setShows(data.shows || []);
      setEpisodes(data.episodes || []);
    } catch (err: any) {
      setError(err?.message || "Could not load Article to Audio Studio.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  // Check for Article Generator "Convert to Audio" handoff OR saved draft autosave
  useEffect(() => {
    try {
      const rawHandoff = sessionStorage.getItem(ARTICLE_TO_AUDIO_HANDOFF_KEY);
      if (rawHandoff) {
        const payload = JSON.parse(rawHandoff) as ArticleToAudioHandoffPayload;
        sessionStorage.removeItem(ARTICLE_TO_AUDIO_HANDOFF_KEY);
        if (payload?.content) {
          setTitle(payload.title || "Article Audio");
          setRawContent(payload.content);
          setPreparedScript(payload.content);
          setDescription(payload.excerpt || "");
          setHostName(payload.author || "");
          setSourceType("article");
          setSourceArticleId(payload.articleId || null);
          setSourceArticleSlug(payload.slug || null);
          setFormat("article_narration");
          setActiveTab("create");
          setNotice(`Imported "${payload.title}" from Article Generator. Choose a voice or show profile and click Generate Audio.`);
          return;
        }
      }

      const saved = localStorage.getItem(AUTOSAVE_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as DraftAutosave;
        if (parsed?.rawContent?.trim()) {
          setRestorableDraft(parsed);
        }
      }
    } catch {
      // Ignore storage read issues
    }
  }, []);

  // Autosave draft to localStorage
  useEffect(() => {
    if (!rawContent.trim() && !title.trim()) return;
    const timer = setTimeout(() => {
      try {
        const snapshot: DraftAutosave = {
          title,
          showId,
          showName,
          hostName,
          episodeNumber,
          description,
          rawContent,
          preparedScript,
          scriptPrepMode,
          customScriptInstructions,
          format,
          customFormatInstructions,
          voiceId,
          secondaryVoiceId,
          voicePersonality,
          voiceSettings,
          bitrateKbps,
          savedAt: new Date().toISOString()
        };
        localStorage.setItem(AUTOSAVE_STORAGE_KEY, JSON.stringify(snapshot));
      } catch {
        // Ignore storage quota errors
      }
    }, 800);
    return () => clearTimeout(timer);
  }, [
    title,
    showId,
    showName,
    hostName,
    episodeNumber,
    description,
    rawContent,
    preparedScript,
    scriptPrepMode,
    customScriptInstructions,
    format,
    customFormatInstructions,
    voiceId,
    secondaryVoiceId,
    voicePersonality,
    voiceSettings,
    bitrateKbps
  ]);

  // Poll active background generation job
  useEffect(() => {
    if (
      !activeEpisode ||
      !["preparing_script", "generating_audio", "processing_audio", "finalizing_episode"].includes(
        activeEpisode.status
      )
    ) {
      return;
    }

    const timer = setInterval(async () => {
      try {
        const data = await audioApiFetch<{
          episode: AudioEpisodeProject;
          allowance: AudioAllowanceSnapshot;
        }>(`/episodes/${encodeURIComponent(activeEpisode.id)}`);
        setActiveEpisode(data.episode);
        setAllowance(data.allowance);
        setEpisodes((prev) => {
          const exists = prev.some((e) => e.id === data.episode.id);
          return exists
            ? prev.map((e) => (e.id === data.episode.id ? data.episode : e))
            : [data.episode, ...prev];
        });
      } catch {
        // Transient network hiccup — next poll recovers automatically
      }
    }, 1800);

    return () => clearInterval(timer);
  }, [activeEpisode]);

  const applyShowProfile = (show: AudioShowProfile) => {
    setShowId(show.id);
    setShowName(show.showName);
    setHostName(show.hostName);
    setEpisodeNumber(String(show.nextEpisodeNumber || 1));
    setVoiceId(show.defaultVoiceId);
    if (show.secondaryVoiceId) setSecondaryVoiceId(show.secondaryVoiceId);
    setVoicePersonality(show.voicePersonality);
    setFormat(show.defaultFormat);
    setVoiceSettings((prev) => ({
      ...prev,
      speakingSpeed: show.speakingSpeed || 1.0,
      customDirection: show.customInstructions || prev.customDirection
    }));
    setNotice(`Applied show profile: ${show.showName}`);
  };

  const handleRestoreDraft = () => {
    if (!restorableDraft) return;
    setTitle(restorableDraft.title || "");
    setShowId(restorableDraft.showId || "");
    setShowName(restorableDraft.showName || "");
    setHostName(restorableDraft.hostName || "");
    setEpisodeNumber(restorableDraft.episodeNumber || "");
    setDescription(restorableDraft.description || "");
    setRawContent(restorableDraft.rawContent || "");
    setPreparedScript(restorableDraft.preparedScript || restorableDraft.rawContent || "");
    setScriptPrepMode(restorableDraft.scriptPrepMode || "exact");
    setCustomScriptInstructions(restorableDraft.customScriptInstructions || "");
    setFormat(restorableDraft.format || "article_narration");
    setCustomFormatInstructions(restorableDraft.customFormatInstructions || "");
    setVoiceId(restorableDraft.voiceId || "Orus");
    setSecondaryVoiceId(restorableDraft.secondaryVoiceId || "Aoede");
    setVoicePersonality(restorableDraft.voicePersonality || "warm");
    setVoiceSettings(restorableDraft.voiceSettings || { ...DEFAULT_VOICE_DELIVERY_SETTINGS });
    setBitrateKbps(restorableDraft.bitrateKbps || 128);
    setRestorableDraft(null);
    setNotice("Restored your previous draft session.");
  };

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setUploadingFile(true);
    setError(null);
    try {
      const contentBase64 = await fileToBase64(file);
      const result = await audioApiFetch<{
        text: string;
        detectedType: string;
        warnings: string[];
      }>("/extract-file", {
        method: "POST",
        body: JSON.stringify({
          filename: file.name,
          mimeType: file.type,
          contentBase64
        })
      });
      setRawContent(result.text);
      setPreparedScript(result.text);
      setSourceType("upload");
      if (!title.trim()) {
        setTitle(file.name.replace(/\.[^.]+$/, ""));
      }
      setNotice(
        result.warnings?.length
          ? `Imported ${file.name}. ${result.warnings[0]}`
          : `Imported ${file.name} (${countWordsClient(result.text)} words).`
      );
    } catch (err: any) {
      setError(err?.message || "Could not extract text from this file.");
    } finally {
      setUploadingFile(false);
    }
  };

  const openArticleImporter = async () => {
    setShowArticlePicker(true);
    try {
      const user = auth.currentUser;
      if (!user) return;
      const token = await user.getIdToken();
      const res = await fetch("/api/article-studio/articles", {
        headers: { Authorization: `Bearer ${token}` }
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && Array.isArray(data.articles)) {
        setAvailableArticles(data.articles);
      }
    } catch {
      // Non-fatal
    }
  };

  const importArticleIntoEditor = (art: {
    id: string;
    slug: string;
    title: string;
    blocks?: any[];
    excerpt?: string;
    author?: string;
  }) => {
    const lines: string[] = [];
    for (const block of art.blocks || []) {
      if (block.text) lines.push(String(block.text));
      if (Array.isArray(block.items) && block.items.length > 0) {
        lines.push(block.items.join("\n"));
      }
    }
    const text = lines.join("\n\n").trim() || art.excerpt || "";
    setTitle(art.title);
    setRawContent(text);
    setPreparedScript(text);
    setDescription(art.excerpt || "");
    if (art.author && !hostName) setHostName(art.author);
    setSourceType("article");
    setSourceArticleId(art.id);
    setSourceArticleSlug(art.slug);
    setShowArticlePicker(false);
    setNotice(`Imported article: "${art.title}"`);
  };

  const handlePreviewVoice = async (targetVoiceId: string) => {
    setPreviewingVoiceId(targetVoiceId);
    setError(null);
    try {
      const user = auth.currentUser;
      if (!user) throw new Error("Sign in to preview voices.");
      const token = await user.getIdToken();
      const res = await fetch("/api/article-to-audio/voices/preview", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`
        },
        body: JSON.stringify({
          voiceId: targetVoiceId,
          personality: voicePersonality,
          languageCode: voiceSettings.languageCode
        })
      });
      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData?.error || "Voice preview failed.");
      }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      if (previewAudioRef.current) {
        previewAudioRef.current.pause();
      }
      const audio = new Audio(url);
      previewAudioRef.current = audio;
      audio.onended = () => URL.revokeObjectURL(url);
      await audio.play();
    } catch (err: any) {
      setError(err?.message || "Could not preview voice.");
    } finally {
      setPreviewingVoiceId(null);
    }
  };

  const handlePrepareScript = async () => {
    if (!rawContent.trim()) {
      setError("Paste or import your written content first.");
      return;
    }
    setPreparingScript(true);
    setError(null);
    try {
      const res = await audioApiFetch<{
        preparedScript: string;
        mode: ScriptPrepMode;
        wasModifiedByAi: boolean;
      }>("/script/prepare", {
        method: "POST",
        body: JSON.stringify({
          rawContent,
          mode: scriptPrepMode,
          format,
          title,
          showId: showId || undefined,
          customInstructions: customScriptInstructions
        })
      });
      setPreparedScript(res.preparedScript);
      setNotice(
        res.wasModifiedByAi
          ? "Script prepared! Review or edit the preview below before generating audio."
          : "Exact script ready for audio generation."
      );
    } catch (err: any) {
      setError(err?.message || "Could not prepare script.");
    } finally {
      setPreparingScript(false);
    }
  };

  const handleGenerateAudio = async (overrideEpisode?: AudioEpisodeProject) => {
    setStartingGen(true);
    setError(null);
    setNotice(null);
    try {
      let targetId = overrideEpisode?.id || editingEpisodeId;
      if (!overrideEpisode) {
        const scriptFinal = (preparedScript || rawContent).trim();
        if (!scriptFinal) throw new Error("Add your written content before generating audio.");

        const saveRes = await audioApiFetch<{ episode: AudioEpisodeProject }>(
          targetId ? `/episodes/${encodeURIComponent(targetId)}` : "/episodes",
          {
            method: targetId ? "PUT" : "POST",
            body: JSON.stringify({
              title: title.trim() || "Untitled Audio Episode",
              showId: showId || null,
              showName: showName.trim(),
              hostName: hostName.trim(),
              episodeNumber: episodeNumber ? Number(episodeNumber) : null,
              description: description.trim(),
              sourceType,
              sourceArticleId,
              sourceArticleSlug,
              rawContent,
              preparedScript: scriptFinal,
              scriptPrepMode,
              customScriptInstructions,
              format,
              customFormatInstructions,
              voiceId,
              secondaryVoiceId,
              voicePersonality,
              voiceSettings,
              exportFormat: "mp3",
              bitrateKbps
            })
          }
        );
        targetId = saveRes.episode.id;
        setEditingEpisodeId(targetId);
      }

      const idempotencyKey = `gen_${targetId}_${Date.now()}`;
      const genRes = await audioApiFetch<{ episode: AudioEpisodeProject }>(
        `/episodes/${encodeURIComponent(targetId!)}/generate`,
        {
          method: "POST",
          body: JSON.stringify({ idempotencyKey })
        }
      );

      setActiveEpisode(genRes.episode);
      setEpisodes((prev) => {
        const exists = prev.some((e) => e.id === genRes.episode.id);
        return exists
          ? prev.map((e) => (e.id === genRes.episode.id ? genRes.episode : e))
          : [genRes.episode, ...prev];
      });
    } catch (err: any) {
      setError(err?.message || "Could not start audio generation.");
    } finally {
      setStartingGen(false);
    }
  };

  const handleCancelGeneration = async (ep: AudioEpisodeProject) => {
    try {
      const res = await audioApiFetch<{ episode: AudioEpisodeProject }>(
        `/episodes/${encodeURIComponent(ep.id)}/cancel`,
        { method: "POST" }
      );
      setActiveEpisode(res.episode);
      setEpisodes((prev) => prev.map((item) => (item.id === res.episode.id ? res.episode : item)));
    } catch (err: any) {
      setError(err?.message || "Could not cancel generation.");
    }
  };

  const handleResumeGeneration = async (ep: AudioEpisodeProject) => {
    setError(null);
    try {
      const res = await audioApiFetch<{ episode: AudioEpisodeProject }>(
        `/episodes/${encodeURIComponent(ep.id)}/resume`,
        { method: "POST" }
      );
      setActiveEpisode(res.episode);
      setEpisodes((prev) => prev.map((item) => (item.id === res.episode.id ? res.episode : item)));
    } catch (err: any) {
      setError(err?.message || "Could not resume generation.");
    }
  };

  const handleDownloadEpisode = async (ep: AudioEpisodeProject, fmt: AudioExportFormat) => {
    setError(null);
    try {
      const res = await audioApiFetch<{ url: string; filename: string }>(
        `/episodes/${encodeURIComponent(ep.id)}/signed-url`,
        {
          method: "POST",
          body: JSON.stringify({ format: fmt, download: true })
        }
      );
      // Direct signed URL download with Content-Disposition: attachment works reliably on iPhone Safari, Android & Desktop
      const link = document.createElement("a");
      link.href = res.url;
      link.download = res.filename;
      link.rel = "noopener";
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
    } catch (err: any) {
      setError(err?.message || "Could not download audio file.");
    }
  };

  const handleRegenerateSegment = async (
    ep: AudioEpisodeProject,
    index: number,
    updatedText: string
  ) => {
    setBusySegmentIndex(index);
    setError(null);
    try {
      const res = await audioApiFetch<{ episode: AudioEpisodeProject }>(
        `/episodes/${encodeURIComponent(ep.id)}/segments/${index}/regenerate`,
        {
          method: "POST",
          body: JSON.stringify({ text: updatedText })
        }
      );
      setActiveEpisode(res.episode);
      setEpisodes((prev) => prev.map((item) => (item.id === res.episode.id ? res.episode : item)));
      setNotice(`Segment ${index + 1} regenerated and merged into v${res.episode.version}.`);
    } catch (err: any) {
      setError(err?.message || "Segment regeneration failed. Your previous audio version is still intact.");
    } finally {
      setBusySegmentIndex(null);
    }
  };

  const handleEditEpisodeScript = (ep: AudioEpisodeProject) => {
    setEditingEpisodeId(ep.id);
    setTitle(ep.title);
    setShowId(ep.showId || "");
    setShowName(ep.showName || "");
    setHostName(ep.hostName || "");
    setEpisodeNumber(ep.episodeNumber ? String(ep.episodeNumber) : "");
    setDescription(ep.description || "");
    setRawContent(ep.rawContent || ep.preparedScript);
    setPreparedScript(ep.preparedScript || ep.rawContent);
    setScriptPrepMode(ep.scriptPrepMode);
    setFormat(ep.format);
    setVoiceId(ep.voiceId);
    if (ep.secondaryVoiceId) setSecondaryVoiceId(ep.secondaryVoiceId);
    setVoicePersonality(ep.voicePersonality);
    setVoiceSettings(ep.voiceSettings);
    setActiveEpisode(ep);
    setActiveTab("create");
  };

  const handleDuplicateEpisode = async (ep: AudioEpisodeProject) => {
    try {
      const res = await audioApiFetch<{ episode: AudioEpisodeProject }>(
        `/episodes/${encodeURIComponent(ep.id)}/duplicate`,
        { method: "POST" }
      );
      setEpisodes((prev) => [res.episode, ...prev]);
      setNotice(`Duplicated "${ep.title}".`);
    } catch (err: any) {
      setError(err?.message || "Could not duplicate episode.");
    }
  };

  const handleRenameEpisode = async (ep: AudioEpisodeProject, newTitle: string) => {
    try {
      const res = await audioApiFetch<{ episode: AudioEpisodeProject }>(
        `/episodes/${encodeURIComponent(ep.id)}/rename`,
        {
          method: "PATCH",
          body: JSON.stringify({ title: newTitle })
        }
      );
      setEpisodes((prev) => prev.map((item) => (item.id === res.episode.id ? res.episode : item)));
      if (activeEpisode?.id === res.episode.id) setActiveEpisode(res.episode);
    } catch (err: any) {
      setError(err?.message || "Could not rename episode.");
    }
  };

  const handleDeleteEpisode = async (ep: AudioEpisodeProject) => {
    if (!window.confirm(`Permanently delete "${ep.title}" and its audio files?`)) return;
    try {
      await audioApiFetch(`/episodes/${encodeURIComponent(ep.id)}`, { method: "DELETE" });
      setEpisodes((prev) => prev.filter((item) => item.id !== ep.id));
      if (activeEpisode?.id === ep.id) setActiveEpisode(null);
      if (editingEpisodeId === ep.id) setEditingEpisodeId(null);
      setNotice(`Deleted "${ep.title}".`);
    } catch (err: any) {
      setError(err?.message || "Could not delete episode.");
    }
  };

  // Show Profile CRUD handlers
  const handleSaveShow = async () => {
    if (!editingShow?.showName?.trim()) {
      setError("Show name is required.");
      return;
    }
    setSavingShow(true);
    setError(null);
    try {
      const isEdit = Boolean(editingShow.id);
      const res = await audioApiFetch<{ show: AudioShowProfile }>(
        isEdit ? `/shows/${encodeURIComponent(editingShow.id!)}` : "/shows",
        {
          method: isEdit ? "PUT" : "POST",
          body: JSON.stringify(editingShow)
        }
      );
      setShows((prev) =>
        isEdit
          ? prev.map((s) => (s.id === res.show.id ? res.show : s))
          : [res.show, ...prev]
      );
      setEditingShow(null);
      setNotice(`Saved show profile "${res.show.showName}".`);
    } catch (err: any) {
      setError(err?.message || "Could not save show profile.");
    } finally {
      setSavingShow(false);
    }
  };

  const handleDuplicateShow = async (show: AudioShowProfile) => {
    try {
      const res = await audioApiFetch<{ show: AudioShowProfile }>(
        `/shows/${encodeURIComponent(show.id)}/duplicate`,
        { method: "POST" }
      );
      setShows((prev) => [res.show, ...prev]);
    } catch (err: any) {
      setError(err?.message || "Could not duplicate show.");
    }
  };

  const handleDeleteShow = async (show: AudioShowProfile) => {
    if (!window.confirm(`Delete show profile "${show.showName}"?`)) return;
    try {
      await audioApiFetch(`/shows/${encodeURIComponent(show.id)}`, { method: "DELETE" });
      setShows((prev) => prev.filter((s) => s.id !== show.id));
    } catch (err: any) {
      setError(err?.message || "Could not delete show.");
    }
  };

  // Live stats
  const activeText = preparedScript || rawContent;
  const liveWordCount = useMemo(() => countWordsClient(activeText), [activeText]);
  const liveCharCount = activeText.length;
  const liveEstSeconds = useMemo(() => {
    if (liveWordCount === 0) return 0;
    return Math.max(3, Math.round((liveWordCount / (150 * (voiceSettings.speakingSpeed || 1))) * 60));
  }, [liveWordCount, voiceSettings.speakingSpeed]);
  const liveEstCost = useMemo(() => {
    const mins = liveEstSeconds / 60;
    return (mins * 0.021).toFixed(3);
  }, [liveEstSeconds]);

  const filteredVoices = useMemo(
    () =>
      GEMINI_TTS_VOICES.filter((v) =>
        voiceGenderFilter === "all" ? true : v.gender === voiceGenderFilter
      ),
    [voiceGenderFilter]
  );

  const filteredEpisodes = useMemo(() => {
    const q = librarySearch.trim().toLowerCase();
    return episodes.filter((ep) => {
      if (libraryShowFilter !== "all" && (ep.showId || "none") !== libraryShowFilter) return false;
      if (libraryStatusFilter !== "all" && ep.status !== libraryStatusFilter) return false;
      if (!q) return true;
      return (
        ep.title.toLowerCase().includes(q) ||
        (ep.showName || "").toLowerCase().includes(q) ||
        (ep.hostName || "").toLowerCase().includes(q)
      );
    });
  }, [episodes, librarySearch, libraryShowFilter, libraryStatusFilter]);

  const isGeneratingNow =
    activeEpisode &&
    ["preparing_script", "generating_audio", "processing_audio", "finalizing_episode"].includes(
      activeEpisode.status
    );

  return (
    <div className="max-w-5xl mx-auto px-3 sm:px-6 py-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <div className="inline-flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-indigo-400">
            <Headphones className="w-4 h-4" />
            ThreadsWorks Audio Studio
          </div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-text-primary mt-1">
            Article to Audio
          </h1>
          <p className="text-sm text-text-secondary mt-1">
            Turn your written content into natural, professional audio in minutes.
          </p>
        </div>

        {allowance && (
          <div className="rounded-xl border border-border-primary bg-bg-secondary px-4 py-2.5 text-xs space-y-0.5 self-start sm:self-auto">
            <div className="flex items-center justify-between gap-4">
              <span className="text-text-muted uppercase font-semibold">{allowance.tier} plan</span>
              <span className="font-bold text-text-primary">
                {allowance.remainingMinutes} / {allowance.monthlyMinutesLimit} min left
              </span>
            </div>
            <div className="w-44 h-1.5 rounded-full bg-bg-primary overflow-hidden">
              <div
                className="h-full bg-indigo-500 rounded-full"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((allowance.minutesUsed / Math.max(1, allowance.monthlyMinutesLimit)) * 100)
                  )}%`
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Primary 3 Tabs */}
      <div className="flex items-center gap-2 border-b border-border-primary pb-2 overflow-x-auto">
        {(
          [
            ["create", "Create Audio", Mic],
            ["shows", `My Shows (${shows.length})`, Radio],
            ["library", `Audio Library (${episodes.length})`, Library]
          ] as const
        ).map(([id, label, Icon]) => (
          <button
            key={id}
            type="button"
            onClick={() => setActiveTab(id)}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-sm font-semibold whitespace-nowrap transition-colors ${
              activeTab === id
                ? "bg-indigo-600 text-white shadow-sm"
                : "text-text-secondary hover:bg-bg-secondary hover:text-text-primary"
            }`}
          >
            <Icon className="w-4 h-4" />
            {label}
          </button>
        ))}
      </div>

      {/* Alerts */}
      {capabilities && !capabilities.configured && (
        <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-xs text-amber-200 flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>
            Gemini API credentials are not configured on this server environment yet. You can prepare drafts and show profiles now; live audio synthesis activates automatically once <code>GEMINI_API_KEY</code> is set.
          </span>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-500/30 bg-red-500/10 px-4 py-3 text-sm text-red-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            {error}
          </span>
          <button type="button" onClick={() => setError(null)} aria-label="Dismiss error">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {notice && (
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300 flex items-center justify-between gap-2">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button type="button" onClick={() => setNotice(null)} aria-label="Dismiss notice">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {restorableDraft && activeTab === "create" && !rawContent.trim() && (
        <div className="rounded-xl border border-indigo-500/30 bg-indigo-500/10 px-4 py-3 text-xs text-indigo-200 flex flex-wrap items-center justify-between gap-2">
          <span>Found an autosaved draft from your previous session ({restorableDraft.title || "Untitled"}).</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleRestoreDraft}
              className="px-3 py-1.5 rounded-lg bg-indigo-600 text-white font-semibold"
            >
              Restore Previous Session
            </button>
            <button
              type="button"
              onClick={() => {
                setRestorableDraft(null);
                localStorage.removeItem(AUTOSAVE_STORAGE_KEY);
              }}
              className="px-2.5 py-1.5 rounded-lg border border-indigo-400/30 text-indigo-200"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {loading ? (
        <div className="py-16 flex flex-col items-center justify-center gap-3 text-text-muted">
          <Loader2 className="w-6 h-6 animate-spin text-indigo-500" />
          <span className="text-sm">Loading Article to Audio Studio...</span>
        </div>
      ) : activeTab === "create" ? (
        /* ================================================================ */
        /* TAB 1: CREATE AUDIO (5 SIMPLE STEPS)                             */
        /* ================================================================ */
        <div className="space-y-6">
          {/* STEP 1 — ADD YOUR CONTENT */}
          <section className="rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-bold text-text-primary">
                Step 1 — Add Your Content
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={openArticleImporter}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border-primary bg-bg-primary hover:bg-bg-tertiary text-xs font-semibold text-text-primary"
                >
                  <FileText className="w-3.5 h-3.5 text-indigo-400" />
                  Import Article
                </button>
                <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-border-primary bg-bg-primary hover:bg-bg-tertiary text-xs font-semibold text-text-primary cursor-pointer">
                  {uploadingFile ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Upload className="w-3.5 h-3.5 text-indigo-400" />
                  )}
                  Upload TXT / DOCX / PDF
                  <input
                    type="file"
                    accept=".txt,.md,.docx,.pdf"
                    onChange={handleUploadFile}
                    className="hidden"
                  />
                </label>
                {rawContent && (
                  <button
                    type="button"
                    onClick={() => {
                      setRawContent("");
                      setPreparedScript("");
                      setEditingEpisodeId(null);
                      localStorage.removeItem(AUTOSAVE_STORAGE_KEY);
                    }}
                    className="px-3 py-1.5 rounded-xl border border-border-primary text-xs text-text-muted hover:text-text-primary"
                  >
                    Clear Text
                  </button>
                )}
              </div>
            </div>

            {showArticlePicker && (
              <div className="rounded-xl border border-indigo-500/30 bg-bg-primary p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-bold text-text-primary">Import from Article Generator</span>
                  <button type="button" onClick={() => setShowArticlePicker(false)}>
                    <X className="w-4 h-4 text-text-muted" />
                  </button>
                </div>
                {availableArticles.length === 0 ? (
                  <p className="text-xs text-text-muted">No saved articles found in Article Generator yet.</p>
                ) : (
                  <div className="max-h-48 overflow-y-auto space-y-1.5">
                    {availableArticles.map((art) => (
                      <button
                        key={art.id}
                        type="button"
                        onClick={() => importArticleIntoEditor(art)}
                        className="w-full text-left px-3 py-2 rounded-lg border border-border-primary hover:border-indigo-500/50 bg-bg-secondary text-xs"
                      >
                        <div className="font-semibold text-text-primary">{art.title}</div>
                        {art.excerpt && <div className="text-text-muted truncate">{art.excerpt}</div>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-4 gap-3">
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-text-secondary mb-1">
                  Episode Title (optional)
                </label>
                <input
                  type="text"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="e.g. The Power of Empathy in Creator Networking"
                  className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">
                  Show Profile (optional)
                </label>
                <select
                  value={showId}
                  onChange={(e) => {
                    const selected = shows.find((s) => s.id === e.target.value);
                    if (selected) applyShowProfile(selected);
                    else {
                      setShowId("");
                      setShowName("");
                    }
                  }}
                  className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                >
                  <option value="">No Show Profile</option>
                  {shows.map((s) => (
                    <option key={s.id} value={s.id}>
                      {s.showName}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-text-secondary mb-1">
                  Episode # (optional)
                </label>
                <input
                  type="number"
                  min={1}
                  value={episodeNumber}
                  onChange={(e) => setEpisodeNumber(e.target.value)}
                  placeholder="e.g. 2"
                  className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                />
              </div>
            </div>

            <div>
              <textarea
                rows={8}
                value={rawContent}
                onChange={(e) => {
                  setRawContent(e.target.value);
                  if (scriptPrepMode === "exact") {
                    setPreparedScript(e.target.value);
                  }
                }}
                placeholder="Paste your article, newsletter, lesson, story, or episode script here..."
                className="w-full rounded-xl border border-border-primary bg-bg-primary px-4 py-3 text-sm sm:text-base leading-relaxed text-text-primary resize-y"
              />
              <div className="flex flex-wrap items-center justify-between gap-2 mt-2 text-xs text-text-muted">
                <div className="flex flex-wrap items-center gap-3">
                  <span>{liveWordCount.toLocaleString()} words</span>
                  <span>{liveCharCount.toLocaleString()} chars</span>
                  <span>Est. duration: ~{formatTime(liveEstSeconds)}</span>
                  <span>Est. cost: ~${liveEstCost}</span>
                </div>
                {liveCharCount > 1200 && (
                  <span className="text-indigo-400">
                    Long-form auto-segmentation active (~{Math.ceil(liveCharCount / 1050)} segments)
                  </span>
                )}
              </div>
            </div>
          </section>

          {/* STEP 2 — CHOOSE YOUR FORMAT */}
          <section className="rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-6 space-y-4">
            <h2 className="text-base sm:text-lg font-bold text-text-primary">
              Step 2 — Choose Your Format
            </h2>
            <div className="grid grid-cols-2 sm:grid-cols-5 gap-2.5">
              {AUDIO_FORMAT_OPTIONS.map((opt) => {
                const selected = format === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => {
                      setFormat(opt.id);
                      setVoicePersonality(opt.defaultPersonality);
                      setVoiceSettings((prev) => ({
                        ...prev,
                        pauseDuration: opt.defaultPause
                      }));
                    }}
                    className={`text-left rounded-xl border p-3 transition-all ${
                      selected
                        ? "border-indigo-500 bg-indigo-600/15 ring-1 ring-indigo-500"
                        : "border-border-primary bg-bg-primary hover:border-indigo-500/40"
                    }`}
                  >
                    <div className="text-xs font-bold text-text-primary">{opt.label}</div>
                    <div className="text-[11px] text-text-muted mt-1 line-clamp-2">{opt.description}</div>
                  </button>
                );
              })}
            </div>
            {format === "custom" && (
              <input
                type="text"
                value={customFormatInstructions}
                onChange={(e) => setCustomFormatInstructions(e.target.value)}
                placeholder="Describe your custom format pacing, delivery, and tone..."
                className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
              />
            )}
          </section>

          {/* STEP 3 — CHOOSE YOUR VOICE */}
          <section className="rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="text-base sm:text-lg font-bold text-text-primary">
                Step 3 — Choose Your Voice
              </h2>
              <div className="flex items-center gap-1 rounded-xl border border-border-primary bg-bg-primary p-1 text-xs">
                {(["all", "masculine", "feminine"] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setVoiceGenderFilter(g)}
                    className={`px-2.5 py-1 rounded-lg capitalize font-semibold ${
                      voiceGenderFilter === g ? "bg-indigo-600 text-white" : "text-text-muted"
                    }`}
                  >
                    {g}
                  </button>
                ))}
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
              {filteredVoices.map((v) => {
                const selected = voiceId === v.id;
                const isPreviewing = previewingVoiceId === v.id;
                return (
                  <div
                    key={v.id}
                    onClick={() => setVoiceId(v.id)}
                    role="button"
                    tabIndex={0}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" || e.key === " ") setVoiceId(v.id);
                    }}
                    className={`rounded-xl border p-3.5 cursor-pointer transition-all flex flex-col justify-between gap-2 ${
                      selected
                        ? "border-indigo-500 bg-indigo-600/15 ring-1 ring-indigo-500"
                        : "border-border-primary bg-bg-primary hover:border-indigo-500/40"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-bold text-sm text-text-primary flex items-center gap-1.5">
                          {selected && <Check className="w-4 h-4 text-indigo-400" />}
                          {v.name}
                        </span>
                        <span className="text-[10px] uppercase tracking-wider px-2 py-0.5 rounded-full bg-bg-secondary text-text-muted border border-border-primary">
                          {v.gender}
                        </span>
                      </div>
                      <p className="text-xs text-text-secondary mt-1">{v.style}</p>
                      <p className="text-[11px] text-text-muted mt-1">{v.bestFor}</p>
                    </div>
                    <button
                      type="button"
                      disabled={isPreviewing}
                      onClick={(e) => {
                        e.stopPropagation();
                        void handlePreviewVoice(v.id);
                      }}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg border border-border-primary bg-bg-secondary hover:bg-bg-tertiary text-xs font-semibold text-text-primary"
                    >
                      {isPreviewing ? (
                        <Loader2 className="w-3.5 h-3.5 animate-spin" />
                      ) : (
                        <Play className="w-3.5 h-3.5 text-indigo-400" />
                      )}
                      {isPreviewing ? "Loading preview..." : "Preview Voice"}
                    </button>
                  </div>
                );
              })}
            </div>

            {/* Personality Preset */}
            <div className="space-y-2 pt-2">
              <label className="block text-xs font-semibold text-text-secondary">
                Voice Personality
              </label>
              <div className="flex flex-wrap gap-2">
                {VOICE_PERSONALITY_OPTIONS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setVoicePersonality(p.id)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors ${
                      voicePersonality === p.id
                        ? "border-indigo-500 bg-indigo-600 text-white"
                        : "border-border-primary bg-bg-primary text-text-secondary hover:text-text-primary"
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Collapsed-by-default Advanced Voice & Export Settings */}
            <div className="pt-2 border-t border-border-primary">
              <button
                type="button"
                onClick={() => setShowAdvanced((v) => !v)}
                className="inline-flex items-center gap-2 text-xs font-semibold text-text-secondary hover:text-text-primary"
              >
                <Sliders className="w-3.5 h-3.5" />
                Advanced Voice & Export Settings
                {showAdvanced ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>

              {showAdvanced && (
                <div className="mt-4 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 rounded-xl border border-border-primary bg-bg-primary p-4">
                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">
                      Speaking Pace ({voiceSettings.speakingSpeed.toFixed(2)}x)
                    </label>
                    <input
                      type="range"
                      min={0.75}
                      max={1.35}
                      step={0.05}
                      value={voiceSettings.speakingSpeed}
                      onChange={(e) =>
                        setVoiceSettings((prev) => ({ ...prev, speakingSpeed: Number(e.target.value) }))
                      }
                      className="w-full accent-indigo-500"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">
                      Emotional Delivery
                    </label>
                    <select
                      value={voiceSettings.emotionalDelivery}
                      onChange={(e) =>
                        setVoiceSettings((prev) => ({
                          ...prev,
                          emotionalDelivery: e.target.value as EmotionalDelivery
                        }))
                      }
                      className="w-full rounded-lg border border-border-primary bg-bg-secondary px-3 py-2 text-xs text-text-primary"
                    >
                      <option value="warm">Warm</option>
                      <option value="balanced">Balanced</option>
                      <option value="expressive">Expressive</option>
                      <option value="calm">Calm</option>
                      <option value="energetic">Energetic</option>
                      <option value="serious">Serious</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">
                      Pause Duration Between Segments
                    </label>
                    <select
                      value={voiceSettings.pauseDuration}
                      onChange={(e) =>
                        setVoiceSettings((prev) => ({
                          ...prev,
                          pauseDuration: e.target.value as PauseDurationPreset
                        }))
                      }
                      className="w-full rounded-lg border border-border-primary bg-bg-secondary px-3 py-2 text-xs text-text-primary"
                    >
                      <option value="short">Short (240ms)</option>
                      <option value="natural">Natural (450ms)</option>
                      <option value="thoughtful">Thoughtful (700ms)</option>
                      <option value="dramatic">Dramatic (950ms)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">
                      Energy Level
                    </label>
                    <select
                      value={voiceSettings.energyLevel}
                      onChange={(e) =>
                        setVoiceSettings((prev) => ({
                          ...prev,
                          energyLevel: e.target.value as EnergyLevel
                        }))
                      }
                      className="w-full rounded-lg border border-border-primary bg-bg-secondary px-3 py-2 text-xs text-text-primary"
                    >
                      <option value="low">Low / Calm</option>
                      <option value="moderate">Moderate</option>
                      <option value="high">High / Dynamic</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">
                      Language / Accent
                    </label>
                    <select
                      value={voiceSettings.languageCode}
                      onChange={(e) =>
                        setVoiceSettings((prev) => ({ ...prev, languageCode: e.target.value }))
                      }
                      className="w-full rounded-lg border border-border-primary bg-bg-secondary px-3 py-2 text-xs text-text-primary"
                    >
                      {SUPPORTED_AUDIO_LANGUAGES.map((l) => (
                        <option key={l.code} value={l.code}>
                          {l.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-text-secondary mb-1">
                      MP3 Export Quality
                    </label>
                    <select
                      value={bitrateKbps}
                      onChange={(e) => setBitrateKbps(Number(e.target.value) as 96 | 128 | 192)}
                      className="w-full rounded-lg border border-border-primary bg-bg-secondary px-3 py-2 text-xs text-text-primary"
                    >
                      <option value={96}>96 kbps (Compact Voice)</option>
                      <option value={128}>128 kbps (Standard Podcast)</option>
                      <option value={192}>192 kbps (High Fidelity)</option>
                    </select>
                  </div>

                  <div className="sm:col-span-2 lg:col-span-3 grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1">
                        Pronunciation Instructions (optional)
                      </label>
                      <input
                        type="text"
                        value={voiceSettings.pronunciationNotes || ""}
                        onChange={(e) =>
                          setVoiceSettings((prev) => ({ ...prev, pronunciationNotes: e.target.value }))
                        }
                        placeholder="e.g. DotWorks = dot-works, ThreadsWorks = threads-works"
                        className="w-full rounded-lg border border-border-primary bg-bg-secondary px-3 py-2 text-xs text-text-primary"
                      />
                    </div>
                    <div>
                      <label className="block text-xs font-semibold text-text-secondary mb-1">
                        Custom Voice Direction (optional)
                      </label>
                      <input
                        type="text"
                        value={voiceSettings.customDirection || ""}
                        onChange={(e) =>
                          setVoiceSettings((prev) => ({ ...prev, customDirection: e.target.value }))
                        }
                        placeholder="e.g. Speak like an experienced mentor having a meaningful conversation"
                        className="w-full rounded-lg border border-border-primary bg-bg-secondary px-3 py-2 text-xs text-text-primary"
                      />
                    </div>
                  </div>
                </div>
              )}
            </div>
          </section>

          {/* STEP 4 — PREVIEW YOUR SCRIPT */}
          <section className="rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-6 space-y-4">
            <h2 className="text-base sm:text-lg font-bold text-text-primary">
              Step 4 — Preview Your Script
            </h2>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2">
              {SCRIPT_PREP_OPTIONS.map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setScriptPrepMode(opt.id);
                    if (opt.id === "exact") setPreparedScript(rawContent);
                  }}
                  className={`text-left rounded-xl border p-3 transition-all ${
                    scriptPrepMode === opt.id
                      ? "border-indigo-500 bg-indigo-600/15 ring-1 ring-indigo-500"
                      : "border-border-primary bg-bg-primary hover:border-indigo-500/40"
                  }`}
                >
                  <div className="text-xs font-bold text-text-primary">{opt.label}</div>
                  <div className="text-[11px] text-text-muted mt-1">{opt.description}</div>
                </button>
              ))}
            </div>

            {scriptPrepMode === "two_host_conversation" && (
              <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border-primary bg-bg-primary p-3 text-xs">
                <span className="font-semibold text-text-primary">Co-Host Voice (Host B):</span>
                <select
                  value={secondaryVoiceId}
                  onChange={(e) => setSecondaryVoiceId(e.target.value)}
                  className="rounded-lg border border-border-primary bg-bg-secondary px-3 py-1.5 text-xs text-text-primary"
                >
                  {GEMINI_TTS_VOICES.map((v) => (
                    <option key={v.id} value={v.id}>
                      {v.name} ({v.gender})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {scriptPrepMode === "custom" && (
              <input
                type="text"
                value={customScriptInstructions}
                onChange={(e) => setCustomScriptInstructions(e.target.value)}
                placeholder="Tell the AI how to prepare the spoken script while keeping your facts intact..."
                className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
              />
            )}

            {scriptPrepMode !== "exact" && (
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={preparingScript || !rawContent.trim()}
                  onClick={handlePrepareScript}
                  className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-bg-primary border border-indigo-500/50 text-indigo-300 hover:bg-indigo-600/15 text-xs font-bold disabled:opacity-50"
                >
                  {preparingScript ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
                  {preparingScript ? "Preparing Spoken Script..." : "Prepare & Preview Script"}
                </button>
                <span className="text-xs text-text-muted">
                  Your original text is preserved. Review and edit the script below before generating audio.
                </span>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-text-secondary mb-1">
                Final Spoken Script Preview (editable)
              </label>
              <textarea
                rows={6}
                value={preparedScript}
                onChange={(e) => setPreparedScript(e.target.value)}
                placeholder="Your spoken script preview will appear here..."
                className="w-full rounded-xl border border-border-primary bg-bg-primary px-4 py-3 text-sm leading-relaxed text-text-primary resize-y"
              />
            </div>
          </section>

          {/* STEP 5 — GENERATE AUDIO */}
          <section className="rounded-2xl border border-border-primary bg-bg-secondary p-4 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-base sm:text-lg font-bold text-text-primary">
                  Step 5 — Generate Audio
                </h2>
                <p className="text-xs text-text-muted mt-0.5">
                  Voice: <strong className="text-text-primary">{voiceId}</strong> · Format:{" "}
                  <strong className="text-text-primary">
                    {AUDIO_FORMAT_OPTIONS.find((f) => f.id === format)?.label}
                  </strong>{" "}
                  · Est. ~{formatTime(liveEstSeconds)}
                </p>
              </div>

              <div className="flex items-center gap-2">
                {isGeneratingNow && activeEpisode && (
                  <button
                    type="button"
                    onClick={() => handleCancelGeneration(activeEpisode)}
                    className="px-4 py-2.5 rounded-xl border border-red-500/40 text-red-300 hover:bg-red-500/10 text-sm font-semibold"
                  >
                    Cancel
                  </button>
                )}
                <button
                  type="button"
                  disabled={startingGen || Boolean(isGeneratingNow) || !(preparedScript || rawContent).trim()}
                  onClick={() => handleGenerateAudio()}
                  className="inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-sm font-bold shadow-lg disabled:opacity-50"
                >
                  {startingGen || isGeneratingNow ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Headphones className="w-4 h-4" />
                  )}
                  {isGeneratingNow ? activeEpisode?.stageLabel || "Generating..." : "Generate Audio"}
                </button>
              </div>
            </div>

            {/* Real Generation Progress Tracker */}
            {activeEpisode && activeEpisode.status !== "draft" && (
              <div className="rounded-xl border border-border-primary bg-bg-primary p-4 space-y-2.5">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-bold text-text-primary flex items-center gap-2">
                    {isGeneratingNow && <Loader2 className="w-3.5 h-3.5 animate-spin text-indigo-400" />}
                    {activeEpisode.status === "ready" && <CheckCircle2 className="w-4 h-4 text-emerald-400" />}
                    {activeEpisode.status === "failed" && <AlertCircle className="w-4 h-4 text-red-400" />}
                    {activeEpisode.stageLabel}
                  </span>
                  <span className="text-text-muted">
                    {activeEpisode.completedSegments} / {activeEpisode.totalSegments} segments
                  </span>
                </div>

                <div className="w-full h-2 rounded-full bg-bg-secondary overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all ${
                      activeEpisode.status === "failed"
                        ? "bg-red-500"
                        : activeEpisode.status === "ready"
                          ? "bg-emerald-500"
                          : "bg-indigo-500"
                    }`}
                    style={{
                      width: `${
                        activeEpisode.status === "ready"
                          ? 100
                          : Math.max(
                              6,
                              Math.round(
                                (activeEpisode.completedSegments / Math.max(1, activeEpisode.totalSegments)) * 100
                              )
                            )
                      }%`
                    }}
                  />
                </div>

                {activeEpisode.errorMessage && (
                  <div className="text-xs text-red-300 flex flex-wrap items-center justify-between gap-2 pt-1">
                    <span>{activeEpisode.errorMessage}</span>
                    <button
                      type="button"
                      onClick={() => handleResumeGeneration(activeEpisode)}
                      className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-semibold"
                    >
                      Resume Generation
                    </button>
                  </div>
                )}

                {activeEpisode.status === "canceled" && (
                  <div className="text-xs text-amber-300 flex items-center justify-between gap-2 pt-1">
                    <span>Generation canceled. Completed segments are saved.</span>
                    <button
                      type="button"
                      onClick={() => handleResumeGeneration(activeEpisode)}
                      className="px-3 py-1 rounded-lg bg-indigo-600 text-white font-semibold"
                    >
                      Resume
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Built-In Audio Player when Ready */}
            {activeEpisode && activeEpisode.status === "ready" && (
              <EpisodeAudioPlayer
                episode={activeEpisode}
                onDownload={handleDownloadEpisode}
                onRegenerate={(ep) => void handleGenerateAudio(ep)}
                onEditScript={handleEditEpisodeScript}
                onDuplicate={handleDuplicateEpisode}
                onRename={handleRenameEpisode}
                onDelete={handleDeleteEpisode}
                onRegenerateSegment={handleRegenerateSegment}
                busySegmentIndex={busySegmentIndex}
              />
            )}
          </section>
        </div>
      ) : activeTab === "shows" ? (
        /* ================================================================ */
        /* TAB 2: MY SHOWS                                                  */
        /* ================================================================ */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-lg font-bold text-text-primary">My Shows</h2>
              <p className="text-xs text-text-muted">
                Save reusable show profiles so every episode keeps your signature voice, intro, closing, and pacing.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setEditingShow({ ...EXAMPLE_MR_DOTWORKS_SHOW })}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-indigo-500/40 bg-indigo-600/10 text-indigo-300 text-xs font-semibold"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Load Example: The Mr. DotWorks Show
              </button>
              <button
                type="button"
                onClick={() =>
                  setEditingShow({
                    showName: "",
                    hostName: "",
                    category: "",
                    description: "",
                    defaultVoiceId: "Orus",
                    voicePersonality: "podcast_host",
                    speakingSpeed: 1.0,
                    targetAudience: "",
                    introTemplate: "",
                    closingTemplate: "",
                    defaultFormat: "podcast_episode",
                    customInstructions: "",
                    episodeNumberingPrefix: "Episode",
                    nextEpisodeNumber: 1
                  })
                }
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
              >
                <Plus className="w-4 h-4" /> New Show Profile
              </button>
            </div>
          </div>

          {editingShow && (
            <div className="rounded-2xl border border-indigo-500/40 bg-bg-secondary p-4 sm:p-6 space-y-4">
              <div className="flex items-center justify-between">
                <h3 className="text-base font-bold text-text-primary">
                  {editingShow.id ? "Edit Show Profile" : "Create Show Profile"}
                </h3>
                <button type="button" onClick={() => setEditingShow(null)}>
                  <X className="w-4 h-4 text-text-muted" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">Show Name *</label>
                  <input
                    type="text"
                    value={editingShow.showName || ""}
                    onChange={(e) => setEditingShow({ ...editingShow, showName: e.target.value })}
                    placeholder="e.g. The Mr. DotWorks Show"
                    className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">Host Name</label>
                  <input
                    type="text"
                    value={editingShow.hostName || ""}
                    onChange={(e) => setEditingShow({ ...editingShow, hostName: e.target.value })}
                    placeholder="e.g. Mr. DotWorks"
                    className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">Default Voice</label>
                  <select
                    value={editingShow.defaultVoiceId || "Orus"}
                    onChange={(e) => setEditingShow({ ...editingShow, defaultVoiceId: e.target.value })}
                    className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                  >
                    {GEMINI_TTS_VOICES.map((v) => (
                      <option key={v.id} value={v.id}>
                        {v.name} — {v.style}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">Voice Personality</label>
                  <select
                    value={editingShow.voicePersonality || "podcast_host"}
                    onChange={(e) =>
                      setEditingShow({
                        ...editingShow,
                        voicePersonality: e.target.value as VoicePersonalityId
                      })
                    }
                    className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                  >
                    {VOICE_PERSONALITY_OPTIONS.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">Default Format</label>
                  <select
                    value={editingShow.defaultFormat || "podcast_episode"}
                    onChange={(e) =>
                      setEditingShow({ ...editingShow, defaultFormat: e.target.value as AudioFormatId })
                    }
                    className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                  >
                    {AUDIO_FORMAT_OPTIONS.map((f) => (
                      <option key={f.id} value={f.id}>
                        {f.label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-text-secondary mb-1">Next Episode #</label>
                  <input
                    type="number"
                    min={1}
                    value={editingShow.nextEpisodeNumber ?? 1}
                    onChange={(e) =>
                      setEditingShow({ ...editingShow, nextEpisodeNumber: Number(e.target.value) || 1 })
                    }
                    className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-text-secondary mb-1">
                    Show Introduction (auto-deduplicated if already in script)
                  </label>
                  <input
                    type="text"
                    value={editingShow.introTemplate || ""}
                    onChange={(e) => setEditingShow({ ...editingShow, introTemplate: e.target.value })}
                    placeholder='e.g. Welcome back to The Mr. DotWorks Show.'
                    className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-text-secondary mb-1">
                    Closing Statement (auto-deduplicated if already in script)
                  </label>
                  <input
                    type="text"
                    value={editingShow.closingTemplate || ""}
                    onChange={(e) => setEditingShow({ ...editingShow, closingTemplate: e.target.value })}
                    placeholder="e.g. I'm Mr. DotWorks. Connecting people, one conversation at a time."
                    className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                  />
                </div>
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-text-secondary mb-1">
                    Custom Delivery & Voice Instructions
                  </label>
                  <textarea
                    rows={3}
                    value={editingShow.customInstructions || ""}
                    onChange={(e) => setEditingShow({ ...editingShow, customInstructions: e.target.value })}
                    placeholder="Describe tone, pacing, pauses, and listener connection..."
                    className="w-full rounded-xl border border-border-primary bg-bg-primary px-3 py-2 text-sm text-text-primary"
                  />
                </div>
              </div>
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingShow(null)}
                  className="px-4 py-2 rounded-xl border border-border-primary text-xs font-semibold text-text-secondary"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  disabled={savingShow}
                  onClick={handleSaveShow}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold disabled:opacity-50"
                >
                  {savingShow && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  Save Show Profile
                </button>
              </div>
            </div>
          )}

          {shows.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border-primary bg-bg-secondary p-8 text-center space-y-3">
              <Radio className="w-8 h-8 text-indigo-400 mx-auto" />
              <h3 className="text-base font-bold text-text-primary">No Show Profiles Yet</h3>
              <p className="text-xs text-text-muted max-w-md mx-auto">
                Create a recurring show profile (like The Mr. DotWorks Show) to reuse your host voice, intro, closing, and pacing across every episode.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {shows.map((s) => (
                <div
                  key={s.id}
                  className="rounded-2xl border border-border-primary bg-bg-secondary p-4 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <h3 className="font-bold text-text-primary">{s.showName}</h3>
                      <p className="text-xs text-text-muted">
                        Host: {s.hostName || "Creator"} · Voice: {s.defaultVoiceId} · Next: Ep #{s.nextEpisodeNumber}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        applyShowProfile(s);
                        setActiveTab("create");
                      }}
                      className="px-3 py-1.5 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-bold"
                    >
                      Use Show
                    </button>
                  </div>
                  {s.introTemplate && (
                    <p className="text-xs text-text-secondary italic">Intro: “{s.introTemplate}”</p>
                  )}
                  {s.closingTemplate && (
                    <p className="text-xs text-text-secondary italic">Closing: “{s.closingTemplate}”</p>
                  )}
                  <div className="flex items-center gap-2 pt-2 border-t border-border-primary text-xs">
                    <button
                      type="button"
                      onClick={() => setEditingShow(s)}
                      className="px-2.5 py-1 rounded-lg border border-border-primary text-text-secondary hover:text-text-primary"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateShow(s)}
                      className="px-2.5 py-1 rounded-lg border border-border-primary text-text-secondary hover:text-text-primary"
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteShow(s)}
                      className="px-2.5 py-1 rounded-lg border border-red-500/30 text-red-400 hover:bg-red-500/10 ml-auto"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      ) : (
        /* ================================================================ */
        /* TAB 3: AUDIO LIBRARY                                             */
        /* ================================================================ */
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative flex-1 min-w-[200px]">
              <Search className="w-4 h-4 text-text-muted absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={librarySearch}
                onChange={(e) => setLibrarySearch(e.target.value)}
                placeholder="Search episodes by title, show, or host..."
                className="w-full rounded-xl border border-border-primary bg-bg-secondary pl-9 pr-3 py-2 text-sm text-text-primary"
              />
            </div>
            <select
              value={libraryShowFilter}
              onChange={(e) => setLibraryShowFilter(e.target.value)}
              className="rounded-xl border border-border-primary bg-bg-secondary px-3 py-2 text-xs text-text-primary"
            >
              <option value="all">All Shows</option>
              <option value="none">Standalone Episodes</option>
              {shows.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.showName}
                </option>
              ))}
            </select>
            <select
              value={libraryStatusFilter}
              onChange={(e) => setLibraryStatusFilter(e.target.value)}
              className="rounded-xl border border-border-primary bg-bg-secondary px-3 py-2 text-xs text-text-primary"
            >
              <option value="all">All Statuses</option>
              <option value="ready">Ready</option>
              <option value="draft">Draft</option>
              <option value="generating_audio">Generating</option>
              <option value="failed">Failed</option>
              <option value="canceled">Canceled</option>
            </select>
          </div>

          {activeEpisode && activeEpisode.status === "ready" && (
            <EpisodeAudioPlayer
              episode={activeEpisode}
              onDownload={handleDownloadEpisode}
              onRegenerate={(ep) => void handleGenerateAudio(ep)}
              onEditScript={handleEditEpisodeScript}
              onDuplicate={handleDuplicateEpisode}
              onRename={handleRenameEpisode}
              onDelete={handleDeleteEpisode}
              onRegenerateSegment={handleRegenerateSegment}
              busySegmentIndex={busySegmentIndex}
            />
          )}

          {filteredEpisodes.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border-primary bg-bg-secondary p-8 text-center space-y-2">
              <Headphones className="w-8 h-8 text-indigo-400 mx-auto" />
              <h3 className="text-base font-bold text-text-primary">No Audio Episodes Found</h3>
              <p className="text-xs text-text-muted">
                All generated episodes and saved audio drafts are stored privately here for your account.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {filteredEpisodes.map((ep) => (
                <div
                  key={ep.id}
                  className="rounded-2xl border border-border-primary bg-bg-secondary p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 className="font-bold text-sm text-text-primary truncate">{ep.title}</h3>
                      <span
                        className={`text-[10px] uppercase font-bold px-2 py-0.5 rounded-full border ${
                          ep.status === "ready"
                            ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/30"
                            : ep.status === "failed"
                              ? "bg-red-500/15 text-red-300 border-red-500/30"
                              : "bg-indigo-500/15 text-indigo-300 border-indigo-500/30"
                        }`}
                      >
                        {ep.stageLabel || ep.status}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-2.5 text-xs text-text-muted mt-1">
                      {ep.showName && <span className="text-indigo-400 font-medium">{ep.showName}</span>}
                      <span>{formatTime(ep.durationSeconds || ep.estimatedDurationSeconds)}</span>
                      <span>{ep.exportFormat.toUpperCase()}</span>
                      <span>{ep.createdAt.slice(0, 10)}</span>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    {ep.status === "ready" ? (
                      <>
                        <button
                          type="button"
                          onClick={() => setActiveEpisode(ep)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold"
                        >
                          <Play className="w-3.5 h-3.5" /> Listen
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDownloadEpisode(ep, "mp3")}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-border-primary text-text-primary"
                        >
                          <Download className="w-3.5 h-3.5" /> MP3
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        onClick={() =>
                          ep.status === "failed" || ep.status === "canceled"
                            ? handleResumeGeneration(ep)
                            : handleEditEpisodeScript(ep)
                        }
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-indigo-600 text-white font-semibold"
                      >
                        Continue
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => handleEditEpisodeScript(ep)}
                      className="px-2.5 py-1.5 rounded-xl border border-border-primary text-text-secondary"
                    >
                      Edit
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDuplicateEpisode(ep)}
                      className="px-2.5 py-1.5 rounded-xl border border-border-primary text-text-secondary"
                    >
                      Duplicate
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDeleteEpisode(ep)}
                      className="px-2.5 py-1.5 rounded-xl border border-red-500/30 text-red-400"
                    >
                      Delete
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
