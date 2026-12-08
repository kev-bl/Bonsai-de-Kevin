# Notifications de rappel — installation gratuite

Une application web ne peut pas se réveiller toute seule : pour recevoir une notification alors que l'app est fermée, il faut un petit service qui envoie le message au bon moment. Celui-ci tourne sur **Cloudflare Workers, offre gratuite** (aucune carte bancaire demandée à l'inscription, d'après leur site). Tu l'installes une seule fois, ensuite tu n'y touches plus.

## Ce que ça fait

- Chaque jour à l'heure choisie (9 h par défaut), tu reçois **un seul récapitulatif** : « 🌿 3 interventions à faire — 💧 Arroser : Ficus retusa, Pin noir… ».
- Il reprend tout ce qui est dû aujourd'hui ou en retard : soins, dépose de fil, tâches.
- Quand tu notes un soin dans l'app, la liste est mise à jour automatiquement côté service.
- Si rien n'est à faire, aucune notification.

## Ce que ça stocke

Pour les notifications, seulement : l'adresse d'envoi de ton appareil (fournie par Apple ou Google), ton fuseau horaire, et la liste des échéances (par exemple « Arroser — Ficus retusa — 2 décembre »). Pas de photos, pas de notes, pas de compte. Tes données restent dans l'app, sur ton appareil.

## Limites de l'offre gratuite (vérifiées sur le site de Cloudflare)

| Ressource | Limite gratuite | Ton usage |
|---|---|---|
| Requêtes par jour | 100 000 | quelques dizaines |
| Déclencheurs planifiés | 5 par compte | 1 |
| Écritures de stockage par jour | 1 000 | quelques-unes |
| Lectures de stockage par jour | 100 000 | quelques dizaines |

Cloudflare peut modifier ces conditions : vérifie-les sur leur site si un jour ça ne fonctionne plus.

## Avant de commencer

- **iPhone / iPad** : iOS 16.4 ou plus, et l'app doit être **ajoutée à l'écran d'accueil** (Safari → bouton Partager → « Sur l'écran d'accueil »), puis ouverte depuis cette icône. Sans ça, Apple n'autorise pas les notifications.
- **Android / ordinateur** : Chrome, Edge ou Firefox récents.
- Un compte GitHub (tu en as déjà un) et un compte Cloudflare gratuit.
- Le dossier `worker/` de ce projet doit être dans ton dépôt GitHub, avec le reste des fichiers.

> Les menus du site Cloudflare évoluent. Si un intitulé ci-dessous est légèrement différent, cherche le mot en gras ou l'équivalent le plus proche.

## Installation — route A : depuis GitHub (aucune ligne de commande)

### 1. Créer le compte
Va sur **dash.cloudflare.com** et crée un compte gratuit.

### 2. Créer l'espace de stockage
Dans le menu, ouvre **Workers KV** (parfois sous « Storage & databases »), clique **Create instance** (ou « Create namespace »), nomme-le `bonsai-kv`, valide. **Copie l'identifiant** (une suite de 32 lettres et chiffres) affiché dans la liste.

### 3. Mettre l'identifiant dans ton dépôt
Sur GitHub, ouvre `worker/wrangler.toml` → crayon ✏️ (modifier). Remplace `REMPLACE_PAR_L_IDENTIFIANT_KV` par l'identifiant copié (garde les guillemets). Valide avec **Commit changes**.

Facultatif, dans le même fichier : enlève le `#` devant `[vars]` et `VAPID_SUBJECT`, et mets ton e-mail. C'est une adresse de contact transmise à Apple/Google ; sans elle, le service utilise sa propre adresse web, ce qui fonctionne aussi.

### 4. Relier GitHub à Cloudflare
Dans Cloudflare : **Workers & Pages** → **Create application** → choisis l'option qui **importe un dépôt Git** → autorise GitHub et sélectionne ton dépôt de l'app.

Dans la configuration du projet :
- **Nom** : `bonsai-rappels` (ou ce que tu veux)
- **Root directory / Répertoire racine** : `worker`
- **Deploy command** : `npx wrangler deploy` (valeur par défaut)

Clique **Save and Deploy**. Au bout d'une minute, Cloudflare affiche l'adresse du service, de la forme `https://bonsai-rappels.TON-NOM.workers.dev`. **Copie-la.**

### 5. Vérifier
Ouvre cette adresse dans ton navigateur : tu dois lire « Bonsai de Kevin — service de rappels : OK ». Avec `/vapid` ajouté à la fin, tu dois voir une ligne commençant par `{"publicKey":`.

## Installation — route B : ligne de commande (si tu préfères)

Nécessite Node.js sur ton ordinateur.

```bash
cd worker
npx wrangler login
npx wrangler kv namespace create KV     # affiche un identifiant → à coller dans wrangler.toml (champ id)
npx wrangler deploy
```

`wrangler deploy` affiche l'adresse du service. Le déclencheur horaire est créé automatiquement grâce à `wrangler.toml`.

## Activer dans l'app

