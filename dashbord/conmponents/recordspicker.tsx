"use client";
import { useEffect, useState } from "react";
import Image from "next/image";
import { authHeaders } from "@/lib/auth";

// conmponents/RecordsPicker.tsx
//
// "My Records" popup used on the Bird and Species pages.
// Shows the signed-in user's own past predictions (newest first, 20 at a time)
// as cards with the photo they uploaded, the bird name and the date.
// Clicking a card hands that record back to the page through onPick.

// Where the FastAPI server runs (same address the pages already use)
const API_URL = "http://127.0.0.1:8000";

// How many records to load at a time
const PAGE_SIZE = 20;

// One saved prediction, as GET /predictions/mine sends it
export type PredictionRecord = {
    prediction_id: string;
    species_label: string;
    scientific_name: string | null;
    confidence: number | null;
    timestamp: string | null;
    has_photo: boolean;
};

// Converts an all-caps bird name like "EUROPEAN TURTLE DOVE" to "European Turtle Dove"
function toTitleCase(str: string): string {
    return str.toLowerCase().replace(/\b\w/g, char => char.toUpperCase());
}

// Turns the saved time into a short date like "Dec 1, 2026"
function formatDate(timestamp: string | null): string {
    if (!timestamp) return "";
    const date = new Date(timestamp);
    return isNaN(date.getTime())
        ? ""
        : date.toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
}

// The photo for one record. Photos need the login token, so they are fetched with
// authHeaders() and shown from a temporary browser link instead of a plain src URL.
function RecordPhoto({ record }: { record: PredictionRecord }) {
    const [src, setSrc] = useState<string | null>(null);

    // True while the photo is still loading (records with no photo never load)
    const [loading, setLoading] = useState(record.has_photo);

    useEffect(() => {
        // Old predictions from before photos were saved have no photo to load
        if (!record.has_photo) return;

        let url: string | null = null;
        let cancelled = false;

        fetch(`${API_URL}/predictions/${record.prediction_id}/photo`, { headers: authHeaders() })
            .then(res => { if (!res.ok) throw new Error("Photo not found"); return res.blob(); })
            .then(blob => {
                if (cancelled) return;
                url = URL.createObjectURL(blob);
                setSrc(url);
            })
            .catch(() => {
                // No photo: the logo stays, but stops pulsing
                if (!cancelled) setLoading(false);
            });

        // When the card is removed, free the temporary link
        return () => {
            cancelled = true;
            if (url) URL.revokeObjectURL(url);
        };
    }, [record.prediction_id, record.has_photo]);

    return src ? (
        <img src={src} alt={toTitleCase(record.species_label)} className="w-full h-full object-cover" />
    ) : (
        // Placeholder while loading, or when the record has no photo
        <div className={`w-full h-full flex items-center justify-center opacity-40 ${loading ? "animate-pulse" : ""}`}>
            {/* Your cockatiel logo from public/logo_head.svg */}
            <Image src="/logo_head.svg" alt="" width={56} height={56} className="h-14 w-14" unoptimized />
        </div>
    );
}

