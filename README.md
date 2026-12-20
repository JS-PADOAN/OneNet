# OneNet

Cours interactif et laboratoire de réseaux de neurones en français. **Ouvrez [Digits.html](Digits.html) dans un navigateur récent** après avoir téléchargé le fichier. L’application contient le modèle, les exemples et le code d’entraînement. Elle fonctionne hors ligne, sans serveur, installation de Python ni service distant.

## Parcours guidé

L’onglet **Cours** s’ouvre sur sept leçons. Le sommaire permet de passer directement à une question, y compris sur mobile. Le thème et la progression sont enregistrés dans le navigateur quand le stockage local est disponible. Les activités du cours ne remplacent aucun modèle du laboratoire.

1. **Les pixels** — dessinez, puis inspectez chacune des 64 entrées.
2. **Un neurone** — faites varier deux pixels et un poids pour découvrir le biais et ReLU.
3. **Les couches cachées** — essayez d’allumer la sortie quand un seul pixel est actif. Deux neurones cachés résolvent ce problème de « ou exclusif ».
4. **La taille du réseau** — comparez une sortie directe à une, deux ou trois couches cachées. Modifiez la largeur de chaque couche. Chaque essai entraîne le réseau dans le navigateur pendant 12 époques sur les mêmes 1 187 chiffres. Les 250 chiffres de validation (25 par classe) proviennent eux aussi de la partition d’entraînement. Les 360 images du test final restent à part. Les résultats d’un seul essai ne suffisent pas à établir une architecture optimale.
5. **Mesurer l’erreur** — déplacez une prédiction sur une courbe pour distinguer la perte et sa pente.
6. **La rétropropagation** — suivez le calcul des gradients de deux poids, puis appliquez une correction. Comparez les pas 0,5 et 2. Pour isoler la règle de dérivation en chaîne, cet exercice utilise une sortie linéaire et la moitié de l’erreur quadratique. Le laboratoire utilise softmax, l’entropie croisée et Adam.
7. **À toi de jouer** — répondez au quiz et inspectez une erreur du réseau de chiffres dans le laboratoire.

Le menu **Thèmes** propose Terre cuite (par défaut), Jardin, Hibiscus, Cacao et Minuit. Le changement s’applique aussi au réseau, aux courbes et à la grille de poids.

## Neuroévolution

Choisissez **Neuroévolution** puis **Faire évoluer**. À la génération 0, chaque fondateur possède toutes les connexions directes des pixels de la grille vers les sorties, des poids aléatoires et aucun neurone caché. Le mode explore des graphes acycliques avec des liens directs et des branches de profondeurs différentes. Il ne charge aucun poids de référence. **Darwin** est la stratégie initiale. Cliquez sur son nom près de la résolution pour choisir **Lamarck** ou **Baldwin**.

- **+1**, **+10** et **+100** avancent dans le temps. La vitesse de lecture va de 0,5 à 50 générations par seconde, selon les performances du navigateur. La flèche de retour au début conserve l’historique.
- **Population** affiche l’effectif, 12 par défaut. Cliquez sur ce nombre pour démarrer une expérience avec 4 à 64 individus par génération. L’effectif reste fixe jusqu’au prochain redémarrage. Le calcul et la mémoire nécessaires augmentent avec le nombre d’individus.
- Sélectionnez une ligne de la **Population** pour mettre en pause et voir les scores, la prédiction, les activations et les gradients d’un individu. **Dessiner** permet d’essayer votre propre entrée. **Population** ramène au classement en conservant le dessin.
- **Taux fixes** ouvre la liste des onze probabilités de mutation. Cliquez sur **Comparer les deux modes** pour les comparer aux taux héréditaires avec le même budget de calcul.
- Sous **Population**, ouvrez **Reproduction**. Sélectionnez le dernier réseau puis cliquez sur **Tirer les parents** pour comparer sa probabilité à sa descendance réelle. Les numéros des enfants ouvrent leur réseau. Les flèches permettent de consulter les tirages déjà effectués. Dans **Moments clés**, « Champion issu du dernier classé » apparaît dès que le dernier d’une génération devient l’un des parents du champion suivant.
- **Héritage** compare les poids de naissance aux poids transmissibles des parents, avant tout apprentissage de l’enfant. La légende distingue les poids identiques à un seul parent, ceux communs aux deux et ceux nouveaux ou modifiés. Elle exclut les biais et les liens supprimés.
- Les numéros des parents ouvrent leur génération. **Revoir la lignée** remonte à un fondateur puis rejoue une branche jusqu’à l’individu choisi. À chaque fourche, on suit le parent le mieux classé de la génération immédiatement précédente. Les autres branches restent accessibles via les numéros des parents.
- La **Chronologie** affiche la réussite du champion et la moyenne de la population sur les mêmes images de validation à chaque génération. Le curseur et les **Moments clés** ouvrent des instantanés exacts. La lecture suit par défaut le champion de chaque génération. Elle ne produit de nouveaux descendants qu’une fois le présent atteint.
- Dans **Performances**, choisissez par exemple **8**. Chaque point mesure la part des 25 vrais 8 reconnus par le champion de cette génération. La courbe verte en tirets indique sa réussite sur les 250 images. Avec apprentissage, les pointillés bruns montrent sa réussite sur les 8 à la naissance. Faites glisser le curseur sur la courbe ou utilisez les flèches du clavier. Les dix miniatures partagent la même échelle de 0 à 100 %.
- La **Matrice de confusion** porte sur l’individu sélectionné dans la liste. Les courbes à côté restent celles des champions. La ligne 8 et la colonne 1 indiquent combien de 8 ont été lus comme des 1. Choisissez une case, puis une vignette pour ouvrir l’image dans le réseau et examiner sa prédiction. La diagonale regroupe les bonnes réponses.
- Chaque jeu conserve en mémoire sa propre expérience, limitée à 1 000 générations. Un rechargement efface les expériences. **Nouvelle expérience** réinitialise uniquement le jeu courant. La graine 42 est utilisée par défaut. La reproduction à l’identique suppose la même résolution, le même effectif, la même graine, les mêmes réglages d’apprentissage, de mutation et de reproduction et les mêmes corrections aux mêmes générations.

