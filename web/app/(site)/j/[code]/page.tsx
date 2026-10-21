import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { InviteDownload } from "@/components/testflight-invite";
import { appDownload } from "@/lib/releases/app-download";
import { isJoinCode, normalizeJoinCode } from "@/lib/domain/fights/join-code";
import { joinCodeCountsStrava } from "@/lib/supabase/queries/join-fight-supabase-query";

export const metadata: Metadata = {
    title: "Join a fight | FitFight",
    description:
        "Open this invite link in FitFight to join, even if the fight is private.",
    robots: { index: false, follow: false },
};

export default async function JoinPage({
    params,
}: {
    params: Promise<{ code: string }>;
}) {
    const { code } = await params;
    const display = normalizeJoinCode(code);
    if (!isJoinCode(display)) notFound();
    // A Fight that counts Strava shows totals only to people its creator invited by username.
    const strava = await joinCodeCountsStrava(display);

    return (
        <main className="legal-page">
            <header className="legal-header">
                <Link className="brand" href="/" aria-label="FitFight home">
                    <span className="brand-mark">FF</span>
                    <span>FitFight</span>
                </Link>
            </header>
            <article className="legal-content">
                <p className="eyebrow">JOIN A FIGHT</p>
                {strava ? (
                    <>
                        <h1>This Fight counts Strava activities</h1>
                        <p className="legal-intro">
                            This Fight counts Strava activities. Ask its creator
                            to invite your username.
                        </p>
                    </>
                ) : (
                    <>
                        <h1>Open this fight in FitFight</h1>
                        <p className="legal-intro">
                            Code <strong>{display}</strong>. Open this invite link in
                            FitFight to join, even if the fight is private. Scores stay
                            in the app.
                        </p>
                    </>
                )}
                <InviteDownload {...appDownload()} language="en" />
            </article>
            <footer className="legal-footer">
                <span>© 2026 FitFight</span>
                <a href={`/j/${display}?lang=fr`} hrefLang="fr" lang="fr">
                    Français
                </a>
            </footer>
        </main>
    );
}