// The popup itself. The page decides when it is open and what happens when a record is picked.
export default function RecordsPicker({
    open,
    onClose,
    onPick,
    pickedLabels = [],
}: {
    open: boolean;
    onClose: () => void;
    onPick: (record: PredictionRecord) => void;
    // Birds the page already has (species labels). Their cards can't be clicked.
    pickedLabels?: string[];
}) {
    // Records loaded so far, and how many the user has in total
    const [records, setRecords] = useState<PredictionRecord[]>([]);
    const [total, setTotal] = useState(0);

    // True while waiting for the API
    const [loading, setLoading] = useState(false);

    // Error message (for example, the API is not running)
    const [error, setError] = useState<string | null>(null);

    // Loads one page of records. skip = how many are already shown.
    async function loadRecords(skip: number) {
        setLoading(true);
        setError(null);
        try {
            const res = await fetch(`${API_URL}/predictions/mine?limit=${PAGE_SIZE}&skip=${skip}`, { headers: authHeaders() });
            if (res.status === 401) {
                setError("Please sign in first to see your records.");
                return;
            }
            if (!res.ok) throw new Error("Request failed");
            const data = await res.json();
            // First page replaces the list; "Show more" adds to the end
            setRecords(prev => (skip === 0 ? data.records : [...prev, ...data.records]));
            setTotal(data.total);
        } catch {
            setError("Could not load your records. Make sure the API is running.");
        } finally {
            setLoading(false);
        }
    }

    // Every time the popup opens, load the newest records again
    useEffect(() => {
        if (open) loadRecords(0);
    }, [open]);

    // Close the popup with the Escape key
    useEffect(() => {
        if (!open) return;
        function handleKey(e: KeyboardEvent) {
            if (e.key === "Escape") onClose();
        }
        window.addEventListener("keydown", handleKey);
        return () => window.removeEventListener("keydown", handleKey);
    }, [open, onClose]);

    if (!open) return null;

    return (
        // Dark see-through background; clicking it closes the popup
        <div
            className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
            onClick={onClose}
        >
            {/* The popup card; clicks inside it do not close it */}
            <div
                className="w-full max-w-3xl max-h-[85vh] bg-white border border-[#e3e6e8] rounded-lg shadow-lg flex flex-col overflow-hidden"
                style={{ borderTop: "3px solid #ffbc88" }}
                onClick={e => e.stopPropagation()}
                role="dialog"
                aria-modal="true"
                aria-label="My records"
            >
                {/* ----- Title bar ----- */}
                <div className="flex items-center justify-between px-5 py-3.5 border-b border-[#e3e6e8]">
                    <div>
                        <p className="font-semibold text-base text-[#232629]">My Records</p>
                        <p className="text-sm text-[#9199a1]">Pick one of your past predictions.</p>
                    </div>
                    <button
                        onClick={onClose}
                        className="text-[#9199a1] hover:text-[#232629] font-bold text-xl leading-none px-2"
                        aria-label="Close"
                    >
                        ×
                    </button>
                </div>

                {/* ----- Record cards ----- */}
                <div className="p-5 overflow-y-auto flex flex-col gap-4">
                    {error && <p className="text-sm text-red-600 font-medium">{error}</p>}

                    {!error && !loading && records.length === 0 && (
                        <p className="text-base text-[#9199a1] italic">
                            No records yet. Make a prediction on the Prediction page and it will show up here.
                        </p>
                    )}

                    {records.length > 0 && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                            {records.map(record => {
                                // True if the page already has this bird
                                const alreadyPicked = pickedLabels.includes(record.species_label);
                                return (
                                    <button
                                        key={record.prediction_id}
                                        onClick={() => onPick(record)}
                                        disabled={alreadyPicked}
                                        title={alreadyPicked ? "This bird is already picked" : undefined}
                                        className={`text-left bg-white border border-[#e3e6e8] rounded-lg overflow-hidden transition-all ${alreadyPicked
                                            ? "opacity-40 cursor-not-allowed"
                                            : "hover:border-[#ffbc88] hover:shadow-md"
                                            }`}
                                    >
                                        <div className="w-full aspect-square bg-[#f1f2f3]">
                                            <RecordPhoto record={record} />
                                        </div>
                                        <div className="p-2.5">
                                            <p className="text-sm font-semibold text-[#232629] leading-tight">
                                                {toTitleCase(record.species_label)}
                                            </p>
                                            <p className="text-xs text-[#9199a1] mt-0.5">
                                                {alreadyPicked ? (
                                                    "Already picked"
                                                ) : (
                                                    <>
                                                        {formatDate(record.timestamp)}
                                                        {record.confidence != null && ` · ${(record.confidence * 100).toFixed(0)}%`}
                                                    </>
                                                )}
                                            </p>
                                        </div>
                                    </button>
                                );
                            })}
                        </div>
                    )}

                    {loading && <p className="text-sm text-[#9199a1]">Loading…</p>}

                    {/* "Show more" only while there are records not shown yet */}
                    {!loading && records.length < total && (
                        <button
                            onClick={() => loadRecords(records.length)}
                            className="self-center px-4 py-2 rounded border border-[#d6d9dc] bg-white text-sm font-semibold text-[#232629] hover:bg-[#f1f2f3] transition-colors"
                        >
                            Show more ({total - records.length} left)
                        </button>
                    )}
                </div>
            </div>
        </div>
    );
}