### Comment distinguer les progrès d’un individu et ceux de sa lignée ?

| Stratégie | Avant l’examen de sélection | Poids transmis aux enfants et aux copies |
|---|---|---|
| Darwin | Aucun entraînement individuel | Poids de naissance |
| Lamarck | Rétropropagation et mise à jour des poids | Poids après apprentissage |
| Baldwin | Même apprentissage que Lamarck | Poids de naissance |

Dans **Réseau**, choisissez un individu puis alternez **Avant** et **Après**. Le dessin reste fixe. Comparez les probabilités de sortie et les deux taux de validation du même individu. Le bouton **Rétropropagation** visualise les gradients sur l’image affichée sans lancer de mise à jour supplémentaire. Dans **Performances**, la matrice offre le même choix. Cliquez sur une erreur pour examiner l’image à l’étape choisie.

Dès G0, les élèves des deux stratégies hybrides s’entraînent par défaut sur 4 lots de 32 images avec une descente de gradient stochastique (SGD) à 0,1. Dépliez **Apprentissage** pour régler le nombre de lots, leur taille, le taux, l’optimiseur (SGD ou Adam) et la proportion d’élèves. L’effectif des élèves est arrondi au plus proche, avec un minimum de un. Le tirage des élèves utilise une suite aléatoire indépendante de la reproduction. Une copie peut apprendre à son tour.

Chaque génération réserve les images de sélection, puis puise les lots dans les exemples d’entraînement restants, par rotation des catégories. Les images peuvent resservir après épuisement d’une catégorie. À graine et génération égales, les élèves reçoivent les mêmes lots. Les dessins personnels restent dans la sélection. Aucun gradient d’entraînement ne provient de la validation ou du test.

Le moteur calcule la dérivée de l’entropie croisée sur le graphe réel. Il remonte toutes les branches cachées et met à jour les biais et les poids présents, bornés entre −4 et 4. Un lien coupé reste coupé. Les moments d’Adam repartent de zéro à chaque naissance. La sélection utilise les résultats finaux. La diversité génétique porte sur les poids transmissibles.

### Pourquoi la validation peut-elle baisser ?

Cliquez sur l’écart à côté de **Avant / Après** ou sur **Quelles prédictions ont changé ?** dans **Performances**. Les vignettes distinguent les nouvelles erreurs, les corrections et les images qui changent de mauvaise réponse. Cliquez sur l’une d’elles puis sur **Avant** et **Après** pour comparer les sorties sur le même tracé.

La rétropropagation cherche à réduire la perte sur les lots étudiés. Pour chaque image, l’entropie croisée vaut `−ln(p)`, où `p` est la probabilité attribuée à la bonne réponse. Passer de 55 % à 95 % sur un chiffre déjà bien reconnu réduit la perte et ne change pas le nombre de succès. Une faible variation suffit parfois à inverser les deux premières réponses sur un autre dessin. La perte moyenne peut donc baisser même quand la réussite recule. Les images de validation sont en outre distinctes des lots étudiés.

**Exemple reproductible** avec MNIST, 16 × 16, 12 individus, Lamarck, taux fixes, graine 42, réglages initiaux et aucune correction. Sans duels, à G1000, l’individu n° 12004 réussit 225 images sur 250 avant sa leçon, puis 224. Un seul verdict change, un 7 devient un 9. La perte sur les 128 images de la leçon passe de 0,3692 à 0,3547 et celle sur la validation de 0,4363 à 0,4314. L’inspection recalcule ces mesures à la demande sans modifier le budget ni le génome.

### Conserver et croiser les champions

**Record des champions** donne la meilleure validation finale parmi les champions de G0 jusqu’à la génération affichée. Cliquez sur le record pour retrouver le premier champion à ce niveau et l’essayer sur votre dessin. Le record de l’exemple précédent atteint 92,8 % en G426. La validation sert ici à décrire l’historique. Elle ne sert jamais à désigner les parents. Un maximum sur des centaines d’observations peut être optimiste et ne garantit aucune performance sur des dessins inédits.

Les **duels entre générations** sont facultatifs. Activez-les dans **Nouvelle expérience** ou au présent dans **Chronologie** ou **Reproduction**. À chaque génération suivante, l’ancien champion repasse sans apprentissage le même examen de sélection que les nouveaux individus. Son score d’origine, calculé sur d’autres dessins, reste dans l’historique. Le duel utilise le score du jour, puis la plus faible perte. Une égalité parfaite donne la main au nouveau champion. Le classement et la moyenne de la population courante gardent leur sens.

Si l’ancien gagne, on conserve le réseau intact en dehors de la population. Il devient le second parent d’un seul croisement classique à la génération suivante, tant que les duels restent actifs. On tire le premier parent selon les probabilités habituelles. L’effectif reste inchangé. Darwin et Lamarck transmettent les poids finaux, Baldwin transmet les poids de naissance. Les taux héréditaires suivent le même tirage que dans les autres croisements. Les copies et les duels sont indépendants. Avec Darwin, une copie intacte du champion garantit déjà une performance au moins égale à la sienne sur le nouvel examen.

