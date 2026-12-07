"use client";
import { useEffect, useState } from "react";
import BirdSlideshow from "@/conmponents/birdslideshow";
import Link from "next/link";

// The three cards that explain what AvianVision is and why it exists.
// color = the word's color (pink, blue, purple from the predict page palette)
const projectSections = [
  { title: "Why", description: "Make bird species identification more accessible through artificial intelligence.", color: "text-[#d6527a] dark:text-[#ef7fa0]" },
  { title: "How", description: "A trained AI model looks at a bird photo and names the species.", color: "text-[#1f8fb3] dark:text-[#4cbde0]" },
  { title: "What", description: "Explore bird identification, species information, and project data.", color: "text-[#7c5cc4] dark:text-[#a88be6]" },
];

// The four navigation cards that link to the main sections of the app.
// edge = the colored left edge, text = the title color (same colors as the predict page).
// The ! makes the edge color win over the dark mode border rule in globals.css.
const exploreLinks = [
  { href: "/predict", title: "Prediction", description: "Upload a bird photo and the AI names the species.", edge: "border-l-[#d9822b] dark:border-l-[#f0a35a]!", text: "text-[#d9822b] dark:text-[#f0a35a]" },
  { href: "/bird", title: "Bird", description: "Look up information about an individual bird species.", edge: "border-l-[#1f8fb3] dark:border-l-[#4cbde0]!", text: "text-[#1f8fb3] dark:text-[#4cbde0]" },
  { href: "/species", title: "Species", description: "Compare different bird species side by side.", edge: "border-l-[#7c5cc4] dark:border-l-[#a88be6]!", text: "text-[#7c5cc4] dark:text-[#a88be6]" },
  { href: "/stats", title: "Model Stats", description: "See how the AI was trained and how well it works.", edge: "border-l-[#22a06b] dark:border-l-[#3ccf8e]!", text: "text-[#22a06b] dark:text-[#3ccf8e]" },
];

