import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
    title: "Terms of Use | FitFight",
    description:
        "The rules for using FitFight, including the services it works with, such as Apple Health, WHOOP and Strava.",
    robots: { index: true, follow: true },
};

export default function TermsPage() {
    return (
        <main className="legal-page">
            <header className="legal-header">
                <Link className="brand" href="/" aria-label="FitFight home">
                    <span className="brand-mark">FF</span>
                    <span>FitFight</span>
                </Link>
                <nav className="legal-nav" aria-label="Legal and support">
                    <Link href="/privacy">Privacy</Link>
                    <Link href="/terms" aria-current="page">
                        Terms
                    </Link>
                    <Link href="/support">Support</Link>
                </nav>
            </header>

            <article className="legal-content">
                <p className="eyebrow">THE RULES, IN PLAIN LANGUAGE</p>
                <h1>Terms of Use</h1>
                <p className="legal-updated">Effective 21 October 2026</p>
                <p className="legal-intro">
                    These terms cover the FitFight iPhone app, the FitFight web
                    app, and fitfight.app. By using FitFight, you agree to them.
                    The <Link href="/privacy">Privacy Policy</Link> explains how
                    FitFight uses your data.
                </p>

                <section>
                    <h2>Your account</h2>
                    <p>
                        You sign in with Apple or Google and choose a username.
                        Keep your sign-in secure, and do not use someone
                        else&apos;s account. You can delete your account at any
                        time under{" "}
                        <strong>Profile → Settings → Delete account</strong>.
                    </p>
                    <p>
                        If you downloaded FitFight from the App Store,
                        Apple&apos;s standard Licensed Application End User
                        License Agreement also applies.
                    </p>
                </section>

                <section>
                    <h2>Fights and fair play</h2>
                    <p>
                        Fights are friendly challenges between people who chose
                        to join. Record your own activity honestly. Do not fake,
                        copy, or change data to win, and do not use another
                        person&apos;s device or account to add to your score.
                    </p>
                    <p>
                        The loser&apos;s action is a promise between friends.
                        FitFight does not enforce it, and nobody has to do
                        anything unsafe, illegal, or unwanted. FitFight is not
                        medical advice. Ask a doctor before you start a new
                        exercise routine, and stop if you feel pain or unwell.
                    </p>
                </section>

                <section>
                    <h2>What you post</h2>
                    <p>
                        You keep the rights to the photos, videos, and words you
                        post. You allow FitFight to store them and show them to
                        the people you share them with, only to run FitFight. Do
                        not post anything illegal, hateful, or private to
                        someone else, or anything you do not have the right to
                        share. We may remove content, or suspend an account,
                        that breaks these terms.
                    </p>
                </section>

                <section id="third-party-services">
                    <h2>Services from other companies</h2>
                    <p>
                        FitFight works with services that other companies run:
                        Apple (Sign in with Apple, Apple Health, and the App
                        Store), Google sign-in, WHOOP, and Strava. When you
                        connect one of them, its own terms and privacy policy
                        also apply to your use of it. FitFight is not made,
                        sponsored, or endorsed by these companies, and they are
                        not responsible for FitFight.
                    </p>
                    <p>
                        Scores and charts depend on the data these services and
                        your devices send. FitFight shows that data as it
                        receives it and cannot promise that it is complete,
                        accurate, or on time.
                    </p>
                </section>

                <section id="no-warranty">
                    <h2>No warranty</h2>
                    <p>
                        FitFight is provided &quot;as is&quot; and &quot;as
                        available&quot;. To the fullest extent the law allows,
                        FitFight and the providers of the services it works
                        with, including Strava, Inc., disclaim all warranties,
                        express or implied, including warranties of
                        merchantability, fitness for a particular purpose,
                        accuracy, and non-infringement. Neither FitFight nor
                        those providers promise that FitFight, or the data they
                        supply to it, will be available, uninterrupted, or free
                        of errors.
                    </p>
                </section>

                <section>
                    <h2>Limits on liability</h2>
                    <p>
                        To the fullest extent the law allows, neither FitFight
                        nor the providers of the services it works with,
                        including Strava, Inc., are liable for any indirect,
                        incidental, special, or consequential damages, or for
                        any loss of data, that comes from your use of FitFight
                        or of their data in FitFight. Nothing in these terms
                        limits rights that the law of your country gives you and
                        does not allow a contract to remove.
                    </p>
                </section>

                <section>
                    <h2>Changes and ending</h2>
                    <p>
                        We may change these terms when FitFight changes. The
                        effective date above shows the current version. We may
                        change or stop a feature, for example a connection to
                        another service when that service ends FitFight&apos;s
                        access. You can stop using FitFight and delete your
                        account at any time.
                    </p>
                </section>

                <section>
                    <h2>Contact</h2>
                    <p>
                        Questions about these terms can be sent to{" "}
                        <a href="mailto:marc@marclamy.com?subject=FitFight%20terms">
                            marc@marclamy.com
                        </a>
                        .
                    </p>
                </section>
            </article>

            <footer className="legal-footer">
                <span>© 2026 FitFight</span>
                <Link href="/privacy">Privacy Policy</Link>
                <Link href="/support">Support</Link>
                <a href="/terms?lang=fr" hrefLang="fr" lang="fr">
                    Français
                </a>
            </footer>
        </main>
    );
}
