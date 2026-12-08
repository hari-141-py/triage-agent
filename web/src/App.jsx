import { useEffect, useState } from "react";

const REFRESH_MS = 10000;

const STATUS_CLASS = {
  SUCCESS: "ok",
  FAILURE: "bad",
  ABORTED: "warn",
  UNSTABLE: "warn",
  RUNNING: "run",
};

function statusOf(build) {
  if (build.building) return "RUNNING";
  return build.result || "UNKNOWN";
}

function formatDuration(ms) {
  if (!ms) return "-";
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}m ${seconds}s` : `${seconds}s`;
}

function formatTime(timestamp) {
  return new Date(timestamp).toLocaleString();
}

export default function App() {
  const [job, setJob] = useState("");
  const [builds, setBuilds] = useState([]);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let cancelled = false;

    async function load() {
      try {
        const response = await fetch("/api/builds?limit=20");
        if (!response.ok) {
          throw new Error(`The API answered with HTTP ${response.status}`);
        }
        const data = await response.json();
        if (!cancelled) {
          setJob(data.job);
          setBuilds(data.builds);
          setError(null);
        }
      } catch (err) {
        if (!cancelled) setError(err.message);
      } finally {
        if (!cancelled) setLoading(false);
      }
    }

    load();
    const timer = setInterval(load, REFRESH_MS);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  return (
    <main className="page">
      <header className="header">
        <h1>Build Triage Dashboard</h1>
        <p className="subtitle">
          {job ? `Job: ${job}` : "Connecting to Jenkins..."} · refreshes every{" "}
          {REFRESH_MS / 1000}s
        </p>
      </header>

      {error && <div className="banner">Could not load builds: {error}</div>}

      {loading && !error && <p className="muted">Loading builds...</p>}

      {!loading && !error && builds.length === 0 && (
        <p className="muted">No builds found for this job yet.</p>
      )}

      {builds.length > 0 && (
        <table className="builds">
          <thead>
            <tr>
              <th>Build</th>
              <th>Status</th>
              <th>Started</th>
              <th>Duration</th>
            </tr>
          </thead>
          <tbody>
            {builds.map((build) => {
              const status = statusOf(build);
              return (
                <tr key={build.number}>
                  <td className="num">#{build.number}</td>
                  <td>
                    <span className={`pill ${STATUS_CLASS[status] || "warn"}`}>
                      {status}
                    </span>
                  </td>
                  <td>{formatTime(build.timestamp)}</td>
                  <td>{formatDuration(build.duration)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </main>
  );
}
