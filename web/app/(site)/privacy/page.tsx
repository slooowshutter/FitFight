import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
    title: "Privacy Policy | FitFight",
    description:
        "How FitFight collects, uses, shares, and deletes account, Fight, Apple Health, WHOOP, and Strava data.",
    robots: { index: true, follow: true },
};

export default function PrivacyPage() {
    return (
        <main className="legal-page">
            <header className="legal-header">
                <Link className="brand" href="/" aria-label="FitFight home">
                    <span className="brand-mark">FF</span>
                    <span>FitFight</span>
                </Link>
                <nav className="legal-nav" aria-label="Legal and support">
                    <Link href="/privacy" aria-current="page">
                        Privacy
                    </Link>
                    <Link href="/terms">Terms</Link>
                    <Link href="/support">Support</Link>
                </nav>
            </header>

            <article className="legal-content">
                <p className="eyebrow">YOUR DATA, IN PLAIN LANGUAGE</p>
                <h1>Privacy Policy</h1>
                <p className="legal-updated">Effective 21 October 2026</p>
                <p className="legal-intro">
                    FitFight lets named participants compete in private Fights
                    on Steps, on distance from Apple Health, or, for a small
                    test group, on activities from Strava. This policy explains
                    the data used by the FitFight iPhone app, its web app, and
                    its support website.
                </p>

                <section>
                    <h2>Data we collect</h2>
                    <ul>
                        <li>
                            <strong>Account data:</strong> your Apple or Google
                            account identifier, email address (which may be an
                            Apple private relay address), name and profile image
                            when your sign-in provider supplies them, your
                            FitFight username, chosen companion and optional
                            custom description, and an encrypted server-only
                            Apple credential used to disconnect Sign in with
                            Apple when you delete your account.
                        </li>
                        <li>
                            <strong>Referrals:</strong> a random sharing code
                            and the accounts of the person referring and the
                            person referred, with the time the referral was
                            recorded. We use this to understand who brings
                            friends to FitFight. These relationships stay
                            private and are removed when either account is
                            deleted.
                        </li>
                        <li>
                            <strong>Fight data:</strong> the usernames invited
                            to a Fight, its title, action and duration,
                            membership status, aggregate scores, rank, and
                            timestamps.
                        </li>
                        <li>
                            <strong>Apple Health:</strong> with your permission,
                            FitFight reads Step Count and other movement types
                            (energy, distance, exercise, stand, flights, and
                            workouts). It uploads Apple-merged daily totals
                            across the history you allow FitFight to read,
                            exact Fight-window Steps totals and chart
                            checkpoints, workout summaries, and explicit
                            workout deletion IDs. Steps score Steps Fights, and
                            daily walking and running, cycling, or swimming
                            distance scores distance Fights. Other activity
                            stays private to your account.
                        </li>
                        <li>
                            <strong>WHOOP:</strong> if you connect WHOOP, your
                            WHOOP user ID and the strain, recovery, sleep,
                            workout, heart rate, and body measurement data WHOOP
                            shares with FitFight. See WHOOP below.
                        </li>
                        <li>
                            <strong>Strava:</strong> if you connect Strava, your
                            Strava athlete ID and the profile, activity, and
                            training data Strava shares with FitFight, never GPS
                            maps or where you live. See Strava below.
                        </li>
                        <li>
                            <strong>Photos, videos, and posts:</strong> your
                            optional profile photo, Fight posts, photos and
                            videos, comments, and emoji reactions. Posts are
                            shared with members of the Fights you select. The
                            Public label on a post means all selected Fights,
                            not an open internet page. Public Fights have join
                            details visible to other signed-in users before they
                            join.
                        </li>
                        <li>
                            <strong>Bugs and feature requests:</strong> the
                            title, details, votes, and comments, optional
                            photos, videos, and files you post on the in-app
                            board, shown to other signed-in FitFight Users with
                            your username. Reports also include app and device
                            information to help investigate a problem.
                        </li>
                        <li>
                            <strong>Notifications:</strong> when you allow push
                            notifications, an encrypted Apple push device token,
                            language, permission status, and your notification
                            preferences. Apple delivers enabled Fight reminders
                            and post, comment, reaction, and daily-status alerts
                            to your device.
                        </li>
                        <li>
                            <strong>Support and operations:</strong> messages
                            you send to support and limited server logs such as
                            request time, IP address, device or browser
                            information, and error details needed to keep the
                            service secure and working. Private sync diagnostics
                            also record when each sync ran, whether it started
                            when you opened the app or in the background, how
                            long Apple Health reads and network requests take,
                            their success or failure, app version, and request
                            sizes. These timing records
                            contain no Steps values or raw Health samples and
                            are not shared with other participants.
                        </li>
                    </ul>
                </section>

                <section>
                    <h2>Apple Health</h2>
                    <p>
                        Apple Health access is read-only. FitFight uploads the
                        supported individual activity samples you allow, with
                        their HealthKit IDs, times, values, units, source name,
                        source app identifier, source version, device model when
                        available, and selected sync identifiers. It also stores
                        merged daily totals, workout summaries, and explicit
                        record deletions. FitFight does not read GPS routes or
                        heart rate from Apple Health. Sync checkpoints stay on
                        your phone. Raw
                        samples are private and never added to Apple&apos;s
                        merged Steps score or shown to Fight participants.
                    </p>
                    <p>
                        Participants in the same private Fight can see each
                        other&apos;s username, aggregate Steps or distance
                        total for the Fight, relevant daily totals shown in the
                        Fight chart, rank, Fight title, Fight action, and
                        duration.
                        They never receive another participant&apos;s raw Apple
                        Health samples. Daily Steps beyond the Fight are shared
                        only through the separate choices described below.
                    </p>
                </section>

                <section id="whoop">
                    <h2>WHOOP</h2>
                    <p>
                        Connecting WHOOP is optional. You start it under Profile
                        → Settings → Connectors → WHOOP and sign in to WHOOP to
                        approve access. By connecting, you agree to this Privacy
                        Policy.
                    </p>
                    <p>
                        FitFight then reads everything the WHOOP API offers for
                        your account: your WHOOP user ID; daily cycles (strain,
                        calories, average and maximum heart rate, and steps);
                        recovery (recovery score, resting heart rate, heart rate
                        variability, blood oxygen, and skin temperature); sleep
                        (sleep performance, consistency, efficiency, time in
                        each stage, disturbances, respiratory rate, and sleep
                        need); workouts (sport, start and end times, strain,
                        heart rate, heart rate zones, calories, distance, and
                        elevation); and body measurements (height, weight, and
                        maximum heart rate). It copies your full WHOOP history
                        when you connect, then checks for new data every hour
                        and whenever WHOOP tells us something changed.
                    </p>
                    <p>
                        Fight Steps still come only from Apple Health. We may
                        show your WHOOP stats to you and to the people you
                        fight. We do not sell WHOOP data, use it for
                        advertising, or use it to train automated models. Your
                        WHOOP login tokens are stored encrypted on our server.
                    </p>
                    <p>
                        We keep WHOOP data, including past history, while your
                        account exists. You can ask support to delete your WHOOP
                        data at any time, and deleting your account deletes it.
                        If WHOOP ends FitFight&apos;s access to its API, we
                        delete WHOOP data as WHOOP&apos;s terms require.
                    </p>
                </section>

                <section id="strava">
                    <h2>Strava</h2>
                    <p>
                        Connecting Strava is optional, and for now only people
                        in a small test group can connect. You start it under
                        Profile → Settings → Connectors → Strava, sign in to
                        Strava, and approve access. Before you connect, the app
                        shows you these five points. By connecting, you agree to
                        this Privacy Policy and to the{" "}
                        <Link href="/terms">Terms of Use</Link>.
                    </p>
                    <ul>
                        <li>
                            <strong>What FitFight copies:</strong> your Strava
                            athlete ID and profile, your totals and training
                            zones, clubs, gear, your routes and starred segments,
                            and every activity. That means a summary of every
                            activity, plus full detail for recent ones and for
                            those inside a Fight: laps, splits, best efforts,
                            calories, and second-by-second heart rate, power,
                            and cadence. FitFight never copies GPS maps, route
                            lines or start points, where you live, or the names
                            of other athletes in kudos and comments.
                        </li>
                        <li>
                            <strong>How:</strong> through Strava&apos;s official
                            API, when you connect, each time you save or change
                            an activity on Strava, and by checking Strava once a
                            day. Your Strava login tokens are stored encrypted
                            on our server.
                        </li>
                        <li>
                            <strong>Who sees it:</strong> only you, unless you
                            share a Fight total, as described below.
                        </li>
                        <li>
                            <strong>How to stop:</strong> tap Disconnect Strava
                            under Profile → Settings → Connectors → Strava, or
                            remove FitFight in Strava&apos;s settings. FitFight
                            then stops reading Strava. When you disconnect in
                            FitFight, it also asks Strava to end its access.
                        </li>
                        <li>
                            <strong>Deleting:</strong> Disconnect stops FitFight
                            from reading Strava. What FitFight already copied
                            stays in your FitFight account until you delete your
                            account. Deleting your account deletes that data,
                            and the app confirms when your account is deleted.
                        </li>
                    </ul>
                    <p>
                        <strong>Sharing in a Fight.</strong> A Fight can count
                        Strava activities, for example total ride distance for
                        one week. Only people invited by username can join these
                        Fights: there is no join code or link. Your Fight total,
                        daily progress, and place are shown to that Fight&apos;s
                        members, the people who joined it, and only after you
                        tap Share and start or Share and join under a sentence
                        that says so. People who are only invited, declined, or
                        left see names only. Members never see your activities,
                        their titles, routes, or maps. Only activities you share
                        with Everyone or Followers on Strava count. Activities
                        set to Only You never count and are never shown to
                        anyone else.
                    </p>
                    <p>
                        Tap Stop sharing in the Fight&apos;s details at any
                        time. The other members then see &quot;Not
                        sharing&quot;, and you can no longer win that Fight. If
                        you disconnect Strava during a Fight, they see
                        &quot;Disconnected&quot; instead. We record when you
                        shared or stopped, and the words you saw. When a total
                        includes data from a Garmin device, the Fight says so,
                        as Garmin requires.
                    </p>
                    <p>
                        <strong>How we use it.</strong> FitFight uses Strava
                        data only to show you your own Strava activities and to
                        score the Fights you share it in. It never appears on
                        profiles, records, or rivalries, in the Feed, in
                        notifications, or in daily-status messages. Session
                        recordings pause on screens that show it, and analytics
                        events never contain it. We never use Strava data to
                        train or feed automated models, for analytics, for
                        advertising, or to charge you, and we never sell it.
                    </p>
                    <p>
                        <strong>How long we keep it.</strong> We keep Strava
                        data while your FitFight account exists, including after
                        you disconnect. An activity you set to Only You stops
                        counting. When you delete an activity on Strava,
                        FitFight stops counting it and keeps its copy, marked as
                        removed. If that happens after a Fight is final, your
                        number leaves that Fight and the places stay. If Strava
                        ends FitFight&apos;s access to its API, FitFight stops
                        reading Strava, and we handle the Strava data we hold as
                        Strava&apos;s terms require.
                    </p>
                </section>

                <section id="profiles">
                    <h2>Profiles, Friends, and optional sharing</h2>
                    <p>
                        Profiles start Private and Casual. Your name, username,
                        photo and selected companion identify you in the app.
                        Friendships require the other person to accept. We keep
                        requests, accepted friendships, blocks and reports to
                        provide these features and respond to abuse.
                    </p>
                    <p>
                        Competitive shows your Fight record and eligible
                        head-to-head results. Private limits the shared profile
                        to accepted friends and current Fight opponents. Public
                        allows signed-in FitFight users to see what you share.
                        Turning Competitive off hides profile statistics without
                        changing Fight results. A past opponent keeps the shared
                        Fight result, not ongoing access to your private
                        profile. Private Fight titles, actions, posts and other
                        members are not revealed through a public profile.
                    </p>
                    <p>
                        Daily Steps sharing is off by default. In Profile → Edit
                        profile, you may separately choose friends, friends and
                        current opponents, or all signed-in users for a Public
                        profile, and a period of 7 or 30 days. This uses stored
                        daily Steps, including each available day&apos;s time
                        zone, freshness and completeness. Missing days are not
                        treated as zero. It does not expand Apple Health
                        collection or share other activity types. You can
                        preview the audience and withdraw sharing at any time.
                        Changing to Private disables public daily Steps sharing.
                    </p>
                    <p>
                        Removing a friend or blocking a person removes the
                        corresponding profile access on subsequent requests.
                        Joining a suggested public Fight is optional and does
                        not enable profile or daily-history sharing. Existing
                        participants still see the data shared within that
                        Fight. Copies someone already viewed or captured cannot
                        be recalled.
                    </p>
                </section>

                <section>
                    <h2>Profile measurement and pair artwork</h2>
                    <p>
                        When profile measurement is enabled, FitFight records
                        successful profile opens using the viewer and target
                        account identifiers, entry point, a random event
                        identifier and server time. Self-views, private lock
                        screens and duplicate event submissions are excluded.
                        Repeat visits qualify at most once per 30 minutes in
                        each direction. We also record friendship requests,
                        acceptances and shared Fight participation, attributing
                        them to the most recent profile visit in the preceding
                        seven days.
                    </p>
                    <p>
                        These internal measurements help assess whether profiles
                        lead to connections. Users do not receive named visitor
                        lists or visit counts. Events contain no Health values,
                        photos or companion descriptions. Events and exact
                        username lookup attempts are kept while the accounts
                        involved exist and are deleted when either account is
                        deleted. Lookup attempts are also used to limit abuse.
                        Only aggregate measurement reports are available to the
                        FitFight operator.
                    </p>
                    <p>
                        Pair artwork generation is currently unavailable. No
                        companion inputs are sent to an image-generation
                        provider. Before enabling it, we will identify the
                        provider, explain the inputs and obtain the
                        participants&apos; specific permission. Profile sharing
                        and Apple Health authorization do not grant permission
                        for external image processing.
                    </p>
                </section>

                <section>
                    <h2>Special companion purchases</h2>
                    <p>
                        Apple processes payments for Specials. FitFight does not
                        receive your card or bank details. We send Apple a
                        random purchase account identifier and keep verified
                        transaction identifiers, the purchased Special, purchase
                        time, price and currency when provided, and ownership
                        and refund status. These records let us deliver and
                        restore purchases.
                    </p>
                    <p>
                        A purchase belongs to the FitFight account used at
                        checkout. Switching companions does not release it.
                        Deleting that account does not request a refund from
                        Apple. We remove the link to the deleted profile and
                        retain the purchase record and retired artwork status
                        for purchase reconciliation, recovery and disputes.
                        Contact support for recovery or a review of retained
                        purchase data. Refund decisions are made by Apple.
                    </p>
                </section>

                <section>
                    <h2>How we use data</h2>
                    <p>We use the data above to:</p>
                    <ul>
                        <li>create and secure your account;</li>
                        <li>
                            create, invite participants to, score, and finish
                            private Fights;
                        </li>
                        <li>show standings and shared Fight history;</li>
                        <li>
                            share posts and media with the selected Fight
                            participants;
                        </li>
                        <li>deliver enabled notifications;</li>
                        <li>run the in-app bugs and feature-request board;</li>
                        <li>
                            produce internal, aggregate statistics about how
                            FitFight is used, such as how many people open the
                            app, Fight activity, and average daily Steps, to
                            learn whether FitFight helps people move more and
                            to improve it. Only the FitFight operator sees
                            them, except the published figures below;
                        </li>
                        <li>
                            publish a few anonymous, aggregate figures on
                            fitfight.app, such as the total Steps recorded.
                            They never identify a person;
                        </li>
                        <li>answer support requests; and</li>
                        <li>detect errors, abuse, and security problems.</li>
                    </ul>
                    <p>
                        FitFight does not sell personal data, show advertising,
                        or use account, Health, WHOOP, or Strava data for
                        advertising, cross-app tracking, or data brokerage.
                    </p>
                </section>

                <section>
                    <h2>Who processes data</h2>
                    <p>
                        FitFight uses Supabase for authentication, database, and
                        uploaded-file storage, and Vercel to host server APIs
                        and scheduled processing. These providers process data
                        for FitFight under their service and security terms. We
                        do not make private Fight or Health data public.
                    </p>
                    <p>
                        When configured, PostHog receives crash reports, app
                        opens, the screens you visit, taps, key actions such as
                        creating or joining a Fight, and session recordings,
                        linked to your FitFight account identifier and username. We use them
                        to find bugs and improve the app. Recordings hide all
                        text and images on screen, so they do not show Health
                        values, names or photos.
                    </p>
                    <p>
                        When configured, bugs and feature requests are copied to
                        our Notion backlog with your username, report text, and
                        attachment links. The FitFight administrator can send a
                        report, its comments, device information, and attachment
                        links to Cursor to investigate and prepare a fix.
                    </p>
                    <p>
                        When daily-status generation is configured and enabled
                        for your account, OpenRouter and its model provider
                        receive a limited summary: whether you are ahead,
                        behind, or tied, participant count, days remaining,
                        whether a sync is needed, and language. This request
                        does not include your account identifier, username,
                        Fight title, exact Steps totals, or raw Health samples.
                    </p>
                    <p>
                        When you connect WHOOP, WHOOP sends FitFight the data
                        described above through its API. FitFight sends WHOOP
                        only what it needs to sign you in and request that
                        data. WHOOP&apos;s own privacy policy covers the data
                        WHOOP keeps.
                    </p>
                    <p>
                        When you connect Strava, Strava sends FitFight the data
                        described above through its API. FitFight sends Strava
                        only what it needs to sign you in, request that data,
                        and end its access when you disconnect. FitFight keeps
                        Strava data only in its Supabase database and processes
                        it only on Vercel, which hosts FitFight&apos;s servers.
                        No other company receives it from FitFight. Strava may collect and use data about how
                        you use Strava through FitFight (&quot;Usage
                        Data&quot;), as{" "}
                        <a href="https://www.strava.com/legal/privacy">
                            Strava&apos;s privacy policy
                        </a>{" "}
                        describes.
                    </p>
                    <p>
                        We may also disclose information when required by law,
                        to protect users or the service, or as part of a
                        business transfer subject to appropriate safeguards.
                    </p>
                </section>

                <section>
                    <h2>Permissions, revocation, and retention</h2>
                    <p>
                        You choose whether to grant Apple Health access. You can
                        remove FitFight&apos;s access at any time in Apple
                        Health or iOS Settings. Revoking access stops future
                        reads but does not change data already used to score a
                        Fight.
                    </p>
                    <p>
                        You can manage notification categories under Profile →
                        Settings → Notifications and remove push permission in
                        iOS Settings.
                    </p>
                    <p>
                        Connecting WHOOP is your choice. You can ask{" "}
                        <a href="mailto:marc@marclamy.com">marc@marclamy.com</a>{" "}
                        at any time to disconnect WHOOP and delete your WHOOP
                        data.
                    </p>
                    <p>
                        Connecting Strava is your choice too. You can disconnect
                        it in FitFight, or remove FitFight in Strava&apos;s
                        settings, at any time. You can withdraw from sharing in
                        a Fight with Stop sharing.
                    </p>
                    <p>
                        We keep account, Fight, posts, media, bugs and
                        feature-request, uploaded Health data, WHOOP data, and
                        Strava data while your account exists. Support emails
                        are kept only as long as needed to answer the request.
                        Limited
                        security and request logs follow Supabase&apos;s and
                        Vercel&apos;s configured retention periods. Deleted data
                        may remain temporarily in routine backups until those
                        backups expire, or longer when required by law.
                    </p>
                    <p>
                        We keep sync timing reports while your account exists.
                        Deleting your account removes its timing history.
                    </p>
                </section>

                <section>
                    <h2>Account deletion</h2>
                    <p>
                        You can permanently delete your account under{" "}
                        <strong>Profile → Settings → Delete account</strong>. You do
                        not need to contact support. Deletion removes your
                        profile, username, uploaded photos, videos, files, Fight
                        posts and comments, uploaded Apple Health Fight and
                        daily totals, individual samples, workout summaries,
                        WHOOP data, Strava data and FitFight&apos;s Strava
                        login, friendships, invitations, Fight memberships,
                        scores, bugs and feature requests you posted, and every
                        Fight you created. It also removes your participation
                        from Fights created by someone else.
                    </p>
                    <p>
                        In-app deletion does not automatically remove report
                        copies already sent to Notion or Cursor, or crash
                        and usage records already sent to PostHog. Contact{" "}
                        <a href="mailto:marc@marclamy.com">marc@marclamy.com</a>{" "}
                        to request a review of those copies and their retention.
                    </p>
                    <p>
                        When FitFight has a revocable Sign in with Apple
                        credential, it asks Apple to revoke that credential as
                        part of deleting the FitFight login and signing you out.
                        If automatic revocation is unavailable, the app tells
                        you how to disconnect FitFight in Apple settings.
                        Deletion does not remove information stored in Apple
                        Health, WHOOP, or Strava, or delete your Apple ID or
                        Google account. Without its Strava login, FitFight can
                        no longer read Strava, but Strava may still list
                        FitFight in its settings until you remove it there or
                        disconnect Strava in FitFight before you delete your
                        account. For Google sign-in, the app also attempts to
                        revoke its locally saved Google authorization. You can
                        remove FitFight access in your Google Account&apos;s
                        third-party connections settings.
                    </p>
                </section>

                <section>
                    <h2>Your choices</h2>
                    <p>
                        You may ask to access, correct, or delete information
                        associated with your account, ask for a copy of it, or
                        object to or restrict how we use it. Email{" "}
                        <a href="mailto:marc@marclamy.com">marc@marclamy.com</a>{" "}
                        from the address connected to your account so we can
                        verify the request.
                    </p>
                    <p>
                        We use Strava data, and share your Strava Fight totals,
                        because you agreed to it. You can withdraw that agreement at any
                        time with Disconnect or Stop sharing. Withdrawing does
                        not affect what happened before. You can also complain
                        to a data protection authority, such as the CNIL in
                        France.
                    </p>
                </section>

                <section>
                    <h2>Changes and contact</h2>
                    <p>
                        We may update this policy when FitFight changes. The
                        effective date above will identify the current version.
                        Questions about privacy can be sent to{" "}
                        <a href="mailto:marc@marclamy.com?subject=FitFight%20privacy">
                            marc@marclamy.com
                        </a>
                        .
                    </p>
                </section>
            </article>

            <footer className="legal-footer">
                <span>© 2026 FitFight</span>
                <Link href="/terms">Terms of Use</Link>
                <Link href="/support">Support</Link>
                <a href="/privacy?lang=fr" hrefLang="fr" lang="fr">
                    Français
                </a>
            </footer>
        </main>
    );
}
