# Paiements — cotisations, dons, reçus, suivi financier (F-27 à F-31)

> Chantier « paiements » du backlog (27/09). Ce document dit ce qui est livré,
> comment l'activer, et ce qui reste à valider avec de vraies clés.
>
> **Périmètre au 28/09 (décision du client)** : Europe et États-Unis
> seulement. Un seul prestataire, **Stripe**, en **euro (EUR)** et en **dollar
> des États-Unis (USD)**. Le franc CFA et PayDunya, livrés le 27/09, sont
> retirés : les paiements en Afrique ne sont pas traités pour le moment (§ 8).

## 1. Ce qui est livré

| Fiche | Livré |
|---|---|
| **F-27** Formules & cotisations | Barème en base (`paymentPlans` : catégorie organisation / individuel / jeune × zone de revenu élevé / intermédiaire / modeste, un montant EUR et un montant USD par formule). Écran d'édition `/admin/finances/formules` (admin, audité) avec initialisation depuis le barème indicatif. `/adhesion` affiche le barème réel dès qu'il existe (sinon l'estimation, dite indicative). Règlement dans `/espace-membre/cotisations` : le montant vient du barème, jamais du navigateur ; période de 12 mois, renouvellement anticipé prolongé depuis la fin de la période en cours. |
| **F-28** Dons | `/don` : montants suggérés, montant libre borné (5–10 000 € ; 5–10 000 $), ponctuel ou mensuel, en euro ou en dollar au choix du donateur, anonymat public, message, reCAPTCHA v3 + plafonds (IP, global, adresse). Retour `/paiement/retour` (succès, en attente, annulé, échoué) avec relecture chez le prestataire si le webhook tarde. Mensuel : abonnement Stripe (prélèvement automatique, dans la devise choisie). |
| **F-29** Reçus | PDF composé côté serveur (pdfkit + fontkit, action Node `payments/receiptsNode:generate`, polices du site embarquées : nom du payeur dans son écriture, arabe compris), stocké dans Convex, numéro `DT-AAAA-NNNNNN` continu par année (attribué dans la transaction du paiement : ni trou, ni doublon). Téléchargeable par le compte propriétaire, par un administrateur, ou par le lien personnel envoyé par e-mail (donateur sans compte). En français (pièce comptable). |
| **F-30** Espace membre | `/espace-membre/cotisations` : cotisation en cours et échéance, règlement, dons mensuels (arrêt), historique des paiements et reçus. |
| **F-31** Back-office | `/admin/finances` (admin) : encaissé par mois × devise × type (remboursements déduits), transactions filtrables (type, devise, statut, prestataire), remboursement (marqué, ou exécuté chez Stripe), export CSV journalisé, cotisations en retard, dons mensuels (arrêt), journal des opérations `payment.*`. |

Architecture : `convex/lib/payments/` (couche **indépendante du prestataire** :
`types.ts` = contrat d'adaptateur, `stripe.ts`, `fake.ts`,
`ledger.ts` = grand livre idempotent), `convex/payments/` (fonctions Convex),
tables dans `convex/lib/tables/paiements.ts`.

## 2. Variables d'environnement (déploiement Convex)

Toutes se posent avec `npx convex env set NOM valeur` (sur la PRODUCTION :
`--prod`). Aucune clé n'est dans le code. Sans configuration, l'interface dit
que le paiement en ligne n'est pas ouvert et propose virement ou contact.

| Variable | Rôle |
|---|---|
| `STRIPE_SECRET_KEY` | Clé secrète Stripe (`sk_test_…` puis `sk_live_…`, ou clé restreinte `rk_…` avec droits Checkout Sessions, Subscriptions, Refunds, Invoices en lecture). |
| `STRIPE_WEBHOOK_SECRET` | Secret de signature du point de terminaison webhook (`whsec_…`). Stripe n'est activé que si les DEUX variables sont posées. |
| `SITE_URL` | Déjà utilisée par l'e-mail : sert aux URL de retour (`/<langue>/paiement/retour?ref=…`) et aux liens de reçu. |
| `PAYMENTS_BANK_IBAN` · `PAYMENTS_BANK_HOLDER` · `PAYMENTS_BANK_BIC` · `PAYMENTS_BANK_NAME` | Facultatives : coordonnées de virement affichées quand aucun prestataire n'est disponible. Sans IBAN, l'interface renvoie au formulaire de contact. |
| `ASSOCIATION_NAME` · `ASSOCIATION_LEGAL_FORM` · `ASSOCIATION_ADDRESS` · `ASSOCIATION_RNA` · `ASSOCIATION_SIRET` · `ASSOCIATION_REPRESENTATIVE` | Mentions du reçu (docs/infos-legales-client.md : siège, RNA/SIRET, représentant légal). Sans valeur : `[à compléter avant mise en ligne]`, comme les mentions légales. Forme juridique par défaut : « loi du 1er juillet 1901 » — à remplacer si l'entité qui encaisse est la structure sénégalaise. |
| `ASSOCIATION_TAX_RECEIPT_ELIGIBLE` | `true` UNIQUEMENT si l'éligibilité au mécénat est confirmée (rescrit) : le reçu d'un paiement **en euros** cite alors les art. 200 et 238 bis du CGI. Sinon il précise qu'il ne vaut pas reçu fiscal. Un paiement en dollars n'est jamais présenté comme reçu fiscal (un reçu fiscal français chiffre le don en euros) : son reçu le dit et renvoie au secrétariat. |
| `PAYMENTS_FAKE_PROVIDER` | `1` = prestataire factice (dev/E2E). **Jamais en production** — voir § 5. |
| `PAYMENTS_FAKE_WEBHOOK_SECRET` | Obligatoire avec le factice : secret HMAC du webhook factice, 16 caractères au moins. Aucune valeur par défaut : sans lui, le factice est refusé. |

## 3. URL de webhook à déclarer

Routes HTTP (`convex/http.ts`), sur le domaine `CONVEX_SITE_URL`
(`https://<déploiement>.convex.site`) :

| Prestataire | URL | Où la déclarer |
|---|---|---|
| Stripe | `POST <CONVEX_SITE_URL>/payments/webhook/stripe` | Dashboard → Développeurs → Webhooks → Ajouter un point de terminaison. Événements : `checkout.session.completed`, `checkout.session.async_payment_succeeded`, `checkout.session.async_payment_failed`, `checkout.session.expired`, `invoice.paid`, `customer.subscription.deleted`, `charge.refunded`. Copier le secret de signature dans `STRIPE_WEBHOOK_SECRET`. |
| Factice | `POST <CONVEX_SITE_URL>/payments/webhook/fake` | Répond 404 hors garde (§ 5). |

Réponses : 400 signature invalide (non rejoué), 404 prestataire non
configuré, 500 inscription impossible (le prestataire REJOUE — l'inscription
est idempotente), 200 sinon.

## 4. Procédure d'activation

1. **Informations légales** : poser les variables `ASSOCIATION_*` dès que
   l'association les a fournies (siège, RNA/SIRET, représentant légal).
2. **Stripe (EUR et USD)** : créer le compte, activer Checkout ; poser les
   clés de TEST, déclarer le webhook (§ 3), faire un don de 5 € avec la carte
   `4242 4242 4242 4242`, vérifier : retour « Merci », reçu dans l'e-mail et
   dans l'espace membre, ligne dans `/admin/finances`. Refaire un don de 5 $
   en choisissant le dollar : la ligne porte `USD`, le reçu « 5,00 $ US ».
   Tester un don mensuel (abonnement créé, facture `invoice.paid` inscrite
   une fois) et son arrêt depuis l'espace membre (l'abonnement disparaît chez
   Stripe). Puis passer aux clés `sk_live_…`. Aucun réglage de devise n'est à
   faire chez Stripe : la devise est fixée par la session Checkout, et le
   compte encaisse le dollar et le reverse dans sa devise de versement
   (conversion par Stripe, frais de change à connaître avant d'ouvrir le
   dollar au public).
