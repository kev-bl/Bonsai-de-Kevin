# Bonsai de Kevin — V2.2

Application web progressive (PWA) de suivi personnel des bonsaïs.

## Nouveautés V2
- Ouverture d'une fiche individuelle depuis l'accueil ou la collection.
- Onglets Infos, Calendrier, Photos et Soins.
- Historique de soins propre à chaque arbre, tout en conservant le journal général.
- Fertilisation différenciée : engrais liquide ou solide, produit, dosage/quantité et prochaine date.
- Ajout de photos datées dans le carnet de chaque arbre.
- Rappels liés à un arbre depuis son calendrier.

## Nouveautés V2.2
**Rappels**
- Fréquences **par saison** (hiver, printemps, été, automne) avec une pause possible : par exemple pas d'engrais en été.
- **Préréglages d'espèce** (pin, ficus, érable, genévrier, orme, olivier, azalée, buis, crassula, générique), indicatifs et modifiables.
- **Actions groupées** : « Arroser les N arbres du jour », etc.
- Sur chaque échéance : **Fait ✓**, **Reporter 1 j** et **Ignorer**, avec bouton **Annuler** pendant quelques secondes.

**Suivi de croissance** (onglet Croissance)
- Mesures de hauteur, tronc et pot avec courbe d'évolution.
- Ligatures : date, zone, épaisseur du fil, rappel de dépose dans « À venir ».
- Photos regroupées par année, comparaison avant/après.
- Indicateur de santé calculé à partir des soins en retard.

**Collection**
- Recherche, tri (nom, espèce, acquisition, à soigner d'abord).
- Filtre « pas de [soin] depuis N jours ».
- Statut (en collection, vendu / offert, décédé) et style. Les arbres hors collection n'ont plus de rappels.
- Partage d'un arbre (fichier avec historique, photos, mesures) et import depuis les paramètres.
- Les photos sont redimensionnées avant enregistrement et une alerte prévient si le stockage est plein.

## Nouveautés V2.1
- Onglet **Rappels** dans chaque fiche : fréquence d'arrosage, fertilisation, taille et rempotage (jours, semaines, mois, ans).
- L'échéance se calcule depuis le dernier soin noté ; noter un soin relance automatiquement le compte à rebours.
- Vue **À venir** (onglet « À faire » et accueil) : en retard, aujourd'hui, cette semaine, plus tard, avec bouton « Fait ✓ ».
- Pastille rouge sur l'onglet « À faire » pour les interventions dues.
- Zoom photo : toucher une photo (collection, fiche, carnet photo) ouvre une visionneuse plein écran (pincer, double-tap, molette, flèches).

## Installation GitHub Pages
Déposer le contenu de ce dossier à la racine du dépôt, puis activer GitHub Pages sur `main` et `/ (root)`.

## Données
Les données restent enregistrées dans le stockage local du navigateur. Utiliser Paramètres → Exporter mes données avant toute mise à jour importante. Pour retrouver les données existantes après mise à jour, ouvrir la V2 dans le même navigateur/appareil et ne pas effacer les données du site.

Version 2.2.0
