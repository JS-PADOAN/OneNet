# Sorties anticipées sur MNIST

**Les deux réseaux à sorties anticipées battent la cascade d’origine et conservent 250/250 en validation OneNet.** L’économie d’énergie CPU sur ces 250 images atteint 30,3 % en classique et 23,7 % en 3D. Sur les 10 000 images indépendantes, elle atteint respectivement 35,4 % et 15,6 %.

La première projection sur 8 bits explique une grande partie du gain observé. Quand la cascade bénéficie de cette optimisation, son coût sur le test officiel devient comparable à celui du réseau classique. Le choix dépend alors des dessins reçus et du matériel.

[Essayer le classique](../../Digits.html#sorties) · [Essayer la 3D](../../Digits.html#sorties-3d) · [Cascade d’origine](../../Digits.html#cascade) · [Cascade 8 bits](../../Digits.html#cascade-8)

## Résultats

Chaque valeur d’énergie est la médiane de 30 mesures de la consommation CPU estimée par image, en microjoules. Les pourcentages d’économie comparent les médianes au sein du même lot.

| Modèle | Validation OneNet | µJ en validation | Développement | Test officiel | µJ en test | Quartiles du test | µs en test |
|---|---:|---:|---:|---:|---:|---:|---:|
| Cascade | 250/250 | 2,606 | 2 723/2 750 | 98,58 % | 2,705 | 2,609 – 2,794 | 0,447 |
| Cascade 8 bits | 250/250 | 2,062 | 2 723/2 750 | 98,58 % | 1,768 | 1,666 – 1,859 | 0,292 |
| Sorties classiques | 250/250 | **1,817** | 2 725/2 750 | 98,52 % | **1,748** | 1,688 – 1,825 | **0,289** |
| Sorties 3D | 250/250 | 1,988 | 2 723/2 750 | **98,61 %** | 2,282 | 2,190 – 2,337 | 0,367 |

Les [250 images de validation](early-validation.json) ont servi à sélectionner les modèles et les seuils. Ce score de 100 % est optimiste. Sur le [test officiel](early-results.json), les deux cascades font 142 erreurs, le classique 148 et la 3D 139. Trois bonnes réponses supplémentaires suffisent à la 3D pour passer devant la cascade sur ce lot. Cet écart ne démontre pas à lui seul un avantage de généralisation.

### Le classique bat-il la cascade 8 bits ?

- Sur la validation, le classique consomme 11,9 % de moins que la cascade 8 bits et gagne 25 passages sur 30. Le développement donne l’avantage à la cascade 8 bits.
- Sur le test, le classique consomme 1,1 % de moins et gagne 18 passages sur 30. L’intervalle estimé à 95 % du gain va de −1,1 % à +4,2 %.
- Une [seconde expérience](early-confirmation.json) compare uniquement ces deux modèles, sur les mêmes images de test. Chaque mesure comporte un million de prédictions au lieu de 200 000. L’ordre s’inverse légèrement avec 1,566 µJ pour la cascade 8 bits et 1,575 µJ pour le classique. Le classique gagne 13 passages sur 30. L’intervalle va de −1,3 % à +0,4 %.

**Les mesures ne départagent pas de façon fiable les deux modèles sur le test.** Les intervalles décrivent la variabilité des mesures sur ce Mac. Le [script](early_benchmark.py) tire avec remise 50 000 échantillons de paires de passages aller-retour, recalcule le gain à partir des médianes et prend les centiles 2,5 et 97,5. Cette procédure ne mesure pas l’incertitude liée à d’autres images ou appareils.

### Coût du chemin suivi

| Modèle | Décisions par étape sur 10 000 images | Sortie immédiate | MAC moyennes | MAC du chemin complet |
|---|---|---:|---:|---:|
| Cascade | 9 222 · 401 · 266 · 98 · 13 | 92,22 % | 6 233 | 319 616 |
| Cascade 8 bits | 9 218 · 403 · 268 · 98 · 13 | 92,18 % | 6 237 | 319 616 |
| Classique | 9 193 · 601 · 127 · 68 · 11 | 91,93 % | 6 348 | 316 004 |
| 3D | 8 966 · 787 · 76 · 171 | 89,66 % | 7 045 | **185 434** |

Le premier bloc 3D coûte 2 640 MAC contre 3 520 en classique. Mais 171 images atteignent la convolution en 3D, contre 79 en classique. Ce recours plus fréquent aux calculs lourds augmente la moyenne. Le compteur de MAC décrit les dimensions des matrices exécutées, y compris les poids nuls et le remplissage des convolutions. Le temps et l’énergie incluent aussi les lectures, la réduction des images et les décisions. Une MAC sur 8 bits et une MAC sur 32 bits comptent chacune pour une unité.

## Ce que le réseau partage

La cascade lance un réseau indépendant à chaque étape. Chacun repart du dessin original. Avec les sorties anticipées, un seul graphe conserve la grille réduite, puis transmet des activations ou des cartes de convolution. À chaque sortie, la différence entre les deux meilleurs scores bruts doit atteindre le seuil indiqué pour arrêter le calcul. La dernière sortie est inconditionnelle.

| Sortie | Calcul additionnel | Seuil classique | Seuil 3D |
|---|---|---:|---:|
| 1 | Grille commune 14 × 14, centre 10 × 10, 32 neurones en classique ou 24 en 3D | 1,473364 | 1,821668 |
| 2 | Centre 12 × 12 et activations de la sortie 1, puis 64 et 32 neurones | 0,737773 | 0,727810 |
| 3 | Grille 14 × 14 et 32 activations de la sortie 2, puis deux couches de 64 neurones | 1,075236 | 2,349057 |
| 4 | Même grille, deux convolutions de 12 et 24 canaux, ajout de 10 % des scores de la sortie 3 | 0,5 | Finale |
| 5 | Reprise des 12 cartes 7 × 7 de la première convolution, seconde convolution et ajout de 10 % des scores de la sortie 4 | Finale | Absente |

Les trois premiers blocs ont chacun une tête linéaire de dix scores. En 3D, les capteurs se trouvent sur une face du cube. Chaque neurone caché reçoit les 72 % de sources les plus proches en distance euclidienne, arrondis au nombre entier le plus proche. La sélection se fait séparément pour les pixels et les neurones du bloc précédent. Les positions sont fixes et les poids hors voisinage restent nuls durant l’apprentissage. La lecture des scores reste dense. **Cette architecture 3D est à propagation avant**, avec une fin convolutive. Le mode de neuroévolution récurrent de OneNet conserve son fonctionnement et ses populations. Ces expériences n’évaluent pas les stratégies Darwin, Lamarck et Baldwin.

Les modèles « 8 bits », classique et 3D arrondissent les moyennes 2 × 2 au niveau de gris le plus proche. Pour la première projection, les poids sont codés entre −127 et 127 avec une échelle par neurone. Le moteur natif utilise un produit scalaire entier avec accumulation sur 32 bits, puis applique l’échelle et le biais en virgule flottante. Le reste des calculs conserve les poids sur 32 bits. La cascade 8 bits reprend les poids et seuils d’origine sans réentraînement. Les blocs indépendants suivants y relisent toujours les pixels d’origine.

## Sélection et contrôles

1. La [partition MNIST](runtime.py) réserve les 25 premières occurrences de chaque classe pour la validation OneNet. Les 57 000 autres images de début de série servent à l’entraînement et les 2 750 dernières au développement. Les candidats doivent atteindre 250/250 et au moins 99 % sur le développement.
2. La recherche a produit 72 variantes du premier bloc, 64 du deuxième, 16 entraînements du troisième bloc avec augmentation et quatre séries de six variantes distillées du troisième. Les blocs sont combinés par étapes. La grille explore notamment la largeur, le recadrage, la densité de connexions, la température de distillation, les graines, les époques et les seuils. La recherche est finie et ne garantit aucun optimum global.
3. Dans les [premiers essais](early-screening.csv) en virgule flottante sur le développement, les meilleurs candidats mesurés consomment 4,143 µJ en classique et 3,391 µJ en 3D, contre 2,692 µJ pour la cascade. Une seconde recherche utilise une première projection entière et inclut le même traitement sur la cascade. Les seuils des premières sorties sont explorés par pas de 2,5 % ou 5 % de l’écart médian sur le développement. Les candidats 32 et 8 bits peuvent avoir des poids et seuils différents.
4. La [sélection finale](early-selection.csv) compare cinq candidats et deux témoins sur le développement, pendant 16 passages de 78 répétitions. La plus faible médiane de chaque famille détermine les deux réseaux retenus. Le commit `ccfda7a` fige les poids et les seuils avant le test officiel des nouvelles variantes. La cascade d’origine avait déjà été évaluée lors de l’expérience précédente.
5. Les deux premiers blocs apprennent par distillation. Le troisième apprend sur des exemples augmentés avec les deux premiers blocs figés. La première convolution provient de l’époque 31 de l’entraînement de graine 61. La seconde et sa tête proviennent de l’époque 22 en classique et 24 en 3D. L’affinage classique reprend les poids de l’époque 24. Le script de réentraînement contient les graines et les hyperparamètres des deux candidats retenus.

Les quatre modèles passent par le [même moteur C++](infer.cpp), sur un fil de l’Apple M4, avec les poids chargés, une image à la fois. L’ordre est tiré au sort puis inversé au passage suivant. Les 250 images sont répétées 800 fois ou les 10 000 images 20 fois par mesure. Le compteur de processus macOS `ri_energy_nj` couvre le prétraitement, les blocs sollicités, les décisions et l’écriture des résultats. L’entraînement, le chargement, l’interface et la consommation globale de la machine sont exclus. Le moteur évite aussi les derniers bords ignorés par la réduction des convolutions. La cascade initiale a été remesurée avec ce moteur. Les chiffres de la [première expérience](README.md) proviennent d’une autre séance.

Le [moteur JavaScript](../../src/cascade.mjs) exécute les quatre modèles localement. Les [tests de correspondance](../../tests/cascade.mjs) vérifient le chiffre et l’indice de sortie pour chacune des 41 000 prédictions de validation et de test. Le panneau HTML restitue les mesures natives enregistrées. Les résultats peuvent changer dans un navigateur, sur GPU, sur téléphone ou en traitement par lots.

## Reproduction

Depuis la racine du dépôt, avec Python 3, NumPy et un compilateur C++17, utiliser les commandes suivantes. Le compteur d’énergie requiert macOS. Sans compteur, le programme affiche les durées et signale l’indisponibilité des mesures énergétiques.

```sh
python3 experiments/mnist/test_inference.py
python3 experiments/mnist/early_benchmark.py
python3 experiments/mnist/early_benchmark.py --validation --rounds 30 --output /tmp/validation.json
python3 experiments/mnist/early_benchmark.py --test --rounds 30 --output /tmp/test.json
python3 experiments/mnist/early_benchmark.py --test --confirm --rounds 30 --output /tmp/confirmation.json
python3 build.py
node --test tests/cascade.mjs
```

Le [réentraînement](retrain_early.py) nécessite aussi Apple Silicon avec Metal et MLX 0.33.0. Indiquer un répertoire de sortie inexistant. Sur ce Mac avec Python 3.12 et NumPy 2.3.5, cette exécution reproduit [classic.npz](classic.npz) et [spatial.npz](spatial.npz) à l’octet près.

```sh
VECLIB_MAXIMUM_THREADS=1 python3 experiments/mnist/retrain_early.py /tmp/onenet-sorties
cmp experiments/mnist/classic.npz /tmp/onenet-sorties/classic.npz
cmp experiments/mnist/spatial.npz /tmp/onenet-sorties/spatial.npz
```
