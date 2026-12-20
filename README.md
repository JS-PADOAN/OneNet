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

## Cascade MNIST et sorties anticipées

Ouvrez [la vue Cascade](Digits.html#cascade) ou choisissez **Cascade** dans la barre du haut. Le dessin n° 1 040 est un 7 qui passe par les cinq réseaux. Utilisez **Rejouer** pour suivre ses étapes, puis **Cas simple** pour voir la décision dès le premier réseau. Entrez un numéro de 1 à 10 000, affichez une erreur ou dessinez directement sur le carré.

Changez de modèle en gardant le même dessin. La [cascade initiale](Digits.html#cascade) et la [cascade à première projection 8 bits](Digits.html#cascade-8) appellent jusqu’à cinq réseaux indépendants. Les [sorties classiques](Digits.html#sorties) et les [sorties 3D](Digits.html#sorties-3d) réutilisent les calculs d’un même réseau. Le curseur **Rotation** montre les positions des neurones et une sélection des signaux les plus forts dans les trois premiers blocs 3D.

La barre compare l’écart entre les deux meilleurs scores bruts au seuil de décision. La prédiction est locale et s’arrête dès que cet écart suffit. Cliquez sur une étape pour examiner les activations et les scores. **Voir un exemple** charge un dessin pour lequel elle décide. Essayez le n° 1 233 en classique pour voir comment le réseau hésite entre un 4 et un 9.

Le compteur de MAC donne le travail théorique pour le dessin courant. **Énergie par image** compare les [mesures CPU de l’expérience sur Apple M4](experiments/mnist/SORTIES.md). Choisissez la validation utilisée pour régler les seuils (250/250 pour les quatre modèles) ou le test indépendant de 10 000 dessins. Les mesures d’énergie proviennent du moteur C++.

## Neuroévolution

Choisissez **Neuroévolution**, sélectionnez **Classique** ou **Spatial 3D**, puis cliquez sur **Faire évoluer**. En classique, à la génération 0, chaque fondateur possède toutes les connexions directes des pixels de la grille vers les sorties, des poids aléatoires et aucun neurone caché. Le mode explore des graphes acycliques avec des liens directs et des branches de profondeurs différentes. Il ne charge aucun poids de référence. **Darwin** est la stratégie initiale. Cliquez sur son nom près de la résolution pour choisir **Lamarck** ou **Baldwin**.

- **+1**, **+10** et **+100** avancent dans le temps. La vitesse de lecture va de 0,5 à 50 générations par seconde, selon les performances du navigateur. La flèche de retour au début conserve l’historique.
- **Population** affiche l’effectif, 12 par défaut. Cliquez sur ce nombre pour démarrer une expérience avec 4 à 64 individus par génération. L’effectif reste fixe jusqu’au prochain redémarrage. Le calcul et la mémoire nécessaires augmentent avec le nombre d’individus.
- Sélectionnez une ligne de la **Population** pour mettre en pause et voir les scores, la prédiction et les activations d’un individu. Le mode classique montre aussi les gradients. **Dessiner** permet d’essayer votre propre entrée. **Population** ramène au classement en conservant le dessin.
- **Taux fixes** ouvre les onze probabilités de mutation de l’architecture courante. **Comparer les deux modes** les confronte aux taux héréditaires. Pour tester les deux architectures et les trois stratégies en une fois, ouvrez **Comparer les populations → Les 12 configurations**.
- Sous **Population**, ouvrez **Reproduction**. Sélectionnez le dernier réseau puis cliquez sur **Tirer les parents** pour comparer sa probabilité à sa descendance réelle. Les numéros des enfants ouvrent leur réseau. Les flèches permettent de consulter les tirages déjà effectués. Dans **Moments clés**, « Champion issu du dernier classé » apparaît dès que le dernier d’une génération devient l’un des parents du champion suivant.
- En classique, **Héritage** compare les poids de naissance aux poids transmissibles des parents, avant tout apprentissage de l’enfant. La légende distingue les poids identiques à un seul parent, ceux communs aux deux et ceux nouveaux ou modifiés. Elle exclut les biais et les liens supprimés.
- Les numéros des parents ouvrent leur génération. **Revoir la lignée** remonte à un fondateur puis rejoue une branche jusqu’à l’individu choisi. À chaque fourche, on suit le parent le mieux classé de la génération immédiatement précédente. Les autres branches restent accessibles via les numéros des parents.
- La **Chronologie** affiche la réussite du champion et la moyenne de la population sur les mêmes images de validation à chaque génération. Le curseur et les **Moments clés** ouvrent des instantanés exacts. La lecture suit par défaut le champion de chaque génération. Elle ne produit de nouveaux descendants qu’une fois le présent atteint.
- Dans **Performances**, choisissez par exemple **8**. Chaque point mesure la part des 25 vrais 8 reconnus par le champion de cette génération. La courbe verte en tirets indique sa réussite sur les 250 images. Avec apprentissage, les pointillés bruns montrent sa réussite sur les 8 à la naissance. Faites glisser le curseur sur la courbe ou utilisez les flèches du clavier. Les dix miniatures partagent la même échelle de 0 à 100 %.
- La **Matrice de confusion** porte sur l’individu sélectionné dans la liste. Les courbes à côté restent celles des champions. La ligne 8 et la colonne 1 indiquent combien de 8 ont été lus comme des 1. Choisissez une case, puis une vignette pour ouvrir l’image dans le réseau et examiner sa prédiction. La diagonale regroupe les bonnes réponses.
- Chaque jeu conserve en mémoire une expérience par architecture, limitée à 1 000 générations. Les deux chronologies partagent les corrections du jeu. Un rechargement efface les expériences. **Nouvelle expérience** réinitialise uniquement le mode et le jeu courants. La graine 42 est utilisée par défaut. La reproduction à l’identique suppose la même résolution, le même effectif, la même graine, les mêmes réglages d’apprentissage, de mutation et de reproduction et les mêmes corrections aux mêmes générations.

### Voir les signaux en 3D

Dans **Spatial 3D → Réseau**, faites tourner le cube à la souris, au doigt ou avec les flèches du clavier. Sélectionnez un neurone dans le volume ou dans la liste pour suivre son activité, sa position, son seuil, sa mémoire et sa plasticité. Le curseur sous le cube parcourt les cycles d’une seule prédiction. **Pause** fige les signaux et la flèche avance d’une étape. La vitesse va de × 0,5 à × 4.

Le moteur enregistre les activations réelles de l’individu affiché et les rejoue au ralenti, y compris pendant l’évolution. Le disque intérieur représente l’activité du neurone. L’anneau indique la contribution de sa mémoire au cycle suivant. Les points suivent jusqu’à 18 des contributions les plus fortes, avec une couleur par signe. Le panneau de prédiction indique le résultat final pendant toute la lecture.

**Darwin 3D** évolue par sélection, croisement et mutation, sans entraînement individuel. Un fondateur possède 16 neurones et utilise quatre cycles. Les descendants peuvent avoir de 8 à 24 neurones et de 2 à 8 cycles. Les positions, la portée des liens, les poids, les seuils et les paramètres de mémoire sont héréditaires. Les déplacements, naissances et disparitions entraînent un nouveau calcul du voisinage.

- Chaque pixel envoie sa valeur à deux neurones proches. La distance utilise les deux axes de l’image et la profondeur pondérée par 0,16. Les poids sont normalisés pour chaque récepteur. Son entrée constante est cette moyenne pondérée diminuée du seuil.
- Au premier cycle, chaque état est l’entrée bornée entre 0 et 1. Ensuite, chaque neurone reçoit les états précédents de ses deux plus proches voisins en 3D et d’un troisième choisi par un rang héréditaire. Le poids de chaque lien est divisé par `1 + distance`.
- Chaque neurone ajoute à son entrée les trois contributions et sa mémoire `(mémoire + plasticité × état) × état`, puis borne le résultat entre 0 et 1. Tous les états changent ensemble. La plasticité module temporairement la mémoire. Aucune modification ne passe d’une image à la suivante.
- Les sorties lisent le dernier état de chaque neurone et appliquent softmax. Pour `P` pixels, `N` neurones, `C` classes et `T` cycles, on compte `2P + N(C + 4)` liens et `2P + NC + 5N(T − 1)` MAC par image. Sur les chiffres en 8 × 8, un fondateur a 352 liens et utilise 528 MAC.

### Apprendre et transmettre en 3D

Cliquez sur **Darwin 3D** près de la résolution pour choisir **Lamarck 3D** ou **Baldwin 3D**. Réglez les lots dans **Apprentissage**, puis cliquez sur **Repartir de zéro**. Dans le volume, mettez les signaux en pause sur un cycle et alternez **Avant** et **Après**. Le même neurone peut réagir différemment à la même image après sa leçon.

Les deux stratégies utilisent la rétropropagation à travers le temps. À partir de l’erreur de sortie, le moteur remonte les cycles de la dernière activation à la première. Il accumule les gradients des poids utilisés plusieurs fois. Chaque lot ajuste les poids de sortie, les biais, les poids entre voisins, les seuils et les coefficients de mémoire et de plasticité. Les positions, la réception des pixels, le choix des voisins et le nombre de cycles évoluent uniquement à la reproduction.

Pour les deux stratégies, le classement repose sur les performances après apprentissage. Lors des copies et des croisements, **Lamarck 3D transmet les paramètres appris** et **Baldwin 3D transmet les paramètres de naissance**. Les activations d’une image et les moments d’Adam ne sont jamais hérités.

### Comparer les douze configurations à calcul égal

Dans **Neuroévolution → Comparer les populations**, choisissez **Les 12 configurations** puis **Comparer**. OneNet lance Darwin, Lamarck et Baldwin en classique et en 3D, chacun à taux fixes et à taux héréditaires. Le réglage **Budget de calcul**, en millions de multiplications avec addition (MMAC), s’applique séparément à chaque population et à chaque graine, apprentissage compris. Avec trois graines, l’expérience comporte 36 essais.

Les deux tableaux donnent les douze scores, les générations atteintes et les MMAC utilisés. Chaque écart correspond au score à taux héréditaires moins le score à taux fixes, en points de pourcentage, avant arrondi. Le sélecteur **Courbes** permet de comparer soit les trois stratégies pour un mode de mutation, soit les deux modes pour une stratégie. Le curseur, la graine, la classe et le choix **À la naissance** ou **Après apprentissage** s’appliquent aux deux graphiques et aux deux tableaux.

Pour reproduire les mesures ci-dessous, choisissez **Chiffres manuscrits** à 8 × 8 ou **MNIST** à 16 × 16, avec 12 individus, **1 000 MMAC**, la graine initiale **42** et **3 graines**. Gardez les copies, 20 % de part uniforme et aucune correction. Tous les élèves reçoivent quatre lots de 32 images avec SGD à 0,1. Les examens, les lots et les paramètres neuronaux de départ sont identiques au sein de chaque paire.

| Stratégie | Chiffres fixes | Héréditaires | Écart | MNIST fixes | Héréditaires | Écart |
|---|---:|---:|---:|---:|---:|---:|
| Darwin | 70,0 % | 69,3 % | −0,7 | 31,9 % | 35,7 % | +3,9 |
| Lamarck | 92,7 % | 92,8 % | +0,1 | 77,2 % | 77,6 % | +0,4 |
| Baldwin | 67,5 % | 71,9 % | +4,4 | 36,1 % | 35,3 % | −0,8 |
| Darwin 3D | 59,9 % | 61,9 % | +2,0 | 37,5 % | 35,5 % | −2,0 |
| Lamarck 3D | 82,3 % | 79,9 % | −2,4 | 53,6 % | 55,9 % | +2,3 |
| Baldwin 3D | 56,7 % | 58,3 % | +1,6 | 44,7 % | 39,7 % | −4,9 |

Chaque score est la moyenne des réussites en validation du dernier champion sélectionné sous le plafond, sur les graines 42, 43 et 44. OneNet s’arrête à la dernière génération complète de chaque essai. Les dépenses moyennes vont de 990,88 à 997,49 MMAC sur les chiffres et de 983,42 à 997,42 MMAC sur MNIST. **Détail des douze configurations** donne aussi le temps de calcul observé et la taille du réseau encodé, hors taux de mutation.

L’effet change de signe pour les trois stratégies 3D entre ces deux expériences. Il varie aussi selon la graine. Sur MNIST, Lamarck 3D gagne en moyenne 2,3 points avec les taux héréditaires, avec des écarts de −0,8, +7,2 et +0,4 points. Trois graines et 250 images de validation par jeu permettent d’explorer cette variation. Il faudrait davantage d’essais pour établir un avantage général.

### Comparer les six populations

Dans **Chronologie → Comparer les populations**, choisissez **Les 6 populations** puis **Comparer**. Le même plafond en millions de multiplications avec addition (MMAC) s’applique à chacune des six populations et à chaque graine, dès G0. Les essais partagent la résolution, l’effectif, les images de sélection, les corrections et les réglages de reproduction. Sélectionnez un seul mode de mutation pour les six populations. Les élèves partagent aussi les lots et l’optimiseur. À graine égale, les trois stratégies d’une même architecture partent des mêmes génomes.

Chaque graphique montre une architecture. Les trois couleurs identifient les mêmes stratégies des deux côtés. Le tableau indique la validation, les générations atteintes et le budget utilisé. L’écart en points vaut la validation 3D moins la validation classique, calculé avant arrondi. Le sélecteur **À la naissance** montre les mêmes champions avant leur leçon. Pour comparer une seule stratégie dans les deux architectures, cliquez sur **Classique / 3D** depuis sa chronologie.

Résultats à **taux fixes** sur **Chiffres manuscrits** à 8 × 8, avec 12 individus, 1 000 MMAC par population et par graine, les graines 42 à 44, les réglages initiaux, aucune correction et quatre lots de 32 images par élève (SGD à 0,1). Chaque ligne donne la moyenne des trois essais à la dernière génération complète sous le plafond. La validation utilise les mêmes 250 images réservées.

| Stratégie | Classique avant → après | MMAC utilisés | 3D avant → après | MMAC utilisés | Écart après |
|---|---:|---:|---:|---:|---:|
| Darwin | 70,0 → 70,0 % | 996,33 | 59,9 → 59,9 % | 993,10 | −10,1 points |
| Lamarck | 92,3 → 92,7 % | 991,74 | 82,8 → 82,3 % | 994,54 | −10,4 points |
| Baldwin | 59,9 → 67,5 % | 991,62 | 44,1 → 56,7 % | 993,82 | −10,8 points |

Dans cet essai, Lamarck termine en tête dans chaque architecture. Sa dernière leçon en 3D réduit légèrement la validation moyenne du champion. Le gain d’une leçon et le progrès de toute la lignée répondent à deux questions différentes. Trois graines sur ce jeu ne permettent pas de conclure pour d’autres tâches ou budgets.

Passez de **Calcul égal** à **Génération** ou **Évaluations**. **Détail des six populations** indique les liens, la taille du génome encodé et les MAC d’une prédiction. Le temps cumulé porte sur la création et l’évaluation des générations terminées depuis G0, hors affichage et pauses. Il dépend du navigateur et de la charge de la machine.

La [note de recherche sur les dimensions supérieures](docs/recherche-dimensions.md) donne les résultats sur deux jeux et propose de tester 4, 8 et 16 coordonnées par neurone.

### Comment distinguer les progrès d’un individu et ceux de sa lignée ?

| Stratégie | Avant l’examen de sélection | Poids transmis aux enfants et aux copies |
|---|---|---|
| Darwin | Aucun entraînement individuel | Poids de naissance |
| Lamarck | Rétropropagation et mise à jour des poids | Poids après apprentissage |
| Baldwin | Même apprentissage que Lamarck | Poids de naissance |

Dans **Réseau**, choisissez un individu puis alternez **Avant** et **Après**. Le dessin reste fixe. Comparez les probabilités de sortie et les deux taux de validation du même individu. En classique, le bouton **Rétropropagation** visualise les gradients sur l’image affichée sans lancer de mise à jour supplémentaire. Dans **Performances**, la matrice offre le même choix. Cliquez sur une erreur pour examiner l’image à l’étape choisie.

Dès G0, les élèves des deux stratégies hybrides s’entraînent par défaut sur 4 lots de 32 images avec une descente de gradient stochastique (SGD) à 0,1. Dépliez **Apprentissage** pour régler le nombre de lots, leur taille, le taux, l’optimiseur (SGD ou Adam) et la proportion d’élèves. L’effectif des élèves est arrondi au plus proche, avec un minimum de un. Le tirage des élèves utilise une suite aléatoire indépendante de la reproduction. Une copie peut apprendre à son tour.

Chaque génération réserve les images de sélection, puis puise les lots dans les exemples d’entraînement restants, par rotation des catégories. Les images peuvent resservir après épuisement d’une catégorie. À graine et génération égales, les élèves reçoivent les mêmes lots. Les dessins personnels restent dans la sélection. Aucun gradient d’entraînement ne provient de la validation ou du test.

Le moteur calcule la dérivée de l’entropie croisée sur le graphe réel. En classique, il remonte toutes les branches cachées et met à jour les biais et les poids présents, bornés entre −4 et 4. Un lien coupé reste coupé. Les moments d’Adam repartent de zéro à chaque naissance. La sélection utilise les résultats finaux. La diversité génétique porte sur les poids transmissibles.

### Pourquoi la validation peut-elle baisser ?

Cliquez sur l’écart à côté de **Avant / Après** ou sur **Quelles prédictions ont changé ?** dans **Performances**. Les vignettes distinguent les nouvelles erreurs, les corrections et les images qui changent de mauvaise réponse. Cliquez sur l’une d’elles puis sur **Avant** et **Après** pour comparer les sorties sur le même tracé.

La rétropropagation cherche à réduire la perte sur les lots étudiés. Pour chaque image, l’entropie croisée vaut `−ln(p)`, où `p` est la probabilité attribuée à la bonne réponse. Passer de 55 % à 95 % sur un chiffre déjà bien reconnu réduit la perte et ne change pas le nombre de succès. Une faible variation suffit parfois à inverser les deux premières réponses sur un autre dessin. La perte moyenne peut donc baisser même quand la réussite recule. Les images de validation sont en outre distinctes des lots étudiés.

**Exemple reproductible** avec MNIST, 16 × 16, 12 individus, Lamarck, taux fixes, graine 42, réglages initiaux et aucune correction. Sans duels, à G1000, l’individu n° 12004 réussit 225 images sur 250 avant sa leçon, puis 224. Un seul verdict change, un 7 devient un 9. La perte sur les 128 images de la leçon passe de 0,3692 à 0,3547 et celle sur la validation de 0,4363 à 0,4314. L’inspection recalcule ces mesures à la demande sans modifier le budget ni le génome.

### Conserver et croiser les champions

**Record des champions** donne la meilleure validation finale parmi les champions de G0 jusqu’à la génération affichée. Cliquez sur le record pour retrouver le premier champion à ce niveau et l’essayer sur votre dessin. Le record de l’exemple précédent atteint 92,8 % en G426. La validation sert ici à décrire l’historique. Elle ne sert jamais à désigner les parents. Un maximum sur des centaines d’observations peut être optimiste et ne garantit aucune performance sur des dessins inédits.

Les **duels entre générations** sont facultatifs. Activez-les dans **Nouvelle expérience** ou au présent dans **Chronologie** ou **Reproduction**. À chaque génération suivante, l’ancien champion repasse sans apprentissage le même examen de sélection que les nouveaux individus. Son score d’origine, calculé sur d’autres dessins, reste dans l’historique. Le duel utilise le score du jour. À score égal, la 3D privilégie le réseau qui utilise le moins de MAC par image. La plus faible perte départage les ex æquo restants dans les deux architectures. Une égalité parfaite donne la main au nouveau champion. Le classement et la moyenne de la population courante gardent leur sens.

Si l’ancien gagne, on conserve le réseau intact en dehors de la population. Il devient le second parent d’un seul croisement non ciblé à la génération suivante, tant que les duels restent actifs. On tire le premier parent selon les probabilités habituelles. L’effectif reste inchangé. Darwin et Lamarck transmettent les poids finaux, Baldwin transmet les poids de naissance. Les taux héréditaires suivent le même tirage que dans les autres croisements. Les copies et les duels sont indépendants. Avec Darwin, une copie intacte du champion garantit déjà une performance au moins égale à la sienne sur le nouvel examen.

Sur la même expérience MNIST avec les duels activés dès G0, le n° 339 de G28 bat le n° 354 de G29 sur les 640 images de G29. Le n° 339 contribue à la naissance du n° 365, champion de G30. Choisissez **Moments clés → Premier croisement entre générations**, puis cliquez sur les parents pour les retrouver. La relecture continue suit le parent de la génération immédiatement précédente lors d’un croisement entre générations.

Ouvrez le détail du duel dans **Chronologie** et cliquez sur **Comparer avec et sans duels**. Dans les comparaisons de six ou douze populations, **Duels pour toutes les populations** applique le même réglage à toutes les stratégies. Les mesures de référence à 1 000 MMAC utilisent les réglages initiaux, sans duels. Chaque duel coûte une propagation du champion conservé sur chaque image de sélection. Cette dépense figure dans le budget de calcul. L’axe **Évaluations** compte les individus des populations, sans compter deux fois le champion conservé.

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

Le bouton éclair de la chronologie explique le coût de calcul. Par convention, chaque utilisation d’un lien classique coûte une multiplication avec addition (**MAC**) par image, même si son signal est nul. Chaque individu, copies incluses, paie les propagations de sélection et de validation finale. Les élèves paient en plus la validation de naissance et l’apprentissage détaillé ci-dessous. Les coûts sont comptés dès G0. Le calcul exclut les biais, activations, mutations, constructions de voisinage, prétraitements, affichages et tests indépendants. Ce modèle permet de comparer le travail théorique des réseaux. Mesurer des joules nécessiterait de connaître le matériel et sa consommation.

Dans le panneau de l’éclair ou sous les résultats du comparateur, **Simuler le coût énergétique** convertit les MAC en joules sous une hypothèse modifiable. La valeur initiale de 1 J par milliard de MAC illustre le calcul sur une machine fictive. Multipliez le nombre de MAC par cette valeur et divisez par un milliard. Le tableau distingue le coût de la population depuis G0 et celui du réseau choisi pour un million de prédictions. Modifier cette hypothèse ne change ni les scores ni la reproduction.

Pour les grandes grilles, le moteur conserve les scores et les lignées de toutes les générations et archive régulièrement des génomes complets. Pour retrouver les poids intermédiaires, il rejoue les tirages génétiques et les lots d’origine sans recalculer les scores. La consultation du passé ne consomme aucun crédit de l’expérience.

### Lire la diversité génétique

La ligne en pointillés de la **Chronologie** indique la proportion moyenne de **poids différents** entre deux individus distincts. En classique, elle compare les poids directs. En 3D, elle compare les poids de sortie des neurones de même numéro. Un neurone absent d’un réseau compte pour autant de différences que de sorties. Cliquez sur **Diversité** pour choisir un autre réseau à comparer au champion et voir les deux mesures. Toutes les paires ont la même importance, soit 66 paires à 12 individus et 2 016 à 64.

- En classique à 8 × 8 sur les chiffres, chaque paire a 640 positions pixel → sortie à comparer. Si 128 valeurs diffèrent, la distance de cette paire vaut 20 %. Un lien coupé vaut zéro. Une petite mutation compte autant qu’un grand changement. Cette mesure exclut les biais et les connexions cachées.
- Pour les **neurones cachés**, on suit les numéros de naissance transmis par les parents. Si un réseau a les neurones 1 et 2, et l’autre 2 et 3, deux numéros sur trois sont propres à un réseau. La distance vaut 66,7 % (distance de Jaccard). Deux réseaux sans neurones cachés ont une distance nulle. Un neurone partagé peut avoir muté depuis sa naissance.

Les fondateurs ont des poids aléatoires très différents et aucune différence de neurones cachés. Quand une lignée se répand, la diversité des poids peut diminuer pendant que la validation du champion augmente. Ces mesures décrivent la population et n’interviennent jamais dans la sélection.

### Comparer les stratégies à budget de calcul égal

Dans **Chronologie → Comparer les populations**, cliquez sur **3 en classique** ou **3 en 3D**, puis **Comparer**. Le raccourci reprend la grille et l’effectif de la chronologie. Il applique le même budget par population et par graine dès G0. Le curseur permet de réduire le plafond affiché. Les courbes utilisent la dernière génération complète qui tient dans cette enveloppe pour chaque essai.

**Avant** et **Après** suivent le même champion, désigné à l’issue de l’examen. Une baisse reste visible. Le gain est calculé avant arrondi. Pour étudier l’ensemble des individus, choisissez **Population · moyenne**. Les autres options isolent un chiffre du champion, une graine ou la diversité des poids transmissibles. Pour Darwin ou un individu sans apprentissage, les deux mesures sont identiques et la validation n’est comptée qu’une fois.

Voici les résultats sur MNIST en 16 × 16 pour 12 individus, 1 000 MMAC par population et par graine, les graines 42, 43 et 44, les réglages initiaux et aucune correction. Les taux portent sur 250 dessins de validation. Les coûts sont les moyennes par essai.

| Stratégie | Génération | Avant | Après | Total (MMAC) | Dont rétropropagation (MMAC) |
|---|---:|---:|---:|---:|---:|
| Darwin | G34 à G35 | 31,9 % | 31,9 % | 986,60 | 0 |
| Lamarck | G22 | 76,9 % | 77,2 % | 994,67 | 91,06 |
| Baldwin | G21 à G22 | 28,7 % | 36,1 % | 983,42 | 90,10 |
| Darwin 3D | G84 à G95 | 37,5 % | 37,5 % | 990,29 | 0 |
| Lamarck 3D | G56 à G63 | 52,5 % | 53,6 % | 989,06 | 87,49 |
| Baldwin 3D | G52 à G60 | 38,8 % | 44,7 % | 989,78 | 89,78 |

Sur MNIST en 16 × 16, les populations 3D financent davantage de générations. Darwin et Baldwin progressent respectivement de 5,6 et 8,5 points par rapport à leurs variantes classiques. Lamarck classique conserve 23,6 points d’avance sur Lamarck 3D. Ces résultats dépendent du budget, des données et des réglages. Pour isoler l’effet du nombre de générations, sélectionnez **Génération** dans le même essai.

#### Que paie chaque élève ?

En classique, le panneau **Décomposer le budget de calcul** utilise les conventions suivantes. Soit `L` le nombre de connexions présentes, `H` celles dont la source est un neurone caché, `V` le nombre d’images de validation, `S` celui des images de sélection et `B` le nombre d’images d’un lot.

- Chaque individu paie `(S + V) × L` pour les examens finaux.
- Un duel ajoute `S × L` pour les connexions du champion conservé. Il conserve ses poids et sa validation sans nouvel apprentissage.
- Pour chaque élève, on ajoute `V × L` pour la validation de naissance.
- Par lot et par élève, on ajoute `B × L` pour la propagation et `B × (L + H)` pour la rétropropagation. On accumule le gradient de chaque poids et on renvoie l’erreur aux neurones cachés. Les pixels restent fixes.
- Chaque mise à jour ajoute `L` avec SGD ou `3 × L` avec Adam, qui actualise deux moyennes avant de corriger les poids. Le modèle compte les MAC des liens. Les opérations scalaires telles que les divisions et les racines carrées en sont exclues.

À la naissance, un réseau classique MNIST en 16 × 16 possède 2 560 liens directs et aucun lien issu d’un neurone caché. Douze fondateurs coûtent 27,34 MMAC avec Darwin. Avec quatre lots de 32 images pour tous les individus et SGD, la première génération coûte 43,01 MMAC. Le comparateur refuse tout plafond insuffisant pour examiner les fondateurs des trois populations.

En 3D, avec `P` pixels, `N` neurones, `C` sorties et `T` cycles, le calcul distingue les utilisations répétées d’un poids et sa mise à jour unique en fin de lot.

- Les examens et la propagation des lots coûtent `F = 2P + NC + 5N(T − 1)` MAC par image. On applique les mêmes nombres d’images qu’en classique, soit `S + V` pour tous les individus, puis `V` images de validation initiale et `B` images par lot pour chaque élève.
- Un duel ajoute `S × F` MAC, avec le nombre de neurones et de cycles de l’ancien champion.
- Le retour de l’erreur coûte `2NC + 10N(T − 1)` MAC par image d’apprentissage. Chaque lien de sortie sert au gradient du poids et à celui du neurone. Chaque cycle supplémentaire utilise six MAC par neurone pour les trois voisins et quatre pour la mémoire. Les deux récepteurs de chaque pixel sont fixes.
- Un lot met à jour `N(C + 5)` poids, à une MAC par poids avec SGD ou trois avec Adam. Les cinq paramètres supplémentaires sont les trois poids latéraux, la mémoire et la plasticité. Les biais et les seuils jouent le rôle de décalages et sont exclus du décompte dans les deux architectures.

Pour 12 fondateurs 3D sur les chiffres 8 × 8, cela donne 5,64 MMAC avec Darwin et 9,27 MMAC avec Lamarck ou Baldwin aux réglages initiaux. Le budget minimal entier accepté pour six ou douze populations est de 11 MMAC, car les fondateurs classiques avec apprentissage nécessitent 10,752 MMAC.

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

Pour isoler l’effet de l’effectif, gardez la même résolution et modifiez le nombre d’individus. La comparaison reprend les réglages de reproduction et les dessins actuels dès G0 et continue jusqu’au budget ou à la génération cible, au plus tard à G1000. Fermer la fenêtre suspend le calcul. Le dernier essai reste en mémoire pour chaque jeu et chaque architecture tant que l’expérience, les réglages et les corrections restent inchangés. Le comparateur conserve les mesures de chaque génération et les génomes nécessaires au calcul en cours. Seule la chronologie principale permet d’inspecter chaque individu.

### Arrêt automatique et bilan

L’**arrêt automatique**, activé par défaut, met l’évolution en pause la première fois que le champion d’une génération reconnaît toutes les images de sélection **et** de validation. Même **+100** s’arrête à cette génération. Le bilan évalue ensuite ce réseau sur les images du test indépendant. Ce dernier résultat n’influence ni le classement ni l’arrêt.

En mode classique, essayez **Formes géométriques** avec la graine 42, les réglages initiaux et aucune correction. Dans **Moments clés**, le premier 100 % en validation arrive en G16. Le champion reconnaît alors 75 images sur 75 en validation, mais seulement 186 sur 192 en sélection. En G24, le champion n° 291 réussit les deux épreuves. Avec la graine 43, le premier double sans-faute arrive en G98 et le réseau se trompe encore sur une des 120 images du test.

**Explorer le champion** ouvre son réseau. **Continuer l’évolution** repart de la génération la plus récente, sans nouvelle pause automatique pour cette expérience. Le bouton **Bilan** et le repère **Objectif atteint** permettent de retrouver le premier champion qui a réussi les deux épreuves, même si ses descendants régressent. Le bilan reste disponible jusqu’au rechargement ou au remplacement de l’expérience.

Décochez **Arrêt auto** sous les commandes de lecture pour poursuivre sans interruption. Le champion et son bilan restent accessibles. Le navigateur mémorise ce réglage pour tous les jeux si le stockage local est disponible.

### Corriger une prédiction

Dans **Neuroévolution → Réseau → Dessiner**, tracez votre chiffre, choisissez **Indiquer la bonne réponse** et enregistrez la cible. Vous pouvez aussi confirmer une prédiction juste. Le bouton reste désactivé sur les exemples fournis. Le dessin entre dans le prochain examen à générer, même si vous êtes en train de revoir le passé. À la génération 1 000, démarrez une nouvelle expérience pour l’utiliser. Cette correction agit sur la sélection des descendants. Elle laisse les génomes déjà évalués, le modèle de référence, le cours et la validation intacts.

Le menu **Corrections** affiche les dessins du jeu courant et permet de les retirer. Les intensités à la résolution native (784 pour MNIST, 64 pour les autres jeux) et la cible sont enregistrées localement, jusqu’à 50 dessins par jeu. Si le navigateur refuse l’écriture, les changements restent en mémoire uniquement pour cette session. Une nouvelle expérience reprend les dessins enregistrés dès la génération 0.

Chaque examen inclut au maximum quatre dessins personnels par catégorie, dont le dernier ajouté, et une variante de chacun. Les autres dessins de la catégorie passent à tour de rôle. Ces images remplacent des exemples dans le quota de 64. Ouvrez **Score** pour connaître le nombre de dessins personnels du lot affiché.

### Comment la population évolue

À chaque génération, tous les réseaux passent le même nouvel examen. Pour les chiffres UCI, 1 187 images d’entraînement sont disponibles après avoir isolé la validation. Le tirage choisit 64 images différentes par classe, dont 16 subissent une rotation (±7,5°), un décalage (±0,35 pixel par axe en 8 × 8, proportionnel à la largeur native) et une variation d’épaisseur (mélange de 0 à 18 % avec une érosion ou une dilatation). Ces transformations laissent les originaux intacts.

Cliquez sur **Score** pour voir le calcul. Le score sur 100 combine la réussite globale (80 %) et le taux de réussite de la classe la moins bien reconnue (20 %). Par exemple, 90 % de réussite globale et 50 % sur la classe la plus faible donnent 82 points. À score égal, le mode classique privilégie la plus petite entropie croisée. En 3D, le classement privilégie d’abord le coût le plus faible en MAC par image, puis la plus petite entropie croisée. Un changement d’examen peut faire varier le score d’un même génome.

Par défaut, on copie le champion et l’individu de plus faible perte s’il est différent. Ces copies repassent l’examen. Les autres individus ont chacun deux parents tirés au sort, sauf quand un duel réserve une place de second parent à un ancien champion. Tous les candidats participent à chaque tirage, y compris les derniers du classement. Un réseau sans copie et sans enfant ne fait plus partie de la génération suivante. L’historique permet toujours de l’inspecter.

La probabilité du premier parent combine trois parts. Par défaut, 20 % sont répartis à égalité, 40 % selon le rang au score et 40 % selon le rang à la perte (la plus faible en premier). Dans chaque classement, le poids du rang `r` (compté à partir de zéro) vaut `2^(-12 × r / effectif)` avant normalisation. Il est donc divisé par deux tous les douzièmes de la population, soit un rang pour 12 individus ou deux rangs pour 24. Cette règle conserve la pression de sélection à des rangs relatifs comparables. Les ex æquo se partagent les poids des places occupées. Lors du tirage du second parent, on exclut le premier et on ramène les poids restants à 100 %. Pour chaque nouvel enfant, tous les candidats sont de nouveau disponibles. La validation et le test restent hors du calcul.

Au présent, le curseur **Part uniforme** règle la fraction distribuée à parts égales. À 0 %, les seuls rangs déterminent les probabilités et chaque individu garde une chance. À 100 %, tous les réseaux ont les mêmes chances. Décochez **Conserver les meilleurs** pour obtenir uniquement des croisements. Ces réglages s’appliquent aux prochains tirages du jeu courant. L’historique garde les réglages et résultats de chaque tirage.

La colonne **Au moins 1 enfant** tient compte des deux rôles et de tous les croisements, hors copies. Si la chance de participer à un croisement vaut `q`, celle de participer au moins une fois sur `n` croisements vaut `1 − (1 − q)ⁿ`. Si un ancien champion a une place de second parent réservée, la chance de participer pour un candidat actuel vaut `1 − (1 − q)ⁿ⁻¹ × (1 − p)`, où `p` est sa probabilité d’être premier parent. Par exemple, avec un tirage uniforme sans copies ni duels, chaque parent a 2 chances sur 12 par croisement et environ 88,8 % de chances de participer au moins une fois sur les 12 croisements.

En classique, le croisement combine les poids directs, les biais et les branches cachées en utilisant des identifiants de neurones héritables. L’effet d’une connexion peut dépendre des autres connexions du réseau. Cette interaction entre gènes s’appelle **épistasie**. Donner une chance aux réseaux mal classés permet d’essayer d’autres combinaisons. La réussite d’un descendant ne suffit pas à démontrer une interaction précise.

Un tiers de l’effectif, arrondi à l’entier le plus proche, expérimente un **croisement ciblé** à chaque génération. Les cibles alternent entre la sortie la moins bien reconnue par le premier parent et une sortie aléatoire. Avec 12 individus, cela donne deux croisements de chaque type. Seuls les poids vers cette sortie et son biais peuvent changer. Le reste du réseau vient du premier parent. En classique, les taux héréditaires peuvent provenir des deux parents. Après le softmax, les probabilités des autres sorties peuvent elles aussi varier. En classique, dans **Moments clés**, choisissez **Premier croisement ciblé** puis **Héritage** pour observer les liens concernés.

En classique, les mutations modifient les poids et les biais, coupent ou rétablissent des liens, ou changent le graphe. Un nouveau neurone peut scinder une connexion existante et acquérir d’autres entrées et sorties. Le cercle autour d’un neurone caché indique sa naissance. Les branches sans chemin entre l’entrée et la sortie sont retirées. Pour préserver la lisibilité, le graphe est limité à 24 neurones cachés sur 5 niveaux. Aucune largeur n’est imposée à un niveau.

La validation utilise les 25 autres images par classe du découpage du cours. Elle n’intervient jamais dans la sélection. Les exemples du test final servent à l’exploration manuelle et au bilan du champion. Une lignée peut améliorer son classement sans progresser en validation. Les scores ne sont pas directement comparables à ceux du modèle de référence, entraîné et évalué sur d’autres partitions.

### Les taux de mutation peuvent-ils évoluer ?

Dans **Neuroévolution**, cliquez sur **Taux fixes → Essayer les taux héréditaires → Repartir de zéro**. Après quelques générations, ouvrez **Taux héréditaires**. Choisissez un enfant issu d’un croisement et une ligne, par exemple **Poids direct** en classique ou **Déplacement** en 3D. Le parent encadré a fourni ce taux. Cliquez sur lui pour remonter d’une génération. La courbe suit le champion de chaque génération et la moyenne de la population. Le tableau montre l’individu sélectionné.

Le choix s’applique à Darwin, Lamarck et Baldwin dans les deux architectures. Les **taux fixes**, activés par défaut, conservent les tirages historiques. Lors d’un croisement classique, le moteur tire une probabilité commune à tous les poids directs de l’enfant. Elle vaut 1,4 % dans 60 % des cas et 7,5 % dans les autres cas. La référence de 3,84 % est leur moyenne théorique.

Avec les **taux héréditaires**, chaque fondateur reçoit onze probabilités autour des références propres à son architecture. Les poids initiaux, examens et lots d’apprentissage restent identiques entre les deux modes pour une même graine et les mêmes réglages.

Pour chaque taux, l’enfant choisit un parent à chances égales. La probabilité héritée a ensuite **20 % de chances de varier**. Ce tirage porte sur le taux lui-même. À l’initialisation et lors de chaque variation, on multiplie le rapport `p / (1 − p)` par `2^(2u − 1)` avec `u` uniforme entre 0 et 1. On reconvertit le rapport en probabilité et on la borne entre 0,05 % et 95 %. Le nouveau taux s’applique dès ce croisement. Les copies conservent les taux du parent et la rétropropagation ne les modifie jamais.

#### Références en classique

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

Un enfant ciblé hérite aussi des onze taux. Seuls ceux du croisement ciblé s’appliquent à sa naissance. Chaque croisement modifie aussi un biais de sortie, celui de la cible ou une sortie tirée au sort. Le décompte à la naissance compare les poids directs actifs juste avant et après leur perturbation aléatoire. Il exclut les échanges entre parents, les changements de structure, les biais et les corrections par rétropropagation.

#### Références en 3D

| Événement | Référence | Unité du tirage |
|---|---:|---|
| Déplacement | 70 % | Un neurone choisi au hasard, sur les trois axes |
| Portée du lien | 35 % | Rang du troisième voisin d’un neurone |
| Ajout d’un neurone | 32 % | Un tirage si le volume contient moins de 24 neurones après le retrait éventuel |
| Retrait d’un neurone | 30 % | Un tirage si le volume contient plus de 8 neurones |
| Nombre de cycles | 25 % | Un tirage par enfant, variation de ±1 entre 2 et 8 |
| Seuil, mémoire, plasticité | 10 % chacun | Trois tirages distincts par neurone |
| Poids latéral | 8 % | Un tirage par lien entrant depuis un voisin |
| Poids de sortie | 5,5 % | Un tirage par lien vers une classe |
| Poids ciblé | 30 % | Un tirage par poids vers la classe choisie |

Chaque croisement 3D commence par le choix d’une classe. Le taux **Poids ciblé** s’applique aux poids vers cette classe et son biais varie systématiquement. Un croisement ciblé s’arrête là. Un croisement ordinaire applique aussi les dix autres taux selon les unités du tableau. Les règles de choix du parent qui fournit un neurone ou un poids restent communes à tous.

Le panneau indique combien de tirages ont déclenché la mutation sélectionnée avant toute leçon. Un paramètre déjà à sa borne peut rester inchangé. Pour voir la moyenne des taux dans deux ou trois populations, choisissez une même architecture et au moins un mode héréditaire, puis **Validation et mutations**.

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
- [src/spatial.mjs](src/spatial.mjs) implémente le génome spatial, les mutations, le voisinage et le calcul récurrent. [src/volume.mjs](src/volume.mjs) et [src/spatial.css](src/spatial.css) affichent la propagation et ses commandes.
- [src/spatialLearning.mjs](src/spatialLearning.mjs) remonte les cycles pour entraîner le réseau 3D avec les mêmes optimiseurs que le mode classique.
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
node --test tests/*.mjs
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
node --test tests/*.mjs
```

Pour tester les interactions dans Chrome, lancez `python3 -m http.server 8726 --bind 127.0.0.1` puis, dans un autre terminal à la racine du dépôt, avec Node.js et npm :

```bash
npx --yes --package @playwright/cli playwright-cli open http://127.0.0.1:8726/Digits.html --browser=chrome
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/browser.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/cascade.js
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
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/spatialChampions.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/performance.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/corrections.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/spatial.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/spatialComparison.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/spatialLearning.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/sixPopulations.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/spatialMutations.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/twelvePopulations.js
npx --yes --package @playwright/cli playwright-cli close
```

Le test du cours parcourt les sept leçons, change les thèmes, vérifie la reprise après rechargement et remet à zéro la progression du profil de test. Le test du laboratoire vérifie notamment le dessin, les erreurs, le choix de la cible, la relecture, la reprise entre jeux, l’arrêt anticipé et les largeurs de 320 à 1 440 pixels. Le serveur local n’est utile que pour ces tests automatisés.

## Données et crédits

[Optical Recognition of Handwritten Digits](https://doi.org/10.24432/C50P49), E. Alpaydin et C. Kaynak, UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Le projet reprend le sous-ensemble fourni par scikit-learn, normalise les pixels et intègre les partitions d’entraînement et de test dans la démo.

[Projet original](https://github.com/LalithPedaballi/neural-network-from-scratch) de Lalith Reddy Pedaballi, avec l’aide d’OpenAI Codex.
