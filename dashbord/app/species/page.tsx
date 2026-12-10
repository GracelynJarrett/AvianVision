"use client";
import { useEffect, useRef, useState } from "react";
import TableauEmbed from "@/conmponents/TableauEmbed";
import Link from "next/link";
import { authHeaders, useCurrentUser } from "@/lib/auth";
import RecordsPicker, { PredictionRecord } from "@/conmponents/recordspicker";

// Converts ALL-CAPS species labels to Title Case for display
function toTitleCase(str: string): string {
    return str.toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
}

// Returns a Tailwind class string for the IUCN conservation status badge color
function getStatusColor(status: string): string {
    switch (status?.toUpperCase()) {
        case "CRITICALLY ENDANGERED": return "bg-[#333333] text-white";
        case "ENDANGERED": return "bg-[#FF8A2A] text-white";
        case "VULNERABLE": return "bg-[#ffbc88] text-[#333333]";
        case "NEAR THREATENED": return "bg-[#fff99d] text-[#333333]";
        case "LEAST CONCERN": return "bg-[#fffdde] text-[#333333]";
        default: return "bg-[#C9C9C9] text-[#333333]";
    }
}

// Strips NaN, null, empty strings, and other junk values from a prey list
function cleanPreyList(list: any[]): string[] {
    return (list ?? [])
        .map((item: any) => String(item ?? "").trim())
        .filter(str => {
            if (str === "") return false;
            const lower = str.toLowerCase();
            return lower !== "nan" && lower !== "null" && lower !== "undefined";
        });
}

// Each of the 6 bird slots on the right has its own color.
// edge = the colored left edge (the ! makes it win over the dark mode border rule in globals.css), text = the "BIRD n" label color.
const SLOT_COLORS = [
    { edge: "border-l-[#7c5cc4] dark:border-l-[#a88be6]!", text: "text-[#7c5cc4] dark:text-[#a88be6]" }, // purple
    { edge: "border-l-[#22a06b] dark:border-l-[#3ccf8e]!", text: "text-[#22a06b] dark:text-[#3ccf8e]" }, // green
    { edge: "border-l-[#1f8fb3] dark:border-l-[#4cbde0]!", text: "text-[#1f8fb3] dark:text-[#4cbde0]" }, // blue
    { edge: "border-l-[#d9822b] dark:border-l-[#f0a35a]!", text: "text-[#d9822b] dark:text-[#f0a35a]" }, // orange
    { edge: "border-l-[#d6527a] dark:border-l-[#ef7fa0]!", text: "text-[#d6527a] dark:text-[#ef7fa0]" }, // pink
    { edge: "border-l-[#2a9d8f] dark:border-l-[#3cc1b0]!", text: "text-[#2a9d8f] dark:text-[#3cc1b0]" }, // teal
];


// Soft background colors for groups of birds that share the same Order, Family or Genus.
// The 1st shared group is purple, the 2nd green, the 3rd blue, then orange and pink (light and dark versions).
const SHARED_COLORS = [
    "bg-[#e4dbf6] dark:bg-[#352b52]", // purple
    "bg-[#d5efe2] dark:bg-[#1d3d2c]", // green
    "bg-[#d4ebf4] dark:bg-[#1d3d4a]", // blue
    "bg-[#fae3cc] dark:bg-[#4a3420]", // orange
    "bg-[#f8dbe4] dark:bg-[#4a2433]", // pink
];

// Looks at one row's values (for example every bird's Family) and gives each value
// that 2 or more birds share its own color. A value only one bird has gets no color.
function getSharedColors(values: (string | undefined)[]): Map<string, string> {
    // Count how many birds have each value
    const counts = new Map<string, number>();
    values.forEach(v => { if (v) counts.set(v, (counts.get(v) ?? 0) + 1); });
    // Give each shared value the next color, in the order the birds appear
    const colors = new Map<string, string>();
    values.forEach(v => {
        if (v && (counts.get(v) ?? 0) > 1 && !colors.has(v)) {
            colors.set(v, SHARED_COLORS[colors.size % SHARED_COLORS.length]);
        }
    });
    return colors;
}

// Not used right now. Kept so it is easy to bring back later for guest mode.
const DEFAULT_SLOTS: (string | null)[] = [
    "EUROPEAN TURTLE DOVE", "ABBOTTS BOOBY", null, null, null, null,
];
const DEFAULT_INPUTS: string[] = [
    "EUROPEAN TURTLE DOVE", "ABBOTTS BOOBY", "", "", "", "",
];

// Tab names shown in the main navigation bar
const TABS = ["Compare", "All Bird Sightings", "Maps", "Trends & Status", "About"] as const;
type TabName = typeof TABS[number];

