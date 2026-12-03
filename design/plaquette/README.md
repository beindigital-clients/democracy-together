# Plaquette de présentation Democracy Together

Plaquette de 8 pages pour présenter l'initiative et recruter des membres, en
trois langues (français, anglais, espagnol) et deux formats (A4, petit livret
A5).
Texte source : « DEMOCRACY TOGETHER Plaquette V1.docx » (Philippe Kourilsky,
25/09/2026), marqué « esquisse non totalement validée, ne pas diffuser ». Le
texte n'est pas encore validé : ne pas diffuser la plaquette avant l'accord du
client. Les versions anglaise et espagnole sont des traductions de la version
française : elles héritent de ce même statut de brouillon. Page 3, les trois
langues nomment l'Amérique latine dans le troisième engagement (voir
« Version anglaise »).

La V1 tenait en 4 pages très denses (environ 460 mots par page). La V2 passe à
8 pages, le format courant d'une plaquette, avec un texte condensé : environ
970 mots en tout, 120 à 150 par page intérieure, une idée par page.

| Page | Contenu | Fond |
|---|---|---|
| 1 | Couverture : « La démocratie a besoin d'un réseau », anneau du logo autour du globe | Indigo |
| 2 | Le constat : la crise, ses causes, la citation clé | Blanc, bandeau indigo |
| 3 | Notre réponse : le réseau, ses trois engagements, notre pari | Blanc |
| 4 | Vision, cinq missions, le champ couvert | Indigo |
| 5 | La méthode : des contributions courtes, de qualité, évaluées par les pairs | Blanc |
| 6 | KOHOP : le parcours d'une contribution en cinq étapes, ses atouts | Blanc |
| 7 | Les fondateurs, où en est le projet, le financement | Blanc |
| 8 | Rejoindre le réseau : qui peut adhérer, ce que le réseau apporte, contact | Blanc, bandeau indigo |

Imprimée pliée, la plaquette se lit en doubles pages : 2-3 (pourquoi, quoi),
4-5 (vision, méthode), 6-7 (plateforme, équipe).

## Repères pour une plaquette

- Nombre de pages : un multiple de 4 pour une impression pliée ou agrafée
  (4, 8, 12). 8 pages est le format standard d'une plaquette institutionnelle ;
  au-delà de 12, on passe au livret.
- Texte : 120 à 200 mots par page au plus, une idée par page, des titres qui
  portent le message à eux seuls.
- Le détail (biographies complètes, règlement de KOHOP) a sa place sur le site.

## Visuels

Pas de photo : celles du dossier `public/library` n'ont pas de droits connus
(l'une porte la signature d'un photographe, une autre montre le parlement
australien). Le graphisme repose sur la charte du site :

- l'anneau de rayons du logo, retracé en vecteur depuis
  `public/brand/democracy-together-logo.png` : entier sur la couverture, qui
  s'efface sur la page du constat (la crise), en soleil levant pour les jeunes, avec la
  place vide du logo (à midi) désignée « la vôtre » sur la dernière page ;
- les globes en points (monde, Afrique et Europe, Paris en orange) ;
- les pictogrammes Lucide, ceux du site ;
- les couleurs (indigo, orange ; pages claires sur fond blanc depuis le
  23/11/2026, le ton papier ne sert plus qu'au texte des pages indigo) et les polices (Newsreader, IBM Plex)
  de `src/app/globals.css` et `src/lib/fonts.ts`.

Les fondateurs sont représentés par leurs initiales dans un anneau. Il faudra
demander leurs portraits au client si l'on veut des photos.

## Fichiers

- `plaquette.html` : la source française (texte et mise en page). Elle s'ouvre
  aussi dans un navigateur, une fois `visuels.js` généré.
- `plaquette-en.html` : la source anglaise. Même mise en page, même CSS ; le
  texte est traduit à la main, il n'y a pas de gabarit partagé (voir
  « Modifier le texte »).
- `plaquette-es.html` : la source espagnole, sur le même principe que
  l'anglaise (voir « Version espagnole »).
- `build.mjs` : trace l'anneau du logo, dessine les globes, récupère les
  pictogrammes (une fois, communs aux trois langues), puis imprime les PDF et
  les aperçus des trois sources.