Sur la même expérience MNIST avec les duels activés dès G0, le n° 339 de G28 bat le n° 354 de G29 sur les 640 images de G29. Le n° 339 contribue à la naissance du n° 365, champion de G30. Choisissez **Moments clés → Premier croisement entre générations**, puis cliquez sur les parents pour les retrouver. La relecture continue suit le parent de la génération immédiatement précédente lors d’un croisement entre générations.

Ouvrez le détail du duel dans **Chronologie** et cliquez sur **Comparer avec et sans duels**. Chaque duel coûte une propagation du champion conservé sur chaque image de sélection. Cette dépense figure dans le budget de calcul. L’axe **Évaluations** compte les individus des populations, sans compter deux fois le champion conservé.

| Graine | Sans duel à 42 GMAC | Avec duels à 42 GMAC | Sans duel à G1000 | Avec duels à G1000 |
|---|---:|---:|---:|---:|
| 42 | 89,2 % à G952 | 90,0 % à G924 | 89,6 % | 88,8 % |
| 43 | 89,2 % à G954 | 89,2 % à G922 | 88,4 % | 87,6 % |
| 44 | 90,4 % à G964 | 90,0 % à G928 | 90,4 % | 88,4 % |
| Moyenne | 89,60 % | 89,73 % | 89,47 % | 88,27 % |

Ces résultats donnent la réussite en validation du dernier champion après apprentissage avec les réglages ci-dessus. Pour les deux premières colonnes, entrez **42 000 MMAC** par population et par graine. Les deux dernières colonnes comparent des durées identiques en générations, avec des coûts différents. Les trois graines réutilisent les mêmes 250 images. L’écart change de sens selon le point de comparaison, ce qui justifie de garder les deux modes disponibles.

### MNIST et résolution d’entrée

Dans **Neuroévolution**, choisissez **MNIST** ou sélectionnez ce jeu dans le menu des données. Les 70 000 images d’origine sont intégrées à Digits.html (environ 16 Mo). Le navigateur décompresse le jeu localement à la première utilisation. Le modèle de référence, disponible en Exploration et Entraînement à la résolution native, a été entraîné sur les 60 000 images d’apprentissage. Les 10 000 images de test servent à l’évaluation indépendante et à l’exploration.

En neuroévolution, 25 dessins par chiffre sont réservés à la validation, soit 250 images fixes. Les 59 750 autres alimentent les examens successifs. Les fondateurs partent de poids aléatoires. Cliquez sur **28 × 28** pour régler la résolution d’une nouvelle expérience. Les côtés disponibles sont 4, 6, 8, 12, 14, 16, 20, 24 et 28 pixels dans MNIST, 4, 6 et 8 dans les jeux d’origine. Chaque valeur est une moyenne pondérée par la surface de recouvrement des pixels natifs.

Le bouton éclair de la chronologie explique le coût de calcul. Par convention, un lien présent coûte une multiplication avec addition (**MAC**) par image, même si son signal est nul. Chaque individu, copies incluses, paie les propagations de sélection et de validation finale. Les élèves paient en plus la validation de naissance et l’apprentissage détaillé ci-dessous. Les coûts sont comptés dès G0. Le calcul exclut les biais, activations, mutations, prétraitements, affichages et tests indépendants. Ce modèle permet de comparer le travail théorique des réseaux. Mesurer des joules nécessiterait de connaître le matériel et sa consommation.

Dans le panneau de l’éclair ou sous les résultats du comparateur, **Simuler le coût énergétique** convertit les MAC en joules sous une hypothèse modifiable. La valeur initiale de 1 J par milliard de MAC illustre le calcul sur une machine fictive. Multipliez le nombre de MAC par cette valeur et divisez par un milliard. Le tableau distingue le coût de la population depuis G0 et celui du réseau choisi pour un million de prédictions. Modifier cette hypothèse ne change ni les scores ni la reproduction.

Pour les grandes grilles, le moteur conserve les scores et les lignées de toutes les générations et archive régulièrement des génomes complets. Pour retrouver les poids intermédiaires, il rejoue les tirages génétiques et les lots d’origine sans recalculer les scores. La consultation du passé ne consomme aucun crédit de l’expérience.

### Lire la diversité génétique

La ligne en pointillés de la **Chronologie** indique la proportion moyenne de **poids directs différents** entre deux individus distincts. Cliquez sur **Diversité** pour choisir un autre réseau à comparer au champion et voir les deux mesures. Toutes les paires ont la même importance, soit 66 paires à 12 individus et 2 016 à 64.

- À 8 × 8 sur les chiffres, chaque paire a 640 positions pixel → sortie à comparer. Si 128 valeurs diffèrent, la distance de cette paire vaut 20 %. Un lien coupé vaut zéro. Une petite mutation compte autant qu’un grand changement. Cette mesure exclut les biais et les connexions cachées.
- Pour les **neurones cachés**, on suit les numéros de naissance transmis par les parents. Si un réseau a les neurones 1 et 2, et l’autre 2 et 3, deux numéros sur trois sont propres à un réseau. La distance vaut 66,7 % (distance de Jaccard). Deux réseaux sans neurones cachés ont une distance nulle. Un neurone partagé peut avoir muté depuis sa naissance.

Les fondateurs ont des poids aléatoires très différents et aucune différence de neurones cachés. Quand une lignée se répand, la diversité des poids peut diminuer pendant que la validation du champion augmente. Ces mesures décrivent la population et n’interviennent jamais dans la sélection.

### Comparer les stratégies à budget de calcul égal

