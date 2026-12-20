# MNIST

Yann LeCun, Corinna Cortes et Christopher J. C. Burges. *The MNIST database of handwritten digits*, issue des bases du NIST. Les images et leurs étiquettes sont distribuées sous [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/).

- [Documentation et attribution de Keras](https://keras.io/api/datasets/mnist/)
- [Archive originale mnist.npz](https://storage.googleapis.com/tensorflow/tf-keras-datasets/mnist.npz)
- Empreinte SHA-256 vérifiée à la construction du fichier autonome `731c5ac602752760c8e48fbffcf8c3b850d9dc2a2aedcf2cc48468fc17b673d1`.

Les deux partitions d’origine sont conservées. Pour le fichier autonome, build.py regroupe les tableaux de pixels et d’étiquettes avant compression sans perte. Les grilles réduites et les variantes générées localement à partir des images restent sous la même licence.

Le fichier mnist-model.json contient les poids et l’historique d’un modèle de référence entraîné dans OneNet. Pour le régénérer avec NumPy, utilisez `python3 train.py --mnist`. L’évolution génétique démarre avec des poids aléatoires indépendants de ce modèle.
