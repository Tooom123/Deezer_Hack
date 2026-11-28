# Guide de démonstration (5 minutes)

Objectif : montrer la boucle complète de Deezy **sans aucune clé API**, en 5 minutes chrono.

## Avant la démo (30 s)

```bash
make dev
# Facultatif pour inviter un vrai téléphone en 4G/Wi-Fi :
make tunnel
```

Ouvrir dans deux fenêtres :
1. **Scène** : `http://localhost:8080` → créer une soirée → cliquer sur **Ouvrir la Scène** (plein écran 1920×1080).
2. **Console** : ouvrir `/console/CODE` sur un second écran ou un onglet.

Cliquer une fois sur la Scène (« Toucher pour lancer le son ») pour déverrouiller WebAudio et la voix du DJ.

## Déroulé (5 min)

### 1. Du désordre à la chorégraphie (0:00 – 1:30)
- Dans la Console, lancer le scénario **`refrain_synchro`**.
- Les 6 Deezy apparaissent sur la piste 3D. Au début, chacun bouge dans son coin (indice **Unisson** autour de 25–35).
- Quand le refrain arrive, l'indice grimpe au-dessus de 70 : la piste s'illumine, la chorégraphie devient commune, la courbe de soirée suit en direct, le DJ réagit à voix haute (sous-titres teal) et le morceau suivant s'enchaîne proprement sur la mesure.

### 2. Un vrai téléphone rejoint la piste (1:30 – 2:30)
- Scanner le QR code affiché sur la Scène (via `make tunnel` ou sur le même réseau local).
- Onboarding express (prénom, intention « ce soir, tu viens pour… », goûts, perso, capteurs) : le Deezy du téléphone apparaît immédiatement sur la Scène 3D et en solo sur la Télécommande.
- Tester le bouton **Parler au DJ** (ou le champ texte) : par exemple *« dédicace pour Inès »* ou *« calme le son »*.

### 3. Mode Blindé (2:30 – 4:00)
- Dire *« Hé Deezy, lance un blind test »* (ou cliquer sur le bouton Blindé / envoyer la commande depuis la Télécommande ou la Console).
- L'overlay plateau télé apparaît sur la Scène (compte à rebours acid, manches Classique / Intro éclair / À qui est ce son ? / L'année / Duel).
- Les invités simulés répondent automatiquement ; le téléphone peut buzzer et répondre à la voix ou au clavier.

### 4. Replay « My Deezer Night » & Mon Deezy (4:00 – 5:00)
- Ouvrir `/replay/CODE` (thème clair) : montrer le pic d'Unisson, le récap du DJ, la playlist « Notre soirée » avec liens Deezer, et télécharger la **carte Story 9:16** en PNG.
- Ouvrir `/deezy` pour montrer le profil persistant (niveau, XP, accessoires, personnalisation 3D).

## Plans de repli en direct

- **Pas de réseau / extraits Deezer injoignables** : le catalogue local (`data/cache/catalog.json` + `features.json`) et le lecteur continuent sans blocage ; la Console affiche les adaptateurs actifs.
- **Machine lente / pas de WebGL** : la Scène bascule automatiquement sur le rendu 2D (`?rendu=2d` pour le forcer).
- **Pas de micro / navigateur sans Web Speech API** : le champ texte sous le bouton push-to-talk de la Télécommande et la Console pilotent exactement les mêmes intentions.
- **Pas de téléphone** : le scénario `refrain_synchro` + `blindtest_4_joueurs` jouent la démonstration complète à 100 % en autonomie.