Dans **Chronologie → Comparer les populations**, cliquez sur **Comparer les 3 stratégies**, puis **Comparer**. Le raccourci reprend la grille et l’effectif de la chronologie. Il applique le même budget par population et par graine dès G0. Le curseur permet de réduire le plafond affiché. Les courbes utilisent la dernière génération complète qui tient dans cette enveloppe pour chaque essai.

**Avant** et **Après** suivent le même champion, désigné à l’issue de l’examen. Une baisse reste visible. Le gain est calculé avant arrondi. Pour étudier l’ensemble des individus, choisissez **Population · moyenne**. Les autres options isolent un chiffre du champion, une graine ou la diversité des poids transmissibles. Pour Darwin ou un individu sans apprentissage, les deux mesures sont identiques et la validation n’est comptée qu’une fois.

Voici les résultats sur MNIST en 16 × 16 pour 12 individus, 1 000 MMAC par population et par graine, les graines 42, 43 et 44, les réglages initiaux et aucune correction. Les taux portent sur 250 dessins de validation. Les coûts sont les moyennes par essai.

| Stratégie | Génération | Avant | Après | Total (MMAC) | Dont rétropropagation (MMAC) |
|---|---:|---:|---:|---:|---:|
| Darwin | G34 à G35 | 31,9 % | 31,9 % | 986,60 | 0 |
| Lamarck | G22 | 76,9 % | 77,2 % | 994,67 | 91,06 |
| Baldwin | G21 à G22 | 28,7 % | 36,1 % | 983,42 | 90,10 |

Dans cet essai, le champion de Lamarck naît avec une grande partie des acquis des générations précédentes. Chez Baldwin, le gain au cours de la dernière vie est plus important. Ces résultats dépendent du budget, des données et des réglages.

#### Que paie chaque élève ?

Le panneau **Décomposer le budget de calcul** utilise les conventions suivantes. Soit `L` le nombre de connexions présentes, `H` celles dont la source est un neurone caché, `V` le nombre d’images de validation, `S` celui des images de sélection et `B` le nombre d’images d’un lot.

- Chaque individu paie `(S + V) × L` pour les examens finaux.
- Un duel ajoute `S × L` pour les connexions du champion conservé. Il conserve ses poids et sa validation sans nouvel apprentissage.
- Pour chaque élève, on ajoute `V × L` pour la validation de naissance.
- Par lot et par élève, on ajoute `B × L` pour la propagation et `B × (L + H)` pour la rétropropagation. On accumule le gradient de chaque poids et on renvoie l’erreur aux neurones cachés. Les pixels restent fixes.
- Chaque mise à jour ajoute `L` avec SGD ou `3 × L` avec Adam, qui actualise deux moyennes avant de corriger les poids. Le modèle compte les MAC des liens. Les opérations scalaires telles que les divisions et les racines carrées en sont exclues.

À la naissance, un réseau MNIST en 16 × 16 possède 2 560 liens directs et aucun lien issu d’un neurone caché. Douze fondateurs coûtent 27,34 MMAC avec Darwin. Avec quatre lots de 32 images pour tous les individus et SGD, la première génération coûte 43,01 MMAC. Le comparateur refuse tout plafond insuffisant pour examiner les fondateurs des trois populations.

### Comparer deux ou trois populations

Sélectionnez **MNIST**, puis **Chronologie → Comparer les populations**. Gardez le même effectif pour isoler l’effet de la résolution. Cliquez sur **Comparer**. Chaque population part de zéro pour chaque graine, sans changer l’expérience principale. À graine et génération égales, les images de sélection et les déformations sont identiques avant réduction. La validation porte sur les mêmes 250 dessins. Le champion est le premier au score de sélection.

1. **Calcul égal** donne le même plafond en millions de MAC à chaque population et à chaque graine. Chaque point du graphique utilise la dernière génération complète qui tient dans ce budget pour chaque essai, puis calcule la moyenne. Si la génération suivante coûte trop cher, le reliquat reste inutilisé. Le comparateur indique le coût cumulé réellement comptabilisé et le coût d’une prédiction du champion.
2. **Génération** compare les champions après autant de générations. La courbe s’arrête à la dernière génération atteinte par tous les essais. Comparez la validation globale ou par chiffre à la diversité des poids ou des neurones cachés.
3. **Évaluations** aligne le nombre de réseaux évalués par essai, fondateurs et copies compris. Avec 1 200 évaluations, 12 individus atteignent G99 et 24 atteignent G49. Le curseur ne propose que les multiples communs exacts aux effectifs. Le coût de ces évaluations varie avec les réseaux.

Voici un essai MNIST avec Darwin à 1 000 MMAC par population et par graine, avec 12 individus, les graines 42, 43 et 44, la reproduction par défaut et aucune correction. Les coûts et les taux de validation sont des moyennes sur ces trois essais.

| Grille | Dernière génération | Calcul utilisé | Validation du champion | MAC par prédiction |
|---|---:|---:|---:|---:|
| 8 × 8 | G131 à G136 | 998,14 MMAC | 57,2 % | 753 |
| 14 × 14 | G45 à G46 | 993,03 MMAC | 36,1 % | 2 020 |
| 28 × 28 | G10 | 921,99 MMAC | 17,5 % | 7 863 |

Une petite grille perd du détail mais permet ici de financer davantage de générations. Déplacez le curseur pour voir si le classement change avec le budget. **Moyenne des 3 essais** permet aussi d’examiner chaque graine. Déplacer le curseur ou cliquer sur un graphique suspend le calcul. **Reprendre** continue l’essai.

