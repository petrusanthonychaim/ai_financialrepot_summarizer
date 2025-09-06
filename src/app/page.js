"use client";
import { useState } from "react";

export default function Home() {
  const focus = [
    "PBV (Price-to-Book Value)",
    "P/E TTM (Trailing 12M)",
    "P/E ANZ (Annualized)",
  ];

  const [file, setFile] = useState(null);
  const [price, setPrice] = useState("");
  const [loading, setLoading] = useState(false);
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  async function onSubmit(e) {
    e.preventDefault();
    setError(null);
    setData(null);
    setLoading(true);
    try {
      const fd = new FormData();
      fd.append("pdf", file);
      fd.append("price", price);
      fd.append("focus", JSON.stringify(focus));
      const res = await fetch("/api/process", { method: "POST", body: fd });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || "Failed to summarize");
      setData(json);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main>
      <div className="wrap">
        <header className="header">
          <div className="headerRow">
            <h1>Financial Statement PDF → AI Summary</h1>
            <img src="/logo.png" alt="Company logo" className="logo" />
          </div>
          <p>Local rough summary (Llama 3.1) → optional Granite polish</p>
          <p><b>Capstone Project Petrus Anthony Chaim</b></p>

        </header>

        <form className="card" onSubmit={onSubmit}>
          <label className="label">Upload PDF</label>
          <input
            type="file"
            accept="application/pdf"
            onChange={(e) => setFile(e.target.files?.[0] || null)}
            required
          />

          <label className="label">
            Price per share (IDR) — optional (for PBV & P/E)
          </label>
          <input
            type="number"
            inputMode="decimal"
            placeholder="e.g., 2500"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
          />

          <label className="label">Your focus points</label>
          <div className="pills">
            {focus.map((f, i) => (
              <span key={i} className="pill">
                {f}
              </span>
            ))}
          </div>
          <div className="helper">Defaults are PBV, P/E TTM, P/E ANZ.</div>

          <button disabled={!file || loading}>
            {loading ? "Summarizing…" : "Summarize"}
          </button>
          {error && <p className="error">⚠️ {String(error).slice(0, 600)}</p>}
        </form>

        {data && (
          <section className="grid">
            <div className="card">
              <h2>Rough (Local Llama)</h2>
              <pre>{JSON.stringify(data.rough, null, 2)}</pre>
            </div>
            <div className="card">
              <h2>Polished (IBM Granite)</h2>
              <pre>
                {typeof data.polished === "string"
                  ? data.polished
                  : data.polished_text ??
                    JSON.stringify(data.polished, null, 2)}
              </pre>
            </div>
            <div className="card">
              <h2>Computed Metrics</h2>
              <pre>{JSON.stringify(data.metrics, null, 2)}</pre>
            </div>
          </section>
        )}
      </div>
    </main>
  );
}