- `visuels.js`, `globe-*.svg` : générés par `build.mjs`, ne pas les éditer à la
  main. Communs aux trois langues. `globe-afrique-europe.svg` n'est plus
  utilisé depuis que la page 3 nomme l'Amérique latine : le script le
  produit encore, au cas où l'on reviendrait à l'ancien engagement.
- `democracy-together-plaquette-a4.pdf`, `-livret-a5.pdf`,
  `-livret-a5-impression.pdf` : les trois PDF français (8 pages en A4, 8 pages
  en A5, livret A5 monté sur 4 faces A4 pour l'imprimer au bureau — voir
  « Impression »).
- Les mêmes trois PDF en anglais, suffixés `-en` :
  `democracy-together-plaquette-a4-en.pdf`,
  `-livret-a5-en.pdf`, `-livret-a5-impression-en.pdf`.
- Les mêmes trois PDF en espagnol, suffixés `-es` :
  `democracy-together-plaquette-a4-es.pdf`,
  `-livret-a5-es.pdf`, `-livret-a5-impression-es.pdf`.
- `apercu/<langue>/a4/` et `apercu/<langue>/a5/` (`fr`, `en`, `es`) : les
  aperçus page par page (`page-1.png` à `page-8.png`) et la vue d'ensemble en
  doubles pages (`planche.png`), par langue et par format.

## Régénérer le PDF

Depuis la racine du dépôt, avec les dépendances installées et un accès réseau
(les polices viennent de Google Fonts) :

```bash
node design/plaquette/build.mjs
```

Le script produit les neuf PDF d'un coup (trois langues × trois PDF). Chaque
bloc de texte est une zone de taille fixe (`class="zone"`) : pour chaque
langue, chaque format et chaque page, le script affiche la place qui reste
sous chaque zone en millimètres, et signale `OVERFLOW` quand un texte déborde.
Il s'arrête si une police n'a pas chargé.

Les deux formats partagent la même source. Les longueurs s'écrivent
`calc(N * var(--mm))` et suivent la taille de la page ; les tailles de texte
s'écrivent `calc(N * var(--pt))` pour le texte courant et `calc(N * var(--dpt))`
pour les titres (13 pt et plus). En A5, la mise en page est réduite à 70 %, les
titres aussi, mais le texte courant seulement à 80 % pour rester lisible
(environ 8,4 pt). L'attribut `data-format` de `<html>` choisit le format.

## Modifier le texte

Le français se modifie dans `plaquette.html`, l'anglais dans
`plaquette-en.html`, l'espagnol dans `plaquette-es.html`. Les trois fichiers
sont indépendants : une modification du texte dans l'un doit être reportée à
la main dans les autres, il n'y a pas de
gabarit commun pour le contenu (seuls le CSS, `visuels.js` et les globes sont
partagés). Après une modification, relancer le script et vérifier les lignes
`OVERFLOW`, dans les trois langues.

Typographie française (`plaquette.html` uniquement) : `&nbsp;` avant les
deux-points et à l'intérieur des guillemets, `&#8239;` (espace fine insécable)
avant le point-virgule, le point d'interrogation et le point d'exclamation.
Typographie anglaise (`plaquette-en.html`) : ponctuation standard, sans espace
avant `:`, `;`, `?`, `!` ; guillemets anglais courbes `“ ”` et apostrophe
courbe `’` plutôt que les guillemets français « » et le `&nbsp;`/`&#8239;`.
Typographie espagnole (`plaquette-es.html`) : pas d'espace avant `:`, `;`,
`?`, `!` ; points d'ouverture `¿` et `¡` ; guillemets « » collés au mot, sans
espace ; nombres de quatre chiffres sans séparateur (`1200`).

Le conseil d'administration et le comité d'honneur iront page 7, à côté des
fondateurs ; le financement pourra alors passer en page 6 ou sur le site. À
reporter dans les trois langues le jour venu.

## Impression

Les trois langues s'impriment de la même façon ; remplacer simplement le nom
de fichier par sa variante `-en` (anglais) ou `-es` (espagnol).

