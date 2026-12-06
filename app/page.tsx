"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  ArrowDownToLine,
  ChevronDown,
  Plus,
  Mic,
  FileVideo,
  Headphones,
  ArrowRight,
  AudioLines,
  Check,
  FileAudio2,
  LoaderCircle,
  LockKeyhole,
  Pause,
  Play,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Upload,
  Volume2,
  Waves,
  X,
} from "lucide-react";
import { LEVELS, type Settings } from "@/lib/filters";

type Job = {
  id: string;
  state: "processing" | "done" | "error";
  progress: number;
  error?: string;
  filename?: string;
  mime?: string;
  duration?: number;
  settings: Settings;
};
function Github({ size = 20 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.7"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      <path d="M9 19c-4.3 1.3-4.3-2.2-6-2.7M15 22v-3.8a3.3 3.3 0 0 0-.9-2.6c3-.3 6.2-1.5 6.2-7A5.5 5.5 0 0 0 18.8 5a5.1 5.1 0 0 0-.1-3.6s-1.2-.4-3.8 1.4a13 13 0 0 0-6.8 0C5.5 1 4.3 1.4 4.3 1.4A5.1 5.1 0 0 0 4.2 5a5.5 5.5 0 0 0-1.5 3.8c0 5.5 3.2 6.7 6.2 7a3.3 3.3 0 0 0-.9 2.5V22" />
    </svg>
  );
}
const REPO = "https://github.com/apreezofficial/iloveclean";
function clock(seconds: number) {
  if (!Number.isFinite(seconds)) return "0:00";
  return `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, "0")}`;
}

