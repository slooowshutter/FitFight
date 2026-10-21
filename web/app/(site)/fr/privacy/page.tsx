import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
    title: "Politique de confidentialité | FitFight",
    description:
        "Comment FitFight collecte, utilise, partage et supprime les données de compte, de défis, de pas et de distance de Santé d’Apple, de WHOOP et de Strava.",
    robots: { index: true, follow: true },
};

export default function PrivacyPage() {
    return (
        <main className="legal-page" lang="fr">
            <header className="legal-header">
                <Link className="brand" href="/fr" aria-label="Accueil FitFight">
                    <span className="brand-mark">FF</span>
                    <span>FitFight</span>
                </Link>
                <nav
                    className="legal-nav"
                    aria-label="Confidentialité et assistance"
                >
                    <Link href="/fr/privacy" aria-current="page">
                        Confidentialité
                    </Link>
                    <Link href="/fr/terms">Conditions</Link>
                    <Link href="/fr/support">Assistance</Link>
                </nav>
            </header>

            <article className="legal-content">
                <p className="eyebrow">VOS DONNÉES, EN TOUTE CLARTÉ</p>
                <h1>Politique de confidentialité</h1>
                <p className="legal-updated">En vigueur le 21 octobre 2026</p>
                <p className="legal-intro">
                    FitFight permet à des participants identifiés de
                    s’affronter dans des défis privés, sur les pas, sur la
                    distance de Santé d’Apple ou, pour un petit groupe de test,
                    sur leurs activités Strava. Cette politique décrit les
                    données utilisées par l’app FitFight pour iPhone, son app
                    web et son site d’assistance.
                </p>

                <section>
                    <h2>Données collectées</h2>
                    <ul>
                        <li>
                            <strong>Données du compte :</strong> votre
                            identifiant Connexion avec Apple, votre adresse
                            e-mail, qui peut être une adresse relais privée
                            Apple, votre nom lorsqu’Apple le fournit, votre nom
                            d’utilisateur FitFight, votre compagnon choisi et sa
                            description personnalisée facultative, ainsi qu’ un
                            identifiant Apple chiffré, réservé au serveur,
                            permettant de déconnecter Connexion avec Apple
                            lorsque vous supprimez votre compte.
                        </li>
                        <li>
                            <strong>Parrainages :</strong> un code de partage
                            aléatoire, les comptes du parrain et de la personne
                            parrainée, ainsi que la date du parrainage. Cela
                            nous permet de savoir qui invite des amis sur
                            FitFight. Ces liens restent privés et sont supprimés
                            lorsque l’un des deux comptes est supprimé.
                        </li>
                        <li>
                            <strong>Données des défis :</strong> les noms
                            d’utilisateur invités, le gage, la durée, l’état de
                            participation, les scores agrégés, le classement et
                            les horodatages.
                        </li>
                        <li>
                            <strong>Santé d’Apple :</strong> avec votre
                            autorisation, FitFight lit les pas et d’autres
                            activités (énergie, distances, exercice, périodes
                            debout, étages montés et entraînements). L’app
                            transmet les totaux quotidiens fusionnés de
                            l’historique auquel vous lui donnez accès, les
                            totaux de pas et points du graphique des défis,
                            les résumés d’entraînement et les identifiants
                            des entraînements supprimés. Les pas comptent pour
                            les défis de pas, et la distance quotidienne de
                            marche et course, de vélo ou de natation compte
                            pour les défis de distance. Les autres activités
                            restent privées sur votre compte.
                        </li>
                        <li>
                            <strong>WHOOP :</strong> si vous connectez WHOOP,
                            votre identifiant WHOOP et les données d’effort, de
                            récupération, de sommeil, d’entraînement, de
                            fréquence cardiaque et de mesures corporelles que
                            WHOOP partage avec FitFight. Voir WHOOP ci-dessous.
                        </li>
                        <li>
                            <strong>Strava :</strong> si vous connectez Strava,
                            votre identifiant d’athlète Strava et les données de
                            profil, d’activité et d’entraînement que Strava
                            partage avec FitFight, jamais les cartes GPS ni
                            votre lieu de résidence. Voir Strava ci-dessous.
                        </li>
                        <li>
                            <strong>Photos, vidéos et publications :</strong>{" "}
                            votre photo de profil facultative, vos publications,
                            photos, vidéos, commentaires et réactions. Les
                            publications sont visibles des membres des défis
                            sélectionnés. Le libellé Public signifie tous les
                            défis sélectionnés, pas une page ouverte sur
                            internet. Les informations permettant de rejoindre
                            un défi public sont visibles des utilisateurs
                            connectés avant leur participation.
                        </li>
                        <li>
                            <strong>Bugs et demandes :</strong> le titre, le
                            détail, les votes et les commentaires, photos,
                            vidéos et fichiers facultatifs que vous publiez dans
                            l’app, visibles des autres utilisateurs connectés
                            avec votre nom d’utilisateur. Les signalements
                            incluent aussi des informations sur l’app et
                            l’appareil.
                        </li>
                        <li>
                            <strong>Notifications :</strong> si vous autorisez
                            les notifications, un jeton d’appareil Apple
                            chiffré, la langue, l’état de l’autorisation et vos
                            préférences. Apple transmet les alertes activées
                            pour les défis, publications, commentaires,
                            réactions et bilans quotidiens.
                        </li>
                        <li>
                            <strong>Assistance et fonctionnement :</strong> les
                            messages envoyés à l’assistance et des journaux
                            serveur limités, comme l’heure de la requête,
                            l’adresse IP, les informations sur l’appareil ou le
                            navigateur et les détails d’erreur nécessaires à la
                            sécurité et au fonctionnement du service. Des
                            diagnostics privés enregistrent aussi l’heure de
                            chaque synchronisation, si elle a démarré à
                            l’ouverture de l’app ou en arrière-plan, la durée
                            des lectures de Santé et des requêtes réseau, leur
                            réussite ou leur échec, la version de l’app et la
                            taille des requêtes. Ces mesures ne contiennent ni
                            nombre de pas ni échantillons Santé bruts et ne sont
                            pas partagées avec les participants.
                        </li>
                    </ul>
                </section>

                <section>
                    <h2>Santé d’Apple</h2>
                    <p>
                        L’accès à Santé d’Apple est en lecture seule. FitFight
                        envoie les échantillons individuels autorisés avec leur
                        identifiant Santé, leurs horaires, valeurs, unités, nom
                        et identifiant de l’app source, version de la source,
                        modèle d’appareil si disponible et certains identifiants
                        de synchronisation. L’app conserve aussi les totaux
                        quotidiens fusionnés, les résumés d’entraînement et les
                        suppressions explicites. FitFight ne lit ni itinéraires
                        GPS ni fréquences cardiaques dans Santé d’Apple. Les
                        points de reprise restent sur votre téléphone. Les
                        échantillons bruts restent privés et ne sont jamais
                        ajoutés au score de pas fusionné par Apple ni montrés
                        aux participants.
                    </p>
                    <p>
                        Les participants d’un même défi privé peuvent voir les
                        noms d’utilisateur, le total agrégé de pas ou de
                        distance du défi, les totaux quotidiens affichés dans le
                        graphique, le
                        classement, le gage et la durée. Ils ne reçoivent jamais
                        les échantillons Santé bruts. Les pas quotidiens hors du
                        Fight ne sont partagés qu’avec les réglages séparés
                        décrits ci-dessous.
                    </p>
                </section>

                <section id="whoop">
                    <h2>WHOOP</h2>
                    <p>
                        La connexion à WHOOP est facultative. Vous la lancez sous
                        Profil → Réglages → Connexions → WHOOP, puis vous vous
                        connectez à WHOOP pour autoriser l’accès. En connectant
                        WHOOP, vous acceptez cette politique de confidentialité.
                    </p>
                    <p>
                        FitFight lit alors tout ce que l’API WHOOP propose pour
                        votre compte : votre identifiant d’utilisateur WHOOP ;
                        les cycles quotidiens (effort, calories, fréquence
                        cardiaque moyenne et maximale, pas) ; la récupération
                        (score de récupération, fréquence cardiaque au repos,
                        variabilité de la fréquence cardiaque, oxygène sanguin,
                        température cutanée) ; le sommeil (performance,
                        régularité, efficacité, durée de chaque phase,
                        perturbations, fréquence respiratoire, besoin de
                        sommeil) ; les entraînements (sport, heures de début et
                        de fin, effort, fréquence cardiaque, zones cardiaques,
                        calories, distance, dénivelé) ; et les mesures
                        corporelles (taille, poids, fréquence cardiaque
                        maximale). FitFight copie tout votre historique WHOOP à
                        la connexion, puis vérifie les nouvelles données toutes
                        les heures et chaque fois que WHOOP nous signale un
                        changement.
                    </p>
                    <p>
                        Les pas des défis viennent toujours uniquement de Santé
                        d’Apple. Nous pouvons montrer vos statistiques WHOOP à
                        vous-même et aux personnes que vous affrontez. Nous ne
                        vendons pas les données WHOOP et ne les utilisons ni
                        pour la publicité ni pour entraîner des modèles
                        automatisés. Vos jetons de connexion WHOOP sont stockés
                        chiffrés sur
                        notre serveur.
                    </p>
                    <p>
                        Nous conservons les données WHOOP, historique compris,
                        tant que votre compte existe. Vous pouvez demander à
                        l’assistance de supprimer vos données WHOOP à tout
                        moment, et la suppression du compte les efface. Si WHOOP
                        met fin à l’accès de FitFight à son API, nous supprimons
                        les données WHOOP comme l’exigent les conditions de
                        WHOOP.
                    </p>
                </section>

                <section id="strava">
                    <h2>Strava</h2>
                    <p>
                        La connexion à Strava est facultative et, pour
                        l’instant, réservée à un petit groupe de test. Vous la
                        lancez sous Profil → Réglages → Connexions → Strava,
                        puis vous vous connectez à Strava pour autoriser
                        l’accès. Avant la connexion, l’app vous montre ces cinq
                        points. En connectant Strava, vous acceptez cette
                        politique de confidentialité et les{" "}
                        <Link href="/fr/terms">conditions d’utilisation</Link>.
                    </p>
                    <ul>
                        <li>
                            <strong>Ce que FitFight copie :</strong> votre
                            identifiant d’athlète et votre profil Strava, vos
                            totaux et zones d’entraînement, vos clubs, votre
                            matériel, vos itinéraires et segments favoris, et
                            toutes vos activités. Cela comprend un résumé de
                            chaque activité, et le détail complet des activités
                            récentes et de celles comprises dans un défi :
                            tours, intervalles, meilleurs efforts, calories, et
                            fréquence cardiaque, puissance et cadence seconde
                            par seconde. FitFight ne copie jamais les cartes
                            GPS, les tracés ou points de départ, votre lieu de
                            résidence, ni le nom des autres athlètes dans les
                            kudos et commentaires.
                        </li>
                        <li>
                            <strong>Comment :</strong> via l’API officielle de
                            Strava, à la connexion, chaque fois que vous
                            enregistrez ou modifiez une activité sur Strava, et
                            par une vérification quotidienne. Vos jetons de
                            connexion Strava sont stockés chiffrés sur notre
                            serveur.
                        </li>
                        <li>
                            <strong>Qui les voit :</strong> vous seul, sauf si
                            vous partagez un total dans un défi, comme décrit
                            ci-dessous.
                        </li>
                        <li>
                            <strong>Comment arrêter :</strong> déconnectez
                            Strava sous Profil → Réglages → Connexions → Strava,
                            ou retirez FitFight dans les réglages de Strava.
                            FitFight cesse alors de lire Strava. Si vous vous
                            déconnectez dans FitFight, l’app demande aussi à
                            Strava de mettre fin à son accès.
                        </li>
                        <li>
                            <strong>Suppression :</strong> la déconnexion
                            empêche FitFight de lire Strava. Ce que FitFight a
                            déjà copié reste dans votre compte FitFight jusqu’à
                            ce que vous supprimiez votre compte. La suppression
                            du compte efface ces données, et l’app confirme
                            lorsque votre compte est supprimé.
                        </li>
                    </ul>
                    <p>
                        <strong>Partage dans un défi.</strong> Un défi peut
                        compter les activités Strava, par exemple la distance
                        totale à vélo sur une semaine. Seules les personnes
                        invitées par leur nom d’utilisateur peuvent rejoindre
                        ces défis : il n’existe ni code ni lien. Votre total, votre
                        progression quotidienne et votre classement sont
                        visibles des membres du défi, c’est-à-dire des personnes
                        qui l’ont rejoint, et seulement après que vous avez
                        appuyé sur le bouton de partage, sous une phrase qui
                        l’explique. Les personnes seulement invitées, qui ont
                        refusé ou qui sont parties ne voient que les noms. Les
                        membres ne voient jamais vos activités, leurs titres,
                        vos itinéraires ni vos cartes. Seules les activités que
                        vous partagez avec tout le monde ou avec vos abonnés sur
                        Strava comptent. Les activités visibles par vous seul ne
                        comptent jamais et ne sont jamais montrées à personne
                        d’autre.
                    </p>
                    <p>
                        Vous pouvez arrêter le partage à tout moment dans les
                        détails du défi. Les autres membres voient alors que
                        vous ne partagez plus, et vous ne pouvez plus gagner ce
                        défi. Si vous déconnectez Strava pendant un défi, ils
                        voient que vous êtes déconnecté. Nous enregistrons quand
                        vous avez partagé ou arrêté, et le texte que vous avez
                        vu. Lorsqu’un total comprend des données d’un appareil
                        Garmin, le défi l’indique, comme Garmin l’exige.
                    </p>
                    <p>
                        <strong>Utilisation.</strong> FitFight utilise les
                        données Strava uniquement pour vous montrer vos propres
                        activités Strava et pour comptabiliser les défis dans
                        lesquels vous les partagez. Elles n’apparaissent jamais
                        sur les profils, les palmarès ou les rivalités, dans le
                        fil, dans les notifications ni dans les bilans
                        quotidiens. Les enregistrements de session s’interrompent
                        sur les écrans qui les affichent, et les événements de
                        mesure d’audience ne les contiennent jamais. Nous
                        n’utilisons jamais les données Strava pour entraîner ou
                        alimenter des modèles automatisés, pour des analyses
                        statistiques, pour la publicité ni pour vous faire
                        payer, et nous ne les vendons jamais.
                    </p>
                    <p>
                        <strong>Conservation.</strong> Nous conservons les
                        données Strava tant que votre compte FitFight existe, y
                        compris après la déconnexion. Une activité que vous
                        rendez visible par vous seul cesse de compter. Lorsque
                        vous supprimez une activité sur Strava, FitFight cesse
                        de la compter et conserve sa copie, marquée comme
                        supprimée. Si cela arrive après le résultat définitif
                        d’un défi, votre total disparaît de ce défi et le
                        classement reste inchangé. Si Strava met fin à l’accès
                        de FitFight à son API, FitFight cesse de lire Strava, et
                        nous traitons les données Strava conservées comme
                        l’exigent les conditions de Strava.
                    </p>
                </section>

                <section id="profiles">
                    <h2>Profils, amis et partage facultatif</h2>
                    <p>
                        Les profils sont privés et en mode détente par défaut.
                        Votre nom, pseudo, photo et compagnon vous identifient
                        dans l’app. Une amitié nécessite l’acceptation de l’autre
                        personne. Nous conservons les demandes, amitiés, blocages
                        et signalements pour fournir ces fonctions et traiter les abus.
                    </p>
                    <p>
                        Le mode Compétitif affiche vos résultats et les duels
                        admissibles. Un profil privé les réserve aux amis acceptés
                        et aux adversaires d’un Fight en cours. Un profil public
                        les partage avec les utilisateurs FitFight connectés.
                        Désactiver Compétitif masque ces statistiques sans modifier
                        les résultats. Un ancien adversaire conserve le résultat
                        du Fight commun, sans accès permanent au profil privé.
                        Un profil public ne révèle pas les titres, gages,
                        publications ou autres membres des Fights privés.
                    </p>
                    <p>
                        Le partage des pas quotidiens est désactivé par défaut.
                        Dans Profil → Modifier le profil, vous pouvez choisir
                        séparément les amis, les amis et adversaires actuels, ou tous les
                        utilisateurs connectés avec un profil public, sur 7 ou
                        30 jours. Ce partage utilise les pas déjà enregistrés,
                        leur fuseau horaire lorsqu’il est disponible, leur date
                        de mise à jour et leur complétude. Une journée absente
                        n’est pas un zéro. Il n’étend ni la collecte Santé ni le
                        partage aux autres types d’activité. Vous pouvez vérifier
                        l’aperçu et retirer le partage à tout moment. Passer en
                        privé désactive le partage public des pas quotidiens.
                    </p>
                    <p>
                        Retirer un ami ou bloquer une personne supprime les accès
                        correspondants lors des requêtes suivantes. Rejoindre un
                        Fight public suggéré reste facultatif et n’active pas le
                        partage du profil ou des journées. Les participants voient
                        toujours les données partagées dans ce Fight. Les copies
                        déjà vues ou capturées ne peuvent pas être rappelées.
                    </p>
                </section>

                <section>
                    <h2>Mesure des profils et illustrations de rivalité</h2>
                    <p>
                        Lorsque cette mesure est activée, FitFight enregistre les
                        ouvertures réussies avec les identifiants des deux comptes,
                        le point d’entrée, un identifiant d’événement aléatoire et
                        l’heure du serveur. Les visites de son propre profil, les
                        écrans privés verrouillés et les envois répétés du même
                        événement sont exclus. Une visite répétée est qualifiée
                        au maximum toutes les 30 minutes dans chaque sens. Les
                        demandes d’amitié, acceptations et participations communes
                        sont aussi enregistrées et attribuées à la dernière visite
                        du profil dans les sept jours précédents.
                    </p>
                    <p>
                        Ces mesures internes servent à comprendre les rencontres
                        permises par les profils. Les utilisateurs ne reçoivent
                        ni liste nominative de visiteurs ni compteur de visites.
                        Ces événements ne contiennent ni valeurs Santé, ni photos,
                        ni descriptions de compagnons. Les événements et les
                        tentatives de recherche de pseudo sont conservés tant que
                        les comptes concernés existent et sont effacés à la
                        suppression de l’un d’eux. Les tentatives de recherche
                        servent aussi à limiter les abus. Seuls des rapports
                        agrégés sont accessibles à l’opérateur.
                    </p>
                    <p>
                        La génération d’illustrations de rivalité est indisponible.
                        Aucun compagnon n’est envoyé à un fournisseur de génération
                        d’images. Avant son activation, nous nommerons le fournisseur,
                        expliquerons les données transmises et demanderons une
                        autorisation spécifique aux deux participants. Le partage
                        du profil et l’autorisation Santé ne permettent pas ce
                        traitement externe.
                    </p>
                </section>

                <section>
                    <h2>Achats de compagnons Spéciaux</h2>
                    <p>
                        Apple traite les paiements des Spéciaux. FitFight ne
                        reçoit pas vos coordonnées bancaires. Nous transmettons
                        à Apple un identifiant d’achat aléatoire et conservons
                        les identifiants de transaction vérifiés, le Spécial
                        acheté, la date, le prix et la devise lorsqu’ils sont
                        fournis, ainsi que l’état de propriété, de remboursement
                        et de réservation. Ces données permettent de livrer et
                        de restaurer les achats, et d’éviter de vendre deux fois
                        le même compagnon exclusif.
                    </p>
                    <p>
                        L’achat appartient au compte FitFight utilisé lors du
                        paiement. Changer de compagnon ne le libère pas.
                        Supprimer ce compte ne demande pas de remboursement à
                        Apple. Nous supprimons le lien vers le profil supprimé
                        et conservons le suivi de l’achat et de l’illustration
                        retirée de la vente pour les vérifications, la
                        récupération et les litiges. Contactez l’assistance pour
                        récupérer un achat ou demander un examen des données
                        conservées. Apple décide des remboursements.
                    </p>
                </section>

                <section>
                    <h2>Utilisation des données</h2>
                    <p>Nous utilisons ces données pour :</p>
                    <ul>
                        <li>créer et sécuriser votre compte ;</li>
                        <li>
                            créer, gérer, comptabiliser et terminer les défis
                            privés ;
                        </li>
                        <li>
                            afficher les classements et l’historique partagé des
                            défis ;
                        </li>
                        <li>
                            partager les publications et médias avec les
                            participants sélectionnés ;
                        </li>
                        <li>transmettre les notifications activées ;</li>
                        <li>
                            faire fonctionner le tableau de bugs et de demandes
                            dans l’app ;
                        </li>
                        <li>
                            produire des statistiques internes et agrégées sur
                            l’utilisation de FitFight, comme le nombre de
                            personnes qui ouvrent l’app, l’activité des défis et
                            la moyenne de pas par jour, pour savoir si FitFight
                            aide à bouger plus et pour l’améliorer. Seul
                            l’opérateur de FitFight les voit, sauf les chiffres
                            publiés ci-dessous ;
                        </li>
                        <li>
                            publier quelques chiffres anonymes et agrégés sur
                            fitfight.app, comme le total des pas enregistrés.
                            Ils n’identifient jamais une personne ;
                        </li>
                        <li>répondre aux demandes d’assistance ;</li>
                        <li>
                            détecter les erreurs, abus et problèmes de sécurité.
                        </li>
                    </ul>
                    <p>
                        FitFight ne vend pas de données personnelles, n’affiche
                        pas de publicité et n’utilise pas les données du compte,
                        de Santé, de WHOOP ou de Strava pour la publicité, le
                        suivi entre apps ou le courtage de données.
                    </p>
                </section>

                <section>
                    <h2>Prestataires traitant les données</h2>
                    <p>
                        FitFight utilise Supabase pour l’authentification, la
                        base de données et les fichiers, et Vercel pour héberger
                        les API serveur et les traitements planifiés. Ces
                        prestataires traitent les données pour FitFight selon
                        leurs conditions de service et de sécurité. Nous ne
                        rendons publiques aucune donnée privée de défi ou de
                        Santé.
                    </p>
                    <p>
                        Lorsque l’intégration est configurée, PostHog reçoit les
                        rapports de plantage, les ouvertures de l’app, les écrans
                        visités, les touchers, les actions clés comme créer ou
                        rejoindre un Fight, et des enregistrements de session,
                        liés à votre identifiant de compte FitFight et à votre nom
                        d’utilisateur. Nous les
                        utilisons pour corriger les bugs et améliorer l’app. Les
                        enregistrements masquent tout le texte et toutes les
                        images à l’écran, donc ils ne montrent ni valeurs de
                        Santé, ni noms, ni photos.
                    </p>
                    <p>
                        Lorsque l’intégration est configurée, les bugs et
                        demandes sont copiés dans notre backlog Notion avec le
                        nom d’utilisateur, le texte et les liens des pièces
                        jointes. L’administrateur FitFight peut envoyer un
                        signalement, ses commentaires, les informations
                        d’appareil et les liens des pièces jointes à Cursor pour
                        examiner le problème et préparer une correction.
                    </p>
                    <p>
                        Lorsque les bilans quotidiens sont configurés et activés
                        pour votre compte, OpenRouter et son fournisseur de
                        modèle reçoivent un résumé limité : avance, retard ou
                        égalité, nombre de participants, jours restants, besoin
                        de synchroniser et langue. Aucun identifiant de compte,
                        nom d’utilisateur, titre de défi, total exact de pas ou
                        échantillon Santé brut ne figure dans cette requête.
                    </p>
                    <p>
                        Lorsque vous connectez WHOOP, WHOOP transmet à FitFight
                        les données décrites ci-dessus via son API. FitFight
                        n’envoie à WHOOP que ce qui est nécessaire pour vous
                        connecter et demander ces données. La politique de
                        confidentialité de WHOOP couvre les données que WHOOP
                        conserve.
                    </p>
                    <p>
                        Lorsque vous connectez Strava, Strava transmet à
                        FitFight les données décrites ci-dessus via son API.
                        FitFight n’envoie à Strava que ce qui est nécessaire pour
                        vous connecter, demander ces données et mettre fin à son
                        accès lorsque vous vous déconnectez. FitFight conserve
                        les données Strava uniquement dans sa base de données
                        Supabase et les traite uniquement chez Vercel, qui
                        héberge les serveurs de FitFight. Aucune autre
                        entreprise ne les reçoit de FitFight. Strava peut
                        collecter et utiliser des données sur votre utilisation
                        de Strava via FitFight (« données d’utilisation »), comme
                        le décrit la{" "}
                        <a href="https://www.strava.com/legal/privacy">
                            politique de confidentialité de Strava
                        </a>
                        .
                    </p>
                    <p>
                        Nous pouvons également communiquer des informations
                        lorsque la loi l’exige, pour protéger les utilisateurs
                        ou le service, ou dans le cadre d’un transfert
                        d’activité assorti de garanties appropriées.
                    </p>
                </section>

                <section>
                    <h2>Autorisations, révocation et conservation</h2>
                    <p>
                        Vous choisissez d’autoriser ou non l’accès à Santé
                        d’Apple. Vous pouvez retirer l’accès de FitFight à tout
                        moment dans Santé d’Apple ou les Réglages iOS. La
                        révocation interrompt les lectures futures, mais ne
                        modifie pas les données déjà utilisées pour
                        comptabiliser un défi.
                    </p>
                    <p>
                        Vous pouvez gérer les catégories de notifications sous
                        Profil → Réglages → Notifications, et retirer
                        l’autorisation dans les Réglages iOS.
                    </p>
                    <p>
                        La connexion à WHOOP est votre choix. Vous pouvez
                        demander à tout moment à{" "}
                        <a href="mailto:marc@marclamy.com">marc@marclamy.com</a>{" "}
                        de déconnecter WHOOP et de supprimer vos données WHOOP.
                    </p>
                    <p>
                        La connexion à Strava est aussi votre choix. Vous pouvez
                        déconnecter Strava dans FitFight, ou retirer FitFight
                        dans les réglages de Strava, à tout moment. Vous pouvez
                        arrêter le partage dans un défi depuis ses détails.
                    </p>
                    <p>
                        Nous conservons les données du compte, des défis, des
                        publications, des médias, des bugs et demandes, les
                        données de Santé envoyées, les données WHOOP et les
                        données Strava tant que votre compte existe.
                        Les e-mails d’assistance sont conservés le temps
                        nécessaire au traitement de la demande. Les journaux
                        limités de sécurité et de requêtes suivent les durées de
                        conservation configurées chez Supabase et Vercel. Des
                        données supprimées peuvent rester temporairement dans
                        les sauvegardes ordinaires jusqu’à leur expiration, ou
                        plus longtemps lorsque la loi l’exige.
                    </p>
                    <p>
                        Nous conservons les rapports de durée de synchronisation
                        tant que votre compte existe. La suppression du compte
                        efface cet historique.
                    </p>
                </section>

                <section>
                    <h2>Suppression du compte</h2>
                    <p>
                        Vous pouvez supprimer définitivement votre compte sous{" "}
                        <strong>Profil → Réglages → Supprimer le compte</strong>,
                        sans contacter l’assistance. La suppression efface votre
                        profil et votre nom d’utilisateur, les photos, vidéos et
                        fichiers envoyés, les publications et commentaires, les
                        totaux de pas et d’activité, les échantillons
                        individuels et les résumés d’entraînement, les
                        données WHOOP, les données Strava et l’accès Strava de
                        FitFight, les relations d’amitié, les
                        invitations, participations et scores, les bugs et
                        demandes que vous avez publiés, ainsi que tous les défis
                        que vous avez créés. Elle vous retire également des
                        défis créés par une autre personne.
                    </p>
                    <p>
                        La suppression dans l’app n’efface pas automatiquement
                        les copies déjà envoyées à Notion ou Cursor, ni les
                        données de plantage et d’usage envoyées à PostHog. Contactez{" "}
                        <a href="mailto:marc@marclamy.com">marc@marclamy.com</a>{" "}
                        pour demander un examen de ces copies et de leur
                        conservation.
                    </p>
                    <p>
                        Lorsque FitFight possède un identifiant Connexion avec
                        Apple révocable, l’app demande à Apple de le révoquer
                        lors de la suppression du compte FitFight et vous
                        déconnecte. Si la révocation automatique est
                        indisponible, l’app explique comment déconnecter
                        FitFight dans les réglages Apple. La suppression
                        n’efface aucune donnée stockée dans Santé d’Apple, chez
                        WHOOP ou chez Strava et ne supprime pas votre
                        identifiant Apple. Sans son accès Strava, FitFight ne
                        peut plus lire Strava, mais Strava peut encore afficher
                        FitFight dans ses réglages, jusqu’à ce que vous l’y
                        retiriez ou que vous déconnectiez Strava dans FitFight
                        avant de supprimer votre compte.
                    </p>
                </section>

                <section>
                    <h2>Vos choix</h2>
                    <p>
                        Vous pouvez demander l’accès, la correction ou la
                        suppression des informations associées à votre compte,
                        en demander une copie, ou vous opposer à leur
                        utilisation ou la faire limiter. Écrivez à{" "}
                        <a href="mailto:marc@marclamy.com">marc@marclamy.com</a>{" "}
                        depuis l’adresse liée à votre compte afin que nous
                        puissions vérifier la demande.
                    </p>
                    <p>
                        Nous utilisons les données Strava, et partageons vos
                        totaux dans les défis Strava, parce que vous l’avez
                        accepté.
                        Vous pouvez retirer cet accord à tout moment en
                        déconnectant Strava ou en arrêtant le partage. Ce
                        retrait ne remet pas en cause ce qui a eu lieu avant.
                        Vous pouvez aussi adresser une réclamation à une
                        autorité de protection des données, comme la CNIL en
                        France.
                    </p>
                </section>

                <section>
                    <h2>Modifications et contact</h2>
                    <p>
                        Nous pouvons mettre à jour cette politique lorsque
                        FitFight évolue. La date d’entrée en vigueur ci-dessus
                        identifie la version actuelle. Pour toute question sur
                        la confidentialité, écrivez à{" "}
                        <a href="mailto:marc@marclamy.com?subject=Confidentialit%C3%A9%20FitFight">
                            marc@marclamy.com
                        </a>
                        .
                    </p>
                </section>
            </article>

            <footer className="legal-footer">
                <span>© 2026 FitFight</span>
                <Link href="/fr/terms">Conditions d’utilisation</Link>
                <Link href="/fr/support">Assistance</Link>
                <a href="/privacy?lang=en" hrefLang="en" lang="en">
                    English
                </a>
            </footer>
        </main>
    );
}
