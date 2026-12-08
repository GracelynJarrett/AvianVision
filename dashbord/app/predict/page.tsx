"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import TableauEmbed from "@/conmponents/TableauEmbed";
import { authHeaders, useCurrentUser } from "@/lib/auth";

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

// Maps 2-letter country codes (ISO 3166-1 alpha-2) to full country names.
// The names match the GBIF names in data/occurrences.csv, so they are the same
// as the names on the Tableau maps (for example, US = "United States of America").
// It covers every country and territory, so a code should no longer show up by itself.
const COUNTRY_NAMES: Record<string, string> = {
    AF: "Afghanistan", AL: "Albania", DZ: "Algeria", AS: "American Samoa", AD: "Andorra", AO: "Angola",
    AI: "Anguilla", AQ: "Antarctica", AG: "Antigua and Barbuda", AR: "Argentina", AM: "Armenia", AW: "Aruba",
    AU: "Australia", AT: "Austria", AZ: "Azerbaijan", BS: "Bahamas", BH: "Bahrain", BD: "Bangladesh",
    BB: "Barbados", BY: "Belarus", BE: "Belgium", BZ: "Belize", BJ: "Benin", BM: "Bermuda", BT: "Bhutan",
    BO: "Bolivia (Plurinational State of)", BQ: "Bonaire, Sint Eustatius and Saba", BA: "Bosnia and Herzegovina",
    BW: "Botswana", BV: "Bouvet Island", BR: "Brazil", IO: "British Indian Ocean Territory",
    BN: "Brunei Darussalam", BG: "Bulgaria", BF: "Burkina Faso", BI: "Burundi", CV: "Cabo Verde", KH: "Cambodia",
    CM: "Cameroon", CA: "Canada", KY: "Cayman Islands", CF: "Central African Republic", TD: "Chad", CL: "Chile",
    CN: "China", TW: "Chinese Taipei", CX: "Christmas Island", CC: "Cocos (Keeling) Islands", CO: "Colombia",
    KM: "Comoros", CG: "Congo", CD: "Congo, Democratic Republic of the", CK: "Cook Islands", CR: "Costa Rica",
    HR: "Croatia", CU: "Cuba", CW: "Curaçao", CY: "Cyprus", CZ: "Czechia", CI: "Côte d’Ivoire", DK: "Denmark",
    DJ: "Djibouti", DM: "Dominica", DO: "Dominican Republic", EC: "Ecuador", EG: "Egypt", SV: "El Salvador",
    GQ: "Equatorial Guinea", ER: "Eritrea", EE: "Estonia", SZ: "Eswatini", ET: "Ethiopia",
    FK: "Falkland Islands (Malvinas)", FO: "Faroe Islands", FJ: "Fiji", FI: "Finland", FR: "France",
    GF: "French Guiana", PF: "French Polynesia", TF: "French Southern Territories", GA: "Gabon", GM: "Gambia",
    GE: "Georgia", DE: "Germany", GH: "Ghana", GI: "Gibraltar", GR: "Greece", GL: "Greenland", GD: "Grenada",
    GP: "Guadeloupe", GU: "Guam", GT: "Guatemala", GG: "Guernsey", GN: "Guinea", GW: "Guinea-Bissau", GY: "Guyana",
    HT: "Haiti", HM: "Heard Island and McDonald Islands", VA: "Holy See (Vatican City State)", HN: "Honduras",
    HK: "Hong Kong", HU: "Hungary", IS: "Iceland", IN: "India", ID: "Indonesia", IR: "Iran (Islamic Republic of)",
    IQ: "Iraq", IE: "Ireland", IM: "Isle of Man", IL: "Israel", IT: "Italy", JM: "Jamaica", JP: "Japan",
    JE: "Jersey", JO: "Jordan", KZ: "Kazakhstan", KE: "Kenya", KI: "Kiribati", KR: "Korea, Republic of",
    XK: "Kosovo", KW: "Kuwait", KG: "Kyrgyzstan", LA: "Lao People’s Democratic Republic", LV: "Latvia",
    LB: "Lebanon", LS: "Lesotho", LR: "Liberia", LY: "Libya", LI: "Liechtenstein", LT: "Lithuania",
    LU: "Luxembourg", MO: "Macao", MG: "Madagascar", MW: "Malawi", MY: "Malaysia", MV: "Maldives", ML: "Mali",
    MT: "Malta", MH: "Marshall Islands", MQ: "Martinique", MR: "Mauritania", MU: "Mauritius", YT: "Mayotte",
    MX: "Mexico", FM: "Micronesia (Federated States of)", MD: "Moldova, Republic of", MC: "Monaco", MN: "Mongolia",
    ME: "Montenegro", MS: "Montserrat", MA: "Morocco", MZ: "Mozambique", MM: "Myanmar", NA: "Namibia", NR: "Nauru",
    NP: "Nepal", NL: "Netherlands", NC: "New Caledonia", NZ: "New Zealand", NI: "Nicaragua", NE: "Niger",
    NG: "Nigeria", NU: "Niue", NF: "Norfolk Island", KP: "North Korea", MK: "North Macedonia",
    MP: "Northern Mariana Islands", NO: "Norway", OM: "Oman", PK: "Pakistan", PW: "Palau",
    PS: "Palestine, State of", PA: "Panama", PG: "Papua New Guinea", PY: "Paraguay", PE: "Peru", PH: "Philippines",
    PN: "Pitcairn", PL: "Poland", PT: "Portugal", PR: "Puerto Rico", QA: "Qatar", RO: "Romania",
    RU: "Russian Federation", RW: "Rwanda", RE: "Réunion", BL: "Saint Barthélemy",
    SH: "Saint Helena, Ascension and Tristan da Cunha", KN: "Saint Kitts and Nevis", LC: "Saint Lucia",
    MF: "Saint Martin (French part)", PM: "Saint Pierre and Miquelon", VC: "Saint Vincent and the Grenadines",
    WS: "Samoa", SM: "San Marino", ST: "Sao Tome and Principe", SA: "Saudi Arabia", SN: "Senegal", RS: "Serbia",
    SC: "Seychelles", SL: "Sierra Leone", SG: "Singapore", SX: "Sint Maarten (Dutch part)", SK: "Slovakia",
    SI: "Slovenia", SB: "Solomon Islands", SO: "Somalia", ZA: "South Africa",
    GS: "South Georgia and the South Sandwich Islands", SS: "South Sudan", ES: "Spain", LK: "Sri Lanka",
    SD: "Sudan", SR: "Suriname", SJ: "Svalbard and Jan Mayen", SE: "Sweden", CH: "Switzerland",
    SY: "Syrian Arab Republic", TJ: "Tajikistan", TZ: "Tanzania, United Republic of", TH: "Thailand",
    TL: "Timor-Leste", TG: "Togo", TK: "Tokelau", TO: "Tonga", TT: "Trinidad and Tobago", TN: "Tunisia",
    TM: "Turkmenistan", TC: "Turks and Caicos Islands", TV: "Tuvalu", TR: "Türkiye", UG: "Uganda", UA: "Ukraine",
    AE: "United Arab Emirates", GB: "United Kingdom of Great Britain and Northern Ireland",
    UM: "United States Minor Outlying Islands", US: "United States of America", UY: "Uruguay", UZ: "Uzbekistan",
    VU: "Vanuatu", VE: "Venezuela (Bolivarian Republic of)", VN: "Viet Nam", VG: "Virgin Islands (British)",
    VI: "Virgin Islands (U.S.)", WF: "Wallis and Futuna", EH: "Western Sahara", YE: "Yemen", ZM: "Zambia",
    ZW: "Zimbabwe", AX: "Åland Islands",
};