Pour isoler l’effet de l’effectif, gardez la même résolution et modifiez le nombre d’individus. La comparaison reprend les réglages de reproduction et les dessins actuels dès G0 et continue jusqu’au budget ou à la génération cible, au plus tard à G1000. Fermer la fenêtre suspend le calcul. Le dernier essai reste en mémoire pour chaque jeu tant que l’expérience, les réglages et les corrections restent inchangés. Le comparateur conserve les mesures de chaque génération et les génomes nécessaires au calcul en cours. Seule la chronologie principale permet d’inspecter chaque individu.

### Arrêt automatique et bilan

L’**arrêt automatique**, activé par défaut, met l’évolution en pause la première fois que le champion d’une génération reconnaît toutes les images de sélection **et** de validation. Même **+100** s’arrête à cette génération. Le bilan évalue ensuite ce réseau sur les images du test indépendant. Ce dernier résultat n’influence ni le classement ni l’arrêt.

Essayez **Formes géométriques** avec la graine 42, les réglages initiaux et aucune correction. Dans **Moments clés**, le premier 100 % en validation arrive en G16. Le champion reconnaît alors 75 images sur 75 en validation, mais seulement 186 sur 192 en sélection. En G24, le champion n° 291 réussit les deux épreuves. Avec la graine 43, le premier double sans-faute arrive en G98 et le réseau se trompe encore sur une des 120 images du test.

**Explorer le champion** ouvre son réseau. **Continuer l’évolution** repart de la génération la plus récente, sans nouvelle pause automatique pour cette expérience. Le bouton **Bilan** et le repère **Objectif atteint** permettent de retrouver le premier champion qui a réussi les deux épreuves, même si ses descendants régressent. Le bilan reste disponible jusqu’au rechargement ou au remplacement de l’expérience.

Décochez **Arrêt auto** sous les commandes de lecture pour poursuivre sans interruption. Le champion et son bilan restent accessibles. Le navigateur mémorise ce réglage pour tous les jeux si le stockage local est disponible.

### Corriger une prédiction

Dans **Neuroévolution → Réseau → Dessiner**, tracez votre chiffre, choisissez **Indiquer la bonne réponse** et enregistrez la cible. Vous pouvez aussi confirmer une prédiction juste. Le bouton reste désactivé sur les exemples fournis. Le dessin entre dans le prochain examen à générer, même si vous êtes en train de revoir le passé. À la génération 1 000, démarrez une nouvelle expérience pour l’utiliser. Cette correction agit sur la sélection des descendants. Elle laisse les génomes déjà évalués, le modèle de référence, le cours et la validation intacts.

Le menu **Corrections** affiche les dessins du jeu courant et permet de les retirer. Les intensités à la résolution native (784 pour MNIST, 64 pour les autres jeux) et la cible sont enregistrées localement, jusqu’à 50 dessins par jeu. Si le navigateur refuse l’écriture, les changements restent en mémoire uniquement pour cette session. Une nouvelle expérience reprend les dessins enregistrés dès la génération 0.

Chaque examen inclut au maximum quatre dessins personnels par catégorie, dont le dernier ajouté, et une variante de chacun. Les autres dessins de la catégorie passent à tour de rôle. Ces images remplacent des exemples dans le quota de 64. Ouvrez **Score** pour connaître le nombre de dessins personnels du lot affiché.

### Comment la population évolue

À chaque génération, tous les réseaux passent le même nouvel examen. Pour les chiffres UCI, 1 187 images d’entraînement sont disponibles après avoir isolé la validation. Le tirage choisit 64 images différentes par classe, dont 16 subissent une rotation (±7,5°), un décalage (±0,35 pixel par axe en 8 × 8, proportionnel à la largeur native) et une variation d’épaisseur (mélange de 0 à 18 % avec une érosion ou une dilatation). Ces transformations laissent les originaux intacts.

Cliquez sur **Score** pour voir le calcul. Le score sur 100 combine la réussite globale (80 %) et le taux de réussite de la classe la moins bien reconnue (20 %). Par exemple, 90 % de réussite globale et 50 % sur la classe la plus faible donnent 82 points. À score égal, la plus petite entropie croisée l’emporte. Un changement d’examen peut faire varier le score d’un même génome.

Par défaut, on copie le champion et l’individu de plus faible perte s’il est différent. Ces copies repassent l’examen. Les autres individus ont chacun deux parents tirés au sort, sauf quand un duel réserve une place de second parent à un ancien champion. Tous les candidats participent à chaque tirage, y compris les derniers du classement. Un réseau sans copie et sans enfant ne fait plus partie de la génération suivante. L’historique permet toujours de l’inspecter.

La probabilité du premier parent combine trois parts. Par défaut, 20 % sont répartis à égalité, 40 % selon le rang au score et 40 % selon le rang à la perte (la plus faible en premier). Dans chaque classement, le poids du rang `r` (compté à partir de zéro) vaut `2^(-12 × r / effectif)` avant normalisation. Il est donc divisé par deux tous les douzièmes de la population, soit un rang pour 12 individus ou deux rangs pour 24. Cette règle conserve la pression de sélection à des rangs relatifs comparables. Les ex æquo se partagent les poids des places occupées. Lors du tirage du second parent, on exclut le premier et on ramène les poids restants à 100 %. Pour chaque nouvel enfant, tous les candidats sont de nouveau disponibles. La validation et le test restent hors du calcul.

Au présent, le curseur **Part uniforme** règle la fraction distribuée à parts égales. À 0 %, les seuls rangs déterminent les probabilités et chaque individu garde une chance. À 100 %, tous les réseaux ont les mêmes chances. Décochez **Conserver les meilleurs** pour obtenir uniquement des croisements. Ces réglages s’appliquent aux prochains tirages du jeu courant. L’historique garde les réglages et résultats de chaque tirage.