// Each tab has its own color (same palette as the predict page).
// dot = the small circle on the tab, line = the underline when the tab is open.
const TAB_COLORS: Record<TabName, { dot: string; line: string }> = {
    "Compare": { dot: "bg-[#7c5cc4] dark:bg-[#a88be6]", line: "border-[#7c5cc4] dark:border-[#a88be6]" },
    "All Bird Sightings": { dot: "bg-[#1f8fb3] dark:bg-[#4cbde0]", line: "border-[#1f8fb3] dark:border-[#4cbde0]" },
    "Maps": { dot: "bg-[#22a06b] dark:bg-[#3ccf8e]", line: "border-[#22a06b] dark:border-[#3ccf8e]" },
    "Trends & Status": { dot: "bg-[#d9822b] dark:bg-[#f0a35a]", line: "border-[#d9822b] dark:border-[#f0a35a]" },
    "About": { dot: "bg-[#d6527a] dark:bg-[#ef7fa0]", line: "border-[#d6527a] dark:border-[#ef7fa0]" },
};

// The species comparison page — lets users compare up to 6 bird species side by side
export default function SpeciesPage() {

    // Full list of 525 bird names loaded from the CSV, used to populate the datalists
    const [birdNames, setBirdNames] = useState<string[]>([]);

    // Six comparison slots — each is either a confirmed species label or null (empty); all start empty until Bird 1 is decided
    const [slots, setSlots] = useState<(string | null)[]>([null, null, null, null, null, null]);

    // Per-slot typed text — decoupled from slots so half-typed strings don't trigger fetches
    const [slotInputs, setSlotInputs] = useState<string[]>(["", "", "", "", "", ""]);

    // Fetched bird data, keyed by species label
    const [birdDataMap, setBirdDataMap] = useState<Record<string, any>>({});

    // Which slot indices are currently waiting for their API fetch to complete
    const [loadingSlots, setLoadingSlots] = useState<Set<number>>(new Set());

    // Which main content tab is currently shown
    const [tab, setTab] = useState<TabName>("Compare");

    // Diet pagination — tracks the current prey page (10 items) per bird slot index
    const [dietPages, setDietPages] = useState<Record<number, number>>({});

    // Up to 6 different birds the user predicted most recently, newest first
    const [recentBirds, setRecentBirds] = useState<string[]>([]);

    // True once we know which bird goes in Bird 1, so the page can say "Loading" instead of "Select a species"
    const [slotsReady, setSlotsReady] = useState(false);

    // Who is signed in (null = guest). Only signed-in users can use their past predictions.
    const { user } = useCurrentUser();

    // True after a guest clicks "Use recent predictions", to show the "please sign in first" message
    const [showSignInMessage, setShowSignInMessage] = useState(false);

    // True while the "My Records" popup is open
    const [showRecords, setShowRecords] = useState(false);

    // Message shown when a picked record can't be added (all 6 slots full)
    const [recordsMessage, setRecordsMessage] = useState<string | null>(null);

    // In-memory cache so switching back to a previously viewed bird is instant
    const birdDataCache = useRef<Map<string, any>>(new Map());

    // Derived list of only the filled slots, used throughout rendering
    const activeSlots = slots
        .map((label, index) => ({ label, index }))
        .filter((s): s is { label: string; index: number } => s.label !== null);

    // Load the full 525-species name list from the CSV on page mount
    useEffect(() => {
        fetch("/bird_name_mapping.csv")
            .then(r => r.text())
            .then(data => {
                const names = data
                    .split("\n").slice(1)
                    .map(row => row.split(",")[0].trim())
                    .filter(n => n.length > 0);
                setBirdNames(names);
            })
            .catch(err => console.error("Error loading bird names:", err));
    }, []);


    // Put the user's most recent prediction in slot 1 (Bird 1); if there are none, a random bird is picked below
    useEffect(() => {
        // authHeaders() sends the login token, so the API returns only this user's predictions
        // (guests get an empty list, so Bird 1 gets a random bird)
        fetch("http://127.0.0.1:8000/predictions/recent?count=6", { headers: authHeaders() })
            .then(r => r.json())
            .then(data => {
                // Save all recent birds for the button, then use the newest one for slot 1
                const labels: string[] = (data.predictions ?? []).map((p: any) => p.species_label);
                setRecentBirds(labels);
                const latest = labels[0];
                if (!latest) return;

                // Slot 1 becomes the predicted bird and the other five slots start empty
                setSlots([latest, null, null, null, null, null]);
                setSlotInputs([latest, "", "", "", "", ""]);
            })
            .catch(err => console.error("Error loading latest prediction:", err))
            // Whether or not a prediction was found, Bird 1 is now decided
            .finally(() => setSlotsReady(true));
    }, []);

    // If there were no predictions (or the API failed), put a random bird in Bird 1 once the name list has loaded.
    // Only runs when the page first gets ready, so clearing all slots later does not bring a random bird back.
    useEffect(() => {
        if (slotsReady && slots.every(s => s === null) && birdNames.length > 0) {
            const randomName = birdNames[Math.floor(Math.random() * birdNames.length)];
            setSlots([randomName, null, null, null, null, null]);
            setSlotInputs([randomName, "", "", "", "", ""]);
        }
    }, [slotsReady, birdNames]);





    // Whenever a slot changes to a new label, fetch that bird's data (or pull from cache)
    useEffect(() => {
        slots.forEach((label, index) => {
            if (!label) return;

            // Cache hit — merge directly into the data map with no network call
            if (birdDataCache.current.has(label)) {
                setBirdDataMap(prev => ({ ...prev, [label]: birdDataCache.current.get(label) }));
                setLoadingSlots(prev => { const next = new Set(prev); next.delete(index); return next; });
                return;
            }

            // Cache miss — fetch from API
            setLoadingSlots(prev => new Set(prev).add(index));
            const capturedLabel = label; // capture in closure to avoid stale reference
            fetch(`http://127.0.0.1:8000/bird/${encodeURIComponent(capturedLabel)}`)
                .then(r => r.json())
                .then(data => {
                    birdDataCache.current.set(capturedLabel, data.bird);
                    setBirdDataMap(prev => ({ ...prev, [capturedLabel]: data.bird }));
                    setLoadingSlots(prev => { const next = new Set(prev); next.delete(index); return next; });
                })
                .catch(() => {
                    setLoadingSlots(prev => { const next = new Set(prev); next.delete(index); return next; });
                });
        });
    }, [slots]);

    // Called when the user types in a slot's search input
    function handleSlotInputChange(i: number, value: string) {
        const upper = value.toUpperCase();
        const next = [...slotInputs];
        next[i] = upper;
        setSlotInputs(next);
        // Confirm only if the name is valid AND not already selected in another slot
        const takenByOther = slots.some((s, j) => j !== i && s === upper);
        if (birdNames.includes(upper) && !takenByOther) {
            const nextSlots = [...slots];
            nextSlots[i] = upper;
            setSlots(nextSlots);
        }
    }

    // If the user clicks away and the text doesn't match any species, reset to last confirmed value
    function handleSlotBlur(i: number) {
        const confirmed = slots[i] ?? "";
        if (slotInputs[i] !== confirmed) {
            const next = [...slotInputs];
            next[i] = confirmed;
            setSlotInputs(next);
        }
    }

    // Clears a slot entirely — removes from the selector and the comparison view
    function handleClearSlot(i: number) {
        const nextSlots = [...slots];
        const nextInputs = [...slotInputs];
        nextSlots[i] = null;
        nextInputs[i] = "";
        setSlots(nextSlots);
        setSlotInputs(nextInputs);
    }

    // Fills the slots with up to 6 recent predictions, newest in Bird 1; leftover slots are emptied
    function handleUseRecent() {
        // Guests get the "please sign in first" message instead
        if (!user) {
            setShowSignInMessage(true);
            return;
        }
        const nextSlots: (string | null)[] = [null, null, null, null, null, null];
        const nextInputs: string[] = ["", "", "", "", "", ""];
        recentBirds.slice(0, 6).forEach((label, i) => {
            nextSlots[i] = label;
            nextInputs[i] = label;
        });
        setSlots(nextSlots);
        setSlotInputs(nextInputs);
    }

    // Opens the "My Records" popup. Guests get the "please sign in first" message instead.
    function handleOpenRecords() {
        if (!user) {
            setShowSignInMessage(true);
            return;
        }
        setRecordsMessage(null);
        setShowRecords(true);
    }

    // Puts the picked record's bird in the first empty slot, then closes the popup
    function handlePickRecord(record: PredictionRecord) {
        const label = record.species_label;
        setShowRecords(false);

        // Already being compared: nothing to add
        if (slots.includes(label)) {
            setRecordsMessage(`${toTitleCase(label)} is already in the comparison.`);
            return;
        }

        // Find the first empty slot; if all 6 are full, ask the user to clear one
        const emptyIndex = slots.findIndex(s => s === null);
        if (emptyIndex === -1) {
            setRecordsMessage("All 6 slots are full. Clear one first, then pick again.");
            return;
        }

        const nextSlots = [...slots];
        const nextInputs = [...slotInputs];
        nextSlots[emptyIndex] = label;
        nextInputs[emptyIndex] = label;
        setSlots(nextSlots);
        setSlotInputs(nextInputs);
        setRecordsMessage(null);
    }

    return (
        // Two-panel layout: flex-1 main content + fixed 300px right aside for slot selectors
        <main className="flex-1 min-w-0 flex items-stretch bg-[#f8f9f9]">

            {/* "My Records" popup (only shows while showRecords is true) */}
            <RecordsPicker
                open={showRecords}
                onClose={() => setShowRecords(false)}
                onPick={handlePickRecord}
                // Birds already in a slot can't be picked again (empty slots are skipped)
                pickedLabels={slots.filter((s): s is string => s !== null)}
            />

            {/* ── Left main: tab bar + content ─────────────────────────────────── */}
            <div className="flex-1 min-w-0 flex flex-col">

                {/* Page header card */}
                <div className="bg-white border-b border-[#e3e6e8] px-6 pt-5 pb-0" style={{ borderTop: "3px solid #ffbc88" }}>
                    <h1 className="text-xl font-bold text-[#232629] mb-1">Species Comparison</h1>
                    <p className="text-base text-[#6a737c] mb-4">Compare up to 6 bird species side by side across taxonomy, diet, and migration.</p>

                    {/* Tab navigation */}
                    <div className="flex flex-wrap border-b border-[#e3e6e8] -mb-px">
                        {TABS.map(t => (
                            <button
                                key={t}
                                onClick={() => setTab(t)}
                                className={`px-3.5 py-3 text-base border-b-[3px] -mb-px transition-colors font-medium whitespace-nowrap flex items-center gap-2 ${tab === t
                                    ? `${TAB_COLORS[t].line} text-[#232629] font-semibold`
                                    : "border-transparent text-[#6a737c] hover:text-[#232629]"
                                    }`}
                            >
                                {/* Small colored dot so each tab has its own color */}
                                <span className={`w-2 h-2 rounded-full ${TAB_COLORS[t].dot}`} />
                                {t}
                            </button>
                        ))}
                    </div>
                </div>

                {/* Tab content area */}
                <div className="flex-1 p-6 flex flex-col gap-5 overflow-y-auto">

                    {/* ── Compare tab ───────────────────────────────────────────── */}
                    {tab === "Compare" && (
                        <>
                            {/* Side-by-side comparison table */}
                            {activeSlots.length === 0 ? (
                                <div className="bg-white border-2 border-dashed border-[#d6d9dc] rounded-lg p-16 text-center text-base text-[#6a737c]">
                                    {slotsReady ? "Select at least one species in the right panel to see the comparison." : "Loading your latest prediction…"}
                                </div>
                            ) : (
                                <div className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">
                                    <div className="px-5 py-3.5 border-b border-[#e3e6e8]">
                                        <span className="font-semibold text-lg text-[#7c5cc4] dark:text-[#a88be6]">Side-by-Side Comparison</span>
                                        <p className="text-xs text-[#9199a1] mt-0.5">Matching colors mean those birds are related (same order, family, or genus).</p>
                                    </div>
                                    {/* Horizontal scroll wrapper so narrow screens don't clip the table */}
                                    <div className="overflow-x-auto">
                                        <table className="w-full border-collapse text-base">
                                            <thead>
                                                <tr className="bg-[#f8f9f9]">
                                                    {/* Sticky label column */}
                                                    <th className="sticky left-0 z-10 bg-[#f8f9f9] px-4 py-3 text-left font-semibold text-[#232629] border-b border-[#e3e6e8] min-w-[130px]">
                                                        Compare
                                                    </th>
                                                    {/* One column per active bird */}
                                                    {activeSlots.map(({ label, index }) => {
                                                        const bird = birdDataMap[label];
                                                        return (
                                                            <th key={index} className="px-4 py-3 text-left border-b border-[#e3e6e8] min-w-[170px] align-top">
                                                                <p className="font-bold text-[#232629] text-base">{toTitleCase(label)}</p>
                                                                {bird?.taxonomy?.genus && (
                                                                    <p className="italic text-sm text-[#9199a1] mt-0.5">{bird.taxonomy.genus}</p>
                                                                )}
                                                                {loadingSlots.has(index) && (
                                                                    <div className="mt-1 h-3 w-20 bg-[#e3e6e8] animate-pulse rounded" />
                                                                )}
                                                            </th>
                                                        );
                                                    })}
                                                </tr>
                                            </thead>
                                            <tbody>

                                                {/* Conservation Status row */}
                                                <tr className="border-b border-[#e3e6e8]">
                                                    <td className="sticky left-0 z-10 bg-white px-4 py-3 font-semibold text-sm text-[#232629]">Conservation Status</td>
                                                    {activeSlots.map(({ label, index }) => {
                                                        const bird = birdDataMap[label];
                                                        const status = bird?.conservation?.status_label;
                                                        return (
                                                            <td key={index} className="px-4 py-3 bg-white">
                                                                {loadingSlots.has(index) ? (
                                                                    <div className="h-4 w-20 bg-[#e3e6e8] animate-pulse rounded" />
                                                                ) : status ? (
                                                                    <span className={`inline-block px-2 py-0.5 rounded-full text-sm font-medium ${getStatusColor(status)}`}>{status}</span>
                                                                ) : "—"}
                                                            </td>
                                                        );
                                                    })}
                                                </tr>

                                                {/* Population Trend row */}
                                                <tr className="border-b border-[#e3e6e8] bg-[#f8f9f9]">
                                                    <td className="sticky left-0 z-10 bg-[#f8f9f9] px-4 py-3 font-semibold text-base text-[#232629]">Population Trend</td>
                                                    {activeSlots.map(({ label, index }) => {
                                                        const bird = birdDataMap[label];
                                                        const trend = bird?.conservation?.population_trend;
                                                        return (
                                                            <td key={index} className="px-4 py-3 text-base bg-[#f8f9f9] text-[#6a737c]">
                                                                {loadingSlots.has(index) ? <div className="h-4 w-20 bg-[#e3e6e8] animate-pulse rounded" /> : (trend ?? "—")}
                                                            </td>
                                                        );
                                                    })}
                                                </tr>

                                                {/* Movement row */}
                                                <tr className="border-b border-[#e3e6e8]">
                                                    <td className="sticky left-0 z-10 bg-white px-4 py-3 font-semibold text-base text-[#232629]">Movement</td>
                                                    {activeSlots.map(({ label, index }) => {
                                                        const bird = birdDataMap[label];
                                                        const movement = bird?.conservation?.movement_patterns;
                                                        return (
                                                            <td key={index} className="px-4 py-3 bg-white text-base text-[#6a737c]">
                                                                {loadingSlots.has(index) ? <div className="h-4 w-20 bg-[#e3e6e8] animate-pulse rounded" /> : (movement ?? "—")}
                                                            </td>
                                                        );
                                                    })}
                                                </tr>

                                                {/* Order row — highlight only columns that share their order value with at least one other column */}
                                                {(() => {
                                                    // Each Order shared by 2 or more birds gets its own color
                                                    const orderColors = getSharedColors(activeSlots.map(({ label }) => birdDataMap[label]?.taxonomy?.order));
                                                    return (
                                                        <tr className="border-t-2 border-t-[#babfc4] border-b border-[#e3e6e8]">
                                                            <td className="sticky left-0 z-10 bg-white px-4 py-3 font-semibold text-sm text-[#232629]">Order</td>
                                                            {activeSlots.map(({ label, index }) => {
                                                                const order = birdDataMap[label]?.taxonomy?.order;
                                                                const sharedColor = order ? orderColors.get(order) : undefined;
                                                                return (
                                                                    <td key={index} className={`px-4 py-3 text-sm text-[#232629] ${sharedColor ?? "bg-white"}`}>
                                                                        {loadingSlots.has(index) ? <div className="h-4 w-20 bg-[#e3e6e8] animate-pulse rounded" /> : (order ?? "—")}
                                                                    </td>
                                                                );
                                                            })}
                                                        </tr>
                                                    );
                                                })()}

                                                {/* Family row — highlight only columns that share their family value with at least one other column */}
                                                {(() => {
                                                    // Each Family shared by 2 or more birds gets its own color
                                                    const familyColors = getSharedColors(activeSlots.map(({ label }) => birdDataMap[label]?.taxonomy?.family));
                                                    return (
                                                        <tr className="border-b border-[#e3e6e8]">
                                                            <td className="sticky left-0 z-10 bg-white px-4 py-3 font-semibold text-sm text-[#232629]">Family</td>
                                                            {activeSlots.map(({ label, index }) => {
                                                                const family = birdDataMap[label]?.taxonomy?.family;
                                                                const sharedColor = family ? familyColors.get(family) : undefined;
                                                                return (
                                                                    <td key={index} className={`px-4 py-3 text-sm text-[#232629] ${sharedColor ?? "bg-white"}`}>
                                                                        {loadingSlots.has(index) ? <div className="h-4 w-20 bg-[#e3e6e8] animate-pulse rounded" /> : (family ?? "—")}
                                                                    </td>
                                                                );
                                                            })}
                                                        </tr>
                                                    );
                                                })()}

                                                {/* Genus row */}
                                                <tr>
                                                    <td className="sticky left-0 z-10 bg-[#f8f9f9] px-4 py-3 font-semibold text-sm text-[#232629]">Genus</td>
                                                    {(() => {
                                                        // Each Genus shared by 2 or more birds gets its own color
                                                        const genusColors = getSharedColors(activeSlots.map(({ label }) => birdDataMap[label]?.taxonomy?.genus));
                                                        return activeSlots.map(({ label, index }) => {
                                                            const bird = birdDataMap[label];
                                                            const genus = bird?.taxonomy?.genus;
                                                            const sharedColor = genus ? genusColors.get(genus) : undefined;
                                                            return (
                                                                <td key={index} className={`px-4 py-3 text-base text-[#6a737c] ${sharedColor ?? "bg-[#f8f9f9]"}`}>
                                                                    {loadingSlots.has(index) ? <div className="h-4 w-20 bg-[#e3e6e8] animate-pulse rounded" /> : (genus ?? "—")}
                                                                </td>
                                                            );
                                                        });
                                                    })()}
                                                </tr>

                                            </tbody>
                                        </table>
                                    </div>
                                </div>
                            )}

                            {/* Diet cards — one card per active bird */}
                            {activeSlots.length > 0 && (
                                <div className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">
                                    <div className="px-5 py-3.5 border-b border-[#e3e6e8]">
                                        <span className="font-semibold text-lg text-[#22a06b] dark:text-[#3ccf8e]">Diet</span>
                                        <span className="ml-2 text-base text-[#9199a1]">What each bird eats.</span>
                                    </div>
                                    <div className="p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                        {activeSlots.map(({ label, index }) => {
                                            const bird = birdDataMap[label];
                                            const isLoading = loadingSlots.has(index);
                                            const rawPrey = bird?.diet?.prey_common_names ?? bird?.diet?.top_prey ?? [];
                                            const prey = cleanPreyList(rawPrey);
                                            const pageSize = 10;
                                            const page = dietPages[index] ?? 0;
                                            const totalPages = Math.ceil(prey.length / pageSize);
                                            const pagePrey = prey.slice(page * pageSize, (page + 1) * pageSize);
                                            return (
                                                <div key={index} className="bg-[#f8f9f9] rounded-lg p-4 flex flex-col gap-2">
                                                    <h3 className="font-semibold text-base text-[#232629]">{toTitleCase(label)}</h3>
                                                    {isLoading ? (
                                                        <div className="flex flex-wrap gap-1.5">
                                                            {[1, 2, 3].map(n => <div key={n} className="h-5 w-16 bg-[#e3e6e8] animate-pulse rounded-full" />)}
                                                        </div>
                                                    ) : prey.length > 0 ? (
                                                        <>
                                                            <div className="flex flex-wrap gap-1.5">
                                                                {pagePrey.map((item, pi) => (
                                                                    <span key={pi} className="px-2 py-0.5 bg-white text-[#232629] text-sm rounded-full border border-[#e3e6e8]">
                                                                        {item}
                                                                    </span>
                                                                ))}
                                                            </div>
                                                            {totalPages > 1 && (
                                                                <div className="flex items-center gap-2 mt-1">
                                                                    <button
                                                                        onClick={() => setDietPages(prev => ({ ...prev, [index]: Math.max(0, (prev[index] ?? 0) - 1) }))}
                                                                        disabled={page === 0}
                                                                        className="px-2 py-0.5 text-xs rounded border border-[#d6d9dc] bg-white text-[#232629] hover:bg-[#f1f2f3] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                                                    >‹</button>
                                                                    <span className="text-xs text-[#9199a1]">{page + 1}/{totalPages}</span>
                                                                    <button
                                                                        onClick={() => setDietPages(prev => ({ ...prev, [index]: Math.min(totalPages - 1, (prev[index] ?? 0) + 1) }))}
                                                                        disabled={page === totalPages - 1}
                                                                        className="px-2 py-0.5 text-xs rounded border border-[#d6d9dc] bg-white text-[#232629] hover:bg-[#f1f2f3] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                                                    >›</button>
                                                                </div>
                                                            )}
                                                        </>
                                                    ) : (
                                                        <p className="text-base text-[#9199a1] italic">No diet data available.</p>
                                                    )}
                                                </div>
                                            );
                                        })}
                                    </div>
                                </div>
                            )}
                        </>
                    )}

                    {/* ── All Bird Occurrence tab ───────────────────────────────── */}
                    {tab === "All Bird Sightings" && (
                        <div className="flex flex-col gap-5">

                            {/* Main occurrence map — always shows all 525 species */}
                            <div className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">
                                <div className="px-5 py-3.5 border-b border-[#e3e6e8]">
                                    <span className="font-semibold text-base text-[#232629]">All Bird Sightings</span>
                                    <span className="ml-2 text-base text-[#9199a1]">A world map of sightings for all 525 species.</span>
                                </div>
                                <div className="p-5">
                                    <TableauEmbed url={process.env.NEXT_PUBLIC_ALL_BIRD_OCCURRENCE!} title="All Bird Occurrence" height="600px" clearFilter />
                                </div>
                            </div>

                            {/* Species Density Heatmap — full width */}
                            <div className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">
                                <div className="px-5 py-3.5 border-b border-[#e3e6e8]">
                                    <span className="font-semibold text-base text-[#232629]">Where Birds Are Seen Most</span>
                                    <p className="text-xs text-[#9199a1] mt-0.5">heatmap: darker areas have more sightings</p>
                                </div>
                                <div className="p-5">
                                    <TableauEmbed url={process.env.NEXT_PUBLIC_SPECIES_HEATMAP!} title="Species Density Heatmap" height="600px" clearFilter />
                                </div>
                            </div>

                            {/* Population Trend and Species Richness side by side */}
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">
                                    <div className="px-5 py-3.5 border-b border-[#e3e6e8]">
                                        <span className="font-semibold text-base text-[#232629]">Population Trend</span>
                                    </div>
                                    <div className="p-5">
                                        <TableauEmbed url={process.env.NEXT_PUBLIC_POPULATION_TREND!} title="Population Trend" height="500px" clearFilter />
                                    </div>
                                </div>
                                <div className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">
                                    <div className="px-5 py-3.5 border-b border-[#e3e6e8]">
                                        <span className="font-semibold text-base text-[#232629]">Number of Species by Area</span>
                                        <p className="text-xs text-[#9199a1] mt-0.5">how many different species are seen in each place</p>
                                    </div>
                                    <div className="p-5">
                                        <TableauEmbed url={process.env.NEXT_PUBLIC_SPECIES_REICHNESS!} title="Species Richness" height="500px" clearFilter />
                                    </div>
                                </div>
                            </div>

                        </div>
                    )}

                    {/* ── Maps tab ──────────────────────────────────────────────── */}
                    {tab === "Maps" && (
                        <div className="flex flex-col gap-5">
                            <div className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">
                                <div className="px-5 py-3.5 border-b border-[#e3e6e8]">
                                    <span className="font-semibold text-base text-[#232629]">Where Birds Are Seen Most</span>
                                    <p className="text-xs text-[#9199a1] mt-0.5">heatmap: darker areas have more sightings</p>
                                </div>
                                <div className="p-5">
                                    <TableauEmbed
                                        url={process.env.NEXT_PUBLIC_SPECIES_HEATMAP!}
                                        title="Species Density Heatmap"
                                        height="600px"
                                        speciesFilters={activeSlots.length > 0 ? activeSlots.map(s => s.label) : undefined}
                                    />
                                </div>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                <div className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">
                                    <div className="px-5 py-3.5 border-b border-[#e3e6e8]">
                                        <span className="font-semibold text-base text-[#232629]">Number of Species by Area</span>
                                        <p className="text-xs text-[#9199a1] mt-0.5">how many different species are seen in each place</p>
                                    </div>
                                    <div className="p-5">
                                        <TableauEmbed
                                            url={process.env.NEXT_PUBLIC_SPECIES_REICHNESS!}
                                            title="Species Richness"
                                            height="500px"
                                            speciesFilters={activeSlots.length > 0 ? activeSlots.map(s => s.label) : undefined}
                                        />
                                    </div>
                                </div>
                                <div className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">
                                    <div className="px-5 py-3.5 border-b border-[#e3e6e8]">
                                        <span className="font-semibold text-base text-[#232629]">Sightings by Country</span>
                                    </div>
                                    <div className="p-5">
                                        <TableauEmbed
                                            url={process.env.NEXT_PUBLIC_COUNTRY_DISTRIBUTION!}
                                            title="Country Distribution"
                                            height="500px"
                                            speciesFilters={activeSlots.length > 0 ? activeSlots.map(s => s.label) : undefined}
                                        />
                                    </div>
                                </div>
                            </div>
                        </div>
                    )}

                    {/* ── Trends & Status tab ───────────────────────────────────── */}
                    {tab === "Trends & Status" && (
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                            {[
                                { env: process.env.NEXT_PUBLIC_OBSERVATION_BY_YEAR!, title: "Sightings by Year" },
                                { env: process.env.NEXT_PUBLIC_MONTHLY_SIGHTING_OVERTIME!, title: "Sightings by Month" },
                                { env: process.env.NEXT_PUBLIC_POPULATION_TREND!, title: "Population Trend" },
                                { env: process.env.NEXT_PUBLIC_CONSERVATION_STATUS!, title: "Conservation Status" },
                            ].map(({ env, title }) => (
                                <div key={title} className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">
                                    <div className="px-5 py-3.5 border-b border-[#e3e6e8]">
                                        <span className="font-semibold text-base text-[#232629]">{title}</span>
                                    </div>
                                    <div className="p-5">
                                        {/* Pass the currently selected species as filters so the graphs
                                            show only the birds being compared — only sent when at least
                                            one bird is selected, otherwise the graph shows all species */}
                                        <TableauEmbed
                                            url={env}
                                            title={title}
                                            height="400px"
                                            speciesFilters={activeSlots.length > 0 ? activeSlots.map(s => s.label) : undefined}
                                        />
                                    </div>
                                </div>
                            ))}
                        </div>
                    )}

                    {/* ── About tab — Wikipedia summaries for each selected species ── */}
                    {tab === "About" && (
                        activeSlots.length === 0 ? (
                            <div className="bg-white border-2 border-dashed border-[#d6d9dc] rounded-lg p-16 text-center text-base text-[#6a737c]">
                                Select at least one species in the right panel to see summaries.
                            </div>
                        ) : (
                            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                                {activeSlots.map(({ label, index }) => {
                                    const bird = birdDataMap[label];
                                    const isLoading = loadingSlots.has(index);
                                    const fullText: string = bird?.wikipedia?.extract ?? "";
                                    const summary = fullText.length > 400 ? fullText.slice(0, 400).trimEnd() + "…" : fullText;
                                    return (
                                        <div key={index} className="bg-white border border-[#e3e6e8] rounded-lg p-4 flex flex-col gap-3 shadow-sm">
                                            <h3 className="font-bold text-base text-[#232629]">{toTitleCase(label)}</h3>
                                            {isLoading ? (
                                                <div className="flex flex-col gap-2">
                                                    <div className="h-3 w-full bg-[#e3e6e8] animate-pulse rounded" />
                                                    <div className="h-3 w-5/6 bg-[#e3e6e8] animate-pulse rounded" />
                                                    <div className="h-3 w-4/6 bg-[#e3e6e8] animate-pulse rounded" />
                                                </div>
                                            ) : summary ? (
                                                <p className="text-base text-[#6a737c] leading-relaxed">{summary}</p>
                                            ) : (
                                                <p className="text-base text-[#9199a1] italic">No description available.</p>
                                            )}
                                        </div>
                                    );
                                })}
                            </div>
                        )
                    )}

                </div>
            </div>

            {/* ── Right aside: species slot selectors ──────────────────────────── */}
            <aside
                className="w-[280px] flex-none bg-white border-l border-[#e3e6e8] p-5 sticky top-[50px] self-start box-border overflow-y-auto flex flex-col gap-4"
                style={{ minHeight: "calc(100vh - 50px)" }}
            >
                <div>
                    <p className="font-semibold text-base text-[#232629] mb-0.5">Select Species</p>
                    <p className="text-sm text-[#9199a1]">Pick up to 6 birds to compare.</p>
                </div>

                {/* Fills the slots with recent predictions. Signed in: only clickable once there are 2 or more.
                    Guests: faded, and clicking shows the sign-in message. */}
                <button
                    onClick={handleUseRecent}
                    disabled={!!user && recentBirds.length < 2}
                    className={`w-full rounded-lg bg-[#ffbc88] px-3 py-2 text-sm font-semibold text-[#232629] hover:bg-[#ff9f5a] transition-colors disabled:opacity-40 disabled:cursor-not-allowed ${!user ? "opacity-40" : ""}`}
                >
                    {user ? `Use recent predictions (${recentBirds.length})` : "Use recent predictions"}
                </button>
                {/* Opens the "My Records" popup; faded for guests (clicking shows the sign-in message) */}
                <button
                    onClick={handleOpenRecords}
                    className={`w-full rounded-lg border border-[#d6d9dc] bg-white px-3 py-2 text-sm font-semibold text-[#232629] hover:bg-[#f1f2f3] transition-colors ${!user ? "opacity-40" : ""}`}
                >
                    Pick from my records
                </button>
                {/* Message when a picked record can't be added */}
                {recordsMessage && (
                    <p className="text-sm text-[#6a737c]">{recordsMessage}</p>
                )}
                {/* Message for guests who try to use their past predictions */}
                {showSignInMessage && !user && (
                    <p className="text-sm text-red-600 font-medium">
                        Please <Link href="/signin" className="underline">sign in</Link> first to use your past predictions.
                    </p>
                )}

                {/* Six search slots */}
                {slots.map((label, i) => (
                    <div key={i} className={`relative rounded-lg p-3 border transition-colors ${label ? `border-[#babfc4] border-l-4 ${SLOT_COLORS[i].edge} bg-white` : "border-dashed border-[#d6d9dc] bg-[#f8f9f9]"
                        }`}>
                        {/* Filled slots get a colored left edge and label; empty slots stay gray and dashed */}
                        <p className={`text-[10px] font-semibold uppercase tracking-widest mb-1.5 ${label ? SLOT_COLORS[i].text : "text-[#9199a1]"}`}>Bird {i + 1}</p>
                        <div className="relative">
                            <input
                                type="text"
                                list={`bird-name-list-${i}`}
                                value={slotInputs[i]}
                                onChange={e => handleSlotInputChange(i, e.target.value)}
                                onBlur={() => handleSlotBlur(i)}
                                placeholder="Search for a bird…"
                                className="w-full bg-white rounded border border-[#babfc4] px-3 py-2 text-sm text-[#232629] placeholder:text-[#9199a1] focus:outline-none focus:ring-2 focus:ring-[#ffbc88] pr-6"
                            />
                            {/* Each slot gets its own datalist, filtered to exclude birds already chosen */}
                            <datalist id={`bird-name-list-${i}`}>
                                {birdNames
                                    .filter(name => !slots.some((s, j) => j !== i && s === name))
                                    .map(name => <option key={name} value={name} />)
                                }
                            </datalist>
                            {/* Clear button */}
                            {label && (
                                <button
                                    onClick={() => handleClearSlot(i)}
                                    className="absolute right-2 top-1/2 -translate-y-1/2 text-[#9199a1] hover:text-[#232629] font-bold text-sm leading-none"
                                    aria-label={`Clear slot ${i + 1}`}
                                >
                                    ×
                                </button>
                            )}
                        </div>
                        {/* Loading indicator while the bird's data is being fetched */}
                        {loadingSlots.has(i) && (
                            <p className="mt-1.5 text-[10px] text-[#9199a1] italic">Loading…</p>
                        )}
                        {/* Confirmed species name shown below the input once loaded */}
                        {label && !loadingSlots.has(i) && (
                            <p className="mt-1.5 text-[10px] font-medium text-[#6a737c]">{toTitleCase(label)}</p>
                        )}
                    </div>
                ))}

            </aside>

        </main >
    );
}