- **A4** : pour l'envoi par e-mail et la lecture à l'écran.
- **Livret A5 chez un imprimeur** : envoyer `democracy-together-plaquette-livret-a5.pdf`
  (8 pages A5, finition piqûre à cheval, deux agrafes au pli). Il faudra
  ajouter 3 mm de fonds perdus et des traits de coupe ; les couleurs sont en
  RVB, l'imprimeur les convertit en CMJN.
- **Livret A5 au bureau** : imprimer
  `democracy-together-plaquette-livret-a5-impression.pdf` (2 feuilles A4) en
  recto verso, retournement sur le bord court, à taille réelle (100 %).
  Glisser la feuille 2 dans la feuille 1, plier au milieu, agrafer au pli.
  L'imprimante laisse une marge blanche autour des pages de couleur.

## Écarts avec le texte V1

Le texte a été condensé (environ 1 390 mots en V1, 970 en V2). Les faits, les
chiffres et les noms sont ceux du texte V1 ; rien n'a été ajouté sur le fond.

Titres et accroches :

- Couverture : « La démocratie a besoin d'un réseau » reprend le titre de la
  page d'accueil du site ; le sous-titre résume le positionnement.
- Page 3 : les trois points « Nous le voulons : (i) ouvert aux « jeunes »…
  (ii) mondial (iii) avec une attention particulière… » deviennent trois
  engagements explicites, chacun avec une phrase : « Ouvert aux jeunes »,
  « Mondial » (qui reprend « associant les pays développés et les pays en
  émergence »), « Attentif à l'Afrique et à l'Europe », devenu ensuite
  « Afrique, Europe, Amérique latine et au-delà » (voir « Version anglaise »).
- Page 8 : « Votre think tank a sa place dans le réseau » et la liste « Ce que
  le réseau vous apporte » regroupent des éléments dispersés dans le texte
  (visibilité, administration allégée, formations et financements ciblés,
  conférences et colloques, liberté d'action, fonds pour les projets
  collaboratifs).

Coupes, à valider :

- Page 2 : la phrase « Ils mènent des recherches indépendantes, influencent
  les politiques publiques et favorisent le débat citoyen » et la parenthèse
  « (par opposition à « illibérale ») ».
- Page 6 : « critères à élaborer », dans la récusation des relecteurs ; il
  reste l'exemple du coauteur.
- Page 7 : les biographies sont raccourcies. Disparaissent : la présidence du
  Singapore Immunology Network (Philippe Kourilsky), l'Abdou Samb Foundation et
  la phrase sur l'apport d'Abdou Samb au réseau, les domaines de travail de
  Pierre Vimont. Les versions complètes peuvent aller sur le site.

Corrections déjà faites en V1 et conservées : « récuser » au lieu de
« réfuter » des relecteurs, « rédacteur en chef » partout, « qualité
contrôlée » partout, « association loi 1901 », lancement « fin janvier ou début
février 2027 » (la V1 disait « fin novembre ou début décembre 2026 » ; changé
le 29/11/2026 à la demande de Philippe, dans les trois langues).

## Version anglaise

`plaquette-en.html` traduit le texte de `plaquette.html` page par page. Une
différence de fond, demandée par l'utilisateur le 04/10 : le troisième
engagement de la page 3 (« Attentif à l'Afrique et à l'Europe » en français)
devient en anglais « Africa, Europe, Latin America — and beyond », pour
ajouter l'Amérique latine sans fermer la liste à trois continents. Le globe
qui l'illustre change avec le texte : `globe-afrique-europe-ameriques.svg`
reprend le cadrage du globe « Mondial » juste au-dessus (centré sur
l'Atlantique, tous les continents visibles) plutôt que le cadrage resserré du
globe franco-français, avec l'Afrique, l'Europe et l'Amérique latine
légèrement plus lumineuses que le reste ; l'idée est qu'il continue à se lire
comme « le monde », pas comme trois continents isolés. Le client a validé ce
changement le 23/11/2026 et l'a fait reporter en français (« Afrique, Europe,
Amérique latine et au-delà », « Trois ancrages forts, dans un réseau pensé
pour atteindre tous les continents ») et en espagnol. La couverture garde,
dans les trois langues, « attentif à l'Afrique et à l'Europe ».

Quelques choix de traduction, à signaler aussi :

