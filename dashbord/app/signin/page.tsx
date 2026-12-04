"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { signIn, signOut, signUp, useCurrentUser } from "@/lib/auth";

// Month names for the optional birthday picker (index 0 = January)
const MONTHS = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
];

// Shared Tailwind classes for every text box on this page
const INPUT_CLASS =
    "w-full px-3 py-2 border border-[#d6d9dc] rounded bg-white text-[#232629] text-base focus:outline-none focus:border-[#ffbc88]";

// Shared Tailwind classes for every field label on this page
const LABEL_CLASS = "block text-sm font-semibold text-[#232629] mb-1";

// Same name rule as the API: letters, with single spaces, hyphens or apostrophes between them
const NAME_RULE = /^[A-Za-z]+([ '’-][A-Za-z]+)*$/;

// The sign-in page: one card that switches between "Sign in" and "Create account"
export default function SignInPage() {
    const router = useRouter();

    // Which form is showing
    const [mode, setMode] = useState<"signin" | "signup">("signin");


    // Which create-account step is showing: 1 = About you, 2 = Your account
    const [step, setStep] = useState<1 | 2>(1);

    // Who is signed in (null = guest). Updates by itself when someone signs in or out.
    // "checked" is true once the first check with the API has finished.
    const { user, checked } = useCurrentUser();

    // True right after an account is made (shows the congratulations screen)
    const [signedUp, setSignedUp] = useState(false);

    // True while waiting for the API
    const [loading, setLoading] = useState(false);

    // Problems to show under the form (from the browser checks or the API)
    const [errors, setErrors] = useState<string[]>([]);

    // Sign-in form values
    const [login, setLogin] = useState("");
    const [password, setPassword] = useState("");

    // Extra values for the create-account form
    const [username, setUsername] = useState("");
    const [email, setEmail] = useState("");
    const [firstName, setFirstName] = useState("");
    const [lastName, setLastName] = useState("");
    const [confirmPassword, setConfirmPassword] = useState("");
    const [birthMonth, setBirthMonth] = useState("");
    const [birthDay, setBirthDay] = useState("");

    // Switches between the two forms and clears old error messages
    // Empties every box on both forms
    function clearForms() {
        setLogin("");
        setPassword("");
        setUsername("");
        setEmail("");
        setFirstName("");
        setLastName("");
        setConfirmPassword("");
        setBirthMonth("");
        setBirthDay("");
    }

    // Every time the page opens, start with empty boxes
    useEffect(() => {
        clearForms();
    }, []);

    // Switches between the two forms, clears old error messages and empties the boxes
    function switchMode(next: "signin" | "signup") {
        setMode(next);
        setStep(1);
        setErrors([]);
        clearForms();
    }

    // Sends the sign-in form; on success goes to the home page
    async function handleSignIn(e: React.FormEvent) {
        e.preventDefault();
        setLoading(true);
        const problems = await signIn(login.trim(), password);
        setLoading(false);
        if (problems.length > 0) {
            setErrors(problems);
            return;
        }
        // Signed in: empty the boxes so nothing is left behind, then go home
        clearForms();
        router.push("/");
    }

    // Sends the create-account form; on success the user is signed in and goes home
    async function handleSignUp(e: React.FormEvent) {
        e.preventDefault();

        // Step 1 (About you): check the names, then move on to step 2.
        // The browser already checked that the required boxes are filled in and the email looks right.
        if (step === 1) {
            const problems: string[] = [];
            const nameRule = "can only use letters, spaces, hyphens (-) and apostrophes (').";
            if (!NAME_RULE.test(firstName.trim())) problems.push(`First name ${nameRule}`);
            if (!NAME_RULE.test(lastName.trim())) problems.push(`Last name ${nameRule}`);
            if (problems.length > 0) {
                setErrors(problems);
                return;
            }
            setErrors([]);
            setStep(2);
            return;
        }

        // Browser-side check: both password boxes must match (the API checks the rest)
        if (password !== confirmPassword) {
            setErrors(["The two passwords do not match."]);
            return;
        }

        setLoading(true);
        const problems = await signUp({
            username: username.trim(),
            email: email.trim(),
            password,
            first_name: firstName.trim(),
            last_name: lastName.trim(),
            // Empty birthday boxes are sent as null (birthday is optional)
            birth_month: birthMonth ? Number(birthMonth) : null,
            birth_day: birthDay ? Number(birthDay) : null,
        });
        setLoading(false);
        if (problems.length > 0) {
            setErrors(problems);
            return;
        }
        // Account made: show the congratulations screen
        setSignedUp(true);
    }

    // "Sign in" button on the congratulations screen:
    // goes back to the Sign in tab with the new username already filled in
    // "Sign in" button on the congratulations screen:
    // empties the forms, then opens the Sign in tab with the new username filled in
    function goToSignIn() {
        const newUsername = username.trim();
        setSignedUp(false);
        switchMode("signin");
        setLogin(newUsername);
    }

    // "Sign out" button on the signed-in message: signs out everywhere,
    // then the page shows an empty Sign in form
    async function handleSignOut() {
        setLoading(true);
        await signOut();
        setLoading(false);
        switchMode("signin");
    }

    return (
        <main className="relative overflow-hidden flex-1 min-w-0 flex justify-center items-start p-6 bg-linear-to-b from-[#dff1ff] via-[#fdf2d8] to-[#ffd9b8] dark:from-[#0f1626] dark:via-[#1f2440] dark:to-[#a5582f]">
            {/* Sky, clouds, birds and hills behind the card */}
            <SkyBackground />
            <div
                className="relative z-10 w-full max-w-[440px] bg-white border border-[#e3e6e8] rounded-lg p-6 shadow-sm mt-6"
                style={{ borderTop: "3px solid #ffbc88" }}
            >
                {!checked ? (
                    // ----- Still asking the API who is signed in -----
                    <p className="text-base text-[#9199a1]">Loading…</p>
                ) : user ? (
                    // ----- Already signed in: message plus Sign out -----
                    <div className="flex flex-col items-center text-center gap-3 py-2">
                        {/* Your cockatiel logo from public/logo_head.svg */}
                        <Image src="/logo_head.svg" alt="AvianVision logo" width={72} height={72} className="h-[72px] w-[72px]" unoptimized />
                        <h1 className="text-xl font-bold text-[#232629]">You're signed in</h1>
                        <p className="text-base text-[#6a737c]">
                            Signed in as <span className="font-semibold text-[#232629]">{user.username}</span>.
                        </p>
                        {/* The two choices: sign out, or go to the home page */}
                        <div className="flex flex-col sm:flex-row gap-3 w-full mt-2">
                            <button
                                type="button"
                                onClick={handleSignOut}
                                disabled={loading}
                                className="flex-1 px-4 py-2 bg-[#ffbc88] text-[#232629] font-semibold text-base rounded hover:bg-[#ff9f5a] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {loading ? "Please wait…" : "Sign out"}
                            </button>
                            <button
                                type="button"
                                onClick={() => router.push("/")}
                                className="flex-1 px-4 py-2 border border-[#d6d9dc] bg-white text-[#232629] font-semibold text-base rounded hover:bg-[#f1f2f3] transition-colors"
                            >
                                Go to home page
                            </button>
                        </div>
                    </div>
                ) : signedUp ? (
                    // ----- Account made: congratulations screen -----
                    <div className="flex flex-col items-center text-center gap-3 py-2">
                        {/* Your cockatiel logo from public/logo_head.svg */}
                        <Image src="/logo_head.svg" alt="AvianVision logo" width={72} height={72} className="h-[72px] w-[72px]" unoptimized />
                        <h1 className="text-xl font-bold text-[#232629]">
                            Congratulations, {firstName.trim()}!
                        </h1>
                        <p className="text-base text-[#6a737c]">
                            Your AvianVision account is ready.
                        </p>
                        {/* The two choices: sign in now, or go to the home page */}
                        <div className="flex flex-col sm:flex-row gap-3 w-full mt-2">
                            <button
                                type="button"
                                onClick={goToSignIn}
                                className="flex-1 px-4 py-2 bg-[#ffbc88] text-[#232629] font-semibold text-base rounded hover:bg-[#ff9f5a] transition-colors"
                            >
                                Sign in
                            </button>
                            <button
                                type="button"
                                onClick={() => router.push("/")}
                                className="flex-1 px-4 py-2 border border-[#d6d9dc] bg-white text-[#232629] font-semibold text-base rounded hover:bg-[#f1f2f3] transition-colors"
                            >
                                Go to home page
                            </button>
                        </div>
                    </div>
                ) : (
                    <>
                        {/* ----- Card header: logo, title and a short line under it ----- */}
                        <div className="flex items-center gap-3 mb-5">
                            <Image src="/logo_head.svg" alt="AvianVision logo" width={56} height={56} className="h-[56px] w-[56px]" unoptimized />
                            <div>
                                <h1 className="text-xl font-bold text-[#232629]">
                                    {mode === "signin" ? "Sign in" : "Create account"}
                                </h1>
                                <p className="text-sm text-[#6a737c]">
                                    {mode === "signin"
                                        ? "Welcome back, birder."
                                        : `Step ${step} of 2: ${step === 1 ? "About you" : "Your account"}`}
                                </p>
                            </div>
                        </div>
                        {/* Progress bar for the 2 create-account steps */}
                        {mode === "signup" && (
                            <div className="flex gap-1.5 mb-5 -mt-2">
                                <span className="flex-1 h-1.5 rounded bg-[#ffbc88]" />
                                <span className={`flex-1 h-1.5 rounded ${step === 2 ? "bg-[#ffbc88]" : "bg-[#e3e6e8]"}`} />
                            </div>
                        )}
                        {mode === "signin" ? (
                            // ----- Sign-in form -----
                            <form onSubmit={handleSignIn} className="flex flex-col gap-4">
                                <div>
                                    <label className={LABEL_CLASS} htmlFor="login">Username or email</label>
                                    <input id="login" className={INPUT_CLASS} value={login}
                                        onChange={e => setLogin(e.target.value)} autoComplete="username" required />
                                </div>
                                <div>
                                    <label className={LABEL_CLASS} htmlFor="password">Password</label>
                                    <input id="password" type="password" className={INPUT_CLASS} value={password}
                                        onChange={e => setPassword(e.target.value)} autoComplete="current-password" required />
                                </div>
                                <ErrorList errors={errors} />
                                <SubmitButton loading={loading} label="Sign in" />
                                {/* Switches to the create-account form */}
                                <p className="text-sm text-[#6a737c]">
                                    New here?{" "}
                                    <button type="button" onClick={() => switchMode("signup")} className="font-semibold text-blue-600 hover:underline">
                                        Create an account
                                    </button>
                                </p>
                            </form>
                        ) : (
                            // ----- Create-account form (2 steps) -----
                            <form onSubmit={handleSignUp} className="flex flex-col gap-4">
                                {/* Explains the red stars on the labels */}
                                <p className="text-sm text-[#6a737c]"><RequiredStar /> Required</p>

                                {step === 1 ? (
                                    // ----- Step 1: About you (names, email, birthday) -----
                                    <>
                                        <div className="grid grid-cols-2 gap-3">
                                            <div>
                                                <label className={LABEL_CLASS} htmlFor="first">First name <RequiredStar /></label>
                                                <input id="first" className={INPUT_CLASS} value={firstName}
                                                    onChange={e => setFirstName(e.target.value)} autoComplete="given-name" required />
                                            </div>
                                            <div>
                                                <label className={LABEL_CLASS} htmlFor="last">Last name <RequiredStar /></label>
                                                <input id="last" className={INPUT_CLASS} value={lastName}
                                                    onChange={e => setLastName(e.target.value)} autoComplete="family-name" required />
                                            </div>
                                        </div>
                                        {/* Name rules, so people know them before they get an error */}
                                        <p className="text-sm text-[#9199a1] -mt-2">
                                            Names can use letters, spaces, hyphens (-) and apostrophes (').
                                        </p>
                                        <div>
                                            <label className={LABEL_CLASS} htmlFor="email">Email <RequiredStar /></label>
                                            <input id="email" type="email" className={INPUT_CLASS} value={email}
                                                onChange={e => setEmail(e.target.value)} autoComplete="email" required />
                                        </div>

                                        {/* Optional birthday: month and day only, no year */}
                                        <div>
                                            <span className={LABEL_CLASS}>Birthday (optional)</span>
                                            <div className="grid grid-cols-2 gap-3">
                                                <select className={INPUT_CLASS} value={birthMonth}
                                                    onChange={e => setBirthMonth(e.target.value)} aria-label="Birth month">
                                                    <option value="">Month</option>
                                                    {MONTHS.map((name, i) => (
                                                        <option key={name} value={i + 1}>{name}</option>
                                                    ))}
                                                </select>
                                                <input type="number" min={1} max={31} placeholder="Day" className={INPUT_CLASS}
                                                    value={birthDay} onChange={e => setBirthDay(e.target.value)} aria-label="Birth day" />
                                            </div>
                                        </div>
                                    </>
                                ) : (
                                    // ----- Step 2: Your account (username and password) -----
                                    <>
                                        <div>
                                            <label className={LABEL_CLASS} htmlFor="username">Username <RequiredStar /></label>
                                            <input id="username" className={INPUT_CLASS} value={username}
                                                onChange={e => setUsername(e.target.value)} autoComplete="username" required />
                                            {/* Username rules */}
                                            <p className="text-sm text-[#9199a1] mt-1">
                                                Letters, numbers and _ only (no spaces or symbols).
                                            </p>
                                        </div>
                                        <div>
                                            <label className={LABEL_CLASS} htmlFor="new-password">Password <RequiredStar /></label>
                                            <input id="new-password" type="password" className={INPUT_CLASS} value={password}
                                                onChange={e => setPassword(e.target.value)} autoComplete="new-password" required />
                                            {/* Password rules, so people know them before they get an error */}
                                            <p className="text-sm text-[#9199a1] mt-1">
                                                At least 8 characters, with 1 lowercase letter, 1 number and 1 special character (# $ % ^ &amp; * ! @).
                                            </p>
                                        </div>
                                        <div>
                                            <label className={LABEL_CLASS} htmlFor="confirm-password">Confirm password <RequiredStar /></label>
                                            <input id="confirm-password" type="password" className={INPUT_CLASS} value={confirmPassword}
                                                onChange={e => setConfirmPassword(e.target.value)} autoComplete="new-password" required />
                                        </div>
                                    </>
                                )}

                                <ErrorList errors={errors} />

                                {/* Bottom row: step 1 has "I have an account" + Next, step 2 has Back + Create account */}
                                <div className="flex items-center justify-between gap-3">
                                    {step === 1 ? (
                                        <button type="button" onClick={() => switchMode("signin")}
                                            className="text-sm font-semibold text-blue-600 hover:underline">
                                            I have an account
                                        </button>
                                    ) : (
                                        <button type="button" onClick={() => { setErrors([]); setStep(1); }}
                                            className="px-4 py-2 border border-[#d6d9dc] bg-white text-[#232629] font-semibold text-base rounded hover:bg-[#f1f2f3] transition-colors">
                                            Back
                                        </button>
                                    )}
                                    <SubmitButton loading={loading} label={step === 1 ? "Next" : "Create account"} />
                                </div>
                            </form>
                        )}
                    </>
                )}
            </div>
        </main>
    );
}

// Shows each problem from the browser check or the API as its own red line
function ErrorList({ errors }: { errors: string[] }) {
    if (errors.length === 0) return null;
    return (
        <ul className="flex flex-col gap-1">
            {errors.map((message, i) => (
                <li key={i} className="text-sm text-red-600 font-medium">{message}</li>
            ))}
        </ul>
    );
}

// The orange submit button, matching "Identify Species" on the predict page
function SubmitButton({ loading, label }: { loading: boolean; label: string }) {
    return (
        <button
            type="submit"
            disabled={loading}
            className="px-4 py-2 bg-[#ffbc88] text-[#232629] font-semibold text-base rounded hover:bg-[#ff9f5a] transition-colors disabled:opacity-50 disabled:cursor-not-allowed"
        >
            {loading ? "Please wait…" : label}
        </button>
    );
}

// The red * shown after a required field's label on the create-account form
function RequiredStar() {
    return <span className="text-red-600 ml-0.5" aria-hidden="true">*</span>;
}

// Where each flying bird sits in the sky: [x, y, size]
const SKY_BIRDS = [[90, 220, 2], [150, 250, 1.4], [820, 90, 2.2], [880, 120, 1.5], [760, 260, 1.2], [240, 330, 1.1]];

// Where each star sits in the night sky: [x, y]
const SKY_STARS = [[60, 40], [130, 70], [300, 30], [380, 90], [450, 50], [560, 25], [620, 80], [700, 40],
[950, 60], [980, 180], [40, 150], [330, 170], [600, 150], [910, 250], [520, 110], [260, 120]];

// The sign-in page background: clouds, flying birds and warm hills.
// Light mode is a day sky; dark mode turns it into an evening sky.
function SkyBackground() {
    return (
        <svg
            className="absolute inset-0 w-full h-full pointer-events-none"
            viewBox="0 0 1000 560"
            preserveAspectRatio="xMidYMax slice"
            aria-hidden="true"
        >
            {/* Clouds (almost invisible at night) */}
            <g className="fill-white opacity-80 dark:opacity-5">
                <ellipse cx="160" cy="110" rx="90" ry="26" />
                <ellipse cx="220" cy="95" rx="60" ry="24" />
                <ellipse cx="820" cy="150" rx="100" ry="28" />
                <ellipse cx="760" cy="135" rx="55" ry="22" />
            </g>

            {/* Stars and moon: hidden in light mode, shown in dark mode */}
            <g className="hidden dark:inline">
                {SKY_STARS.map(([x, y], i) => (
                    <circle key={i} cx={x} cy={y} r={i % 3 ? 1.6 : 2.4} fill="#ffffff" opacity={i % 2 ? 0.5 : 0.85} />
                ))}
                <circle cx="640" cy="170" r="24" fill="#fdf6d8" opacity="0.9" />
            </g>

            {/* Flying birds: blue in the day, soft peach at night */}
            <g className="fill-[#2d6fa9] opacity-55 dark:fill-[#ffd9b8] dark:opacity-50">
                {SKY_BIRDS.map(([x, y, size], i) => (
                    <path key={i} transform={`translate(${x} ${y}) scale(${size})`}
                        d="M0 0 Q6 -6 12 0 Q18 -6 24 0 Q18 -3 12 2 Q6 -3 0 0Z" />
                ))}
            </g>

            {/* Two rolling hills along the bottom */}
            <path className="fill-[#ffbc88] opacity-55 dark:fill-[#3b2a2a] dark:opacity-100"
                d="M0 470 Q250 400 500 450 T1000 430 V560 H0Z" />
            <path className="fill-[#ff9f5a] opacity-45 dark:fill-[#22191c] dark:opacity-100"
                d="M0 510 Q300 460 600 505 T1000 490 V560 H0Z" />
        </svg>
    );
}
