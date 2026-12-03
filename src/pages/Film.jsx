import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import "./Film.css";

const WIDE = {
  src: "/film/corez-signature.mp4",
  poster: "/film/corez-signature-poster.png",
};
const VERTICAL = {
  src: "/film/corez-signature-vertical.mp4",
  poster: "/film/corez-signature-vertical-poster.png",
};

function formatTime(seconds) {
  if (!Number.isFinite(seconds)) return "0:00";
  const s = Math.max(0, Math.floor(seconds));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}

function FilmPlayer({ src, poster, portrait = false, label }) {
  const videoRef = useRef(null);
  const [reducedMotion] = useState(
    () =>
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );
  const [playing, setPlaying] = useState(!reducedMotion);
  const [muted, setMuted] = useState(true);
  const [progress, setProgress] = useState(0);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return undefined;
    video.muted = true;

    const sync = () => {
      setProgress(video.duration ? video.currentTime / video.duration : 0);
      setTime(video.currentTime || 0);
      setDuration(video.duration || 0);
    };
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);

    video.addEventListener("timeupdate", sync);
    video.addEventListener("loadedmetadata", sync);
    video.addEventListener("play", onPlay);
    video.addEventListener("pause", onPause);

    if (!reducedMotion) {
      const attempt = video.play();
      if (attempt && typeof attempt.catch === "function") {
        attempt.catch(() => setPlaying(false));
      }
    }
    return () => {
      video.removeEventListener("timeupdate", sync);
      video.removeEventListener("loadedmetadata", sync);
      video.removeEventListener("play", onPlay);
      video.removeEventListener("pause", onPause);
    };
  }, [reducedMotion]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      const attempt = video.play();
      if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
    } else {
      video.pause();
    }
  };

  const toggleSound = () => {
    const video = videoRef.current;
    if (!video) return;
    const nextMuted = !video.muted;
    video.muted = nextMuted;
    setMuted(nextMuted);
    if (!nextMuted) {
      video.volume = 0.85;
      if (video.paused) {
        const attempt = video.play();
        if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
      }
    }
  };

  const replay = () => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = 0;
    const attempt = video.play();
    if (attempt && typeof attempt.catch === "function") attempt.catch(() => {});
  };

  return (
    <div className={`film-player${portrait ? " film-player--portrait" : ""}`}>
      <video
        ref={videoRef}
        className="film-video"
        src={src}
        poster={poster}
        autoPlay={!reducedMotion}
        muted
        loop
        playsInline
        preload="metadata"
        aria-label={label}
      />
      <div className="film-controls">
        <button
          type="button"
          className="film-btn"
          onClick={togglePlay}
          aria-label={playing ? "Pause film" : "Play film"}
        >
          {playing ? "Pause" : "Play"}
        </button>
        <div
          className="film-progress"
          role="progressbar"
          aria-label="Film progress"
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={Math.round(progress * 100)}
        >
          <span style={{ transform: `scaleX(${progress})` }} />
        </div>
        <span className="film-time" aria-hidden="true">
          {formatTime(time)} / {formatTime(duration)}
        </span>
        <button
          type="button"
          className="film-btn"
          onClick={toggleSound}
          aria-label={muted ? "Turn sound on" : "Mute film"}
        >
          {muted ? "Sound on" : "Sound off"}
        </button>
        <button
          type="button"
          className="film-btn film-btn--ghost"
          onClick={replay}
          aria-label="Replay film"
        >
          Replay
        </button>
      </div>
    </div>
  );
}

export default function Film() {
  return (
    <div className="film-page">
      <nav className="film-nav" aria-label="Corez">
        <Link to="/" className="film-logo">
          COREZ
        </Link>
        <div className="film-nav-actions">
          <Link to="/pricing" className="film-nav-link">
            Pricing
          </Link>
          <Link to="/login" className="film-nav-cta">
            Sign in
          </Link>
        </div>
      </nav>

      <main className="film-main">
        <header className="film-header">
          <p className="film-kicker">Corez · Signature film · 2026</p>
          <h1 className="film-title">Type it.</h1>
          <p className="film-lede">
            One chat. Four commands. Every creation gets a link.
          </p>
        </header>

        <FilmPlayer
          src={WIDE.src}
          poster={WIDE.poster}
          label="Corez signature film, wide cut"
        />
        <div className="film-meta" aria-hidden="true">
          <span>23.26 s</span>
          <span>48 beats · 123.72 bpm</span>
          <span>1920 × 1080</span>
          <span>Sound designed</span>
        </div>

        <section className="film-section">
          <div className="film-section-copy">
            <p className="film-kicker">9:16 cut</p>
            <h2 className="film-heading">Made for the feed.</h2>
            <p className="film-body">
              The same film, re-composed for portrait. No crop, no squeeze — a
              1080 × 1920 cut with its own type scale, its own product frame,
              and the same 48-beat soundtrack.
            </p>
            <div className="film-actions">
              <Link to="/login" className="film-cta">
                Start creating
              </Link>
              <Link to="/pricing" className="film-link">
                See pricing
              </Link>
            </div>
          </div>
          <FilmPlayer
            src={VERTICAL.src}
            poster={VERTICAL.poster}
            portrait
            label="Corez signature film, portrait cut"
          />
        </section>

        <footer className="film-footer">
          <span>© 2026 Corez</span>
          <div className="film-footer-links">
            <Link to="/pricing">Pricing</Link>
            <Link to="/privacy">Privacy</Link>
            <Link to="/terms">Terms</Link>
          </div>
          <span>corez.pro</span>
        </footer>
      </main>
    </div>
  );
}
