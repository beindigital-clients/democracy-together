# Déploiement — Democracy Together

> Runbook de mise en ligne. Objectif : **qu'une autre personne que l'auteur
> initial puisse déployer**, ce qui n'était possible pour personne jusqu'ici
> (audit § 3.4).
>
> Deux services, déployés séparément : **Convex** (backend, données, auth,
> contenus éditoriaux) et **Vercel** (application Next.js). Ils ne partagent
> aucun fichier de configuration : chacun porte ses propres variables, et c'est
> la principale source d'erreur. (Sanity, un temps le CMS des actualités, de
> l'accueil et de l'à-propos, a été retiré le 01/10/2026.)

## Déploiement en cours

La plateforme tourne aujourd'hui sur le déploiement Convex de
**développement**, et non sur un déploiement de production — décision assumée
et temporaire, le temps de la validation de l'application.

| | |
|---|---|
| Déploiement | `dev/mamadou-seck` (`rare-alpaca-677`) |
| Cloud URL | `https://rare-alpaca-677.convex.cloud` → `NEXT_PUBLIC_CONVEX_URL` |
| HTTP Actions URL | `https://rare-alpaca-677.convex.site` → `CONVEX_SITE_URL`, consommée par `convex/auth.config.ts` |

Ce document devient donc une **liste à dérouler le jour de la bascule** : les
deux URL changent, et aucune des variables du § 1 ne suit le code — un
déploiement de production naît vide, sans compte ni donnée. D'ici là, les
avertissements « jamais en production » du § 1.1 valent déjà : ce déploiement de
développement sert l'application réelle.

### État au 01/10/2026

Le build Vercel ne lance que `next build` : il ne pousse jamais Convex. Tout
code Convex fusionné dans `main` se pousse donc à la main, sinon le site appelle
des fonctions que le déploiement ne connaît pas encore (« Could not find public
function »).

