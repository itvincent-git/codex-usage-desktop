<p align="center">
  <img src="src-tauri/icons/icon.png" width="80" height="80" alt="Icône de Codex Usage Desktop">
</p>

<h1 align="center">Codex Usage Desktop — Suivi des quotas et de la consommation d’OpenAI Codex</h1>

<h3 align="center">Consultez votre quota Codex restant et l’heure de sa réinitialisation</h3>

<p align="center">
  Suivez vos limites sur 5 h et sur la semaine depuis la barre des menus de macOS, la zone de notification de Windows ou le <strong>bord d’écran</strong>.
</p>

<p align="center">
  <strong>Découvrez la part du quota de votre abonnement Codex utilisée par chaque modèle, projet et session.</strong>
  Suivez les tokens et les coûts estimés, comparez les quotas restants de vos comptes enregistrés et changez de compte en un clic.
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe"><img src="docs/download-windows-x64.svg" alt="Télécharger pour Windows x64"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg"><img src="docs/download-macos-arm64.svg" alt="Télécharger pour Mac (puce Apple)"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg"><img src="docs/download-macos-x64.svg" alt="Télécharger pour Mac (Intel)"></a>
</p>

<p align="center">
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases/latest"><img src="https://img.shields.io/github/v/release/itvincent-git/codex-usage-desktop?style=flat-square&amp;label=release" alt="Dernière version"></a>
  <a href="https://github.com/itvincent-git/codex-usage-desktop/releases"><img src="https://img.shields.io/github/downloads/itvincent-git/codex-usage-desktop/total?style=flat-square&amp;logo=github" alt="Nombre total de téléchargements sur GitHub"></a>
</p>

<p align="center"><strong>Aucune clé API requise.</strong> Les journaux de session restent sur votre appareil.</p>

<p align="center">
  ⭐ <strong><a href="https://github.com/itvincent-git/codex-usage-desktop">Ajoutez une étoile au projet sur GitHub</a></strong> pour soutenir son développement.
</p>

<p align="center">
  <a href="#install">Guide d’installation</a> ·
  <a href="#homebrew">Homebrew</a> ·
  <a href="https://github.com/itvincent-git/codex-usage-desktop/discussions">Proposer une fonctionnalité ou donner votre avis</a>
</p>

<p align="center">
  <a href="README.md">English</a> ·
  <a href="README_zh.md">简体中文</a> ·
  <a href="README_ja.md">日本語</a> ·
  <a href="README_zh-TW.md">繁體中文</a> ·
  <a href="README_ko.md">한국어</a> ·
  <a href="README_de.md">Deutsch</a> ·
  <a href="README_es.md">Español</a>
</p>

https://github.com/user-attachments/assets/1c7f6194-c525-4bf1-be83-aadbe11e7083

## Consulter les quotas Codex et les heures de réinitialisation

Le panneau de la barre des menus ou de la zone de notification et celui du bord d’écran partagent les mêmes paramètres d’affichage. Ils indiquent le **pourcentage restant et l’heure de réinitialisation des quotas sur 5 h, sur la semaine ou sur le mois**, ainsi que les tokens consommés et le coût estimé du jour. Les deux permettent d’ouvrir la fenêtre principale ou de quitter l’application. La consultation des quotas en temps réel utilise votre connexion locale à Codex.

Sur macOS et Windows, activez **Bord d’écran** dans **Paramètres → Bord d’écran**. Placez le pointeur près de l’indicateur au bord de l’écran pour afficher les quotas. Le panneau se replie quand vous éloignez le pointeur.

Faites un clic droit sur **l’icône de la barre des menus de macOS ou de la zone de notification de Windows** pour ouvrir le panneau. Sur macOS, vous pouvez afficher le résumé des quotas directement dans la barre des menus et personnaliser son contenu et les unités du compte à rebours. Sur Windows, survolez l’icône de la zone de notification pour voir le résumé.

![Survol du bord d’écran ou clic droit dans la barre des menus de macOS pour consulter les quotas Codex et les heures de réinitialisation](docs/screen-edge-menu-bar.webp)

*Cette animation montre l’interface macOS avec des exemples de comptes et de consommation.*

### Comprendre les réinitialisations de quota

Le tableau de bord des quotas affiche aussi les éléments suivants.

- Dernière annonce officielle de réinitialisation des tokens
- Réinitialisations récentes
- Historique des annonces sur 30 jours
- Variations quotidiennes du quota restant observées dans les journaux de session
- Crédits de réinitialisation disponibles, dates d’expiration et prévisions de réinitialisation

![Tableau de bord avec les quotas restants sur 5 h et sur la semaine, la dernière réinitialisation, les crédits disponibles et l’état de la prévision](docs/dashboard.jpg)

