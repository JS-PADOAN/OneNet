# Au-delà de trois dimensions, quels voisins choisir pour un neurone ?

**Note de recherche OneNet** · La comparaison classique / 3D ci-dessous a été exécutée. Les expériences en 4, 8 et 16 dimensions restent à réaliser.

## Question

Deux neurones qui regardent des zones éloignées d’un dessin peuvent détecter des motifs complémentaires. Pour reconnaître un 8, par exemple, un réseau pourrait avoir intérêt à faire communiquer les deux boucles dès les premiers cycles. Peut-on faciliter ces échanges en laissant évoluer des coordonnées supplémentaires, à nombre de liens constant ?

Dans cette proposition, une dimension supplémentaire est une coordonnée héréditaire utilisée pour choisir les voisins d’un neurone. Le temps reste une variable distincte. Un même réseau en 4D pourrait effectuer deux, quatre ou huit cycles par prédiction.

Les travaux sur les [réseaux récurrents inscrits dans un espace 3D, par Achterberg et ses collègues (2023)](https://www.nature.com/articles/s42256-023-00748-9), étudient notamment les effets du coût des connexions et des contraintes de communication. Dans OneNet, nous pouvons poser une question complémentaire en faisant évoluer la géométrie par sélection et croisement.

## Point de départ mesuré dans OneNet

Dans [Digits.html](../Digits.html), ouvrez **Neuroévolution → Chronologie → Comparer les populations → Classique / 3D**. Choisissez 12 individus par population, des grilles de 8 × 8, la graine initiale 42 et trois répétitions. Les essais utilisent les réglages de reproduction initiaux, sans correction personnelle ni leçon individuelle. Les deux populations reçoivent les mêmes images à graine et génération identiques.

Le plafond est fixé pour chaque population et chaque graine, fondateurs compris. On relève la validation du champion de la dernière génération complète sous ce plafond. Ce champion est choisi sur l’examen de sélection. Les résultats sont des moyennes sur les graines 42, 43 et 44.

| Jeu et plafond | Population | Validation du champion | MMAC utilisés | Liens du champion | MAC par image | Génome en octets |
|---|---|---:|---:|---:|---:|---:|
| Chiffres manuscrits · 1 000 MMAC | Darwin | 70,0 % | 996,33 | 779 | 779 | 4 643 |
| Chiffres manuscrits · 1 000 MMAC | Darwin 3D | 59,9 % | 993,10 | 422 | 825 | 1 808 |
| Formes géométriques · 150 MMAC | Darwin | 100,0 % | 149,02 | 355 | 355 | 2 604 |
| Formes géométriques · 150 MMAC | Darwin 3D | 99,6 % | 148,64 | 291 | 661 | 1 323 |

Sur les chiffres, chaque essai utilise les mêmes 250 images de validation. On peut retrouver les résultats individuels avec le sélecteur de graine.

| Graine | Darwin | Darwin 3D | Écart 3D − classique |
|---|---:|---:|---:|
| 42 | 65,6 % à G126 | 55,2 % à G156 | −10,4 points |
| 43 | 72,8 % à G127 | 64,8 % à G110 | −8,0 points |
| 44 | 71,6 % à G134 | 59,6 % à G125 | −12,0 points |

**Le réseau le plus compact peut demander davantage de calcul.** Sur les chiffres, les génomes des champions 3D occupent en moyenne 61 % d’octets en moins, mais la réutilisation des liens porte le coût d’une image à 825 MAC contre 779. À génération égale, G100, les taux moyens sont de 55,6 % en 3D et 62,1 % en classique.

Trois graines donnent un premier repère. Les deux architectures diffèrent aussi par leurs entrées, leur récurrence, leurs mutations et la règle de départage des ex æquo. Ces écarts ne permettent donc pas d’attribuer un effet à la seule dimension de l’espace. Les octets mesurent le génome encodé. Les MAC excluent notamment la reconstruction des voisinages. Aucune consommation électrique n’a été mesurée.

## Expérience proposée

**Hypothèse.** À 16 neurones, trois voisins entrants et quatre cycles fixes, une quatrième coordonnée pourrait améliorer la validation en modifiant les chemins empruntés par les signaux. Le test principal comparera 4D à 3D. Les essais en 8D et 16D exploreront l’effet d’un nombre croissant de coordonnées.

1. **Conserver les entrées.** Partir des mêmes fondateurs 3D et dupliquer leurs poids, biais, seuils et paramètres de mémoire. Conserver la règle actuelle de projection des pixels sur les trois premières coordonnées. Ajouter des coordonnées dans [0, 1] pour le seul calcul du voisinage entre neurones. Utiliser un flux pseudo-aléatoire séparé pour ces coordonnées afin de préserver les tirages communs.
2. **Comparer les distances à la même échelle.** Pour deux positions dans un espace de dimension `d`, utiliser `r = √(3/d) × ‖pᵢ − pⱼ‖₂`. Cette convention reproduit la distance actuelle à trois dimensions. Garder les deux voisins les plus proches et un troisième choisi par un rang héréditaire. Atténuer chaque poids selon `w / (1 + r)`. Mesurer l’écart entre les distances proches et lointaines pour vérifier que les rangs restent informatifs.
3. **Isoler chaque effet.** Ajouter un réseau récurrent à trois voisins tirés au hasard, puis une variante 3D où les trois voisins sont les plus proches. Une variante supplémentaire conserve le classement des voisins mais désactive l’atténuation. Elle permet de distinguer l’effet du choix des voisins de celui de l’amplitude des signaux.
4. **Répéter à budget égal.** Commencer par les chiffres 8 × 8 avec 30 graines appariées, 12 individus et 1 000 MMAC par population et par graine. Fixer la même règle de départage pour toutes les variantes récurrentes. Répéter sur MNIST à résolution fixée à l’avance. Garder le jeu de test indépendant jusqu’au choix définitif du modèle.
5. **Décider sur les écarts appariés.** Publier les résultats de chaque graine, l’écart moyen de validation 4D − 3D et son intervalle de confiance à 95 % par rééchantillonnage des paires. Si cet intervalle inclut zéro, considérer le résultat comme indécis. Mesurer aussi la réussite de la classe la plus faible, la taille du génome et le temps de calcul sur une même machine, en alternant l’ordre d’exécution.

À topologie de taille fixe, les MAC par prédiction restent identiques. Une coordonnée de 32 bits ajoute pourtant 4 octets par neurone. Avec 16 neurones, le passage de 3D à 16D ajoute 832 octets et multiplie le nombre de différences de coordonnées à calculer pour construire le voisinage. Il faudra chronométrer séparément cette construction et les prédictions.

## Si une dimension supplémentaire apporte un gain

L’expérience suivante pourrait rendre le nombre de dimensions héréditaire. Chaque réseau activerait ou désactiverait des axes supplémentaires par mutation. Une nouvelle coordonnée initialement commune à tous les neurones pourrait ensuite se différencier. Suivre conjointement validation, mémoire et temps permettrait d’identifier les réseaux qui améliorent un critère sans en dégrader un autre.

Pour les inspecter, conserver la caméra 3D et proposer trois axes au choix. Afficher la distance complète et le rang des voisins du neurone sélectionné. Une projection peut superposer des neurones très éloignés dans les autres dimensions. Le calcul du réseau et les signaux affichés devront toujours utiliser la géométrie complète.