La colonne **Au moins 1 enfant** tient compte des deux rôles et de tous les croisements, hors copies. Si la chance de participer à un croisement vaut `q`, celle de participer au moins une fois sur `n` croisements vaut `1 − (1 − q)ⁿ`. Si un ancien champion a une place de second parent réservée, la chance de participer pour un candidat actuel vaut `1 − (1 − q)ⁿ⁻¹ × (1 − p)`, où `p` est sa probabilité d’être premier parent. Par exemple, avec un tirage uniforme sans copies ni duels, chaque parent a 2 chances sur 12 par croisement et environ 88,8 % de chances de participer au moins une fois sur les 12 croisements.

Le croisement combine les poids directs, les biais et les branches cachées en utilisant des identifiants de neurones héritables. L’effet d’une connexion peut dépendre des autres connexions du réseau. Cette interaction entre gènes s’appelle **épistasie**. Donner une chance aux réseaux mal classés permet d’essayer d’autres combinaisons. La réussite d’un descendant ne suffit pas à démontrer une interaction précise.

Un tiers de l’effectif, arrondi à l’entier le plus proche, expérimente un **croisement ciblé** à chaque génération. Les cibles alternent entre la sortie la moins bien reconnue par le premier parent et une sortie aléatoire. Avec 12 individus, cela donne deux croisements de chaque type. Seuls les liens directs vers cette sortie et son biais peuvent changer. Le reste du réseau vient du premier parent. Les taux héréditaires peuvent provenir des deux parents. Après le softmax, les probabilités des autres sorties peuvent elles aussi varier. Dans **Moments clés**, choisissez **Premier croisement ciblé** puis **Héritage** pour observer les liens concernés.

Les mutations modifient les poids et les biais, coupent ou rétablissent des liens, ou changent le graphe. Un nouveau neurone peut scinder une connexion existante et acquérir d’autres entrées et sorties. Le cercle autour d’un neurone caché indique sa naissance. Les branches sans chemin entre l’entrée et la sortie sont retirées. Pour préserver la lisibilité, le graphe est limité à 24 neurones cachés sur 5 niveaux. Aucune largeur n’est imposée à un niveau.

La validation utilise les 25 autres images par classe du découpage du cours. Elle n’intervient jamais dans la sélection. Les exemples du test final servent à l’exploration manuelle et au bilan du champion. Une lignée peut améliorer son classement sans progresser en validation. Les scores ne sont pas directement comparables à ceux du modèle de référence, entraîné et évalué sur d’autres partitions.

### Les taux de mutation peuvent-ils évoluer ?

Dans **Neuroévolution**, cliquez sur **Taux fixes → Essayer les taux héréditaires → Repartir de zéro**. Après quelques générations, ouvrez **Taux héréditaires**. Choisissez un enfant issu d’un croisement et une ligne, par exemple **Poids direct**. Le parent encadré a fourni ce taux. Cliquez sur lui pour remonter d’une génération. La courbe suit le champion de chaque génération et la moyenne de la population. Le tableau montre l’individu sélectionné.

Le choix s’applique à Darwin, Lamarck et Baldwin. Les **taux fixes**, activés par défaut, conservent les tirages historiques. Lors d’un croisement classique, le moteur tire une probabilité commune à tous les poids directs de l’enfant. Elle vaut 1,4 % dans 60 % des cas et 7,5 % dans les autres cas. La référence de 3,84 % est leur moyenne théorique.

Avec les **taux héréditaires**, chaque fondateur reçoit onze probabilités autour des références suivantes. Les poids initiaux, examens et lots d’apprentissage restent identiques entre les deux modes pour une même graine et les mêmes réglages.

| Événement | Référence | Unité du tirage |
|---|---:|---|
| Variation d’un poids direct | 3,84 % | Par lien actif lors d’un croisement classique |
| Variation d’un poids ciblé | 20 % | Par lien direct actif de la seule sortie ciblée |
| Entrée d’un neurone caché | 10 % | Par lien entrant |
| Sortie d’un neurone caché | 13 % | Par lien actif vers une sortie |
| Biais caché | 15 % | Par neurone caché |
| Ajout ou retrait d’un neurone | 58 % et 22 % | Deux tirages distincts par enfant classique, si possible |
| Coupure ou rétablissement d’un lien direct | 43 % | Par enfant classique |
| Modification d’une connexion cachée | 66 % | Par enfant classique avec neurone caché |
| Forte variation des poids directs | 15 % | Par enfant classique, amplitude maximale de 0,65 au lieu de 0,26 |
| Forte variation ciblée | 50 % | Par enfant ciblé, amplitude maximale de 0,65 au lieu de 0,25 |

Pour chaque taux, l’enfant choisit un parent à chances égales. La probabilité héritée a ensuite **20 % de chances de varier**. Ce tirage porte sur le taux lui-même. À l’initialisation et lors de chaque variation, on multiplie le rapport `p / (1 − p)` par `2^(2u − 1)` avec `u` uniforme entre 0 et 1. On reconvertit le rapport en probabilité et on la borne entre 0,05 % et 95 %. Le nouveau taux s’applique dès ce croisement. Les copies conservent les taux du parent et la rétropropagation ne les modifie jamais.

Un enfant ciblé hérite aussi des onze taux. Seuls ceux du croisement ciblé s’appliquent à sa naissance. Chaque croisement modifie aussi un biais de sortie, celui de la cible ou une sortie tirée au sort. Le décompte à la naissance compare les poids directs actifs juste avant et après leur perturbation aléatoire. Il exclut les échanges entre parents, les changements de structure, les biais et les corrections par rétropropagation.