- **Code poussé** : `main@762d233` (fusion de #142), le 01/10 à 14:15, par
  `npx convex dev --once`. Les pushs du matin avaient apporté #140 et #141
  (`main@71153bd`, 07:41), puis #139 (`main@eed72b5`, 07:45).
- **Méthode** : depuis une copie propre de `main`, jamais depuis un dossier de
  travail, qui peut porter une autre branche ou des changements non commités :

  ```bash
  git fetch origin
  git worktree add --detach /tmp/dt-convex-push origin/main
  cd /tmp/dt-convex-push && pnpm install --frozen-lockfile
  pnpm typecheck:convex
  CONVEX_DEPLOYMENT=dev:rare-alpaca-677 npx convex dev --once
  npx convex function-spec     # contrôle : les nouvelles fonctions y figurent
  cd - && git worktree remove --force /tmp/dt-convex-push
  ```

  Un `npx convex dev` lancé depuis une branche plus ancienne écraserait ce
  déploiement.
- **Index ajoutés** par ces pushs : `conversationTyping.by_conversation_and_userId`
  (#141), `membershipApplications.by_member` (#140),
  `workspaceNotes.by_workspace_and_createdAt` (#134, qui n'avait jamais été
  poussé), et la nouvelle table `contentNews` avec `by_slug` et
  `by_status_and_publishedOn` (#142). Le push n'a touché à aucune donnée.
- **Commande jouée** après le push, comme le demande #142 :
  `npx convex run contenus/migration:importCodedContent '{}'`. Résultat :
  `news: 3`, et 0 pour les événements, rediffusions, partenaires et
  thématiques, déjà en base. Les trois articles sont servis par Convex et
  modifiables dans l'onglet Actualités du back-office.

### Remise à niveau du 29/09/2026

Le déploiement exécutait encore les fonctions du 26/09, sans `payments/` ni
`contenus/`, d'où l'erreur 500 de `/fr/adhesion` et les « Could not find public
function » des pages Événements. Remise à niveau du 29/09 :

- **Code poussé** : `main@1c3a11a`, par `npx convex dev --once`.
- **Données supprimées** : deux fiches `youthProfiles` créées par les tests E2E
  le 02/07, dans un format antérieur à l'historique git, bloquaient le schéma.
  Rien d'autre n'a été touché. Deux tables hors schéma restent en base, sans
  effet : `payments` (deux dons Stripe de test, expirés) et `introRequests`
  (vide).
- **Commandes du § 10.3 jouées**, sans `--prod` : `importCodedContent`
  (14 événements, 4 rediffusions, 5 partenaires, 5 thématiques),
  `searchIndexing:backfill`, `counters:recompute` sur `newsletterSubscriptions`
  et `orgAdmin:backfillPublicationOrganizations`.
- **Commande non jouée** : `newsletter:migrateLegacySubscribers`. Elle écrit
  aux 40 abonnés hérités pour leur demander une confirmation, et relève d'une
  décision à part. En attendant, le compteur d'abonnés affiche 0.

Variables du déploiement Convex à cette date :

| Variable | État | Avant la mise en ligne |
|---|---|---|
| `AUTH_DEV_OTP`, `RECAPTCHA_DISABLED` | posées : le mode développement est assumé | à retirer (§ 1.1), après avoir posé `RECAPTCHA_SECRET_KEY` |
| `PAYMENTS_BANK_IBAN`, `PAYMENTS_BANK_BIC`, `PAYMENTS_BANK_HOLDER`, `PAYMENTS_BANK_NAME` | **valeurs fictives** : titulaire « COMPTE FICTIF », code banque inexistant | remplacer par les coordonnées bancaires du client |
| `ASSOCIATION_ADDRESS`, `ASSOCIATION_RNA`, `ASSOCIATION_SIRET`, `ASSOCIATION_REPRESENTATIVE` | **valeurs fictives** : mention « fictif » ou « test », identifiants à zéro | remplacer par les informations légales du client |
| `TWO_FACTOR_ENCRYPTION_KEY` | vraie clé aléatoire de 32 octets | **la garder** sur ce déploiement : en changer oblige chaque compte à réactiver sa double authentification |
| `ASSOCIATION_TAX_RECEIPT_ELIGIBLE` | non posée, donc `false` | `true` seulement une fois le rescrit fiscal obtenu |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | clés de **test** | clés live, webhook déclaré sur `<CONVEX_SITE_URL>/payments/webhook/stripe` (§ 10.2) |
| `RECAPTCHA_SECRET_KEY` | absente | compte Google reCAPTCHA v3, en paire avec `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` sur Vercel |
| `AI_GATEWAY_API_KEY` | absente | compte Vercel AI Gateway ; facultative (§ 1.5) |
| `NEWSLETTER_UNSUBSCRIBE_MAILTO` | absente | vraie boîte de l'association ; facultative |
| `CERCLE_SENDER_NAME`, `CERCLE_SENDER_ADDRESS` | absentes (repères « À CONFIRMER » dans les messages) | **nom et adresse postale de l'association**, obligatoires : tant qu'ils manquent, aucun message du Cercle n'est envoyé à de vraies personnes (`docs/cercle-amis.md` § 5) |
| `CERCLE_REPLY_TO` | absente | **boîte de l'association qui reçoit les réponses aux invitations** (`Reply-To`), obligatoire pour envoyer les invitations : l'adresse personnelle du signataire n'apparaît jamais |
| `CERCLE_ALERT_EMAILS` | absente (personne n'est prévenu, rien n'échoue) | adresses (séparées par des virgules, 5 au plus) prévenues par e-mail à chaque nouvelle demande du Cercle ; facultative (`docs/cercle-amis.md` § 11) |
| `EMAIL_DAILY_LIMIT` | absente (pas de plafond) | quota quotidien du service d'envoi (ex. 100 sur l'offre gratuite de Resend) : un envoi groupé se poursuit alors sur plusieurs jours (`docs/cercle-amis.md` § 6) |

`ASSOCIATION_NAME`, `ASSOCIATION_LEGAL_FORM`, `NEWSLETTER_BATCH_SIZE`,
`NEWSLETTER_RATE_PER_MINUTE`, `AUDIENCE_RETENTION_DAYS`,
`AUDIENCE_MAX_HITS_PER_MINUTE` et `TRANSLATION_MODEL` gardent les valeurs par
défaut du code.

> ⛔ **Ne recopiez pas cet environnement vers la production.** Un
> `npx convex env list > .env.convex` rejoué sur le déploiement de production y
> porterait les valeurs fictives et les drapeaux de développement.

Restent à faire dans le back-office : importer l'édition 2026 des rapports,
initialiser le barème (`payments/plans:publicPlans` renvoie une liste vide
d'ici là) et rendre la double authentification obligatoire pour les
administrateurs. La liste complète est au § 10.3.

---

## 0. Avant de commencer

| Prérequis | Détail |
|---|---|
| Node 22 · pnpm 10.33.2 | version épinglée par `packageManager` dans `package.json` |
| Accès Convex | droits de déploiement sur le projet de production |
| Accès Vercel | droits de déploiement sur le projet |
| Fournisseur e-mail | compte Resend (ou équivalent) + domaine d'envoi vérifié |
| reCAPTCHA v3 | paire de clés sur google.com/recaptcha/admin |

```bash
pnpm install --frozen-lockfile
pnpm typecheck && pnpm typecheck:convex && pnpm test && pnpm build
```

Ne déployez pas sur un arbre qui ne passe pas ces quatre commandes : la CI
(`.github/workflows/ci.yml`) joue exactement les mêmes.

---

## 1. Où va chaque variable

C'est le point qui fait perdre le plus de temps. **Deux environnements
distincts**, qui ne communiquent pas :

### 1.1 Environnement du **déploiement Convex** (`npx convex env set`)

Ces variables ne sont **jamais** dans `.env.local`, jamais sur Vercel, jamais
côté client. Elles sont lues par les fonctions Convex.

| Variable | Rôle | Obligatoire en prod |
|---|---|---|
| `JWT_PRIVATE_KEY` | clé RS256 de signature des jetons Convex Auth | **oui** |
| `JWKS` | jeu de clés publiques correspondant | **oui** |
| `SITE_URL` | base des liens dans les e-mails sortants (invitations, désinscription newsletter, rappels d'événements) | **oui** |
| `AUTH_RESEND_KEY` | clé API Resend | **oui** (voir § 1.3) |
| `AUTH_EMAIL_FROM` | expéditeur, ex. `Democracy Together <no-reply@…>` | recommandé |
| `AUTH_EMAIL_PROVIDER` | `resend` (défaut déduit de la clé) | non |
| `RECAPTCHA_SECRET_KEY` | vérification serveur du jeton reCAPTCHA v3 | **oui** (voir § 1.4) |
| `AI_GATEWAY_API_KEY` | passerelle Vercel AI Gateway, pour la modération assistée par IA **et** pour les contrôles KOHOP (embeddings, avis sur les passages, synthèse des liens) | non — sans elle, la modération reste entièrement humaine et les étapes « sens » et « avis de l'IA » du contrôle d'originalité KOHOP sont rapportées *indisponibles* |
| `PLAGIARISM_PROVIDER` | KOHOP : service anti-plagiat externe — `none` (défaut, **le contrôle externe est alors « indisponible »** et le chef de revue doit reconnaître, de façon journalisée, qu'il poursuit sans lui) ou `fake` (essais et démonstrations uniquement). Un fournisseur réel s'ajoute dans `convex/lib/plagiarism/` une fois choisi par le client (décision D-17) | non — mais sans lui, chaque acceptation KOHOP exige la reconnaissance explicite |
| `PLAGIARISM_API_KEY` | KOHOP : clé du fournisseur anti-plagiat choisi (ne passe jamais par le navigateur) | seulement avec un fournisseur réel |
| `BOOTSTRAP_ADMIN_EMAIL` | adresse autorisée à devenir le **premier** administrateur | le temps de l'amorçage seulement (§ 5) |
| `AUTH_DEV_OTP` | ⛔ **NE JAMAIS DÉFINIR EN PRODUCTION** | — |
| `RECAPTCHA_DISABLED` | ⛔ **NE JAMAIS DÉFINIR EN PRODUCTION** (contournement de dev) | — |

`CONVEX_SITE_URL` est posée automatiquement par Convex et consommée par
`convex/auth.config.ts` : rien à faire.

La paire `JWT_PRIVATE_KEY` / `JWKS` se génère une fois :

```bash
npx @convex-dev/auth          # génère la paire et propose de la poser
# ou, manuellement :
npx convex env set JWT_PRIVATE_KEY -- "$(cat private.pem)"
npx convex env set JWKS '<jwks json>'
npx convex env set SITE_URL https://<domaine-de-production>
npx convex env set AUTH_RESEND_KEY re_xxxxxxxx
npx convex env set RECAPTCHA_SECRET_KEY 6Lxxxxxxxx
npx convex env list            # contrôle : ni AUTH_DEV_OTP ni RECAPTCHA_DISABLED
```

> ⛔ **`AUTH_DEV_OTP` en production est une faille, pas une commodité.** Ce seul
> drapeau ouvre simultanément : l'écriture **en clair** de chaque code de
> connexion OTP dans `devOtpCodes` et son oracle de relecture
> (`convex/otp.ts`), l'injection des seeds de démonstration (`convex/seed.ts`,
> `convex/seedPublications.ts`), sept oracles de lecture qui cessent de renvoyer
> `null`, et les mutations `convex/devAdmin.ts` (dont la purge d'utilisateur).
> Il ne doit exister que sur les préversions et en développement. Détail
> complet dans l'issue #47.

### 1.2 Environnement **Vercel** (projet → Settings → Environment Variables)

| Variable | Rôle |
|---|---|
| `NEXT_PUBLIC_CONVEX_URL` | URL du déploiement Convex de production |
| `NEXT_PUBLIC_SITE_URL` | URL canonique du site (metadata, sitemap, hreflang) |
| `NEXT_PUBLIC_RECAPTCHA_SITE_KEY` | clé **de site** reCAPTCHA (publique, lue par le navigateur) |
| `DEMO_NOINDEX` | à **définir** tant que ce n'est pas le site final — ajoute `X-Robots-Tag: noindex, nofollow` ; **à retirer au lancement réel** |

Tout ce qui est préfixé `NEXT_PUBLIC_` est **inscrit dans le bundle client** :
n'y mettez jamais un secret. La clé **secrète** reCAPTCHA va sur Convex (§ 1.1),
jamais ici.

Les variables `NEXT_PUBLIC_SANITY_*` et `SANITY_API_READ_TOKEN` ne sont plus
lues depuis le retrait de Sanity : elles peuvent être supprimées du projet.

### 1.3 Le cas de l'e-mail : échec assumé plutôt que silence

`convex/email.ts` est **fail-closed** : sans fournisseur configuré et hors
`AUTH_DEV_OTP`, l'envoi lève `EMAIL_PROVIDER_NOT_CONFIGURED` au lieu de
simuler un succès. Conséquence concrète en production sans `AUTH_RESEND_KEY` :
**la connexion par code est impossible** (aucun code n'est envoyé), les
invitations échouent et les campagnes newsletter comptent leurs échecs.
Posez la clé avant d'ouvrir le site.

### 1.4 reCAPTCHA : fail-closed lui aussi

Depuis #24, `convex/lib/recaptcha.ts` **rejette** la soumission quand
`RECAPTCHA_SECRET_KEY` est absente, au lieu de laisser passer. Les **sept**
formulaires publics sont concernés : contact, adhésion, newsletter, inscriptions
aux événements, rappels, jeunes, mentorat. Sans la clé en production, ils sont
tous en panne — visiblement, ce qui est le but : une clé oubliée doit se voir,
pas ouvrir la porte en silence.

Le contournement existe mais se demande **explicitement**, par une variable
distincte de l'absence de clé :

```bash
npx convex env set RECAPTCHA_DISABLED true   # dev / préversion UNIQUEMENT
```

Posé **sans** `AUTH_DEV_OTP`, le contournement journalise une erreur à chaque
soumission : selon les règles du § 1.1, un déploiement qui n'a pas ce second
drapeau n'est ni un dev local ni une préversion de CI. Le filet reste la
vérification avant mise en service (`npx convex env list --prod`) ; cette alarme
n'en est que le rappel au moment où la porte s'ouvre.

> L'alarme testait auparavant `NODE_ENV`, que Convex pose à « production » sur
> **tous** ses déploiements. Elle criait donc aussi sur le dev et sur chaque
> préversion, où le contournement est posé exprès — au point qu'une vraie erreur
> en production aurait produit la ligne que tout le monde avait appris à
> ignorer.

S'y ajoutent des plafonds **non forgeables** (`enforcePublicFormLimit`) : par IP
et globaux par formulaire, indépendants de toute donnée fournie par l'appelant.
Rien à configurer, mais c'est ce qui rend le quota réel.

### 1.5 Modération assistée par IA : facultative, et éteinte par défaut

`AI_GATEWAY_API_KEY` alimente la modération éditoriale assistée
(`convex/aiModeration.ts`, cadrage complet dans `docs/moderation-ia.md`). Elle
se pose comme les autres, sur le **déploiement Convex** — la clé ne transite
jamais par le navigateur :

```bash
npx convex env set AI_GATEWAY_API_KEY vck_xxxxxxxx
```

Trois points qui distinguent cette variable des précédentes :

1. **elle n'est pas obligatoire.** Sans elle, aucun dépôt n'est analysé et la
   file de modération fonctionne comme avant — c'est-à-dire entièrement à la
   main. Un déploiement qui ne veut pas de ce dispositif n'a rien à faire ;
2. **son absence ne publie jamais rien.** Contrairement à reCAPTCHA, où
   « fail-closed » veut dire *rejeter*, ici il veut dire *laisser à un
   humain* : clé absente, passerelle injoignable ou réponse illisible
   renvoient le dépôt dans la file. Le pire cas du dispositif est son
   inexistence ;
3. **la clé ne suffit pas à l'armer.** Le mode est réglé dans
   `/admin/moderation-ia`, et vaut `off` tant qu'un administrateur ne l'a pas
   changé. Poser la clé ouvre la possibilité, pas la fonction.

Le plafond de dépense vit dans le même écran (« plafond d'appels par
24 heures ») et non dans une variable : il se change sans redéploiement, et
son dépassement renvoie les dépôts en file au lieu de les publier en aveugle.

Avant de poser la clé, un aller-retour réel avec la passerelle se vérifie en
une commande — elle n'écrit rien et coûte deux appels :

```bash
AI_GATEWAY_API_KEY=vck_xxx node scripts/verifier-passerelle-ia.mjs
```

C'est la seule vérification que la CI ne peut pas jouer (elle simule la
passerelle). Elle contrôle le transport, la sortie contrainte par schéma, la
lecture de la réponse, puis — sur un texte volontairement fautif — que le
barème est réellement appliqué.

---

## 2. Déployer Convex

```bash
npx convex deploy            # pousse schéma + fonctions sur la production
```

Le déploiement applique le schéma (`convex/schema.ts`) et enregistre les crons
de `convex/crons.ts` — aujourd'hui un seul : `event-reminders`, tous les jours à
**07:00 UTC** (rappels F-55). Vérifiez ensuite dans le tableau de bord Convex
que le cron apparaît et que `npx convex env list` est conforme au § 1.1.

**Sur Vercel**, le build doit déployer Convex *puis* builder Next, pour que
`NEXT_PUBLIC_CONVEX_URL` pointe sur le déploiement fraîchement poussé. Build
command du projet :

```
npx convex deploy --cmd 'pnpm build'
```

avec `CONVEX_DEPLOY_KEY` (clé de **production**) en variable d'environnement
Vercel. Sans cela, gérez les deux étapes à la main et tenez
`NEXT_PUBLIC_CONVEX_URL` à jour vous-même.

> ⚠️ La clé de déploiement **Preview** utilisée par `.github/workflows/e2e.yml`
> est distincte et ne peut pas écrire en production. Ne les confondez pas.

### 2.1 Amorcer les compteurs du back-office — **une fois, après le déploiement**

Les tableaux de bord (`/admin`, `/admin/impact`) et le nombre d'abonnés de la
newsletter lisent des **compteurs dénormalisés**, tenus à l'écriture dans la
table `counters` (issue #8). Ils ne chargent donc plus les tables pour en lire
la longueur — le coût de ces écrans ne dépend plus de la taille du réseau.

Conséquence à la mise en ligne : sur un déploiement qui portait **déjà** des
données, aucune ligne `counters` n'existe, et ces écrans afficheraient des zéros
jusqu'à la prochaine écriture. Une commande les recalcule depuis les tables :

```bash
npx convex run counters:recompute '{}' --prod
```

Elle rend la liste des compteurs posés, par exemple :

```json
{ "counters": [{ "key": "users", "value": 12 }, { "key": "organizations.active", "value": 7 }, ...] }
```

À rejouer **uniquement** si des lignes ont été écrites hors mutation (console
Convex, script de reprise) : c'est l'outil de réconciliation, pas une tâche
périodique. Sur une base volumineuse, recomptez clé par clé
(`'{"key":"users"}'`) : la commande refuse d'écrire un compte tronqué plutôt que
de servir un chiffre faux.

---

## 3. Contenus éditoriaux

Il n'y a **pas de CMS séparé**. Les actualités, événements, replays,
partenaires, la revue de presse, les thématiques et la médiathèque vivent dans
Convex et se modifient dans le back-office (`/admin/contenus`, rang éditeur).
Le contenu codé s'y recopie par `importCodedContent` (§ 10.3) — idempotent : le
rejouer n'écrase rien de ce qu'un éditeur a modifié. Les trois actualités y
sont entrées le 01/10/2026 : sur un déploiement où l'import avait déjà été
joué, **le rejouer une fois** pour les y ajouter.

L'accueil, l'à-propos et les autres contenus (rapports, jeunes, adhésion,
baromètre) sont en TypeScript dans `src/lib/*-content.ts` et exigent un
développeur pour être modifiés.

---

## 4. Déployer l'application (Vercel)

1. Connecter le dépôt, brancher la branche de production. Le projet Vercel
   `democracy-together` est dans l'équipe personnelle `seck-mamadous-projects`
   (offre Hobby) depuis le 01/12/2026 ; l'équipe n'accepte pas de collaborateurs.
2. Poser les variables du § 1.2.
3. Build command : voir § 2. Package manager : pnpm (verrou `pnpm-lock.yaml`).
4. Déployer, puis brancher le domaine définitif et **retirer `DEMO_NOINDEX`**
   au lancement réel.

### 4.1 Passer de `*.vercel.app` à `beta.democracy-together.org`

À faire **avant** d'envoyer les invitations du Cercle : les liens d'un e-mail
envoyé (confirmation, « Non merci », connexion) vivent chez les destinataires et
ne se rattrapent pas. Le domaine d'envoi `democracy-together.org` est déjà
vérifié dans Resend ; les liens doivent pointer vers le même domaine, sinon les
messageries se méfient (expéditeur et liens sur deux domaines, et `vercel.app`
est un domaine partagé).

1. **Vercel** (projet → Settings → Domains) : ajouter `beta.democracy-together.org`.
   Vercel affiche l'enregistrement DNS attendu (un `CNAME`).
2. **DNS** (chez le gestionnaire du domaine) : créer cet enregistrement. Il ne
   touche pas aux e-mails du domaine (les enregistrements `MX` sont sur le
   domaine nu).
3. **Vercel** (Environment Variables, Production) : `NEXT_PUBLIC_SITE_URL` =
   `https://beta.democracy-together.org`, puis redéployer (cette variable est lue
   au build). Laisser `DEMO_NOINDEX` définie.
4. **Convex** : `npx convex env set SITE_URL https://beta.democracy-together.org`
   (base de tous les liens des e-mails).
5. Contrôler : `curl -sI https://beta.democracy-together.org/fr | grep -i
   x-robots-tag` doit afficher `noindex, nofollow`.
6. L'ancienne adresse `democracy-together.vercel.app` redirige (307, chemin et
   paramètres conservés) vers le site canonique : la règle est dans
   `next.config.ts`, elle s'active quand `NEXT_PUBLIC_SITE_URL` n'est plus cette
   adresse, et ne touche ni les préversions ni `localhost`. Elle est
   temporaire (307) car l'adresse canonique change encore au lancement réel.

Au lancement réel : choisir l'adresse définitive (`www.democracy-together.org`
ou le domaine nu), la brancher comme ci-dessus, retirer `DEMO_NOINDEX`,
redéployer, puis rediriger `beta.democracy-together.org` vers cette adresse
pour que les liens des invitations déjà envoyées continuent de marcher.

`.vercelignore` exclut déjà `tests`, `.claude`, `.agents`, `.codegraph`,
`.gstack`, `playwright-report` et `test-results` du paquet déployé.

---

## 5. Amorçage de l'administrateur initial

Sur un déploiement neuf, la table `users` est vide et **aucun chemin applicatif**
ne peut créer le premier administrateur — chacun suppose un compte privilégié
déjà en place :

| Chemin | Garde | Amorçage possible ? |
|---|---|---|
| `users.setRole` | `requireNetworkRole(ctx, 'admin')` | non — exige un admin existant |
| `accounts.createAccount` | `requireNetworkRole(ctx, 'admin')` | non — idem |
| `organizations.reviewApplication` | approbation d'une candidature | non — n'accorde que `membre` |
| `devAdmin.setRoleByEmail` | `internalMutation` + `AUTH_DEV_OTP === 'true'` | **jamais en production** : le § 1.1 l'interdit |

`convex/bootstrap.ts` (issue #47) ferme ce cercle sans toucher à la surface de
développement : c'est le chemin d'amorçage **de production**.

### 5.1 La procédure

Prérequis : le § 2 est fait (`npx convex deploy`), donc la fonction
`bootstrap:bootstrapAdmin` existe sur le déploiement visé.

```bash
# 1. Désigner l'adresse que le déploiement autorise à devenir administrateur.
npx convex env set BOOTSTRAP_ADMIN_EMAIL 'admin@democracytogether.org' --prod

# 2. Amorcer. L'adresse passée ici doit correspondre à la variable : la
#    variable dit qui le déploiement autorise, l'argument dit qui vous visiez.
#    Une faute de frappe est rejetée, elle ne promeut personne.
npx convex run bootstrap:bootstrapAdmin \
  '{"email":"admin@democracytogether.org"}' --prod

# 3. Retirer la variable : elle n'a plus d'utilité.
npx convex env remove BOOTSTRAP_ADMIN_EMAIL --prod
```

Retour attendu à l'étape 2 :

```json
{ "ok": true, "created": true, "email": "admin@democracytogether.org", "userId": "..." }
```

**Se connecter ensuite** : aucun mot de passe n'est créé — il n'en existe pas à
ce stade. Le compte est connectable dès que sa ligne `users` existe : aller sur
`/fr/connexion-otp`, demander un code à usage unique, le saisir. (Si aucun code
n'arrive : § 1.3, la clé e-mail n'est pas posée.)

L'étape 3 est une mesure d'hygiène, **pas** ce qui referme la porte : c'est la
garde « zéro admin » qui le fait. Une variable oubliée sur le déploiement ne
rouvre donc rien.

### 5.2 Pourquoi ce n'est pas une porte dérobée permanente

| Protection | Effet |
|---|---|
| `internalMutation` | hors API publique : invocable depuis le serveur ou la CLI, **jamais** par un client |
| Garde `BOOTSTRAP_ADMIN_EMAIL` | variable **dédiée**, indépendante d'`AUTH_DEV_OTP` : l'amorçage n'ouvre aucune des surfaces listées au § 1.1 |
| Correspondance de l'adresse | la variable et l'argument doivent concorder — pas de promotion d'une adresse arbitraire |
| Garde « zéro admin » | dès qu'un administrateur existe, la mutation est **inopérante** : elle ne sert qu'une fois, sur un déploiement neuf |
| Audit (`admin.bootstrapped`) | trace dans `auditLog`, sans acteur — l'opération vient de la CLI, pas d'un compte de la plateforme |
| Rôle non paramétrable | la fonction ne sait accorder que `admin` ; tout le reste passe par `users.setRole`, audité et réservé aux administrateurs |

Tests de ces gardes : `convex/bootstrap.test.ts`.

### 5.3 Diagnostic

| Message | Cause | Correctif |
|---|---|---|
| `BOOTSTRAP_ADMIN_NOT_CONFIGURED` | `BOOTSTRAP_ADMIN_EMAIL` absente du déploiement visé | étape 1 — contrôler avec `npx convex env list --prod` |
| `BOOTSTRAP_EMAIL_MISMATCH` | l'adresse passée en argument diffère de la variable | comparer les deux (casse et espaces sont normalisés, le reste non) |
| `BOOTSTRAP_ALREADY_DONE` | un administrateur existe déjà | normal : l'amorçage ne sert qu'une fois. Passer par le back-office (§ 5.4 si l'accès est perdu) |
| `INVALID_EMAIL` | adresse mal formée | corriger la variable **et** l'argument |
| `Could not find function` | le code n'est pas déployé sur la cible | `npx convex deploy` d'abord (§ 2) |

### 5.4 Reprise d'un déploiement dont l'accès admin est perdu

L'amorçage ne rejoue pas, et `users.setRole` refuse par construction de
rétrograder le dernier administrateur : un déploiement en service a donc toujours
au moins un compte admin. Si son **accès** est perdu (adresse hors service), la
voie normale reste le back-office depuis un autre compte administrateur.

Si aucun administrateur n'est joignable, la seule sortie est le tableau de bord
Convex (onglet *Data*, table `users`) : soit corriger le champ `email` du compte
admin, soit retirer son `role` — l'amorçage du § 5.1 redevient alors possible,
puisqu'il ne reste aucun admin. À réserver au dernier recours : cette
intervention n'est pas auditée par la plateforme, la tracer ailleurs.

Une fois le premier administrateur en place, la suite est déjà opérationnelle :
il ouvre les comptes suivants depuis le back-office (`accounts.createAccount`,
formulaire `src/components/admin/create-account-form.tsx`), et l'approbation d'une
candidature crée l'organisation et invite son contact
(`organizations.reviewApplication`).

---

## 6. Reprise de données et import initial

> ### 🚧 TODO — bloqué par l'issue #48 (dont le prérequis #47 est levé : § 5)
>
> **Aucun mécanisme d'import n'existe à ce jour.** Cette section sera complétée
> quand #48 aura livré l'import en lot.

**État actuel.** Le dépôt ne contient que deux modules de peuplement, tous deux
explicitement **illustratifs** et gardés par `AUTH_DEV_OTP` — donc inutilisables
en production :

| Module | Contenu |
|---|---|
| `convex/seed.ts` | think tanks de démonstration pour l'annuaire (noms fictifs) |
| `convex/seedPublications.ts` | publications de démonstration pour la bibliothèque |

Il n'existe ni module d'import, ni script dédié, ni format d'échange documenté.
Pour ouvrir la plateforme à N think tanks fondateurs, il faut aujourd'hui saisir
N fois le formulaire d'invitation à la main, puis attendre que chaque
organisation remplisse sa fiche.

**Ce qu'attend #48** : un import d'invitations en lot et un import
d'organisations, **authentifiés** (`requireNetworkRole(ctx, 'admin')`) et non
gardés par une variable d'environnement, idempotents, avec un rapport ligne à
ligne (créée / déjà présente / invalide) et un CSV d'exemple aux colonnes
documentées. À décrire ici une fois livré : format attendu, commande, lecture du
rapport.

> ⚠️ N'improvisez pas un import de masse derrière `AUTH_DEV_OTP` en attendant :
> ce serait exactement la régression de sécurité décrite au § 1.1.

---

## 7. Contrôles après mise en ligne

| Contrôle | Attendu |
|---|---|
| `https://<domaine>/` | redirige vers `/fr` (ou `/en` selon la langue du navigateur) |
| `npx convex env list` | conforme au § 1.1, **sans `AUTH_DEV_OTP` ni `RECAPTCHA_DISABLED`** |
| En-têtes HTTP | CSP présente sur toutes les routes ; HSTS, `X-Content-Type-Options`, `Referrer-Policy`, `Permissions-Policy` |
| `X-Robots-Tag` | présent tant que `DEMO_NOINDEX` est posée, **absent** au lancement réel |
| `/fr/actualites` et `/admin/contenus/actualites` | les articles s'affichent, et le back-office les liste (sinon : import du § 10.3 non joué) |
| Connexion par code | un e-mail arrive réellement (sinon : § 1.3) |
| Zone privée (`/admin`) | redirige vers la connexion **avant tout rendu** (gating serveur, `src/proxy.ts`) |
| Formulaire de contact | soumission acceptée (donc `RECAPTCHA_SECRET_KEY` bien posée, § 1.4), message visible dans le back-office |
| Tableau de bord Convex | cron `event-reminders` enregistré |
| `/admin` et `/admin/impact` | compteurs cohérents avec les données (sinon : § 2.1 non joué) |

---

## 8. Revenir en arrière

- **Application** : Vercel → *Deployments* → promouvoir le déploiement
  précédent. Immédiat, sans effet sur les données.
- **Backend Convex** : un `convex deploy` **n'est pas réversible d'un clic**.
  Redéployez le commit précédent (`git checkout <sha> && npx convex deploy`).
  ⚠️ Une migration de schéma qui a supprimé ou rétréci un champ ne se défait pas
  en redéployant : les données sont déjà parties. Traitez tout changement de
  schéma destructeur comme une opération à sens unique et sauvegardez avant.

---

## 11. KOHOP (contributions relues par les pairs)

Aucune action de déploiement ne vous est demandée par ce chantier : il n'a créé aucun déploiement et n'a modifié aucune variable. Les variables nouvelles sont `PLAGIARISM_PROVIDER` et `PLAGIARISM_API_KEY` (§ 1.1) ; `AUTH_RESEND_KEY` et `SITE_URL` sont déjà requis (les invitations et alertes sont envoyées par e-mail depuis des actions planifiées). Trois tâches planifiées (`kohop-deadlines`, `kohop-external-purge`, `kohop-index`) sont déclarées dans `convex/crons.ts` et démarrent avec le déploiement. La procédure d'activation (chef de revue, accès pilote) est dans `docs/backlog/kohop.md`.

## 10. Mise en service des fonctionnalités du backlog (27/09)

Le backlog restant (§ 10.2 du rapport de campagne) a été livré en neuf
chantiers. Chacun a sa fiche d'exploitation dans `docs/backlog/` ; cette
section en donne l'ordre de mise en service, pour qu'aucune étape ne manque.

### 10.1 Variables d'environnement nouvelles (déploiement Convex)

| Variable | Chantier | Sans elle |
|---|---|---|
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET` | paiements (EUR et USD) | paiement en ligne fermé ; l'interface propose virement ou contact |
| `PAYMENTS_BANK_*`, `ASSOCIATION_*`, `ASSOCIATION_TAX_RECEIPT_ELIGIBLE` | paiements (reçus, virement) | reçus marqués « à compléter », pas de coordonnées de virement |
| `TWO_FACTOR_ENCRYPTION_KEY` (32 octets base64) | comptes (2FA) | inscription à la double authentification refusée |
| `NEWSLETTER_BATCH_SIZE`, `NEWSLETTER_RATE_PER_MINUTE`, `NEWSLETTER_UNSUBSCRIBE_MAILTO` | diffusion | valeurs par défaut prudentes |
| `CERCLE_SENDER_NAME`, `CERCLE_SENDER_ADDRESS` | Cercle des Amis (pied de chaque message) | repères « À CONFIRMER » ; envoi aux vraies personnes refusé |
| `EMAIL_DAILY_LIMIT` | diffusion (campagnes et messages de confirmation) | pas de plafond quotidien |
| `CERCLE_ALERT_EMAILS` | Cercle des Amis (alerte « une demande attend ») | personne n'est prévenu ; la demande est enregistrée normalement |
| `AUDIENCE_RETENTION_DAYS`, `AUDIENCE_MAX_HITS_PER_MINUTE` | diffusion (audience) | 13 mois, plafond par défaut |
| `CONTACT_RETENTION_DAYS` | suppression des messages de contact **traités** (jamais les non traités) | aucune suppression tant que la variable n'est pas posée. Durée recommandée : `365` (12 mois après le traitement) |
| `EVENT_REGISTRATION_RETENTION_DAYS` | suppression des inscriptions aux événements, comptée depuis la fin de l'événement ; une inscription dont l'événement n'existe plus est supprimée 12 mois après l'inscription | aucune suppression tant que la variable n'est pas posée. Durée recommandée : `90` (3 mois) |
| `RATE_LIMIT_RETENTION_DAYS` | suppression des compteurs anti-abus (`rateLimits`) | aucune suppression tant que la variable n'est pas posée. Durée recommandée : `2` |

**Avant de poser `CONTACT_RETENTION_DAYS`** : un message traité avant ce déploiement n'a pas de date de traitement, son délai court alors depuis sa réception. Un message reçu il y a plus d'un an et traité hier serait supprimé dès la première nuit.

Ces trois suppressions (RGPD) tournent chaque nuit entre 03:50 et 03:54 UTC et sont **définitives**. Elles restent inactives tant que leur variable n'est pas posée : le client choisit les durées, puis les écrit dans la page de confidentialité (les textes de `/confidentialite` ne sont pas modifiés par ce chantier).

Variables de développement à **ne jamais** poser en production, en plus
d'`AUTH_DEV_OTP` et `RECAPTCHA_DISABLED` : `PAYMENTS_FAKE_PROVIDER`,
`PAYMENTS_FAKE_WEBHOOK_SECRET`. Le contrôle du § 7 devient :

```bash
npx convex env list --prod | grep -E '^(AUTH_DEV_OTP|RECAPTCHA_DISABLED|PAYMENTS_FAKE_PROVIDER)=' \
  && echo "ARRÊT : variable de développement en production"
```

### 10.2 Webhooks à déclarer

| Prestataire | URL | Fiche |
|---|---|---|
| Stripe | `POST <CONVEX_SITE_URL>/payments/webhook/stripe` | `docs/backlog/paiements.md` § 3 |
| Désinscription en un clic | `POST <CONVEX_SITE_URL>/newsletter/unsubscribe` (rien à déclarer : en-tête `List-Unsubscribe`) | `docs/backlog/diffusion.md` |

### 10.3 Commandes à lancer une fois, après le déploiement, dans cet ordre

```bash
# Contenus codés recopiés en base (agenda, replays, partenaires, thématiques,
# actualités).
# SANS cet import, les inscriptions aux événements sont refusées : le serveur
# ne valide plus que contre la table (point M-5 de l'audit).
npx convex run --prod contenus/migration:importCodedContent '{}'
# Meules de recherche des documents existants, puis compteur d'abonnés
# (désormais les CONFIRMÉS seulement).
npx convex run --prod searchIndexing:backfill '{}'
npx convex run --prod counters:recompute '{"key":"newsletterSubscriptions"}'
# Publications déjà déposées rattachées à leur organisation.
npx convex run --prod orgAdmin:backfillPublicationOrganizations '{}'
# Abonnés hérités : UNE demande de confirmation (double opt-in), après avoir
# posé AUTH_RESEND_KEY — décision RGPD dans docs/backlog/diffusion.md § 4.
npx convex run --prod newsletter:migrateLegacySubscribers '{}'
```

Puis, dans le back-office :

1. `/admin/rapports` : « Importer l'édition 2026 » (les cinq PDF se composent
   seuls).
2. `/admin/finances/formules` : « Initialiser avec le barème indicatif », puis
   ajuster.
3. Chaque administrateur active sa double authentification (Espace membre ›
   Sécurité), puis `/admin/utilisateurs` › « Double authentification
   obligatoire » › Rendre obligatoire. **Obligatoire en production** ; le
   tableau de bord le rappelle tant que ce n'est pas fait.
4. Prévenir les modérateurs : la Tribune est modérée **a priori** (les billets
   attendent `/admin/file-moderation`).
5. `/admin/boite-a-outils` et `/admin/projets/appels` : premiers contenus.

### 10.4 Contrôles propres à ces chantiers

- Un don de test par prestataire (clés de test), reçu PDF téléchargé depuis
  l'espace membre, ligne visible dans `/admin/finances`.
- Une inscription à la newsletter : l'e-mail de confirmation arrive, le lien
  confirme, l'abonné apparaît comme confirmé.
- Le PDF du rapport annuel se télécharge en français et en arabe.
- Les trois specs `a11y-*` rejouées contre la production, puis le protocole
  lecteurs d'écran (`docs/rgaa/protocole-lecteurs-ecran.md`) déroulé par une
  personne ; la déclaration d'accessibilité est mise à jour à partir de la
  grille (le test unitaire refuse un taux qui ne lui correspond pas).

## 9. Ce que ce document ne couvre pas encore

À écrire, dans l'ordre de risque décroissant — l'audit les relève comme absents :

- [ ] **Plan de sauvegarde et de restauration** des données Convex (fréquence,
      support, test de restauration). Aujourd'hui : rien d'écrit, rien de testé.
- [ ] **Procédure de rotation des secrets** (`JWT_PRIVATE_KEY`/`JWKS`,
      `AUTH_RESEND_KEY`, `RECAPTCHA_SECRET_KEY`), et conduite à
      tenir en cas de fuite.
- [ ] **Import / reprise de données** — § 6, bloqué par #48.
- [ ] **ADR et CHANGELOG** : aucune décision d'architecture n'est tracée.
- [ ] **Arbitrage RGPD de l'hébergement** : l'hébergement Convex et Vercel
      n'est pas arbitré (audit F-09).