export default function Home() {
  const [speciesCount, setSpeciesCount] = useState<number | null>(null);
  const [countryCount, setCountryCount] = useState<number | null>(null);
  const [yearRange, setYearRange] = useState<{ min: number | null; max: number | null } | null>(null);
  const [accuracy, setAccuracy] = useState<number | null>(null);
  const [f1Score, setF1Score] = useState<number | null>(null);
  const [loss, setLoss] = useState<number | null>(null);
  const [predictionCount, setPredictionCount] = useState<number | null>(null);

  // Fetch dashboard statistics from the API when the page first loads
  useEffect(() => {
    fetch("http://127.0.0.1:8000/home")
      .then((r) => r.json())
      .then((data) => {
        setSpeciesCount(data.dataset.species_count);
        setCountryCount(data.coverage.country_count);
        setYearRange(data.coverage.year_range);
        setAccuracy(data.model.accuracy);
        setF1Score(data.model.f1_score);
        setLoss(data.model.loss);
        setPredictionCount(data.predictions.total_predictions);
      })
      .catch((err) => console.error("Error fetching home statistics:", err));
  }, []);

  return (
    <main className="flex-1 min-w-0 bg-[#f8f9f9]">

      {/* Featured bird slideshow — full-width banner at the top of the content area */}
      <div className="p-6 pb-0"><BirdSlideshow /></div>

      <div className="p-6 flex flex-col gap-5">


        {/* Stat cards — four live numbers from the API */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            // top = the card's colored top edge, text = the label color (same colors as the predict page).
            // The ! makes the edge color win over the dark mode border rule in globals.css.
            { label: "Dataset", value: speciesCount ?? "—", sub: "Bird species the AI knows", top: "border-t-[#22a06b] dark:border-t-[#3ccf8e]!", text: "text-[#22a06b] dark:text-[#3ccf8e]" },
            { label: "Coverage", value: countryCount ?? "—", sub: "Countries with sightings", top: "border-t-[#1f8fb3] dark:border-t-[#4cbde0]!", text: "text-[#1f8fb3] dark:text-[#4cbde0]" },
            { label: "Sightings", value: `${yearRange?.min ?? "—"} – ${yearRange?.max ?? "—"}`, sub: "Years of sightings data", top: "border-t-[#d9822b] dark:border-t-[#f0a35a]!", text: "text-[#d9822b] dark:text-[#f0a35a]" },
            { label: "Predictions", value: predictionCount ?? "—", sub: "Bird photos identified so far", top: "border-t-[#7c5cc4] dark:border-t-[#a88be6]!", text: "text-[#7c5cc4] dark:text-[#a88be6]" },
          ].map(({ label, value, sub, top, text }) => (
            <div key={label} className={`bg-white border border-[#e3e6e8] border-t-[3px] ${top} rounded-lg p-4`}>
              <div className={`text-xs uppercase tracking-widest font-semibold mb-1 ${text}`}>{label}</div>
              <div className="text-2xl font-bold text-[#232629] tabular-nums">{String(value)}</div>
              <div className="text-base text-[#6a737c] mt-0.5">{sub}</div>
            </div>
          ))}
        </div>

        {/* AI Model Performance + About the project — two cards side by side */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">

          {/* Model performance card — bar chart for accuracy, F1, and loss */}
          <div className="bg-white border border-[#e3e6e8] rounded-lg p-5">
            <div className="flex justify-between items-baseline mb-4">
              <span className="font-semibold text-base text-[#232629]">AI Model Performance</span>
              <Link href="/stats" className="text-sm font-semibold text-[#22a06b] dark:text-[#3ccf8e] hover:underline">Model stats →</Link>
            </div>
            {[
              // Bar colors match the predict page palette: Accuracy green, F1 purple, Loss orange (light and dark versions)
              { label: "Accuracy", value: accuracy !== null ? `${(accuracy * 100).toFixed(2)}%` : "—", pct: (accuracy ?? 0) * 100, color: "bg-[#22a06b] dark:bg-[#3ccf8e]" },
              { label: "F1 Score", value: f1Score !== null ? `${(f1Score * 100).toFixed(2)}%` : "—", pct: (f1Score ?? 0) * 100, color: "bg-[#7c5cc4] dark:bg-[#a88be6]" },
              { label: "Loss", value: loss !== null ? loss.toFixed(4) : "—", pct: (loss ?? 0) * 100, color: "bg-[#d9822b] dark:bg-[#f0a35a]" },
            ].map(({ label, value, pct, color }) => (
              <div key={label} className="flex items-center gap-4 mb-3">
                <span className="w-16 text-base text-[#6a737c]">{label}</span>
                {/* Bar width is capped at 100% to prevent overflow on the loss value */}
                <div className="flex-1 h-2.5 bg-[#e3e6e8] rounded-full overflow-hidden">
                  <div className={`h-full ${color} rounded-full`} style={{ width: `${Math.min(pct, 100)}%` }} />
                </div>
                <span className="w-16 text-right text-base font-semibold text-[#232629]">{value}</span>
              </div>
            ))}
            {/* Plain-English explanation of the three numbers above */}
            <p className="text-sm text-[#9199a1] leading-relaxed mt-1">Accuracy: how often it names the right species. F1: how evenly it does across all 525 species. Loss: how far off its guesses are (lower is better).</p>
          </div>

          {/* About the project card — Why / How / What */}
          <div className="bg-white border border-[#e3e6e8] rounded-lg p-5">
            <span className="font-semibold text-base text-[#232629] block mb-4">About the project</span>
            {projectSections.map(({ title, description, color }) => (
              <div key={title} className="flex gap-3 text-base leading-relaxed mb-3">
                <span className={`w-10 flex-none font-semibold ${color}`}>{title}</span>
                <span className="text-[#6a737c]">{description}</span>
              </div>
            ))}
          </div>
        </div>

        {/* Explore AvianVision — navigation cards linking to the four main pages */}
        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-4">
          {exploreLinks.map(({ href, title, description, edge, text }) => (
            <Link
              key={href}
              href={href}
              className="bg-white border border-[#e3e6e8] rounded-lg p-4 flex flex-col gap-1.5 shadow-sm hover:border-blue-300 hover:shadow-md transition-all"
            >
              <span className={`font-semibold text-base ${text}`}>{title} →</span>
              <span className="text-sm leading-relaxed text-[#6a737c]">{description}</span>
            </Link>
          ))}
        </div>

        {/* AI Prediction Disclaimer */}
        <div className="bg-[#fdf2d8] border border-[#e6d8a7] rounded-lg p-4 flex gap-3 items-start">
          <span className="text-lg flex-none">⚠️</span>
          <div>
            <div className="font-semibold text-base text-[#232629] mb-1">AI Prediction Disclaimer</div>
            <div className="text-base text-[#6a737c] leading-relaxed">
              AI predictions may not always be accurate. Please verify results using reliable sources before making decisions.
            </div>
          </div>
        </div>

      </div>
    </main>
  );
}