function Waveform({
  samples,
  progress,
  clean,
}: {
  samples: number[];
  progress: number;
  clean: boolean;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const ratio = window.devicePixelRatio || 1;
      canvas.width = rect.width * ratio;
      canvas.height = rect.height * ratio;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      ctx.scale(ratio, ratio);
      const width = rect.width,
        height = rect.height;
      ctx.clearRect(0, 0, width, height);
      if (!samples.length) {
        ctx.strokeStyle = "#77718e";
        ctx.setLineDash([2, 7]);
        ctx.beginPath();
        ctx.moveTo(0, height / 2);
        ctx.lineTo(width, height / 2);
        ctx.stroke();
        return;
      }
      const count = Math.min(samples.length, Math.floor(width / 5));
      for (let i = 0; i < count; i++) {
        const sample = samples[Math.floor((i / count) * samples.length)];
        const h = Math.max(3, sample * (height - 12));
        ctx.fillStyle =
          i / count < progress ? "#e0cdff" : clean ? "#ad8af0" : "#78708f";
        ctx.beginPath();
        ctx.roundRect((i * width) / count, (height - h) / 2, 2.5, h, 2);
        ctx.fill();
      }
    };
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => observer.disconnect();
  }, [samples, progress, clean]);
  return <canvas ref={ref} className="waveform" aria-hidden="true" />;
}
async function decodeWaveform(url: string) {
  const context = new AudioContext();
  try {
    const buffer = await context.decodeAudioData(
      await (await fetch(url)).arrayBuffer(),
    );
    const channel = buffer.getChannelData(0);
    const samples: number[] = [];
    const step = Math.max(1, Math.floor(channel.length / 200));
    for (let i = 0; i < 200; i++) {
      let peak = 0;
      for (
        let j = i * step;
        j < Math.min((i + 1) * step, channel.length);
        j += 16
      )
        peak = Math.max(peak, Math.abs(channel[j]));
      samples.push(peak);
    }
    const maximum = Math.max(...samples, 0.01);
    return samples.map((v) => v / maximum);
  } finally {
    await context.close();
  }
}
export default function Home() {
  const [file, setFile] = useState<File | null>(null);
  const [source, setSource] = useState("");
  const [settings, setSettings] = useState<Settings>({
    level: 2,
    rumble: true,
    gate: false,
  });
  const [job, setJob] = useState<Job | null>(null);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState("");
  const [ready, setReady] = useState<boolean | null>(null);
  const [dragging, setDragging] = useState(false);
  const [mode, setMode] = useState<"original" | "clean">("original");
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [waves, setWaves] = useState<{ original: number[]; clean: number[] }>({
    original: [],
    clean: [],
  });
  const input = useRef<HTMLInputElement>(null);
  const player = useRef<HTMLVideoElement>(null);
  const abort = useRef<AbortController | null>(null);
  const generation = useRef(0);
  const seekAfterLoad = useRef<{ time: number; play: boolean } | null>(null);
  const busy = uploading || job?.state === "processing";
  const done = job?.state === "done";
  const stale =
    done && JSON.stringify(job.settings) !== JSON.stringify(settings);
  const selected = LEVELS[settings.level - 1];
  const output = done ? `/api/jobs/${job.id}/file` : "";
  const mediaSource = mode === "clean" && output ? output : source;
  const isVideo =
    !!file &&
    (file.type.startsWith("video/") ||
      /\.(mp4|mov|webm|mkv|avi|m4v)$/i.test(file.name));

  useEffect(() => {
    fetch("/api/health")
      .then((r) => r.json())
      .then((d) => setReady(d.ready))
      .catch(() => setReady(false));
  }, []);
  useEffect(
    () => () => {
      if (source) URL.revokeObjectURL(source);
    },
    [source],
  );
  useEffect(() => {
    if (!source || !file || file.size > 30 * 1024 * 1024) return;
    let active = true;
    void decodeWaveform(source)
      .then((samples) => {
        if (active) setWaves((w) => ({ ...w, original: samples }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [source, file]);
  useEffect(() => {
    if (!output || (file?.size || 0) > 30 * 1024 * 1024) return;
    let active = true;
    void decodeWaveform(output)
      .then((samples) => {
        if (active) setWaves((w) => ({ ...w, clean: samples }));
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [output, file]);
  useEffect(() => {
    if (!job || job.state !== "processing") return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      try {
        const response = await fetch(`/api/jobs/${job.id}`, {
          cache: "no-store",
        });
        const data = await response.json();
        if (!response.ok) {
          if (response.status === 404 && !disposed) {
            setError(data.error);
            setJob((j) => (j ? { ...j, state: "error" } : j));
            return;
          }
          throw new Error(data.error || "Could not check processing status.");
        }
        if (disposed) return;
        setJob(data);
        setError("");
        if (data.state === "error") setError(data.error);
        if (data.state === "done") {
          seekAfterLoad.current = {
            time: player.current?.currentTime || 0,
            play: false,
          };
          setMode("clean");
        } else if (data.state === "processing") timer = setTimeout(poll, 700);
      } catch (e) {
        if (!disposed) {
          setError(`${(e as Error).message} Retrying…`);
          timer = setTimeout(poll, 3000);
        }
      }
    };
    timer = setTimeout(poll, 300);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [job?.id, job?.state]); // Poll a single job until it reaches a terminal state.

  const reset = useCallback(() => {
    generation.current++;
    abort.current?.abort();
    player.current?.pause();
    seekAfterLoad.current = null;
    if (job)
      void fetch(`/api/jobs/${job.id}`, { method: "DELETE" }).catch(() => {});
    setJob(null);
    setFile(null);
    setSource("");
    setError("");
    setMode("original");
    setTime(0);
    setDuration(0);
    setUploading(false);
    setPlaying(false);
    setWaves({ original: [], clean: [] });
    if (input.current) input.current.value = "";
  }, [job]);
  function choose(next: File | undefined) {
    if (!next) return;
    if (next.size > 100 * 1024 * 1024) {
      setError("Choose a file smaller than 100 MB.");
      return;
    }
    if (!next.size) {
      setError("This file is empty. Choose another recording.");
      return;
    }
    if (
      !next.type.startsWith("audio/") &&
      !next.type.startsWith("video/") &&
      !/\.(mp4|mov|webm|mkv|avi|m4v|mp3|wav|m4a|aac|ogg|flac)$/i.test(next.name)
    ) {
      setError("Choose an audio or video file.");
      return;
    }
    reset();
    setFile(next);
    setSource(URL.createObjectURL(next));
  }
  async function clean() {
    if (!file || busy) return;
    player.current?.pause();
    setError("");
    setUploading(true);
    const token = ++generation.current;
    if (job) {
      setMode("original");
      void fetch(`/api/jobs/${job.id}`, { method: "DELETE" }).catch(() => {});
      setJob(null);
    }
    abort.current = new AbortController();
    const data = new FormData();
    data.set("file", file);
    data.set("level", String(settings.level));
    data.set("rumble", String(settings.rumble));
    data.set("gate", String(settings.gate));
    try {
      const response = await fetch("/api/jobs", {
        method: "POST",
        body: data,
        signal: abort.current.signal,
      });
      const result = await response.json();
      if (token !== generation.current) {
        if (result.id)
          void fetch(`/api/jobs/${result.id}`, { method: "DELETE" });
        return;
      }
      if (!response.ok) throw new Error(result.error || "Upload failed.");
      setJob(result);
      if (result.state === "done") setMode("clean");
    } catch (e) {
      if (token === generation.current && (e as Error).name !== "AbortError")
        setError((e as Error).message);
    } finally {
      if (token === generation.current) setUploading(false);
    }
  }
  function switchMode(next: "original" | "clean") {
    if (mode === next || !player.current) return;
    seekAfterLoad.current = {
      time: player.current.currentTime,
      play: !player.current.paused,
    };
    player.current.pause();
    setMode(next);
  }
  async function play() {
    if (!player.current) return;
    if (!player.current.paused) player.current.pause();
    else {
      try {
        await player.current.play();
      } catch {
        setError(
          "Your browser cannot preview this format. You can still clean it and download the result.",
        );
      }
    }
  }
  return (
    <>
      <div className="hero-backdrop" aria-hidden="true">
        <div className="flutes">
          {Array.from({ length: 24 }, (_, i) => (
            <i key={i} />
          ))}
        </div>
        <svg className="circuit circuit-left" viewBox="0 0 500 600" fill="none">
          {Array.from({ length: 9 }, (_, i) => (
            <g key={i}>
              <path
                d={`M-30 ${90 + i * 48} H${70 + i * 9} l50 -45 h85 l55 55 h${90 - i * 6} l60 -55 h80`}
              />
              <circle cx={350 + i * 8} cy={100 + i * 48} r="7" />
            </g>
          ))}
        </svg>
        <svg
          className="circuit circuit-right"
          viewBox="0 0 500 600"
          fill="none"
        >
          {Array.from({ length: 9 }, (_, i) => (
            <g key={i}>
              <path
                d={`M-30 ${90 + i * 48} H${70 + i * 9} l50 -45 h85 l55 55 h${90 - i * 6} l60 -55 h80`}
              />
              <circle cx={350 + i * 8} cy={100 + i * 48} r="7" />
            </g>
          ))}
        </svg>
      </div>
      <header className="nav">
        <a href="/" className="brand" aria-label="iloveclean home">
          <span className="brand-icon">
            <AudioLines size={25} />
          </span>
          ilove<span>clean</span>
        </a>
        <nav aria-label="Main navigation">
          <a href="#" className="nav-active">
            Home
          </a>
          <a href="#studio">Studio</a>
          <a href="#how-it-works">How it works</a>
          <a href="#faq">FAQs</a>
        </nav>
        <a className="github-link" href={REPO} target="_blank" rel="noreferrer">
          <Github size={17} />
          <span>GitHub</span>
          <ArrowRight size={15} />
        </a>
      </header>
      <main>
        <section className="hero" aria-label="Recording cleanup">
          <div className="intro">
            <div className="eyebrow">
              <span className="live-dot" /> LESS NOISE. MORE POSSIBILITY.
            </div>
            <h1>
              Your voice.
              <br />
              <span>Without the noise.</span>
            </h1>
            <p>
              Give your recording the clarity it deserves.
              <br />
              Remove the background. Keep what matters.
            </p>
          </div>
          <section
            id="studio"
            className={`studio ${file ? "has-file" : ""}`}
            aria-label="Noise reduction studio"
          >
            <div className="studio-header">
              <span>
                <Sparkles size={16} /> A clearer take starts here
              </span>
              <span className="session-tag">
                <LockKeyhole size={12} /> Private on your server
              </span>
            </div>
            <input
              ref={input}
              type="file"
              className="sr-only"
              aria-label="Upload audio or video"
              accept="audio/*,video/*,.mkv,.flac,.m4a"
              onChange={(e) => choose(e.target.files?.[0])}
            />
            {!file ? (
              <button
                className={`dropzone ${dragging ? "dragging" : ""}`}
                onClick={() => input.current?.click()}
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  choose(e.dataTransfer.files[0]);
                }}
              >
                <span className="drop-top">
                  <span>Drop the noise right here.</span>
                  <span className="upload-badge">
                    <Upload size={17} /> Upload a file
                  </span>
                </span>
                <span className="drop-center">
                  <span className="upload-orbit">
                    <AudioLines size={30} />
                    <span>
                      <Plus size={11} />
                    </span>
                  </span>
                  <strong>Your next clean take.</strong>
                  <span>Drop an audio or video file, or click to browse</span>
                </span>
                <small>MP4, MOV, MP3, WAV & more · Up to 100 MB · 15 min</small>
              </button>
            ) : (
              <div className="loaded">
                <div className="file-row">
                  <span className="file-icon">
                    {isVideo ? (
                      <FileVideo size={23} />
                    ) : (
                      <FileAudio2 size={23} />
                    )}
                  </span>
                  <div>
                    <strong title={file.name}>{file.name}</strong>
                    <span>
                      {(file.size / 1024 / 1024).toFixed(1)} MB ·{" "}
                      {isVideo ? "Video" : "Audio"} recording
                    </span>
                  </div>
                  <button
                    className="icon-button"
                    aria-label="Remove file and cancel processing"
                    onClick={reset}
                  >
                    <X size={19} />
                  </button>
                </div>
                <div className={`media-preview ${isVideo ? "has-video" : ""}`}>
                  <video
                    ref={player}
                    src={mediaSource}
                    playsInline
                    preload="metadata"
                    onPlay={() => setPlaying(true)}
                    onPause={() => setPlaying(false)}
                    onEnded={() => setPlaying(false)}
                    onTimeUpdate={(e) => setTime(e.currentTarget.currentTime)}
                    onLoadedMetadata={(e) => {
                      setDuration(e.currentTarget.duration);
                      const pending = seekAfterLoad.current;
                      if (pending) {
                        e.currentTarget.currentTime = Math.min(
                          pending.time,
                          e.currentTarget.duration || pending.time,
                        );
                        if (pending.play)
                          void e.currentTarget.play().catch(() => {});
                        seekAfterLoad.current = null;
                      }
                    }}
                    onError={() => {
                      /* The server supports formats that some browsers cannot preview. */
                    }}
                  />
                </div>
              </div>
            )}
            <div className="composer-toolbar">
              <span className="tool-pill">
                <AudioLines size={14} /> Audio & video
              </span>
              <a className="tool-pill" href="#cleanup-settings">
                <SlidersHorizontal size={13} /> Adjust your clean
              </a>
              <span className="toolbar-end">
                <Mic size={15} />
                <span className="mini-wave">▂▅▃▇▅▂</span>
              </span>
            </div>
            <div id="cleanup-settings" className="cleanup-settings">
              <div className="settings-title">
                <div>
                  <span className="section-kicker">YOUR SOUND. YOUR CALL.</span>
                  <h2>Find your level of clean.</h2>
                </div>
                <span className="strength-tag">
                  {String(settings.level).padStart(2, "0")}
                  <span> / 05</span>
                </span>
              </div>
              <div className="level-buttons" aria-label="Cleanup presets">
                {LEVELS.map((level, i) => (
                  <button
                    key={level.name}
                    aria-label={level.name}
                    aria-pressed={settings.level === i + 1}
                    disabled={!!busy}
                    onClick={() => setSettings((s) => ({ ...s, level: i + 1 }))}
                  >
                    <span>0{i + 1}</span>
                    <strong>{level.name}</strong>
                  </button>
                ))}
              </div>
              <div className="strength-row">
                <label htmlFor="strength">Noise reduction</label>
                <input
                  id="strength"
                  type="range"
                  min="1"
                  max="5"
                  step="1"
                  disabled={!!busy}
                  value={settings.level}
                  style={
                    {
                      "--fill": `${(settings.level - 1) * 25}%`,
                    } as React.CSSProperties
                  }
                  onChange={(e) =>
                    setSettings((s) => ({
                      ...s,
                      level: Number(e.target.value),
                    }))
                  }
                />
                <span>{selected.name}</span>
              </div>
              <p className="preset-description" aria-live="polite">
                {selected.description}
              </p>
              <div className="toggles">
                <label className="toggle-row">
                  <span>
                    <strong>Remove rumble</strong>
                    <small>Low-end wind & vibration</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.rumble}
                    disabled={!!busy}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, rumble: e.target.checked }))
                    }
                  />
                  <span className="toggle" aria-hidden="true" />
                </label>
                <label className="toggle-row">
                  <span>
                    <strong>Quieter pauses</strong>
                    <small>Less noise between words</small>
                  </span>
                  <input
                    type="checkbox"
                    checked={settings.gate}
                    disabled={!!busy}
                    onChange={(e) =>
                      setSettings((s) => ({ ...s, gate: e.target.checked }))
                    }
                  />
                  <span className="toggle" aria-hidden="true" />
                </label>
              </div>
            </div>
            {file && (
              <div className="preview-panel">
                <div className="preview-heading">
                  <span className="section-kicker">HEAR THE DIFFERENCE</span>
                  <div className="compare" aria-label="Compare recording">
                    <button
                      aria-pressed={mode === "original"}
                      onClick={() => switchMode("original")}
                    >
                      Original
                    </button>
                    <button
                      aria-pressed={mode === "clean"}
                      disabled={!done}
                      onClick={() => switchMode("clean")}
                    >
                      Cleaned <Sparkles size={11} />
                    </button>
                  </div>
                </div>
                <div className="player">
                  <div className="wave-top">
                    <span>
                      <span
                        className={`tiny-dot ${mode === "clean" ? "violet" : ""}`}
                      />
                      {mode === "clean"
                        ? `CLEANED · ${LEVELS[(job?.settings.level || 2) - 1].name.toUpperCase()}`
                        : "ORIGINAL RECORDING"}
                    </span>
                    <span>{clock(duration)}</span>
                  </div>
                  <Waveform
                    samples={waves[mode]}
                    progress={duration ? time / duration : 0}
                    clean={mode === "clean"}
                  />
                  <input
                    className="seek"
                    aria-label="Playback position"
                    type="range"
                    min="0"
                    max={Number.isFinite(duration) ? duration || 1 : 1}
                    step="0.1"
                    value={Math.min(
                      time,
                      Number.isFinite(duration) ? duration || 1 : 1,
                    )}
                    disabled={!duration}
                    onChange={(e) => {
                      if (player.current) {
                        player.current.currentTime = Number(e.target.value);
                        setTime(Number(e.target.value));
                      }
                    }}
                  />
                  <div className="transport">
                    <button
                      className="play-button"
                      aria-label={playing ? "Pause" : "Play recording"}
                      onClick={play}
                    >
                      {playing ? (
                        <Pause size={15} fill="currentColor" />
                      ) : (
                        <Play size={15} fill="currentColor" />
                      )}
                    </button>
                    <span className="time">
                      {clock(time)} <span>/ {clock(duration)}</span>
                    </span>
                    <span className="preview-note">
                      {waves[mode].length
                        ? "Recording waveform"
                        : "Playback preview"}
                    </span>
                    <Volume2 size={16} />
                  </div>
                </div>
              </div>
            )}
            <div className="action-area">
              {ready === false && (
                <p className="server-warning">
                  FFmpeg isn’t ready on this server. See the setup guide in the
                  repository.
                </p>
              )}
              {error && (
                <div className="error" role="alert">
                  {error}
                </div>
              )}
              {busy && (
                <div className="processing" role="status">
                  <div>
                    <span>
                      {uploading
                        ? "Uploading your recording…"
                        : "Cleaning your recording…"}
                    </span>
                    <span>{uploading ? "" : `${job?.progress || 0}%`}</span>
                  </div>
                  <progress
                    max="100"
                    value={uploading ? undefined : job?.progress || 0}
                  />
                </div>
              )}
              <div className="action-row">
                <span className="action-caption">
                  <ShieldCheck size={14} />
                  {done
                    ? stale
                      ? "New settings. Ready for another take?"
                      : "Your clean take is ready."
                    : "No signup. No credits. Just clarity."}
                </span>
                <button
                  className="clean-button"
                  onClick={file ? clean : () => input.current?.click()}
                  disabled={!!busy || ready === false}
                >
                  {busy ? (
                    <LoaderCircle className="spin" size={16} />
                  ) : (
                    <Sparkles size={16} />
                  )}
                  <span>
                    {busy
                      ? "Cleaning your recording"
                      : !file
                        ? "Choose a recording"
                        : done
                          ? stale
                            ? "Clean with new settings"
                            : "Run cleanup again"
                          : "Clean my recording"}
                  </span>
                  <ArrowRight size={16} />
                </button>
              </div>
              {done && (
                <a className="download-button" href={`${output}?download=1`}>
                  <ArrowDownToLine size={17} /> Download{" "}
                  {job.mime?.startsWith("video") ? "MP4" : "WAV"}
                  <Check size={15} />
                </a>
              )}
              {busy && (
                <button className="cancel-button" onClick={reset}>
                  Cancel and remove file
                </button>
              )}
            </div>
          </section>
          <div className="hero-note">
            <LockKeyhole size={12} />
            <span>
              No third-party processing. Files auto-delete within about an hour.
            </span>
          </div>
          <div className="formats">
            <span>ONE STUDIO. ALL YOUR TAKES.</span>
            <div>
              <span>
                <FileVideo size={20} /> MP4
              </span>
              <span>
                <Waves size={21} /> WAV
              </span>
              <span>
                <Headphones size={20} /> MP3
              </span>
              <span>
                <Play size={19} /> MOV
              </span>
              <span>
                <AudioLines size={20} /> FLAC
              </span>
            </div>
          </div>
        </section>
        <section className="features" id="features">
          <div className="section-heading">
            <span className="eyebrow">SOUND LIKE YOURSELF. ONLY CLEARER.</span>
            <h2>
              A little less background.
              <br />
              <span>A lot more you.</span>
            </h2>
            <p>
              Everything you need to turn a noisy recording
              <br />
              into a take worth sharing.
            </p>
          </div>
          <div className="feature-grid">
            <article>
              <span className="feature-icon">
                <AudioLines size={26} />
              </span>
              <h3>Keep the conversation.</h3>
              <p>
                Reduce steady hiss, fans, and room noise so your voice has space
                to be heard.
              </p>
              <span className="card-detail">
                Audio noise reduction <ArrowRight size={14} />
              </span>
            </article>
            <article>
              <span className="feature-icon">
                <SlidersHorizontal size={25} />
              </span>
              <h3>Dial in the difference.</h3>
              <p>
                Five degrees of clean, from a gentle touch to a deeper pass. You
                choose the balance.
              </p>
              <span className="card-detail">
                Five cleanup levels <ArrowRight size={14} />
              </span>
            </article>
            <article>
              <span className="feature-icon">
                <FileVideo size={25} />
              </span>
              <h3>Clean sound. Same story.</h3>
              <p>
                Bring your audio or video. Compare the result, then export a WAV
                or cleaned MP4.
              </p>
              <span className="card-detail">
                Audio & video export <ArrowRight size={14} />
              </span>
            </article>
            <article>
              <span className="feature-icon">
                <ShieldCheck size={26} />
              </span>
              <h3>Yours from the start.</h3>
              <p>
                Run it on your own server. No paid processing API. Open source,
                all the way down.
              </p>
              <a
                className="card-detail"
                href={REPO}
                target="_blank"
                rel="noreferrer"
              >
                Free & open source <ArrowRight size={14} />
              </a>
            </article>
          </div>
        </section>
        <section id="how-it-works" className="how">
          <div className="sound-art" aria-hidden="true">
            <div className="sound-rings" />
            <div className="sound-bars">
              {Array.from({ length: 31 }, (_, i) => (
                <i
                  key={i}
                  style={{ height: `${18 + Math.sin(i * 1.8) ** 2 * 65}%` }}
                />
              ))}
            </div>
            <span>
              <span className="live-dot" /> CLARITY, IN THREE STEPS
            </span>
          </div>
          <div className="how-content">
            <span className="eyebrow">FROM RAW TO READY.</span>
            <h2>
              Less work.
              <br />
              <span>Better sound.</span>
            </h2>
            <div className="how-steps">
              <p>
                <span>01</span>
                <strong>Bring your recording</strong>
                <small>
                  Drop in an audio or video file. We’ll find the audio track.
                </small>
              </p>
              <p>
                <span>02</span>
                <strong>Make it your kind of clean</strong>
                <small>
                  Choose a level and compare the original with your cleaned
                  take.
                </small>
              </p>
              <p>
                <span>03</span>
                <strong>Keep the good part</strong>
                <small>Download your recording and get back to creating.</small>
              </p>
            </div>
          </div>
        </section>
        <section id="faq" className="faq">
          <div>
            <span className="eyebrow">A LITTLE MORE CLARITY.</span>
            <h2>
              Good questions.
              <br />
              <span>Clear answers.</span>
            </h2>
            <p>
              A few things to know before
              <br />
              your next clean take.
            </p>
            <a href={REPO} target="_blank" rel="noreferrer">
              Explore the project <ArrowRight size={16} />
            </a>
          </div>
          <div className="faq-list">
            <details>
              <summary>
                What kind of noise can I remove?
                <ChevronDown size={17} />
              </summary>
              <p>
                Cleanup works best on steady hiss, fans, hum, and room noise.
                Music, competing voices, and heavy wind can remain. This is
                spectral noise reduction, rather than voice isolation.
              </p>
            </details>
            <details>
              <summary>
                Will it change the sound of my voice?
                <ChevronDown size={17} />
              </summary>
              <p>
                Higher levels can soften or distort speech. Start with Balanced,
                compare both versions, and increase the level only as much as
                your recording needs.
              </p>
            </details>
            <details>
              <summary>
                Where does my recording go?
                <ChevronDown size={17} />
              </summary>
              <p>
                Your file is processed on the server running iloveclean, with no
                third-party audio processing service. Run the app locally to
                keep media on your computer. Files expire after one hour and are
                deleted by a sweep that runs each minute.
              </p>
            </details>
            <details>
              <summary>
                Which files can I use?
                <ChevronDown size={17} />
              </summary>
              <p>
                Common audio and video formats including MP3, WAV, FLAC, M4A,
                MP4, MOV, and WebM are supported, up to 100 MB and 15 minutes.
                Browser preview support can vary. Audio exports as WAV and video
                as MP4.
              </p>
            </details>
            <details>
              <summary>
                Is it really free and open source?
                <ChevronDown size={17} />
              </summary>
              <p>
                Yes. iloveclean is MIT licensed with no subscription or credits.
                You need a server or computer with Node.js and FFmpeg, or
                Docker, to run it.
              </p>
            </details>
          </div>
        </section>
        <section className="closing">
          <div className="closing-glow" aria-hidden="true" />
          <span className="eyebrow">YOUR NEXT TAKE, REIMAGINED.</span>
          <h2>
            Let your voice
            <br />
            <span>take the spotlight.</span>
          </h2>
          <a href="#studio">
            Find your clean <ArrowRight size={17} />
          </a>
          <p>Free to use. Open to everyone.</p>
        </section>
      </main>
      <footer>
        <a className="brand" href="/">
          <span className="brand-icon">
            <AudioLines size={22} />
          </span>
          ilove<span>clean</span>
        </a>
        <span>Less noise. More you.</span>
        <a href={REPO} target="_blank" rel="noreferrer">
          <Github size={16} /> Built in the open <ArrowRight size={14} />
        </a>
      </footer>
    </>
  );
}