1. Ouvre l'app (depuis l'icône de l'écran d'accueil sur iPhone).
2. Avatar **京** en haut à droite → **Paramètres** → section **Notifications**.
3. Colle l'adresse du service, choisis l'heure du récapitulatif.
4. Touche **Activer les notifications** et accepte la demande d'autorisation.
5. Touche **Envoyer une notification test** : elle doit arriver en quelques secondes.

Le statut passe à « ✅ Activées ». C'est terminé.

## Si ça ne marche pas

| Symptôme | Cause probable |
|---|---|
| « Ajoute d'abord l'app à l'écran d'accueil » | Sur iPhone, ouvre l'app depuis son icône et non depuis Safari. |
| « Impossible de joindre le service » | Adresse mal copiée, ou service pas encore déployé. Teste-la dans le navigateur (étape 5). |
| « Liaison KV manquante » | L'identifiant KV n'est pas dans `wrangler.toml`, ou le déploiement n'a pas été refait après la modification. |
| Test : « Échec de l'envoi (code 403) » avec `BadJwtToken` | Renseigne `VAPID_SUBJECT` avec `mailto:ton-adresse@…` dans `wrangler.toml`, puis redéploie. |
| Test : « Échec de l'envoi (code 404 ou 410) » | L'abonnement a expiré : touche **Désactiver** puis **Activer**. |
| Notifications bloquées | Réglages de l'appareil → Notifications → autorise l'app. |
| Pas de récapitulatif un jour | Il n'y avait rien d'échu, ou l'heure choisie n'est pas encore passée. Le contrôle a lieu à chaque heure pile. |

Si le test échoue avec un message d'erreur, envoie-moi le code et le texte affichés, je pourrai t'aider précisément.

## Désinstaller

Dans l'app : **Désactiver**. Pour tout supprimer : Cloudflare → Workers & Pages → ton service → Settings → Delete.

## Bon à savoir

- Le récapitulatif part **au plus une fois par jour**, après l'heure choisie.
- Les échéances sont celles de la dernière fois où l'app a été ouverte ou modifiée. Si tu ne l'ouvres plus du tout, le service continue d'annoncer les mêmes échéances chaque jour jusqu'à ce que tu ouvres l'app.
- Le dossier `worker/` est visible publiquement sur ton site GitHub Pages ; il ne contient aucun secret. La clé d'identification du service est générée par Cloudflare et reste dans ton espace de stockage.
- N'importe qui connaissant l'adresse de ton service pourrait lui envoyer sa propre inscription. Cela ne donne accès à aucune de tes données. Pour limiter ça, ajoute `ALLOWED_ORIGIN` dans `wrangler.toml` avec l'adresse de ton site GitHub Pages (sans chemin, par exemple `https://ton-compte.github.io`).

## Sauvegarde automatique (même service)

Le service peut aussi garder **une copie de tes données** (arbres, photos, notes), remplacée à chaque modification. Elle est stockée dans ton propre espace Cloudflare, protégée par un **code secret** de 32 caractères que tu notes une fois.

- **Activer** : Paramètres → Sauvegarde automatique → colle l'adresse du service → « Activer ». L'app affiche ton code : garde-le dans Notes ou un gestionnaire de mots de passe.
- **Restaurer** (nouvel appareil, icône réinstallée) : Paramètres → colle l'adresse et le code → « Restaurer ma sauvegarde ».
- Une copie est envoyée environ 20 secondes après chaque modification, et quand tu quittes l'app.
- Limite : 24 Mo (les photos comptent). Au-delà, exporte à la main.
- Sans activité pendant 13 mois, la copie est supprimée. « Désactiver » propose de la supprimer tout de suite.
- Quiconque connaît le code et l'adresse du service peut lire la copie : ne le partage pas.

## Alerte météo (gel et forte chaleur)

Le même service peut te prévenir quand le gel menace tes arbres ou en cas de forte chaleur. Les prévisions viennent d'**Open-Meteo.com** (gratuit, sans compte ni clé).

- **Activer** : Paramètres → Alerte météo → tape ta ville → « Chercher la ville » (ou « Utiliser ma position ») → choisis les seuils → « Activer l'alerte météo ». Rien à réinstaller côté Cloudflare, il suffit de mettre à jour `worker.js`.
- **Où tu la vois** : sur l'accueil de l'app (bandeau orangé) et, si les notifications sont activées, par une notification « ⚠️ Alerte météo » à l'heure du récapitulatif, au plus une fois par jour.
- **Gel** : on regarde la nuit qui vient. Les arbres sensibles (espèces tropicales et d'intérieur, agrumes) sont signalés dès ton seuil (2 °C conseillé) ; en « Serre froide », avec 2 °C de marge. Dès −5 °C, l'alerte concerne tous les arbres d'extérieur (voile d'hivernage, pots à l'abri).
- **Chaleur** : à partir de ton seuil (32 °C conseillé), aujourd'hui ou demain.
- Seuls les arbres placés en « Extérieur » ou « Serre froide » sont concernés.
- Le service ne garde que ta position arrondie à ~1 km, tes seuils et les noms de tes arbres d'extérieur.