- « Le rédacteur en chef » et « l'auteur » (page 6, le parcours KOHOP) sont
  traduits par « the editor-in-chief » / « the author », repris ensuite par
  « they » plutôt que « he » : ce sont des fonctions, pas des personnes
  nommées, et rien dans le texte source n'indique le genre de leurs titulaires
  futurs.
- Pierre Vimont (page 7) : le texte source évite le sigle (« Service européen
  pour l'action extérieure »), question encore ouverte pour le français (voir
  plus bas). En anglais, le nom de l'organe est « European External Action
  Service » ; le sigle usuel « EEAS » est ajouté entre parenthèses, ce qui est
  le nom propre de l'institution, pas un raccourci de traduction.
- « Collège de France » et « Institut Pasteur » restent en français : ce sont
  les noms propres de ces institutions, également utilisés tels quels dans la
  presse anglophone. « Académie des sciences » devient « French Academy of
  Sciences », plus explicite pour un lecteur non francophone.
- « Association loi 1901 » (page 7 et le bas de la page 8) : la mention
  complète est gardée au bas de la page 8 (« Non-profit association (French
  “loi 1901”) · Paris ») ; dans la frise chronologie de la page 7, resserrée
  en « Non-profit association » faute de place dans la colonne, comme le
  français condense déjà le texte V1 par endroits (voir ci-dessus).
- Titre de la page 7 : « Ceux qui portent le projet » devient « Who’s behind
  the project » plutôt qu'une traduction mot à mot, pour tenir sur une ligne à
  la taille du titre.

## Version espagnole

`plaquette-es.html` (23/11/2026) traduit le texte de `plaquette.html` page par
page, au vouvoiement (« usted »), comme la version espagnole du site.

- Page 3 : « África, Europa, América Latina y más allá », comme dans les
  deux autres langues. La couverture garde « atenta a África y a Europa ».
- « Think tank » reste en anglais, comme sur le site et dans l'usage courant en
  espagnol. « Relecteurs » devient « revisores », le terme du site.
- « Association loi 1901 » devient « Asociación sin ánimo de lucro » dans la
  frise de la page 7, et « Asociación sin ánimo de lucro (ley francesa de
  1901) » au bas de la page 8.
- « Collège de France » garde son nom ; « Institut Pasteur » devient
  « Instituto Pasteur » et « Académie des sciences », « Academia de Ciencias
  de Francia ».
- Titres resserrés pour tenir dans leur zone : « Al frente del proyecto »
  (page 7) ; page 8, « Trámites reducidos al mínimo para los think tanks
  emergentes ».
- La place vide de l'anneau, page 8, s'appelle « el suyo » (« su lugar »).

## À valider avec le client

1. Les coupes et les titres listés ci-dessus.
2. La place vide de l'anneau désignée « la vôtre » en dernière page : l'idée
   prête un sens au dessin du logo ; le client doit l'approuver.
3. Les portraits des fondateurs, si l'on veut des photos à la place des initiales.
4. Pierre Vimont, dans le texte français : sigle « SEAE » ou nom complet ? La
   V2 donne le nom complet, sans sigle (la version anglaise, elle, utilise le
   nom anglais de l'institution et son sigle usuel « EEAS » — voir « Version
   anglaise »).
5. L'adresse du site et un QR code vers la page d'adhésion, dès que le domaine
   est en ligne. Domaine retenu par Philippe Kourilsky le 22/11/2026 :
   democracy-together.org, avec tiret (à vérifier avec Armelle Chapalain).
   L'adresse de contact de la page 8 est passée à
   contact@democracy-together.org : vérifier que cette boîte existe.
6. ~~Une version anglaise pour le recrutement hors des pays francophones.~~
   Faite (`plaquette-en.html`) : à relire, les choix de traduction sont listés
   dans « Version anglaise » ci-dessus. Une version espagnole aussi
   (`plaquette-es.html`, voir « Version espagnole ») : à faire relire par un
   hispanophone.
7. Impression : quantité, imprimeur et papier, pour préparer la version avec
   fonds perdus (dans les trois langues).
8. ~~L'ajout de l'Amérique latine au troisième engagement.~~ Validé le
   23/11/2026 et reporté dans les trois langues (voir « Version anglaise »).