3. **Barème** : `/admin/finances/formules` → « Initialiser avec le barème
   indicatif », ajuster, enregistrer. `/adhesion` affiche alors le barème réel.
   Les montants en dollars proposés à l'initialisation reprennent le même
   chiffre rond qu'en euros (120 € → 120 $) : c'est un point de départ, à
   fixer par l'administrateur (aucun taux de change n'est figé dans le code,
   il serait faux dans six mois). Une devise laissée vide n'est pas proposée
   pour cette formule.
4. **E-mail** : `AUTH_RESEND_KEY` (déjà requis) — sans lui, confirmation et
   relances échouent (le paiement et le reçu restent enregistrés).
5. **Contrôle production** : `npx convex env list --prod --names-only` ne doit
   mentionner ni `PAYMENTS_FAKE_PROVIDER` ni `AUTH_DEV_OTP`.

Régénérer un reçu dont le PDF a échoué :
`npx convex run payments/receipts:regenerate '{"receiptId":"…"}'`.

## 5. Prestataire factice (dev / E2E)

Actif seulement si **les quatre** conditions tiennent (modèle `AUTH_DEV_OTP`) :
`PAYMENTS_FAKE_PROVIDER` vaut exactement `1`, `AUTH_DEV_OTP=true`,
`PAYMENTS_FAKE_WEBHOOK_SECRET` est posé (16 caractères au moins), et aucun
indicateur de production (`STRIPE_SECRET_KEY` en `sk_live_`/`rk_live_`).
Drapeau posé mais garde refusée : état « refusé »,
bruyant dans les journaux et affiché au back-office ; le point de webhook
factice répond 404 et la simulation lève `FAKE_PROVIDER_DISABLED`. Tests :
`convex/payments.test.ts` (« Prestataire factice — garde »).

