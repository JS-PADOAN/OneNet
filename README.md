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

## Première expérience dans Exploration

1. Dessinez un chiffre sur la grille. Le premier trait remplace le 7 d’accueil. Survolez un neurone, touchez-le ou utilisez les flèches du clavier pour en lire la valeur.
2. Choisissez **Voir une erreur**, puis **Rétropropagation**. Changez la cible et comparez la perte et les gradients. Les prédictions restent identiques tant que les poids ne changent pas.
3. Dans **Entraînement**, choisissez une à trois couches cachées, de 4 à 32 neurones par couche, un taux d’apprentissage et de 1 à 60 époques. Le résumé de configuration décrit le prochain réseau. **Un lot** ou **Entraîner** initialise ce réseau avec une graine fixe.
4. Mettez en pause pour inspecter les poids ou tester un dessin dans **Exploration**. **Reprendre** conserve l’état d’Adam. **Terminer** arrête le calcul et évalue le modèle sur les données de test. **Modèle de référence** restaure les paramètres Python.
5. Cliquez sur le titre du jeu pour passer aux formes ou aux signes. Les modèles personnels de chaque jeu restent disponibles en mémoire jusqu’au rechargement. Un nouvel entraînement remplace le modèle personnel du jeu sélectionné.

**C** efface le dessin et **F** bascule en plein écran. Les traits successifs mettent à jour le même dessin. L’historique conserve les cinq derniers dessins avec la prédiction obtenue à ce moment-là. Le guide intégré décrit les commandes et les données.

## Lire les calculs

Chaque dessin est centré et ramené à 64 intensités sur une grille de 8 × 8 pixels. Les couches denses calculent `Z = XW + b`, avec ReLU sur les couches cachées et softmax sur les sorties. Le schéma montre une sélection des connexions. Les intensités sont relatives à chaque couche.

En propagation, le violet indique un poids positif, le vert un poids négatif. En rétropropagation, la couleur des liens indique le signe du gradient du poids. Pour une observation, la dérivée de l’entropie croisée par rapport aux logits est `p − y`. Chaque couche précédente reçoit l’erreur multipliée par la transposée des poids et par la dérivée de ReLU. Le gradient d’un poids vaut l’activation source multipliée par la dérivée à destination. Sur la grille d’entrée, on lit la dérivée par rapport au pixel.

Le navigateur entraîne par lots de 32, avec Adam et correction des moments. L’affichage en direct montre le dernier exemple d’un lot après mise à jour. La grille de poids représente la dernière couche cachée en colonnes et les classes en lignes. Sélectionnez une case pour suivre un poids, sa variation et la perte d’entraînement. L’époque 0 représente l’initialisation. En cas d’arrêt entre deux époques, une position supplémentaire permet d’inspecter le dernier lot. La relecture ne change pas les prédictions.

## Modèles de référence

| Jeu | Entraînement avant augmentation | Test | Architecture | Résultat de référence |
| --- | ---: | ---: | --- | ---: |
| Chiffres manuscrits | 1 437 | 360 | 64 → 32 → 16 → 10 | 352/360 (97,78 %) |
| Cercle, carré, triangle | 480 | 120 | 64 → 32 → 16 → 3 | 120/120 |
| Signes +, −, ×, = | 640 | 160 | 64 → 32 → 16 → 4 | 160/160 |

Le modèle de chiffres d’origine comporte 2 778 paramètres. Le script Python ajoute quatre translations à chaque image d’entraînement, soit 7 185 exemples, puis exécute 45 époques de 90 lots. La séparation stratifiée utilise la graine 42. Les poids sont arrondis à sept décimales avant évaluation. L’entraînement dans le navigateur utilise les 1 437 originaux, une initialisation uniforme de He et un autre découpage en lots. Ses résultats diffèrent donc de la référence.

Les deux jeux synthétiques sont générés par [train.py](train.py) avec variations de position, d’inclinaison, de proportions et d’épaisseur de trait. Leurs références sont entraînées pendant 25 époques. Les exemples de test proviennent du même générateur. Ces scores ne mesurent pas la réussite sur des dessins à main levée. Pour les chiffres, la séparation porte sur les images et ne garantit pas des scripteurs distincts. Un score softmax élevé peut être trompeur, notamment sur un dessin incomplet.

## Développement

- [viewer.html](viewer.html) et [src/style.css](src/style.css) définissent la page et la mise en forme.
- [src/course.mjs](src/course.mjs) présente les activités, [src/lessons.mjs](src/lessons.mjs) gère les expériences numériques et [src/course.css](src/course.css) leur mise en page. [src/themes.mjs](src/themes.mjs) coordonne les palettes CSS et les couleurs des canevas.
- [src/network.mjs](src/network.mjs) contient le calcul numérique, les gradients et Adam.
- [src/diagram.mjs](src/diagram.mjs), [src/drawing.mjs](src/drawing.mjs) et [src/replay.mjs](src/replay.mjs) gèrent le réseau, le dessin et la relecture.
- [src/app.mjs](src/app.mjs) coordonne les sessions, les contrôles et les mises à jour.
- [data/models.json](data/models.json) conserve les données et les références. [build.py](build.py) les intègre avec les sources dans **Digits.html**. Modifiez les sources puis reconstruisez le fichier autonome.

Pour reconstruire uniquement l’interface, la bibliothèque standard de Python suffit. Les modules sont assemblés dans l’ordre déclaré dans `MODULES`. Utilisez des imports nommés sur une seule ligne et des noms de premier niveau distincts.

```bash
python3 build.py
node test.cjs
```

Les tests Node vérifient les données, les prédictions, les gradients par différences finies, l’entraînement et la normalisation des tracés. Ils écrivent les 360 vecteurs de probabilités des chiffres dans `pred.json`.

Pour régénérer les données et réentraîner les références, depuis la racine du dépôt, avec Python 3.13 sous macOS ou Linux :

```bash
python3 -m venv .venv
source .venv/bin/activate
python -m pip install -r requirements.txt
python train.py
node test.cjs
```

Pour tester les interactions dans Chrome, lancez `python3 -m http.server 8726 --bind 127.0.0.1` puis, dans un autre terminal à la racine du dépôt, avec Node.js et npm :

```bash
npx --yes --package @playwright/cli playwright-cli open http://127.0.0.1:8726/Digits.html --browser=chrome
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/browser.js
npx --yes --package @playwright/cli playwright-cli run-code --filename=tests/course.js
npx --yes --package @playwright/cli playwright-cli close
```

Le test du cours parcourt les sept leçons, change les thèmes, vérifie la reprise après rechargement et remet à zéro la progression du profil de test. Le test du laboratoire vérifie notamment le dessin, les erreurs, le choix de la cible, la relecture, la reprise entre jeux, l’arrêt anticipé et les largeurs de 320 à 1 440 pixels. Le serveur local n’est utile que pour ces tests automatisés.

## Données et crédits

[Optical Recognition of Handwritten Digits](https://doi.org/10.24432/C50P49), E. Alpaydin et C. Kaynak, UCI Machine Learning Repository, [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Le projet reprend le sous-ensemble fourni par scikit-learn, normalise les pixels et intègre les partitions d’entraînement et de test dans la démo.

[Projet original](https://github.com/LalithPedaballi/neural-network-from-scratch) de Lalith Reddy Pedaballi, avec l’aide d’OpenAI Codex.