## Suivre le quota de votre abonnement Codex par modèle, projet et session

Si votre quota hebdomadaire baisse plus vite que prévu, vérifiez la part des **quotas sur 5 h et sur la semaine** utilisée par chaque modèle, projet ou session. La consommation est exprimée en pourcentage du quota correspondant.

![Gros plan sur les pourcentages des quotas sur 5 h et sur la semaine consommés par un modèle, un projet sur une journée et une session](docs/quota-usage-demo.webp)

- Dans **Modèle**, comparez le quota total utilisé sur la période sélectionnée et le quota consommé par million de tokens.
- Dans **Projet**, ouvrez un projet et développez une journée pour voir le quota consommé ce jour-là. Vous pouvez ensuite ouvrir les sessions de la journée.
- Dans **Sessions**, ouvrez une session. Le haut de la fiche indique le quota utilisé par la tâche et la variation observée du quota restant.

La consommation est estimée à partir des relevés des journaux de session locaux. Les estimations par modèle utilisent des sessions à modèle unique. Les sessions simultanées peuvent fausser l’attribution. La démonstration utilise des données fictives.

## Suivre les tokens Codex et les coûts estimés

Le tableau de bord indique le total des tokens, les tokens d’entrée, de sortie et en cache, le taux de succès du cache, les coûts estimés et la consommation moyenne par jour. Choisissez une période personnalisée pour comparer les évolutions quotidiennes et mensuelles.

Choisissez une vue pour examiner votre consommation.

- Projet
- Modèle
- Jour
- Mois
- Session

Le coût en dollars américains est estimé à partir des tarifs des modèles et du nombre de tokens.

### Comparer les projets

- Comparez côte à côte l’évolution quotidienne des tokens et des coûts estimés de chaque projet.
- Consultez l’entrée hors cache, l’entrée en cache, la sortie et le taux de succès du cache. Les barres comparent le total des tokens et les coûts estimés entre projets.
- Triez par nom, activité récente, tokens (total, entrée, cache ou sortie) ou coût estimé, par ordre croissant ou décroissant.
- Repérez vos projets Codex grâce à leurs noms et à leurs badges tout en gardant les chemins des dossiers visibles.
- Cliquez sur un projet pour accéder aux statistiques détaillées et rechercher des sessions regroupées par jour. Consultez les quotas sur 5 h et sur la semaine utilisés chaque jour, puis ouvrez une session pour examiner son activité.

![Tableau de bord des projets avec évolution quotidienne, répartition des tokens et coûts estimés](docs/project-usage-detail.webp)

### Examiner une session Codex

Retrouvez les sessions qui expliquent les chiffres des graphiques.

Recherchez une session par titre, projet ou modèle, puis ouvrez-la pour consulter son activité.

![Liste des sessions avec tokens utilisés, coûts estimés et quotas consommés](docs/session-detail-list.jpg)

Selon le contenu des journaux locaux, vous pouvez consulter les données suivantes.

- Tokens consommés et coût estimé
- Estimation des quotas utilisés sur 5 h et sur la semaine
- Variations du quota restant

Vous voyez ainsi **ce que Codex a fait** et **les ressources consommées par ce travail**.

![Chronologie d’une session avec commandes, appels d’outils et liens vers le JSONL brut](docs/session-detail.jpg)

Pour suivre les crédits payants, activez **Afficher les crédits débités par session** dans les paramètres. Cette option est désactivée par défaut. La vue Sessions, la liste des sessions du projet et les détails de chaque session affichent alors **Débits du solde · total de la session** à côté du coût estimé.

Les débits couvrent toute la durée de la session, y compris les jours en dehors de la période sélectionnée. Ils sont distincts des estimations en USD calculées à partir des tokens et peuvent inclure des crédits promotionnels et des ajustements de solde. Un montant négatif peut correspondre à un remboursement ou à un ajustement. Les données peuvent être partielles ou retardées. Le signe `—` indique une valeur inconnue. Les valeurs en cache sont signalées. Cliquez sur **Actualiser les crédits de session** pour demander une mise à jour.

## Comparer les comptes Codex et changer de compte

![Démonstration en anglais comparant les quotas restants et les heures de réinitialisation des comptes enregistrés avant un changement de compte en un clic](docs/account-switching-demo.gif)

Vous utilisez plusieurs comptes Codex ? Vérifiez lesquels ont encore du quota et quand leurs limites se réinitialisent pour choisir le compte de votre prochaine session.

- Enregistrez plusieurs comptes et comparez leurs quotas restants, leurs heures de réinitialisation et l’état de leurs abonnements.
- Gardez les quotas à jour grâce à l’actualisation en arrière-plan, sans vous reconnecter à chaque compte.
- Passez à un compte enregistré en un clic sans devoir vous identifier à nouveau.