// Converts a 2-letter country code to its full name, falling back to the code itself if unknown
function getCountryName(code: string): string {
    return COUNTRY_NAMES[code?.toUpperCase()] ?? code;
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

// Each bird info tab has its own color (color option C).
// dot = the small circle on the tab, line = the underline when the tab is open,
// text = the tab's heading color. Each has a light and a dark mode version.
const TAB_COLORS = {
    diet: { dot: "bg-[#22a06b] dark:bg-[#3ccf8e]", line: "border-[#22a06b] dark:border-[#3ccf8e]", text: "text-[#22a06b] dark:text-[#3ccf8e]" },
    taxonomy: { dot: "bg-[#7c5cc4] dark:bg-[#a88be6]", line: "border-[#7c5cc4] dark:border-[#a88be6]", text: "text-[#7c5cc4] dark:text-[#a88be6]" },
    history: { dot: "bg-[#d9822b] dark:bg-[#f0a35a]", line: "border-[#d9822b] dark:border-[#f0a35a]", text: "text-[#d9822b] dark:text-[#f0a35a]" },
    plumage: { dot: "bg-[#d6527a] dark:bg-[#ef7fa0]", line: "border-[#d6527a] dark:border-[#ef7fa0]", text: "text-[#d6527a] dark:text-[#ef7fa0]" },
    migration: { dot: "bg-[#1f8fb3] dark:bg-[#4cbde0]", line: "border-[#1f8fb3] dark:border-[#4cbde0]", text: "text-[#1f8fb3] dark:text-[#4cbde0]" },
};

// Heading shown at the top of each open tab, in that tab's color
const TAB_HEADINGS = {
    diet: "Diet: what this bird eats",
    taxonomy: "Family & Taxonomy: where this bird fits",
    history: "History: background on this bird",
    plumage: "Plumage: what this bird looks like",
    migration: "Location: where this bird is seen",
};

// Header row colors for the tables inside the Diet and Taxonomy tabs
// (background + text, with a dark mode version of each)
const TABLE_HEAD_COLORS = {
    diet: "bg-[#e8f6ef] text-[#17603f] dark:bg-[#173326] dark:text-[#a6ebc8]",
    taxonomy: "bg-[#f1ecfa] text-[#5b3f9e] dark:bg-[#2a2240] dark:text-[#cbb8f2]",
};

// The prediction page — users upload a bird photo and the ML model identifies the species
export default function PredictPage() {

    // The file the user has selected or dropped
    const [file, setFile] = useState<File | null>(null);

    // Object URL used to preview the uploaded image before submission
    const [preview, setPreview] = useState<string | null>(null);

    // Which tab is currently active in the bird info section
    const [activeTab, setActiveTab] = useState<"diet" | "taxonomy" | "history" | "plumage" | "migration">("diet");

    // Which page of diet results to show (10 items per page)
    const [dietPage, setDietPage] = useState(0);

    // True while waiting for the API to return a prediction
    const [loading, setLoading] = useState(false);

    // The full response object returned by POST /predict
    const [result, setResult] = useState<any | null>(null);

    // The species image fetched from /bird/{label}/image after a successful prediction
    const [birdImage, setBirdImage] = useState<string | null>(null);

    // Error message shown when the file type is invalid or the API returns an error field
    const [apiError, setApiError] = useState<string | null>(null);

    // Ref to the hidden file input so the upload label click can open the browser file picker
    const fileInputRef = useRef<HTMLInputElement>(null);

    // Who is signed in (null = guest). Only signed-in users can use their last prediction.
    const { user } = useCurrentUser();

    // True while the last prediction is loading
    const [loadingLast, setLoadingLast] = useState(false);

    // True after a guest clicks "Use Last Prediction", to show the "please sign in first" message
    const [showSignInMessage, setShowSignInMessage] = useState(false);

    // Called when the user picks a file — either by label click or browsing
    function handleFile(picked: File) {
        // Check the file type before doing anything else
        const allowed = ["image/jpeg", "image/jpg", "image/png", "image/webp"];
        if (!allowed.includes(picked.type)) {
            setApiError("Only JPG, PNG, and WEBP images are supported.");
            return;
        }
        // Clear any previous error, result, or bird image
        setApiError(null);
        setResult(null);
        setBirdImage(null);
        // Revoke the old object URL to free memory, then create a new one for the preview
        if (preview) URL.revokeObjectURL(preview);
        setFile(picked);
        setPreview(URL.createObjectURL(picked));
    }

    // Handles a file selected through the browser file picker
    function handleInputChange(e: React.ChangeEvent<HTMLInputElement>) {
        const picked = e.target.files?.[0];
        if (picked) handleFile(picked);
    }

    // Resets all state back to the initial empty upload state
    function handleClear() {
        if (preview) URL.revokeObjectURL(preview);
        setFile(null);
        setPreview(null);
        setResult(null);
        setBirdImage(null);
        setApiError(null);
        setDietPage(0);
        // Reset the hidden input so the same file can be re-selected if needed
        if (fileInputRef.current) fileInputRef.current.value = "";
    }

    // Submits the selected image to the prediction API
    async function handleSubmit() {
        if (!file) return;
        setLoading(true);
        setApiError(null);
        setResult(null);
        setBirdImage(null);
        setDietPage(0);
        // Declared outside try so the image fetch below can access it after the block
        let data: any = null;
        try {
            // Build multipart form data — the API expects the file under the key "file"
            const form = new FormData();
            form.append("file", file);
            // authHeaders() adds the login token (if signed in) and this browser's guest ID,
            // so the API can save who made the prediction
            const res = await fetch("http://127.0.0.1:8000/predict", { method: "POST", body: form, headers: authHeaders() });
            data = await res.json();
            // If the API returned a top-level error field, show it and stop
            if (data.error) { setApiError(data.error); setLoading(false); return; }
            // If the photo was not accepted, pick which message to show, then stop
            if (!data.prediction?.accepted) {
                if (data.prediction?.reason === "not_a_bird") {
                    // Message 1: the bird gate decided this photo is not a bird
                    setApiError("Hmm, I don't think that's a bird. Try a photo where a bird is clearly in the picture.");
                } else {
                    // Message 2: it passed the bird gate, but the species model is not sure.
                    // If the API sent a top guess, show its name and confidence.
                    const top = data.prediction?.top_5_predictions?.[0];
                    const guess = top
                        ? ` My best guess is ${toTitleCase(top.species_label)} (${(top.confidence * 100).toFixed(1)}% sure), but take it with a grain of birdseed.`
                        : " Take any guess with a grain of birdseed.";
                    // Tips so the user knows how to get a better result
                    setApiError(`Definitely a bird! I'm just not confident about the species.${guess} For a better result, try a photo where the bird is large in the frame, in focus, well lit, and not hidden by branches or leaves.`);
                }
                setLoading(false);
                return;
            }
            setResult(data);
        } catch {
            setApiError("Could not reach the prediction server. Make sure the API is running.");
            setLoading(false);
            return;
        }
        setLoading(false);
        // Fetch the species image separately — a failure here should not affect the prediction result
        const label = data?.prediction?.species_label;
        if (label) {
            fetch(`http://127.0.0.1:8000/bird/${encodeURIComponent(label)}/image`)
                .then(res => { if (!res.ok) throw new Error("Image fetch failed"); return res.blob(); })
                .then(blob => { setBirdImage(URL.createObjectURL(blob)); })
                .catch(() => console.error("Could not load species image for", label));
        }
    }

    // Loads the user's newest saved prediction back into the page: their uploaded photo
    // in the preview, plus the result card and tabs. The model does not run again.
    // Guests get the "please sign in first" message instead.
    async function handleUseLastPrediction() {
        if (!user) {
            setShowSignInMessage(true);
            return;
        }
        setLoadingLast(true);
        try {
            // 1. Get the newest record (only this user's own predictions)
            const res = await fetch("http://127.0.0.1:8000/predictions/mine?limit=1", { headers: authHeaders() });
            if (!res.ok) throw new Error("Could not load records");
            const record = (await res.json()).records?.[0];
            if (!record) {
                setApiError("You don't have any saved predictions yet. Identify a bird first.");
                return;
            }

            // 2. Get the bird's information for the tabs (diet, taxonomy, history, ...)
            const birdRes = await fetch(`http://127.0.0.1:8000/bird/${encodeURIComponent(record.species_label)}`);
            const birdJson = await birdRes.json();

            // 3. Start from a clean page, then fill it with the saved prediction
            handleClear();
            setResult({
                prediction: {
                    species_label: record.species_label,
                    confidence: record.confidence,
                    accepted: true,
                    top_5_predictions: record.top_5_predictions ?? [],
                },
                bird: birdJson.bird ?? null,
            });

            // 4. Show the photo the user uploaded in the preview box (old predictions have none)
            if (record.has_photo) {
                const photoRes = await fetch(`http://127.0.0.1:8000/predictions/${record.prediction_id}/photo`, { headers: authHeaders() });
                if (photoRes.ok) setPreview(URL.createObjectURL(await photoRes.blob()));
            }

            // 5. Load the species photo for the result card, same as after a new prediction
            fetch(`http://127.0.0.1:8000/bird/${encodeURIComponent(record.species_label)}/image`)
                .then(r => { if (!r.ok) throw new Error("Image fetch failed"); return r.blob(); })
                .then(blob => setBirdImage(URL.createObjectURL(blob)))
                .catch(() => console.error("Could not load species image for", record.species_label));
        } catch {
            setApiError("Could not load your last prediction. Make sure the API is running.");
        } finally {
            setLoadingLast(false);
        }
    }

    return (
        // Two-panel layout: fixed left aside for upload controls, flex-1 right area for results
        <main className="flex-1 min-w-0 flex items-stretch bg-[#f8f9f9]">

            {/* ── Left aside: upload controls ───────────────────────────────────── */}
            <aside
                className="w-[340px] flex-none bg-white border-r border-[#e3e6e8] p-6 flex flex-col gap-4 sticky top-[50px] self-start box-border overflow-y-auto"
                style={{ minHeight: "calc(100vh - 50px)" }}
            >
                {/* Title and description */}
                <div>
                    <h1 className="text-xl font-bold text-[#232629]">Identify a Bird</h1>
                    <p className="text-base text-[#6a737c] mt-1.5 leading-relaxed">
                        Upload a bird photo and the AI will tell you which of 525 species it is.
                    </p>
                </div>

                {/* Image preview — shows the selected photo before submission */}
                <div className="h-[200px] rounded-lg overflow-hidden relative bg-[#f1f2f3] border border-[#e3e6e8]">
                    {preview ? (
                        <img src={preview} alt="Upload preview" className="w-full h-full object-cover" />
                    ) : (
                        // Placeholder shown before any file is selected
                        <div className="absolute inset-0 flex items-center justify-center">
                            <div className="text-center">
                                <div className="text-3xl opacity-20">🖼️</div>
                                <p className="text-sm text-[#9199a1] mt-1">Photo preview</p>
                            </div>
                        </div>
                    )}
                </div>

                {/* File chooser — a styled label that triggers the hidden file input */}
                <label className="flex flex-col items-center gap-1 p-4 border-2 border-dashed border-[#c7b3e6] dark:border-[#5a4a7a] rounded-lg bg-[#f7f3fd] dark:bg-[#221d2c] cursor-pointer text-center hover:border-[#7c5cc4] hover:bg-[#efe8fb] dark:hover:border-[#a88be6] dark:hover:bg-[#2a2240] transition-colors">
                    <span className="text-base font-semibold text-[#6d4bb8] dark:text-[#b9a2f0]">Choose a Photo</span>
                    <span className="text-sm text-[#9199a1]">{file ? file.name : "JPG, PNG or WEBP"}</span>
                    <input
                        ref={fileInputRef}
                        type="file"
                        accept="image/jpeg,image/jpg,image/png,image/webp"
                        className="hidden"
                        onChange={handleInputChange}
                    />
                </label>

                {/* Error message — invalid file type or API error */}
                {apiError && (
                    <p className="text-sm text-red-600 font-medium leading-relaxed">{apiError}</p>
                )}

                {/* Identify + Clear buttons */}
                <div className="flex items-center gap-3">
                    <button
                        onClick={handleSubmit}
                        disabled={loading || !file}
                        className="px-4 py-2 bg-[#ffbc88] text-[#232629] font-semibold text-base rounded hover:bg-[#ff9f5a] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                    >
                        {loading ? "Identifying…" : "Identify Species"}
                    </button>
                    {(file || result) && (
                        <button
                            onClick={handleClear}
                            className="text-base text-[#6a737c] hover:text-[#232629] transition-colors"
                        >
                            Clear
                        </button>
                    )}
                </div>

                {/* Use Last Prediction: faded for guests (clicking shows the sign-in message) */}
                <button
                    onClick={handleUseLastPrediction}
                    disabled={loadingLast}
                    className={`px-4 py-2 rounded border border-[#d6d9dc] bg-white text-[#232629] font-semibold text-base hover:bg-[#f1f2f3] transition-colors disabled:opacity-50 disabled:cursor-not-allowed ${!user ? "opacity-50" : ""}`}
                >
                    {loadingLast ? "Loading…" : "Use Last Prediction"}
                </button>
                {/* Message for guests who try to use their last prediction */}
                {showSignInMessage && !user && (
                    <p className="text-sm text-red-600 font-medium">
                        Please <Link href="/signin" className="underline">sign in</Link> first to use your last prediction.
                    </p>
                )}

                {/* Info box — file type guidance */}
                <div className="bg-[#e8f4fd] border border-[#b3d9f7] rounded-lg p-3 text-sm leading-relaxed text-[#2d6fa9]">
                    <span className="font-semibold">Accepted file types:</span> JPG, PNG, and WEBP images only.
                    For best results, use a clear photo where the bird is the main subject and well lit.
                </div>
            </aside>

            {/* ── Right main: results ───────────────────────────────────────────── */}
            <div className="flex-1 min-w-0 p-6 flex flex-col gap-5">

                {/* Prediction result card — only shown after a confident prediction */}
                {result?.prediction?.accepted ? (
                    <>
                        {/* Result summary: species image + name + confidence + top-5 bars */}
                        <div className="bg-white border border-[#e3e6e8] rounded-lg p-6 flex flex-wrap gap-6 items-center shadow-sm" style={{ borderTop: "3px solid #ffbc88" }}>

                            {/* Species image from the dataset */}
                            <div className="w-[280px] h-[280px] flex-none rounded-lg overflow-hidden bg-[#f1f2f3]">
                                {birdImage ? (
                                    <img src={birdImage} alt={toTitleCase(result.prediction.species_label)} className="w-full h-full object-cover" />
                                ) : (
                                    <div className="w-full h-full bg-[#e3e6e8] animate-pulse rounded-lg" />
                                )}
                            </div>

                            {/* Predicted name and confidence badge */}
                            <div className="flex-1 min-w-[180px]">
                                <div className="text-xs uppercase tracking-widest text-[#9199a1] mb-1">Prediction Result</div>
                                <div className="text-2xl font-bold text-[#232629] leading-tight">
                                    {toTitleCase(result.prediction.species_label)}
                                </div>
                                <span className="inline-block mt-2 bg-green-100 border border-green-200 text-green-700 font-semibold text-base px-3 py-0.5 rounded-full" title="how sure the AI is about this match">
                                    {(result.prediction.confidence * 100).toFixed(1)}% confident
                                </span>
                            </div>

                            {/* Top 5 predictions — name + proportional bar + percentage */}
                            {result.prediction.top_5_predictions?.length > 0 && (
                                <div className="w-[300px] max-w-full flex flex-col gap-1.5">
                                    <p className="text-xs font-semibold uppercase tracking-widest text-[#9199a1] mb-0.5">Top 5 guesses</p>
                                    {result.prediction.top_5_predictions.map((item: any, i: number) => (
                                        <div key={i} className="flex gap-2 items-center text-sm">
                                            <span className={`w-36 ${i === 0 ? "font-semibold text-[#232629]" : "text-[#6a737c]"}`}>
                                                {toTitleCase(item.species_label)}
                                            </span>
                                            <div className="flex-1 h-1.5 bg-[#e3e6e8] rounded-full overflow-hidden">
                                                <div
                                                    // Top guess uses the Diet green, the other 4 use soft indigo (light and dark versions)
                                                    className={`h-full rounded-full ${i === 0 ? "bg-[#22a06b] dark:bg-[#3ccf8e]" : "bg-[#a5b4fc] dark:bg-[#7c87d9]"}`}
                                                    style={{ width: `${Math.max(item.confidence * 100, 1)}%` }}
                                                />
                                            </div>
                                            <span className="w-10 text-right text-[#9199a1]">
                                                {(item.confidence * 100).toFixed(1)}%
                                            </span>
                                        </div>
                                    ))}
                                </div>
                            )}
                        </div>

                        {/* Bird info tabs — Diet, Taxonomy, History, Plumage, Location */}
                        <div className="bg-white border border-[#e3e6e8] rounded-lg overflow-hidden">

                            {/* Tab button row */}
                            <div className="flex flex-wrap border-b border-[#e3e6e8] px-3">
                                {(["diet", "taxonomy", "history", "plumage", "migration"] as const).map(tab => (
                                    <button
                                        key={tab}
                                        onClick={() => setActiveTab(tab)}
                                        className={`px-3.5 py-3 text-base border-b-[3px] -mb-px transition-colors font-medium flex items-center gap-2 ${activeTab === tab
                                            ? `${TAB_COLORS[tab].line} text-[#232629] font-semibold`
                                            : "border-transparent text-[#6a737c] hover:text-[#232629]"
                                            }`}
                                    >
                                        {/* Small colored dot so each tab has its own color */}
                                        <span className={`w-2 h-2 rounded-full ${TAB_COLORS[tab].dot}`} />
                                        {tab === "diet" && "Diet"}
                                        {tab === "taxonomy" && "Family & Taxonomy"}
                                        {tab === "history" && "History"}
                                        {tab === "plumage" && "Plumage"}
                                        {tab === "migration" && "Location"}
                                    </button>
                                ))}
                            </div>

                            {/* Tab content */}
                            <div className="p-5">
                                {/* Colored heading for the open tab */}
                                <p className={`font-bold text-lg mb-4 ${TAB_COLORS[activeTab].text}`}>
                                    {TAB_HEADINGS[activeTab]}
                                </p>
                                {/* Diet tab — prey items as a table */}
                                {activeTab === "diet" && (() => {
                                    const bird = result.bird;
                                    const names = cleanPreyList(bird?.diet?.prey_common_names ?? bird?.diet?.top_prey ?? []);
                                    const classes: string[] = bird?.diet?.prey_classes ?? [];
                                    const pageSize = 10;
                                    const totalPages = Math.ceil(names.length / pageSize);
                                    const pageNames = names.slice(dietPage * pageSize, (dietPage + 1) * pageSize);
                                    return names.length > 0 ? (
                                        <div className="flex flex-col gap-3">
                                            <div className="overflow-x-auto rounded-lg border border-[#e3e6e8]">
                                                <table className="w-full text-base border-collapse">
                                                    <thead>
                                                        {/* Green header row to match the Diet tab */}
                                                        <tr className={TABLE_HEAD_COLORS.diet}>
                                                            <th className="px-4 py-3 text-left font-semibold border-b border-[#e3e6e8]">Food</th>
                                                            <th className="px-4 py-3 text-left font-semibold border-b border-[#e3e6e8]">Food Group<span className="block text-xs font-normal text-[#9199a1] mt-0.5">scientific class, like fish or insects</span></th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {pageNames.map((name, i) => {
                                                            const gi = dietPage * pageSize + i;
                                                            return (
                                                                <tr key={gi} className={gi % 2 === 0 ? "bg-white" : "bg-[#f8f9f9]"}>
                                                                    <td className="px-4 py-3 text-[#232629]">{name}</td>
                                                                    <td className="px-4 py-3 text-[#6a737c]">{classes[gi] ?? "—"}</td>
                                                                </tr>
                                                            );
                                                        })}
                                                    </tbody>
                                                </table>
                                            </div>
                                            {totalPages > 1 && (
                                                <div className="flex items-center gap-3 justify-end">
                                                    <button
                                                        onClick={() => setDietPage(p => Math.max(0, p - 1))}
                                                        disabled={dietPage === 0}
                                                        className="px-3 py-1 text-sm rounded border border-[#d6d9dc] bg-white text-[#232629] hover:bg-[#f1f2f3] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                                    >‹ Prev</button>
                                                    <span className="text-base text-[#9199a1]">{dietPage + 1} / {totalPages}</span>
                                                    <button
                                                        onClick={() => setDietPage(p => Math.min(totalPages - 1, p + 1))}
                                                        disabled={dietPage === totalPages - 1}
                                                        className="px-3 py-1 text-sm rounded border border-[#d6d9dc] bg-white text-[#232629] hover:bg-[#f1f2f3] disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                                    >Next ›</button>
                                                </div>
                                            )}
                                        </div>
                                    ) : (
                                        <p className="text-base text-[#9199a1] italic">No diet data available for this species.</p>
                                    );
                                })()}

                                {/* Family & Taxonomy tab — scientific classification */}
                                {activeTab === "taxonomy" && (() => {
                                    const bird = result.bird;
                                    const tax = bird?.taxonomy;
                                    const rows = [
                                        { label: "Class", definition: "The broadest grouping — all birds belong to the class Aves.", value: tax?.class, highlight: false },
                                        { label: "Order", definition: "A group of related families that share common ancestry.", value: tax?.order, highlight: false },
                                        { label: "Family", definition: "A group of closely related genera that share distinctive traits.", value: tax?.family, highlight: true },
                                        { label: "Genus", definition: "A group of closely related species sharing a common ancestor and many physical characteristics.", value: tax?.genus, highlight: true },
                                    ];
                                    return (
                                        <div className="flex flex-col gap-5">
                                            {/* Scientific name displayed prominently above the table */}
                                            <div className="bg-[#f8f9f9] rounded-lg px-5 py-4">
                                                <p className="text-xs font-semibold uppercase tracking-widest text-[#9199a1] mb-1">Scientific Name</p>
                                                <p className="text-xl italic text-[#232629] font-semibold">{bird?.scientific_name ?? "—"}</p>
                                                <p className="text-base text-[#9199a1] mt-1">Common name: {toTitleCase(result.prediction.species_label)}</p>
                                            </div>
                                            <div className="overflow-x-auto rounded-lg border border-[#e3e6e8]">
                                                <table className="w-full text-base border-collapse">
                                                    <thead>
                                                        {/* Purple header row to match the Family & Taxonomy tab */}
                                                        <tr className={TABLE_HEAD_COLORS.taxonomy}>
                                                            <th className="px-4 py-3 text-left font-semibold border-b border-[#e3e6e8] w-1/3">Level</th>
                                                            <th className="px-4 py-3 text-left font-semibold border-b border-[#e3e6e8]">Name</th>
                                                        </tr>
                                                    </thead>
                                                    <tbody>
                                                        {rows.map((row, i) => (
                                                            <tr key={i} className={i % 2 === 0 ? "bg-white" : "bg-[#f8f9f9]"}>
                                                                <td className="px-4 py-3">
                                                                    <p className="font-semibold text-[#232629]">{row.label}</p>
                                                                    <p className="text-base text-[#9199a1] mt-0.5">{row.definition}</p>
                                                                </td>
                                                                <td className="px-4 py-3 text-[#6a737c]">{row.value ?? "—"}</td>
                                                            </tr>
                                                        ))}
                                                    </tbody>
                                                </table>
                                            </div>
                                        </div>
                                    );
                                })()}

                                {/* History tab — Wikipedia extract split into paragraphs */}
                                {activeTab === "history" && (() => {
                                    const bird = result.bird;
                                    const extract: string = bird?.wikipedia?.extract ?? "";
                                    const paragraphs = extract.split("\n").map((p: string) => p.trim()).filter((p: string) => p.length > 0);
                                    return (
                                        <div className="flex flex-col gap-5">
                                            <div className="bg-[#f8f9f9] rounded-lg px-5 py-4">
                                                <p className="font-bold text-[#232629]">{toTitleCase(result.prediction.species_label)}</p>
                                                <p className="text-base text-[#9199a1] mt-0.5 italic">Wikipedia overview</p>
                                            </div>
                                            {paragraphs.length > 0 ? (
                                                <div className="flex flex-col gap-3">
                                                    {paragraphs.map((para: string, i: number) => (
                                                        <p key={i} className="text-base text-[#6a737c] leading-relaxed">{para}</p>
                                                    ))}
                                                </div>
                                            ) : (
                                                <p className="text-base text-[#9199a1] italic">No Wikipedia information available for this species.</p>
                                            )}
                                        </div>
                                    );
                                })()}

                                {/* Plumage tab — Hugging Face dataset photo gallery + description text */}
                                {activeTab === "plumage" && (() => {
                                    const sections: Record<string, string> = result.bird?.wikipedia?.sections ?? {};
                                    // Use Description first (covers appearance), fall back to Subspecies
                                    const text = sections["Description"] ?? sections["Subspecies"] ?? null;
                                    return (
                                        <div className="flex flex-col gap-5">
                                            {/* Plumage photo gallery — 4 Hugging Face dataset photos (photo 1 to 4).
                                                These never include the main bird photo shown in the result card. */}
                                            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 max-w-2xl">
                                                {[1, 2, 3, 4].map(n => (
                                                    <img
                                                        // The bird name is in the key so the photos reset for each new prediction
                                                        key={`${result.prediction.species_label}-${n}`}
                                                        src={`http://127.0.0.1:8000/bird/${encodeURIComponent(result.prediction.species_label)}/image?photo=${n}`}
                                                        alt={`Plumage photo ${n}`}
                                                        className="w-full aspect-square object-cover rounded-lg bg-[#e3e6e8]"
                                                        // If this bird has no photo with this number, hide the box instead of showing a broken image
                                                        onError={e => { e.currentTarget.style.display = "none"; }}
                                                    />
                                                ))}
                                            </div>
                                            {text ? (
                                                <div>
                                                    <p className="text-xs font-semibold uppercase tracking-widest text-[#9199a1] mb-2">Description</p>
                                                    <p className="text-base text-[#6a737c] leading-relaxed">
                                                        {(() => {
                                                            const words = text.split(/\s+/);
                                                            return words.length > 500
                                                                ? words.slice(0, 500).join(" ") + "…"
                                                                : text;
                                                        })()}
                                                    </p>
                                                </div>
                                            ) : (
                                                <p className="text-base text-[#9199a1] italic">No plumage description available for this species.</p>
                                            )}
                                        </div>
                                    );
                                })()}

                                {/* Location tab — movement pattern, top countries, and Tableau maps */}
                                {activeTab === "migration" && (() => {
                                    const bird = result.bird;
                                    const movement = bird?.conservation?.movement_patterns;
                                    const topCountries: { country: string; count: number }[] = bird?.migration?.top_countries ?? [];
                                    const totalSightings: number | null = bird?.migration?.total_sightings ?? null;
                                    return (
                                        <div className="flex flex-col gap-5">
                                            {/* Movement pattern + total sightings cards */}
                                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                                                <div className="bg-[#f8f9f9] rounded-lg px-5 py-4">
                                                    <p className="text-xs font-semibold uppercase tracking-widest text-[#9199a1] mb-0.5">Movement Pattern</p>
                                                    <p className="text-xs text-[#9199a1] mb-1">does it migrate, or stay in one area all year?</p>
                                                    <p className="font-bold text-[#232629] text-lg">{movement ?? "—"}</p>
                                                </div>
                                                <div className="bg-[#f8f9f9] rounded-lg px-5 py-4">
                                                    <p className="text-xs font-semibold uppercase tracking-widest text-[#9199a1] mb-1">Total Recorded Sightings</p>
                                                    <p className="font-bold text-[#232629] text-lg">
                                                        {totalSightings != null ? totalSightings.toLocaleString() : "—"}
                                                    </p>
                                                </div>
                                            </div>
                                            {/* Top countries ranked by sighting count */}
                                            {topCountries.length > 0 && (
                                                <div className="rounded-lg border border-[#e3e6e8] overflow-hidden">
                                                    <div className="bg-[#f8f9f9] px-4 py-2.5 border-b border-[#e3e6e8]">
                                                        <p className="font-semibold text-[#232629] text-base">Top Sighting Countries</p>
                                                    </div>
                                                    <div className="divide-y divide-[#e3e6e8]">
                                                        {topCountries.slice(0, 8).map((entry, i) => {
                                                            const max = topCountries[0]?.count ?? 1;
                                                            const pct = Math.round(((entry.count ?? 0) / max) * 100);
                                                            return (
                                                                <div key={i} className="px-4 py-2.5 flex items-center gap-3 bg-white">
                                                                    <span className="text-sm font-mono text-[#9199a1] w-4 shrink-0">{i + 1}</span>
                                                                    {/* Wider box for full country names; very long names wrap onto a second line */}
                                                                    <span className="text-base text-[#232629] w-56 shrink-0 leading-snug">{getCountryName(entry.country)}</span>
                                                                    <div className="flex-1 h-2 rounded-full bg-[#e3e6e8]">
                                                                        <div className="h-2 rounded-full bg-[#ffbc88]" style={{ width: `${pct}%` }} />
                                                                    </div>
                                                                    <span className="text-sm font-mono text-[#9199a1] w-14 text-right shrink-0">
                                                                        {(entry.count ?? 0).toLocaleString()}
                                                                    </span>
                                                                </div>
                                                            );
                                                        })}
                                                    </div>
                                                </div>
                                            )}
                                            {/* Tableau embeds for occurrence and trend data */}
                                            <div>
                                                <p className="text-base font-semibold text-[#232629] mb-2">Sightings Map</p>
                                                <TableauEmbed url={process.env.NEXT_PUBLIC_BIRD_OCCURRENCE!} title="Individual Bird Occurrence" height="500px" speciesFilter={result?.prediction?.species_label} />
                                            </div>
                                            <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
                                                <div>
                                                    <p className="text-base font-semibold text-[#232629] mb-2">Sightings by Month</p>
                                                    <TableauEmbed url={process.env.NEXT_PUBLIC_MONTHLY_SIGHTING_OVERTIME!} title="Monthly Sighting Over Time" height="400px" speciesFilter={result?.prediction?.species_label} />
                                                </div>
                                                <div>
                                                    <p className="text-base font-semibold text-[#232629] mb-2">Sightings by Year</p>
                                                    <TableauEmbed url={process.env.NEXT_PUBLIC_OBSERVATION_BY_YEAR!} title="Observation Trends by Year" height="400px" speciesFilter={result?.prediction?.species_label} />
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })()}

                            </div>
                        </div>
                    </>
                ) : (
                    // Empty state — shown before any prediction is made
                    <div className="bg-white border-2 border-dashed border-[#d6d9dc] rounded-lg p-16 text-center text-base text-[#6a737c]">
                        Choose a photo and select Identify Species to see the prediction.
                    </div>
                )}

                {/* What's next — always visible action cards.
                    Each card has its own colored left edge and title (light and dark versions).
                    The ! makes the edge color win over the dark mode border rule in globals.css. */}
                <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                    <div className="bg-white border border-[#e3e6e8] border-l-4 border-l-[#d9822b] dark:border-l-[#f0a35a]! rounded-lg p-4 flex flex-col gap-1.5 hover:shadow-md transition-all">
                        <span className="font-semibold text-base text-[#d9822b] dark:text-[#f0a35a]">Try Another Photo →</span>
                        <span className="text-base leading-relaxed text-[#6a737c]">Upload a different image and see if the model can identify another species.</span>
                        <button
                            onClick={() => { handleClear(); window.scrollTo({ top: 0, behavior: "smooth" }); }}
                            className="mt-2 self-start text-sm font-semibold text-[#232629] underline hover:no-underline"
                        >
                            Upload a New Photo
                        </button>
                    </div>
                    <Link href="/bird" className="bg-white border border-[#e3e6e8] border-l-4 border-l-[#1f8fb3] dark:border-l-[#4cbde0]! rounded-lg p-4 flex flex-col gap-1.5 hover:shadow-md transition-all">
                        <span className="font-semibold text-base text-[#1f8fb3] dark:text-[#4cbde0]">Look Up a Bird →</span>
                        <span className="text-base leading-relaxed text-[#6a737c]">Browse the list of all 525 species and dive into their full profile.</span>
                    </Link>
                    <Link href="/species" className="bg-white border border-[#e3e6e8] border-l-4 border-l-[#7c5cc4] dark:border-l-[#a88be6]! rounded-lg p-4 flex flex-col gap-1.5 hover:shadow-md transition-all">
                        <span className="font-semibold text-base text-[#7c5cc4] dark:text-[#a88be6]">Compare Species →</span>
                        <span className="text-base leading-relaxed text-[#6a737c]">Select up to 6 birds and compare their taxonomy, diet, and migration side by side.</span>
                    </Link>
                </div>

                {/* AI Prediction Disclaimer */}
                <div className="bg-[#fdf2d8] border border-[#e6d8a7] rounded-lg p-4 flex gap-3 items-start">
                    <span className="text-lg flex-none">⚠️</span>
                    <div>
                        <div className="font-semibold text-base text-[#232629] mb-1">AI Prediction Disclaimer</div>
                        <div className="text-base text-[#6a737c] leading-relaxed">
                            The AI can make mistakes. Double-check important results with a field guide or a bird expert.
                        </div>
                    </div>
                </div>

            </div>
        </main>
    );
}