Il ne court-circuite rien : la page `/paiement/simulateur` fabrique un webhook
signé HMAC qui passe par la même vérification et le même grand livre. Il
couvre EUR et USD. Il ne sait pas prélever : son don mensuel passe par le
chemin des relances (lien envoyé à l'échéance), gardé pour un futur
prestataire sans abonnements. Ses reçus portent
« document de test — aucun paiement réel ». `e2e.yml` le pose sur la
préversion CI avec un secret tiré au hasard ; en local :
`npx convex env set PAYMENTS_FAKE_PROVIDER 1` puis
`npx convex env set PAYMENTS_FAKE_WEBHOOK_SECRET "$(openssl rand -hex 32)"`.

## 6. Limites connues

- **Reçu non fiscal** tant que l'éligibilité au mécénat n'est pas confirmée
  (RMDL-cadrage-technique.md, risques juridiques) ; flag
  `ASSOCIATION_TAX_RECEIPT_ELIGIBLE`.
- **Écritures du reçu** (levée le 27/09 de la limite « nom arabe imprimé
  ???? ») : le nom du payeur, son e-mail et les informations légales
  configurées (adresse du siège…) s'impriment dans leur écriture — latin
  étendu, vietnamien, grec, cyrillique (IBM Plex Sans), arabe, persan, ourdou
  (IBM Plex Sans Arabic, lettres liées, ordre de lecture correct). Le reste du
  reçu est en français. Technique **mesurée** (27/09, extraction par pdf.js ;
  `RECEIPT_PDF_OUT=/chemin pnpm exec vitest run
  convex/lib/payments/receiptPdf.test.ts` écrit les reçus d'essai) :

  | | pdf-lib + `@pdf-lib/fontkit` | **pdfkit + fontkit (retenu)** |
  |---|---|---|
  | « عائشة ديوب » : glyphes | formes isolées (aucune mise en forme contextuelle) | **formes initiale / médiane / finale** |
  | Texte extrait | « بويد ةشئاع » (retourné) | **« عائشة ديوب »** |
  | « Nguyễn Thị Ánh », grec, cyrillique | exacts | exacts |
  | Taille d'un reçu (latin / arabe) | non mesurée (écarté) | 22 Ko / 25,5 Ko (3,7 Ko avec Helvetica) |
  | Temps de composition | non mesuré (écarté) | 0,17–0,3 s |
  | Runtime | défaut | **Node** |

  pdfkit réutilise la mise en ligne bidirectionnelle et les corrections
  (crénage, ligatures) du PDF des rapports annuels (`convex/lib/reportPdf`,
  docs/backlog/editorial.md § Mesure) et **ses polices embarquées** : aucune
  seconde copie dans le bundle Node. Une course de mots arabes est posée d'un
  bloc (mot par mot, pdf.js les recollait : « عائشةديوب »). Contrepartie : la
  composition passe dans une action **Node** (`convex/payments/receiptsNode.ts`) ;
  le numéro reste attribué dans la transaction du paiement, qui ne planifie
  que la composition. Un reçu latin garde exactement son texte (numéro,
  montants, mentions : test de non-régression contre l'ancien générateur),
  dans la police du site au lieu d'Helvetica.
  Restent : un caractère qu'aucune des deux polices ne porte (idéogrammes
  chinois, devanagari, emoji…) s'imprime « ? » ; un mot qui colle arabe et
  latin sans espace n'a qu'une police ; le reçu n'imprime **pas** le message
  libre du don (la suppression de compte l'efface ; un PDF archivé le
  garderait) ni d'adresse postale du payeur (non collectée).
- **Remboursement** : total uniquement. Stripe : exécutable depuis le
  back-office pour un don ponctuel (intention de paiement connue) ; une
  échéance d'abonnement se rembourse dans le dashboard Stripe (le webhook
  `charge.refunded` la marque alors automatiquement).
  Un reçu remboursé garde son numéro (la série reste continue) ; la ligne est
  marquée remboursée.
- **Arrêt d'un abonnement Stripe** : effet immédiat côté plateforme ; si
  l'appel à Stripe échoue, l'erreur est journalisée (« à faire à la main ») —
  vérifier dans le dashboard Stripe.
- **Cotisations en retard** : membres dont la dernière période est échue. Un
  membre qui n'a jamais cotisé n'y figure pas.
- **Relances** (prestataire factice seulement aujourd'hui) : lien envoyé à
  l'échéance, renvoyé au plus tous les 7 jours ; après 3 relances sans
  paiement, l'engagement passe « suspendu ».
- **Suppression de compte** : `deleteUserDataPaiements(ctx, userId)`
  (`convex/lib/payments/ledger.ts`, ré-exportée par
  `convex/payments/member.ts`) détache le compte des pièces comptables
  (conservées : obligation légale), arrête les dons mensuels et efface le
  message libre des dons. À brancher par l'orchestrateur.
- **Devises** : EUR et USD. Les totaux du back-office sont tenus par devise,
  jamais convertis. Un reçu en dollars n'est pas un reçu fiscal (§ 2).

## 7. Tests

- `convex/payments.test.ts` — signature Stripe (invalide, corps modifié,
  horodatage expiré, rotation), idempotence (rejeu, deux événements pour un
  même paiement, factures d'abonnement), montant incohérent, Stripe en
  dollars (deux devises proposées, session ouverte en `usd`, paiement inscrit
  en USD, devise étrangère au site ignorée), garde du factice, bornes des
  montants dans chaque devise, plafonds, reCAPTCHA.
- `convex/lib/payments/receiptPdf.test.ts` — reçu au nom « عائشة ديوب »
  (s'ouvre, nom extrait entier et dans l'ordre, lettres liées), noms
  vietnamien (y compris saisi décomposé), grec, cyrillique, adresse arabe du
  siège, repli « ? », reçu latin au texte identique à l'ancien générateur, et
  reçu en dollars (« $ US », jamais présenté comme reçu fiscal).
- `convex/payments-ledger.test.ts` — numérotation continue (y compris
  paiement rejeté entre deux, changement d'année), PDF produit, accès au reçu
  (propriétaire, autre compte, anonyme, admin, jeton), barème et cotisations,
  retards, remboursements, export, relances mensuelles, arrêt, suppression
  de compte.
- `tests/unit/payments.test.tsx` — règles pures et écran « aucun prestataire ».
- `tests/e2e/paiements-don.spec.ts` — don factice → reçu dans l'espace membre
  → transaction au back-office ; annulation.

## 8. Paiements en Afrique (hors périmètre pour le moment)

Retirés le 28/09 à la demande du client, qui concentre le lancement sur
l'Europe et les États-Unis. Le 27/09, le franc CFA (XOF) était réglé par
PayDunya (mobile money et cartes UEMOA) ; l'adaptateur, ses tests et sa
procédure de validation sont dans l'historique git (commit `f86af7e`,
`convex/lib/payments/paydunya.ts`). Le rebrancher, le jour venu :

1. remettre la devise (`CURRENCIES`, `CURRENCY_EXPONENT` à 0,
   `currencyValidator`, bornes, montants suggérés, colonne du barème) ;
2. restaurer l'adaptateur, l'inscrire dans `registry.ts`, `providerIdValidator`
   et la boucle des routes de `convex/http.ts` ;
3. lui router la devise dans `providerForCurrency` (`config.ts`) ;
4. le valider avec des clés sandbox (la documentation PayDunya n'était pas
   joignable depuis l'environnement de développement le 27/09).

Le don mensuel par relance (`convex/payments/recurring.ts`) est conservé :
c'est le chemin qu'emprunterait un prestataire de mobile money, qui ne
prélève pas.