#### Expérience sur MNIST à calcul égal

Choisissez **MNIST**, **16 × 16**, **Lamarck** et **12 individus**. Conservez les réglages initiaux (4 lots de 32, SGD à 0,1, tous les individus, part uniforme de 20 %, copies activées, aucune correction). Dans **Taux fixes → Comparer les deux modes**, sélectionnez **3 graines**, la graine initiale **42** et un plafond de **42 000 MMAC** par population et par graine. Le calcul inclut l’apprentissage. La vue **Validation et mutations** montre la réussite et le taux moyen sélectionné. Les mesures ci-dessous donnent le **taux d’erreur** du dernier champion après apprentissage dans cette enveloppe.

| Graine | Taux fixes | Taux héréditaires |
|---|---:|---:|
| 42 | 10,8 % à G952 | 9,6 % à G962 |
| 43 | 10,8 % à G954 | 9,6 % à G991 |
| 44 | 9,6 % à G964 | 10,4 % à G974 |
| Moyenne | 10,40 % | 9,87 % |

Sur ces trois essais, l’avantage moyen vaut 0,53 point. Il s’inverse sur la graine 44. Les trois graines réutilisent les mêmes 250 images de validation, distinctes du test indépendant.

**Pourquoi peut-on repasser au-dessus de 10 % ?** Le champion remporte l’examen de sélection de sa génération. La validation ne détermine jamais son classement. Sur 250 images, 225 réponses correctes donnent exactement 10 % d’erreur. Il en faut au moins 226 pour passer en dessous. **Performances** compte les générations sous ce seuil et **Moments clés** retrouve le premier passage sans interrompre la simulation.

En poursuivant la graine 42 jusqu’à G1000 sans plafond de calcul, les deux modes finissent à 224/250, soit 10,4 % d’erreur. Le premier passage sous le seuil a lieu à G226 avec les taux fixes et G204 avec les taux héréditaires. De G0 à G1000, le champion est sous ce seuil pendant respectivement 137 et 242 générations.

## Première expérience dans Exploration

1. Dessinez un chiffre sur la grille. Le premier trait remplace le 7 d’accueil. Survolez un neurone, touchez-le ou utilisez les flèches du clavier pour en lire la valeur.
2. Choisissez **Voir une erreur**, puis **Rétropropagation**. Changez la cible et comparez la perte et les gradients. Les prédictions restent identiques tant que les poids ne changent pas.
3. Dans **Entraînement**, choisissez une à trois couches cachées, de 4 à 32 neurones par couche, un taux d’apprentissage et de 1 à 60 époques. Le résumé de configuration décrit le prochain réseau. **Un lot** ou **Entraîner** initialise ce réseau avec une graine fixe.
4. Mettez en pause pour inspecter les poids ou tester un dessin dans **Exploration**. **Reprendre** conserve l’état d’Adam. **Terminer** arrête le calcul et évalue le modèle sur les données de test. **Modèle de référence** restaure les paramètres Python.
5. Cliquez sur le titre du jeu pour passer aux formes ou aux signes. Les modèles personnels de chaque jeu restent disponibles en mémoire jusqu’au rechargement. Un nouvel entraînement remplace le modèle personnel du jeu sélectionné.

**C** efface le dessin et **F** bascule en plein écran. Les traits successifs mettent à jour le même dessin. L’historique conserve les cinq derniers dessins avec la prédiction obtenue à ce moment-là. Le guide intégré décrit les commandes et les données.

## Lire les calculs

Chaque dessin est centré à la résolution native du jeu. Les dessins MNIST sont ajustés dans un carré de 20 pixels et centrés selon la masse d’encre dans la grille de 28 × 28. Les couches denses calculent `Z = XW + b`, avec ReLU sur les couches cachées et softmax sur les sorties. Le schéma montre une sélection des connexions. Les intensités sont relatives à chaque couche.

En propagation, le violet indique un poids positif, le vert un poids négatif. En rétropropagation, la couleur des liens indique le signe du gradient du poids. Pour une observation, la dérivée de l’entropie croisée par rapport aux logits est `p − y`. Chaque couche précédente reçoit l’erreur multipliée par la transposée des poids et par la dérivée de ReLU. Le gradient d’un poids vaut l’activation source multipliée par la dérivée à destination. Sur la grille d’entrée, on lit la dérivée par rapport au pixel.

Le navigateur entraîne par lots de 32, avec Adam et correction des moments. L’affichage en direct montre le dernier exemple d’un lot après mise à jour. La grille de poids représente la dernière couche cachée en colonnes et les classes en lignes. Sélectionnez une case pour suivre un poids, sa variation et la perte d’entraînement. L’époque 0 représente l’initialisation. En cas d’arrêt entre deux époques, une position supplémentaire permet d’inspecter le dernier lot. La relecture ne change pas les prédictions.

## Modèles de référence

| Jeu | Entraînement avant augmentation | Test | Architecture | Résultat de référence |
| --- | ---: | ---: | --- | ---: |
| [MNIST](data/MNIST.md) | 60 000 | 10 000 | 784 → 32 → 16 → 10 | 9 669/10 000 (96,69 %) |
| Chiffres manuscrits | 1 437 | 360 | 64 → 32 → 16 → 10 | 352/360 (97,78 %) |
| Cercle, carré, triangle | 480 | 120 | 64 → 32 → 16 → 3 | 120/120 |
| Signes +, −, ×, = | 640 | 160 | 64 → 32 → 16 → 4 | 160/160 |

