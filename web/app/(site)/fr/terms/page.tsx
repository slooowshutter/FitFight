import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
    title: "Conditions d’utilisation | FitFight",
    description:
        "Les règles d’utilisation de FitFight, y compris les services avec lesquels il fonctionne, comme Santé d’Apple, WHOOP et Strava.",
    robots: { index: true, follow: true },
};

export default function TermsPage() {
    return (
        <main className="legal-page" lang="fr">
            <header className="legal-header">
                <Link
                    className="brand"
                    href="/fr"
                    aria-label="Accueil FitFight"
                >
                    <span className="brand-mark">FF</span>
                    <span>FitFight</span>
                </Link>
                <nav
                    className="legal-nav"
                    aria-label="Confidentialité et assistance"
                >
                    <Link href="/fr/privacy">Confidentialité</Link>
                    <Link href="/fr/terms" aria-current="page">
                        Conditions
                    </Link>
                    <Link href="/fr/support">Assistance</Link>
                </nav>
            </header>

            <article className="legal-content">
                <p className="eyebrow">LES RÈGLES, EN TOUTE CLARTÉ</p>
                <h1>Conditions d’utilisation</h1>
                <p className="legal-updated">En vigueur le 21 octobre 2026</p>
                <p className="legal-intro">
                    Ces conditions s’appliquent à l’app FitFight pour iPhone, à
                    l’app web FitFight et à fitfight.app. En utilisant FitFight,
                    vous les acceptez. La{" "}
                    <Link href="/fr/privacy">politique de confidentialité</Link>{" "}
                    explique comment FitFight utilise vos données.
                </p>

                <section>
                    <h2>Votre compte</h2>
                    <p>
                        Vous vous connectez avec Apple ou Google et choisissez
                        un nom d’utilisateur. Protégez votre connexion et
                        n’utilisez pas le compte d’une autre personne. Vous
                        pouvez supprimer votre compte à tout moment sous{" "}
                        <strong>Profil → Réglages → Supprimer le compte</strong>
                        .
                    </p>
                    <p>
                        Si vous avez téléchargé FitFight sur l’App Store, le
                        contrat de licence d’utilisateur final standard d’Apple
                        s’applique aussi.
                    </p>
                </section>

                <section>
                    <h2>Défis et esprit sportif</h2>
                    <p>
                        Les défis sont des compétitions amicales entre personnes
                        qui ont choisi d’y participer. Enregistrez votre propre
                        activité honnêtement. Ne falsifiez, ne copiez et ne
                        modifiez aucune donnée pour gagner, et n’utilisez pas
                        l’appareil ou le compte d’une autre personne pour
                        augmenter votre score.
                    </p>
                    <p>
                        Le gage du perdant est une promesse entre amis. FitFight
                        ne l’impose pas, et personne n’a à faire quoi que ce
                        soit de dangereux, d’illégal ou de non souhaité.
                        FitFight ne donne pas d’avis médical. Demandez conseil à
                        un médecin avant de commencer une nouvelle activité
                        physique, et arrêtez si vous avez mal ou ne vous sentez
                        pas bien.
                    </p>
                </section>

                <section>
                    <h2>Vos publications</h2>
                    <p>
                        Vous conservez vos droits sur les photos, vidéos et
                        textes que vous publiez. Vous autorisez FitFight à les
                        stocker et à les montrer aux personnes avec qui vous les
                        partagez, uniquement pour faire fonctionner FitFight. Ne
                        publiez rien d’illégal, de haineux ou de privé
                        concernant une autre personne, ni rien que vous n’avez
                        pas le droit de partager. Nous pouvons retirer un
                        contenu, ou suspendre un compte, qui ne respecte pas ces
                        conditions.
                    </p>
                </section>

                <section id="third-party-services">
                    <h2>Services d’autres entreprises</h2>
                    <p>
                        FitFight fonctionne avec des services gérés par d’autres
                        entreprises : Apple (Connexion avec Apple, Santé d’Apple
                        et l’App Store), la connexion Google, WHOOP et Strava.
                        Lorsque vous connectez l’un d’eux, ses propres
                        conditions et sa politique de confidentialité
                        s’appliquent aussi à votre utilisation de ce service.
                        FitFight n’est ni conçu, ni parrainé, ni approuvé par
                        ces entreprises, et elles ne sont pas responsables de
                        FitFight.
                    </p>
                    <p>
                        Les scores et graphiques dépendent des données
                        transmises par ces services et par vos appareils.
                        FitFight affiche ces données telles qu’il les reçoit et
                        ne peut pas garantir qu’elles sont complètes, exactes ou
                        à jour.
                    </p>
                </section>

                <section id="no-warranty">
                    <h2>Absence de garantie</h2>
                    <p>
                        FitFight est fourni « en l’état » et « selon
                        disponibilité ». Dans toute la mesure permise par la
                        loi, FitFight et les fournisseurs des services avec
                        lesquels il fonctionne, y compris Strava, Inc., excluent
                        toute garantie, expresse ou implicite, notamment de
                        qualité marchande, d’adéquation à un usage particulier,
                        d’exactitude et d’absence de contrefaçon. Ni FitFight ni
                        ces fournisseurs ne garantissent que FitFight, ou les
                        données qu’ils lui fournissent, seront disponibles, sans
                        interruption ou sans erreur.
                    </p>
                </section>

                <section>
                    <h2>Limitation de responsabilité</h2>
                    <p>
                        Dans toute la mesure permise par la loi, ni FitFight ni
                        les fournisseurs des services avec lesquels il
                        fonctionne, y compris Strava, Inc., ne sont responsables
                        des dommages indirects, accessoires, spéciaux ou
                        consécutifs, ni d’une perte de données, résultant de
                        votre utilisation de FitFight ou de leurs données dans
                        FitFight. Rien dans ces conditions ne limite les droits
                        que la loi de votre pays vous accorde et qu’un contrat
                        ne peut pas écarter.
                    </p>
                </section>

                <section>
                    <h2>Modifications et fin</h2>
                    <p>
                        Nous pouvons modifier ces conditions lorsque FitFight
                        évolue. La date d’entrée en vigueur ci-dessus identifie
                        la version actuelle. Nous pouvons modifier ou arrêter
                        une fonction, par exemple la connexion à un autre
                        service lorsque ce service met fin à l’accès de
                        FitFight. Vous pouvez cesser d’utiliser FitFight et
                        supprimer votre compte à tout moment.
                    </p>
                </section>

                <section>
                    <h2>Contact</h2>
                    <p>
                        Pour toute question sur ces conditions, écrivez à{" "}
                        <a href="mailto:marc@marclamy.com?subject=Conditions%20FitFight">
                            marc@marclamy.com
                        </a>
                        .
                    </p>
                </section>
            </article>

            <footer className="legal-footer">
                <span>© 2026 FitFight</span>
                <Link href="/fr/privacy">Politique de confidentialité</Link>
                <Link href="/fr/support">Assistance</Link>
                <a href="/terms?lang=en" hrefLang="en" lang="en">
                    English
                </a>
            </footer>
        </main>
    );
}