À signaler aussi : la page d'accueil du site annonce des bureaux à « Paris ·
Dakar · Bruxelles », alors que le texte V1 dit que les pôles régionaux
« seront installés prochainement ». L'un des deux est à corriger.
9. Comité d'honneur (page 7, voir plus haut) : y inscrire « Harvey Fineberg,
   Professor emeritus, Harvard University », sans autre titre (demande de
   Philippe Kourilsky, 23/11/2026).

## Plaquette renforcée (10 pages, français)

Version longue demandée par Philippe Kourilsky au téléphone : elle se joint à
l'e-mail du Cercle des amis, qui reste inchangé. Français seulement, à relire
par Philippe puis Abdou Samb avant toute traduction. Les 8 pages de
`plaquette.html` ne changent pas. Elle comptait 12 pages au premier jet ; sur la
remarque de Philippe (« un peu diluée ? », 29/11/2026) les pages sont resserrées
à 10, ce qui convient à un PDF joint à un e-mail mais pas à une impression
pliée en livret (multiple de 4).

- Source : `plaquette-renforcee.html`. Sortie : `democracy-together-plaquette-renforcee-a4-fr.pdf`
  et `apercu/renforcee/` (une image par page, `planche.png` pour la vue d'ensemble).
- Génération : `node design/plaquette/build-renforcee.mjs`. Il réutilise
  `visuels.js` et les `globe-*.svg` de `build.mjs`. Si la brochure raccourcit,
  effacer à la main les anciennes images `page-N.png` en trop.

| Page | Contenu | Origine |
|---|---|---|
| 1-4 | Couverture, constat, réponse, vision et missions | `plaquette.html` |
| 5 | Matrice thèmes x régions, présence par continent, bandeau « en cours de constitution » | nouveau ; note de Philippe, section 02 |
| 6 | Correspondants locaux, territoriaux et thématiques, Collège | nouveau ; note de Philippe, section 04 |
| 7 | KOHOP, avec le paragraphe « premier agent de liaison à l'échelle mondiale » | `plaquette.html`, page 5, et note section 03 (ajout de Philippe) |
| 8 | Conseil d'administration, où en sommes-nous | `plaquette.html`, pages 6 et 7 |
| 9 | Comité d'honneur (7 noms), responsables bénévoles, Cercle des Amis, perspectives, financement | `plaquette.html`, page 7, et note sections 06 à 08 |
| 10 | Rejoindre le réseau, contact | `plaquette.html`, page 8 |

### À confirmer avec Philippe

1. **Matrice** : les cases restent ouvertes (« place à prendre »). Philippe
   trouve qu'il est trop tôt pour les remplir (29/11) : un bandeau dit « en
   cours de constitution : plusieurs fonctions sont déjà remplies en France,
   en Europe et en Afrique ». Dans `plaquette-renforcee.html` une case se
   remplit avec la classe `on`.
2. **Rôle du Collège des correspondants** : la note dit seulement qu'il sera
   créé « dès que leur nombre sera suffisant ». La page 6 écrit « un rôle à part
   entière dans le réseau », sans le préciser.
3. **Points d'appui** (page 8) : la note du 26/11 dit « déjà des points
   d'appui » en Afrique, Europe et Amériques. La plaquette du 25/11 disait
   « pôles régionaux, prochainement ». Le texte de la note l'emporte ici.
4. **Mission 3** (« en particulier dans les pays en développement ») et
   **couverture** (« attentif à l'Afrique et à l'Europe ») : la note dit « dans le
   monde entier » et cite aussi l'Amérique et l'Asie. Non modifiés.
5. **Lancement** : Philippe demande d'annoncer « fin janvier ou début février »
   (29/11). Mis à jour page 8 de la version renforcée et dans la plaquette de
   8 pages, en français, anglais et espagnol. La note de présentation ne cite
   pas de date de lancement.
6. **Domaine** democracy-together.org à confirmer avec Armelle Chapalain.
7. **Comité d'honneur** : Carlo Ossola, « philologue et historien de la
   littérature », ajouté le 03/12/2026 à la demande de Philippe (message du
   02/12). Avec sept noms, la liste passe sur quatre colonnes pour tenir en deux
   lignes (`.gov ul.backers`). La plaquette de 8 pages n'a pas de comité
   d'honneur : elle reste inchangée.