Le modèle de chiffres d’origine comporte 2 778 paramètres. Le script Python ajoute quatre translations à chaque image d’entraînement, soit 7 185 exemples, puis exécute 45 époques de 90 lots. La séparation stratifiée utilise la graine 42. Les poids sont arrondis à sept décimales avant évaluation. L’entraînement dans le navigateur utilise les 1 437 originaux, une initialisation uniforme de He et un autre découpage en lots. Ses résultats diffèrent donc de la référence.

Les deux jeux synthétiques sont générés par [train.py](train.py) avec variations de position, d’inclinaison, de proportions et d’épaisseur de trait. Leurs références sont entraînées pendant 25 époques. Les exemples de test proviennent du même générateur. Ces scores ne mesurent pas la réussite sur des dessins à main levée. Pour les chiffres, la séparation porte sur les images et ne garantit pas des scripteurs distincts. Un score softmax élevé peut être trompeur, notamment sur un dessin incomplet.

## Développement

- [viewer.html](viewer.html) et [src/style.css](src/style.css) définissent la page et la mise en forme.
- [src/course.mjs](src/course.mjs) présente les activités, [src/lessons.mjs](src/lessons.mjs) gère les expériences numériques et [src/course.css](src/course.css) leur mise en page. [src/themes.mjs](src/themes.mjs) coordonne les palettes CSS et les couleurs des canevas.
- [src/evolution.mjs](src/evolution.mjs) implémente la génétique et l’évaluation des graphes. [src/exams.mjs](src/exams.mjs) prépare les examens. [src/timeline.mjs](src/timeline.mjs) pilote le classement, la généalogie et la lecture. [src/performance.mjs](src/performance.mjs) affiche les courbes et la matrice.
- [src/selection.mjs](src/selection.mjs) calcule les probabilités et tire les deux parents. [src/reproduction.mjs](src/reproduction.mjs) compare les probabilités aux enfants et aux copies enregistrés dans la chronologie.
- [src/mutations.mjs](src/mutations.mjs) gère les probabilités héréditaires. [src/mutationControls.mjs](src/mutationControls.mjs) retrace leur origine et montre les modifications réellement observées à la naissance.
- [src/champions.mjs](src/champions.mjs) présente le record de validation, les duels et les croisements entre générations.
- [src/trials.mjs](src/trials.mjs) exécute les essais et aligne les budgets. [src/comparison.mjs](src/comparison.mjs) pilote le comparateur.
- [src/learning.mjs](src/learning.mjs) gère les lots, la rétropropagation et le coût de l’apprentissage des graphes évolutifs. [src/network.mjs](src/network.mjs) contient le calcul numérique des réseaux denses du cours.
- [src/diagram.mjs](src/diagram.mjs), [src/drawing.mjs](src/drawing.mjs) et [src/replay.mjs](src/replay.mjs) gèrent le réseau, le dessin et la relecture.
- [src/app.mjs](src/app.mjs) coordonne les sessions, les contrôles et les mises à jour.
- [data/models.json](data/models.json) conserve les données et les références. [build.py](build.py) les intègre avec les sources dans **Digits.html**. Modifiez les sources puis reconstruisez le fichier autonome.

Pour reconstruire uniquement l’interface, la bibliothèque standard de Python suffit. Les modules sont assemblés dans l’ordre déclaré dans `MODULES`. Utilisez des imports nommés sur une seule ligne et des noms de premier niveau distincts.

```bash
python3 build.py
node test.cjs
node --test tests/evolution.mjs tests/mnist.mjs tests/learning.mjs tests/mutations.mjs tests/champions.mjs
```

Les tests Node vérifient les données, les prédictions, les gradients par différences finies, l’entraînement et la normalisation des tracés. Ils comparent aussi les probabilités de reproduction aux fréquences observées sur 20 000 tirages de générations et contrôlent les généalogies. Ils écrivent les 360 vecteurs de probabilités des chiffres dans `pred.json`.

Pour régénérer les données et réentraîner les références, depuis la racine du dépôt, avec Python 3.13 sous macOS ou Linux :

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python train.py
python train.py --mnist
node test.cjs
node --test tests/evolution.mjs tests/mnist.mjs tests/learning.mjs tests/mutations.mjs tests/champions.mjs
```

Pour tester les interactions dans Chrome, lancez `python3 -m http.server 8726 --bind 127.0.0.1` puis, dans un autre terminal à la racine du dépôt, avec Node.js et npm :

```bash
npx --yes --package @playwright/cli playwright-cli open http://127.0.0.1:8726/Digits.html --browser=chrome
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/browser.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/course.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/timeline.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/goal.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/reproduction.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/population.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/mnist.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/comparison.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/energy.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/learning.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/strategies.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/mutations.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/champions.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/performance.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/corrections.js
npx --yes --package @playwright/cli playwright-cli close
```

Le test du cours parcourt les sept leçons, change les thèmes, vérifie la reprise après rechargement et remet à zéro la progression du profil de test. Le test du laboratoire vérifie notamment le dessin, les erreurs, le choix de la cible, la relecture, la reprise entre jeux, l’arrêt anticipé et les largeurs de 320 à 1 440 pixels. Le serveur local n’est utile que pour ces tests automatisés.

## Données et crédits

[Optical Recognition of Handwritten Digits](https://doi.org/10.24432/C50P49), E. Alpaydin et C. Kaynak, UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Le projet reprend le sous-ensemble fourni par scikit-learn, normalise les pixels et intègre les partitions d’entraînement et de test dans la démo.

[Projet original](https://github.com/LalithPedaballi/neural-network-from-scratch) de Lalith Reddy Pedaballi, avec l’aide d’OpenAI Codex.
