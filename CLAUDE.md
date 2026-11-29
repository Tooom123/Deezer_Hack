# CLAUDE.md — Hackathon Deezer × Unaite × Gradium (28-29 novembre 2026, Paris)

> Contexte **commun** aux deux pistes : événement, règles, accès, organisation.
> Le détail de chaque piste est dans son dossier :
> - **Piste 1 (expérience audio, Deezy)** → [track1/CLAUDE.md](track1/CLAUDE.md)
> - **Piste 2 (Data Challenge, continuation de playlists)** → [data_challenge/CLAUDE.md](data_challenge/CLAUDE.md)
>
> Claude Code charge ce fichier partout, et le CLAUDE.md du dossier où tu travailles en plus. **Travaille depuis le dossier de ta piste.**
> En cas de doute entre ces fichiers et la doc officielle des kits, **la doc officielle gagne** : mets alors le fichier à jour.

---

## 0. TL;DR

- **Événement** : hackathon Deezer × Unaite, avec Gradium (IA vocale) comme sponsor. 15 équipes de 4, sur place, nuit comprise.
- **Fin du code : dimanche 29 novembre à 12 h.** Soumission dans le salon Discord `soumissions` **avant** midi. Un rendu en retard n'est pas évalué.
- **Cap piste 1 depuis le 29/11 : « Shaker Live »** (Shaker prépare la soirée, Shaker Live la joue ; la soirée comme canal d'acquisition du gratuit Deezer). Voir [track1/CLAUDE.md](track1/CLAUDE.md) § 00 : il prime sur la description ci-dessous.
- **On participe aux deux pistes :**
  1. **Piste « new-gen audio experience »** → projet **Deezy**, un DJ de soirée vocal qui mesure à quel point les invités vibrent ensemble (mouvement des téléphones, voix de la salle), choisit la suite avec les goûts du compte Deezer de la soirée et enchaîne des titres complets (lecteur SDK Deezer, jamais coupés). Voix du DJ **ElevenLabs** (énergie qui suit l'ambiance), écoute **Gradium** (bouton parler, buzzer du blind test). Blind test multijoueur, récap « Wrapped » et playlist enregistrée sur Deezer. **État actuel : [track1/CLAUDE.md](track1/CLAUDE.md) §0** ; tâches : [track1/TASKS.md](track1/TASKS.md).
  2. **Piste « Data challenge »** → **continuation de playlists** : recommander 50 morceaux par playlist, en excluant ceux déjà fournis. Métriques NDCG@50 et Recall@50. **Une soumission valide par heure et par équipe.**
- **Contraintes clés** : le code doit être écrit pendant le hackathon (règle 3). Les données Deezer sont réservées au hackathon : **jamais de dataset, de token ou de `.env` dans git ou sur un salon public** (règle 4).

---

## 1. L'événement

### 1.1 Description officielle (résumé)

« What if the next feature you use on your music app was one you built? » Deux jours pour repenser l'expérience musicale avec Deezer. Deux pistes :

- **The new-gen audio experience** : travailler l'expérience des utilisateurs et des artistes, imaginer de nouvelles façons de créer des playlists, d'interagir avec la musique et les artistes. Les modèles vocaux de **Gradium** sont disponibles.
- **Data challenge** : travailler sur de la big data dans un challenge compétitif conçu par les équipes d'Unaite et de Deezer.

Équipes de 3 à 4 (en pratique 4), sur place les deux jours, pas de distanciel. Le site reste ouvert la nuit, la nourriture est fournie.

### 1.2 Planning

| Quand | Quoi |
|---|---|
| Samedi 9 h 30 | Accueil |
| Samedi 10 h | Ouverture, début du code |
| Samedi soir | Code + Night Party |
| **Dimanche 12 h** | **Fin du code, soumission obligatoire** |
| Dimanche après-midi | Jury |
| Dimanche 16 h – 17 h | Clôture |
| Dimanche 18 h | Pot |

### 1.3 Infos pratiques

- Entrées et sorties accompagnées par le staff : limiter les allers-retours. Tout matériel (capteurs, câbles, multiprises) doit être sur place.
- Repas en buffet (options végé et halal).
- Wifi invité et prises sur place. **Le wifi invité peut bloquer le trafic local ou entre appareils** : prévoir un partage de connexion dédié pour la démo.

### 1.4 Règles (texte officiel, condensé)

1. **Respect** : bienveillance envers tous, aucun harcèlement ni discrimination.
2. **Équipes** : 4 personnes.
3. **Projet** : le code doit être développé pendant le hackathon. Librairies, APIs et modèles open source autorisés.
4. **Données Deezer** : SDK, APIs et dataset réservés au hackathon, sans redistribution ni publication du dataset.
5. **Comptes Premium** : un compte Deezer Premium par équipe, à usage exclusif de l'équipe.
6. **Accès au site** : entrées et sorties accompagnées par le staff Unaite.
7. **Rendu** : soumission dans le salon `soumissions` avant la fin du code (dimanche midi). Un rendu en retard n'est pas évalué.
8. **Jury** : décisions définitives.
9. **Droit à l'image** : accepté en likant le message des règles (opposition possible via contact@unaite.fr).

**Conséquences pour le code :**
- Le dépôt git reste **privé**. `.gitignore` doit exclure `data/`, `*.parquet`, `*.csv` de données, `*.npy` et `*.npz` d'embeddings, `.env`, `secrets*`, `tokens*`.
- Ne jamais afficher de token, mot de passe ou code d'équipe dans les logs, captures d'écran ou slides.
- Utiliser librement les bibliothèques et modèles open source (librosa, implicit, LightGBM, Silero VAD, openWakeWord…).

---

## 2. Accès communs

- Piste 1 (API, SDK, Premium, dataset du portail) : voir [track1/CLAUDE.md](track1/CLAUDE.md) § Accès.
- Piste 2 (plateforme Data Challenge) : voir [data_challenge/CLAUDE.md](data_challenge/CLAUDE.md) § Accès.
- Le dataset (9,9 Gio, dont 5,8 Gio d'embeddings audio) est commun : **une seule copie pour l'équipe**, dans `data_challenge/dataset/` (ignoré par git). Script : `data_challenge/download-datasets.py`.

---

## 3. Organisation de l'équipe (2 pistes, 4 personnes)

| Personne | Piste | Rôle |
|---|---|---|
| P1 | Data | Lead du Data Challenge : validation locale, EASE, kNN, re-ranker, soumissions horaires |
| P2 | Deezy | Capteurs et temps réel : page invité, DeviceMotion et Wake Lock (iPhone), bouton parler au DJ, VAD, WebSocket, synchronisation des horloges, arbitrage du blind test |
| P3 | Deezy | Signal et reco : indice d'unisson, pool de goûts, choix du titre suivant et le Flair (apprentissage en direct), courbe de soirée et ambiance, transitions, qui décroche |
| P4 | Deezy | Voix, écran et pitch : DJ Gradium, mot d'activation, routage d'intention, animateur, grand écran, replay, slides |

- P1 vient aider sur Deezy pendant les entraînements longs. Les autres l'aident pour le cold start audio et les features du re-ranker (code commun : embeddings audio et analyse librosa).
- Les embeddings audio et les métadonnées servent **aux deux pistes** : un module commun `shared/audio_features.py`.

### 3.1 Plannings

- Piste 1 : [track1/CLAUDE.md](track1/CLAUDE.md) § Planning Deezy.
- Piste 2 : [data_challenge/CLAUDE.md](data_challenge/CLAUDE.md) § Plan de soumissions.
- **Dimanche 11 h – 12 h** : gel du code, **soumission dans `soumissions` avant 12 h** (lien du dépôt, vidéo, slides, et le CSV final côté Data).

---

## 4. Structure du dépôt

```
Deezer_Hack/
├── CLAUDE.md                  # ce fichier (commun)
├── .gitignore                 # dataset, .env, *.parquet, *.npy, *.npz, *.csv, secrets
├── .env.example               # noms des clés communes (sans valeurs)
├── track1/                    # PISTE 1 : Deezy (monorepo) — état : track1/CLAUDE.md §0
│   ├── CLAUDE.md              # contexte piste 1 + §7 commandes/architecture du code
│   ├── Makefile               # make install | dev | test | lint | tunnel …
│   ├── .env.example           # adaptateurs (PLAYER=sdk, TTS=elevenlabs, STT=gradium…) + clés (Gradium,
│   │                          #   ElevenLabs, Deezer PKCE, JFrog, Anthropic) — vraies valeurs dans .env
│   ├── apps/api/deezy_api/    # FastAPI + WebSocket : party.py, protocol.py, services/, adapters/
│   ├── apps/web/src/          # Next.js : /stage, /join, /console, /radio, /replay
│   ├── packages/protocol/     # schéma JSON des messages (généré depuis protocol.py)
│   ├── data/                  # cache de l'API publique Deezer + sessions de démo (pas le dataset)
│   ├── docs/                  # INTEGRATIONS (adaptateurs), DEEZER_SDK (SDK + tests réels), ARCHITECTURE,
│   │                          #   DESIGN, DEMO, MASTER_PROMPT (historique)
│   ├── scripts/               # proxy unique, tunnel HTTPS, certificats
│   └── pitch/                 # pitch deck animé (Remotion) : `npm run render`, puis ouvrir deck/index.html
└── data_challenge/            # PISTE 2
    ├── CLAUDE.md              # contexte piste 2
    ├── download-datasets.py   # script officiel de téléchargement
    ├── dataset/               # ⚠️ ignoré par git : playlists/, tracks/, embeddings-audio/
    ├── (à créer) prepare.py  split.py  eval_local.py  candidates_*.py  rerank.py
    │            make_submission.py  validate_submission.py
    └── submissions/LOG.md
```

Le dossier `deezy/` à la racine (ignoré) est la copie de travail d'origine de Deezy ; le code de référence est désormais **`track1/`**.

---

## 5. Consignes pour Claude Code

- **Langue** : on échange en français ; code et identifiants en anglais.
- **Priorité absolue : quelque chose qui tourne en démo.** Préférer une version simple qui marche à une version élégante inachevée. Toujours garder un mode dégradé : capteur absent → renormaliser, Gradium indisponible → texte à l'écran, lecture complète impossible → extraits de 30 s.
- **Ne jamais inventer d'API** : le SDK Deezer des kits et le protocole WebSocket exact de Gradium doivent être vérifiés dans leur doc (`docs.gradium.ai/llms.txt`, kits Unaite). S'il y a un doute, écrire un petit script de test d'abord.
- **Secrets** : uniquement via `.env` (jamais commité) ; ne jamais afficher de clé dans un log ou une erreur.
- **Données** : ne jamais copier le dataset hors de `data/` ; aucun échantillon de données dans git.
- **Data Challenge** : chaque soumission passe par `validate_submission.py`, puis est notée dans `submissions/LOG.md`. Ne jamais gaspiller le quota horaire avec un CSV non vérifié.
- **Temps réel** : viser moins de 300 ms de bout en bout pour la boucle capteurs → indice → écran, et moins de 1 s pour la voix (fin de parole → réponse du DJ).
- Mettre à jour la section « Inconnues » du CLAUDE.md de sa piste au fil des découvertes.

---

## 6. Inconnues communes

- [ ] Les identifiants de tracks du dataset correspondent-ils à ceux de l'API ? (embeddings audio utilisables en piste 1)
- [ ] Contenu attendu dans `soumissions` (lien du dépôt, vidéo, slides ?) : à demander aux organisateurs.