Après le changement, redémarrez le client Codex concerné pour charger le nouveau compte. Consultez le [guide de changement de compte](docs/codex-accounts.md) pour connaître les versions compatibles et les prérequis.

*Les identités, dates d’abonnement et valeurs de consommation de la démonstration sont fictives.*

## Installation et prise en main

<a name="install"></a>

### Windows 10/11 x64

[Téléchargez le dernier programme d’installation Windows](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-windows-x64-setup.exe), ouvrez-le et suivez les instructions. Le programme NSIS installe l’application pour l’utilisateur actuel sans nécessiter d’installation pour tout le système.

> [!WARNING]
> Le programme d’installation Windows ne porte pas encore de signature Authenticode. Microsoft Defender SmartScreen peut donc signaler une application inconnue. Avant de continuer, vérifiez que le fichier provient des versions publiées sur le dépôt GitHub de ce projet.

L’application cherche d’abord les sessions dans `%USERPROFILE%\.codex`. Si elle n’y trouve aucune session JSONL, elle vérifie automatiquement la distribution WSL par défaut et utilise ses données dans `$HOME/.codex` et sa CLI Codex. Les sessions natives et WSL restent séparées pour éviter les doubles comptages.

### macOS

Choisissez la version adaptée à votre Mac.

| Mac | Téléchargement |
| --- | --- |
| Puce Apple (M1, M2, M3, M4 et suivantes) | [Télécharger le dernier DMG ARM64](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-arm64.dmg) |
| Intel | [Télécharger le dernier DMG x64](https://github.com/itvincent-git/codex-usage-desktop/releases/latest/download/codex-usage-desktop-macos-x64.dmg) |

Ouvrez le DMG et déplacez **Codex Usage Desktop** dans Applications. Vous pouvez aussi consulter [la dernière version et ses notes](https://github.com/itvincent-git/codex-usage-desktop/releases/latest).

> [!NOTE]
> L’application respecte Gatekeeper. Si macOS bloque le premier lancement, ouvrez **Réglages Système → Confidentialité et sécurité** et autorisez l’application.

### Homebrew

Ajoutez ce dépôt aux sources de Homebrew et installez le cask.

```bash
brew tap itvincent-git/codex-usage-desktop https://github.com/itvincent-git/codex-usage-desktop
brew install --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

Pour mettre l’application à jour, exécutez les commandes suivantes.

```bash
brew update
brew upgrade --cask itvincent-git/codex-usage-desktop/codex-usage-desktop
```

Chaque publication met à jour la version du cask, l’URL de téléchargement et les sommes de contrôle pour les puces Apple et Intel. La commande générale `brew upgrade` inclut ce cask. Les installations Homebrew enregistrées sous `latest` passent à une version numérotée à la mise à jour, sans réinstallation.

### Installer depuis le terminal

Le script détecte le type de processeur, télécharge le DMG correspondant et copie l’application dans `/Applications`.

```bash
curl -fsSL https://raw.githubusercontent.com/itvincent-git/codex-usage-desktop/main/scripts/install.sh | sh
```

Le script ne désactive ni ne contourne Gatekeeper.

### Prise en main

1. Utilisez la CLI Codex normalement pour créer des journaux de session dans `~/.codex` (ou `%USERPROFILE%\.codex` sous Windows).
2. Ouvrez Codex Usage Desktop. L’application analyse les journaux locaux et crée un index SQLite local.
3. Activez **Paramètres → Bord d’écran** ou explorez votre consommation dans les vues Modèle, Projet, Par jour, Par mois ou Sessions.

Aucun serveur d’analyse ni aucune base de données à configurer. Pour voir les limites en temps réel, vous devez être connecté à la CLI Codex locale. Au besoin, exécutez `codex login`, puis actualisez le tableau de bord.

## Autres fonctionnalités

### Au quotidien

- Application native pour macOS et Windows
- Lancement à l’ouverture de session
- Recherche automatique des mises à jour
- Interface en français, espagnol, anglais, chinois simplifié, chinois traditionnel, japonais, coréen et allemand
- Détection des sessions Codex sous WSL sur Windows
- Thèmes clair et sombre

### Exporter les données de consommation

Exportez les données de la période sélectionnée dans le tableau de bord au format **Excel (`.xlsx`)** ou **Markdown (`.md`)** pour les partager ou les analyser ailleurs.

## Confidentialité par défaut

Vos sessions Codex peuvent contenir des consignes, du code, des commandes et des informations sensibles sur vos projets.

Codex Usage Desktop conserve ces données sur votre ordinateur.

- L’application **lit les journaux de session localement** et **ne les envoie jamais en ligne**.
- Aucune clé API OpenAI ou LiteLLM requise.
- Aucun compte Codex Usage Desktop requis.
- Les statistiques agrégées sont stockées dans une base SQLite locale.
- Le projet est **gratuit et open source**.

Vous gardez la maîtrise de vos données Codex. La section [Confidentialité et accès réseau](#confidentialité-et-accès-réseau) précise comment l’application consulte les limites en temps réel et utilise le réseau.

## Confidentialité et accès réseau

L’application protège le contenu sensible de vos sessions Codex en le conservant sur votre appareil.

- L’application lit les journaux de `~/.codex` localement, sans les envoyer, les partager ou les modifier.
- La gestion des comptes stocke les identifiants privés en clair sur votre appareil. Le changement manuel de compte et l’actualisation des identifiants peuvent mettre à jour le fichier d’authentification de l’environnement Codex sélectionné. Les journaux de session et `config.toml` restent intacts.
- Vous n’avez aucune clé API OpenAI ou LiteLLM à saisir ou à enregistrer dans l’application.
- Les statistiques agrégées sont conservées dans un cache SQLite dans le dossier de données de l’application prévu par le système.
- L’application interroge directement ChatGPT pour connaître vos limites en temps réel avec vos identifiants Codex locaux, sans joindre vos journaux de session.
- La consultation facultative des crédits par session nécessite une connexion à ChatGPT. L’application utilise votre authentification Codex locale pour envoyer les ID de session directement à ChatGPT. Elle conserve les résultats en cache localement par compte et ne transmet pas le contenu des sessions.
- À l’ouverture des paramètres ou lorsqu’un rappel est prévu, l’application vérifie via GitHub CLI (gh) si vous avez déjà donné une étoile à ce dépôt. Seul un clic sur « Donner une étoile sur GitHub » ajoute une étoile avec le compte actif de gh. Aucune donnée de session n’est envoyée à GitHub.
- L’application utilise aussi le réseau pour télécharger des polices publiques, obtenir les tarifs des modèles et les prévisions de quota et vérifier les mises à jour. Elle conserve les tarifs en cache localement. Ces requêtes ne contiennent ni journaux de session ni statistiques de consommation.

## Compatibilité et limites actuelles

- Des versions sont disponibles pour macOS sur puce Apple et Intel et pour Windows 10/11 x64. Aucun paquet Linux n’est proposé pour le moment.
- Sous Windows, en l’absence de sessions natives, seule la distribution WSL par défaut est consultée. Les données de plusieurs distributions ne sont pas fusionnées.
- Les calculs utilisent les journaux Codex locaux. Les coûts sont des estimations fondées sur les tarifs disponibles.
- Le coût estimé des modèles inconnus est fixé à zéro par défaut.
- Les détails disponibles dépendent du contenu du journal local de chaque session.

## Options avancées

- `CODEX_HOME` désigne le dossier de base de Codex. Une valeur non vide a priorité et désactive la détection automatique Windows/WSL.
- `CODEX_CLI_PATH` indique le chemin de l’exécutable ou du script de lancement de la CLI Codex (`codex`, `codex.exe` ou `codex.cmd` selon le cas).
- `CODEX_USAGE_TIMEZONE` définit le fuseau horaire du regroupement par jour. Par défaut, l’application utilise celui du système, puis UTC à défaut.

## Développement

Codex Usage Desktop utilise React 19, Vite, Tauri v2 et un moteur natif de traitement des données de consommation en Rust.

Installez Node.js `^24.15.0 || >=26.0.0`, `pnpm`, Rust, [sccache](https://github.com/mozilla/sccache#installation) (`brew install sccache` sur macOS ou `cargo install sccache --locked`) et les dépendances système de Tauri v2. Lancez ensuite l’application de bureau.

```bash
pnpm install
pnpm tauri dev
```

Exécutez les vérifications suivantes.

```bash
pnpm test
pnpm typecheck
cd src-tauri && cargo test
```

Utilisez `pnpm tauri build` pour créer les paquets d’installation.

La compilation Rust utilise sccache via `.cargo/config.toml`. La compilation incrémentielle est désactivée. Consultez les statistiques du cache avec `sccache --show-stats`. L’intégration continue utilise le cache de GitHub Actions et les compilations locales utilisent le disque local.

## Historique des étoiles

<a href="https://www.star-history.com/?repos=itvincent-git%2Fcodex-usage-desktop&type=date&legend=top-left">
 <picture>
   <source media="(prefers-color-scheme: dark)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&theme=dark&legend=top-left" />
   <source media="(prefers-color-scheme: light)" srcset="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
   <img alt="Graphique de l’évolution du nombre d’étoiles sur GitHub" src="https://api.star-history.com/chart?repos=itvincent-git/codex-usage-desktop&type=date&legend=top-left" />
 </picture>
</a>
