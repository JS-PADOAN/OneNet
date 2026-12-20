# MNIST et énergie d’inférence

La [comparaison avec les sorties anticipées classiques et 3D](SORTIES.md) reprend cette cascade et une variante à première projection 8 bits. Elle contient les mesures les plus récentes pour les quatre modèles visibles dans OneNet.

## Première expérience avec la cascade et le modèle initial

La cascade retenue reconnaît **250 dessins sur 250** dans la validation OneNet et **9 858 sur 10 000** dans le test officiel. Elle réduit de **50,5 %** l’énergie CPU médiane par image par rapport au modèle de référence sur l’Apple M4 utilisé ici.

La [vue Cascade de OneNet](../../Digits.html#cascade) embarque les poids de cette expérience. Le moteur JavaScript reproduit la prédiction et le réseau de sortie du moteur C++ pour chacun des 10 000 dessins officiels. Le panneau d’énergie affiche la nouvelle comparaison, où la cascade a été remesurée avec les autres modèles.

## Résultat sur les 10 000 images de test

| Mesure | Référence OneNet | Cascade |
|---|---:|---:|
| Réussite | 96,69 % | **98,58 %** |
| Erreurs | 331 | **142** |
| Énergie CPU estimée par image, médiane | 6,645 µJ | **3,292 µJ** |
| Quartiles 25 % et 75 % de l’énergie | 6,583 et 6,699 µJ | 3,222 et 3,504 µJ |
| Temps moyen par image, médiane des passages | 0,842 µs | **0,436 µs** |
| Multiplications avec addition (MAC) par image, moyenne | 25 760 | **6 233** |
| MAC pour le chemin le plus long | **25 760** | 319 616 |
| Paramètres chargés, biais inclus | **25 818** | 28 978 |

**Le gain dépend de la difficulté des dessins.** Le premier réseau suffit pour 92,22 % des images officielles. Les 13 dessins qui passent par les cinq réseaux coûtent environ 12,4 fois plus de MAC que la référence. Un appareil qui reçoit surtout des dessins ambigus peut donc avoir un bilan différent.

Les [mesures brutes](results.json) portent sur des images de 28 × 28 pixels en mémoire, une à la fois sur un seul fil CPU. Les deux modèles utilisent le [même moteur C++](infer.cpp) en virgule flottante 32 bits. Le chronométrage inclut le prétraitement, les calculs des réseaux sollicités, le choix du chiffre et l’écriture du résultat. Il exclut le chargement, l’entraînement, la compilation, les entrées-sorties et l’interface. Les entrées nulles sont sautées dans le moteur. Le décompte théorique des MAC inclut tous les liens des réseaux exécutés, conformément à la convention de OneNet.

Sur un Apple M4 sous macOS 27.0.1, avec Apple Clang 21.0.0, les poids sont déjà chargés et le processeur est échauffé. Chaque modèle traite les 10 000 images 20 fois par mesure, pendant 30 mesures. L’ordre de passage est inversé au sein de chaque paire de mesures. Le moteur divise la variation du compteur de processus `ri_energy_nj` de macOS par le nombre d’images. La réduction annoncée compare les médianes de ces moyennes. Cette estimation n’inclut pas la consommation de toute la machine à la prise. Elle ne prédit pas directement les résultats dans le navigateur, sur un téléphone, sur GPU ou en traitement par lots.

## Chemin d’une décision

Chaque réseau calcule dix scores avant softmax. Si l’écart entre les deux premiers atteint le seuil indiqué, il donne la réponse. Sinon, le réseau suivant repart des pixels d’origine. Aucune étiquette, aucun identifiant d’image et aucun résultat mémorisé ne sont nécessaires à l’exécution.

| Étape | Entrée et réseau | Graine | Seuil | Réponses finales sur le test |
|---|---|---:|---:|---:|
| 1 | Moyennes 2 × 2, centre 10 × 10, couche dense de 32 | 308 | 1,068729 | 9 222 |
| 2 | Pixel supérieur gauche de chaque carré 2 × 2, centre 10 × 10, couches de 48 et 32 | 326 | 1,269041 | 401 |
| 3 | Moyennes 2 × 2, centre 12 × 12, couches de 48 et 32 | 305 | 0,568988 | 266 |
| 4 | Moyennes 2 × 2, réseau convolutif de 12 puis 24 canaux, époque 24 | 61 | 1,000524 | 98 |
| 5 | Même architecture, poids de l’époque 18 | 61 | Décision finale | 13 |

Les trois premiers réseaux ont appris à reproduire en partie les scores moyens de deux réseaux convolutifs plus grands, de graines 42 et 43. Ces deux professeurs ne sont jamais exécutés lors de la classification. Les deux dernières étapes sont deux états distincts du même entraînement. Les convolutions utilisent des noyaux 3 × 3, une activation ReLU et un maximum par carré 2 × 2. La normalisation par lot a été incorporée aux poids et aux biais avant l’export.

## Recherche et séparation des données

Les données proviennent de [l’archive MNIST de OneNet](../../data/MNIST.md). La validation prend les 25 premières occurrences de chaque classe de la partition d’apprentissage, dans le même ordre que [courseSplit](../../src/lessons.mjs).

1. Les [84 simulations](evolution.csv) ont croisé les 12 configurations de neuroévolution avec sept réglages. Elles ont utilisé les 59 750 autres images selon le protocole de l’application. Le meilleur champion observé atteint 228/250 en Lamarck classique. Ces essais explorent des réglages différents à coût d’apprentissage libre. Les scores ne constituent pas une comparaison des stratégies à budget d’entraînement égal.
2. Pour la recherche élargie, les 57 000 premières images restantes servent à apprendre les poids et les 2 750 dernières à évaluer les choix. Après dix essais denses préliminaires, [la grille](training.csv) comprend 22 entraînements convolutifs, 26 réseaux élagués et 69 réseaux denses distillés. Le meilleur état convolutif isolé atteint 249/250. Le modèle retenu vient de cette recherche élargie.
3. Les seuils ont été explorés par pas de 5 % puis de 2,5 % de l’écart médian de chaque réseau sur le développement. Les coûts en MAC puis les coûts CPU mesurés par composant ont servi à sélectionner des cascades de trois à cinq étapes. Les finalistes devaient obtenir **250/250** en validation et **au moins 99 %** sur les 2 750 images de développement. Ce second critère limite le risque de sélectionner un réseau très rapide qui réussit uniquement le petit lot.
4. Les [six finalistes](selection.csv) ont été mesurés de bout en bout sur le développement, pendant 15 passages de 91 répétitions. La cascade 5 a obtenu la plus faible médiane, 2,679 µJ par image, et a reconnu 2 723 images sur 2 750. La référence a consommé 6,616 µJ par image. Son entraînement d’origine a utilisé les 60 000 images, ce qui exclut de comparer son exactitude sur ces sous-ensembles.
5. Le commit `9a46660` a figé les poids et les seuils avant l’évaluation officielle. Les 10 000 images de test n’ont servi ni à entraîner les réseaux ni à les départager.

Les lots de validation et de développement ont servi à choisir les modèles et les seuils à de nombreuses reprises. Le score de 100 % est donc optimiste. Seul le test officiel évalue ici la généralisation sur des données indépendantes. La recherche couvre une grille finie et ne démontre aucun optimum global.

## Reproduire les mesures

Depuis la racine du dépôt, utiliser Python avec NumPy et un compilateur C++17 accessible par `c++`. Les mesures ci-dessus utilisent Python 3.12 et NumPy 2.3.5. Le compteur d’énergie nécessite macOS et un compteur de processus accessible. Sur les autres machines, le script affiche les durées et signale l’indisponibilité de l’énergie.

```sh
python3 experiments/mnist/test_inference.py
python3 experiments/mnist/benchmark.py
python3 experiments/mnist/benchmark.py --test --rounds 30 --output /tmp/onenet-mesures.json
node experiments/mnist/evolution.mjs > /tmp/onenet-evolution.jsonl
```

Sans `--test`, le script reste sur les données issues de l’entraînement. Les tests comparent les cinq réseaux et leur routage à une implémentation NumPy indépendante. Pour classer ses propres images depuis le dossier `experiments/mnist`, fournir un tableau NumPy `uint8` de forme `(n, 28, 28)`, avec le chiffre clair sur fond noir.

```python
from runtime import HERE, Model, compile_runtime, load

model = Model(compile_runtime(), load(HERE / "cascade.npz"))
chiffres, sorties, mesures = model.evaluate(images)
```

Les indices de sortie commencent à zéro. Le fichier [cascade.npz](cascade.npz) contient seulement les paramètres et la description des cinq réseaux. Son empreinte SHA-256 est `b717c9dc35c67c5eebee747ec249b33d93ba1a4e17692bd4d8e4ef5b7b774a78`.

Pour réentraîner l’architecture sélectionnée sur Apple Silicon, utiliser aussi MLX 0.33.0 avec Metal. Le script reprend les graines et les seuils fixés. Choisir un nouveau chemin de sortie. **Un second entraînement sur le même Mac a reproduit le fichier à l’octet près**, y compris les 28 978 paramètres. Les résultats peuvent varier avec les versions et le matériel.

```sh
VECLIB_MAXIMUM_THREADS=1 python3 experiments/mnist/retrain.py /tmp/onenet-replique.npz
python3 experiments/mnist/benchmark.py --model /tmp/onenet-replique.npz
```

Dans la grille d’entraînement, `avg` et `max` résument chaque bloc 2 × 2, les modes numériques y choisissent un pixel dans l’ordre de lecture, et `full` conserve la grille native avant recadrage centré. La variante convolutive −1 utilise un pas de deux à la seconde convolution. La variante 0 emploie deux convolutions avec réduction par maximum. Les variantes 1 et 2 en emploient trois et quatre. Les colonnes de scores donnent les résultats en fin d’entraînement. Dans le tableau de sélection, chaque triplet décrit la graine, l’époque sauvegardée (0 pour les poids denses finaux) et le seuil.
