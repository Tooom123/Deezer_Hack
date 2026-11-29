/**
 * Chorégraphies des persos (module pur, testable sans WebGL) : une danse différente par perso,
 * calculée à chaque image à partir du temps musical, et appliquée aux articulations des GLB
 * (buste, tête, épaules, coudes, hanches, genoux, chevilles : mêmes noms dans tous les
 * fichiers). Chaque danse se répète tous les 4 temps (1 mesure), le point bas tombe sur le
 * temps. Angles en radians, rotations locales autour de x (avant/arrière), y (torsion),
 * z (côté). Repère : le perso regarde la salle (+z) ; « G » est du côté x négatif.
 */
import { hitEnvelope } from "./beatShape";

export type Joint =
  | "buste"
  | "tete"
  | "epauleG"
  | "epauleD"
  | "coudeG"
  | "coudeD"
  | "hancheG"
  | "hancheD"
  | "genouG"
  | "genouD"
  | "chevilleG"
  | "chevilleD";

export type Euler = [number, number, number];

export interface DancePose {
  joints: Partial<Record<Joint, Euler>>;
  /** mouvement du corps entier : glisse latérale, hauteur (rebond), torsion, inclinaison */
  bodyX?: number;
  bodyY: number;
  bodyRy: number;
  bodyRz: number;
}

export type DanceId = "balance" | "runningman" | "twist" | "charleston" | "moonwalk";

export const DANCE_BEATS = 4;

const TAU = Math.PI * 2;
/** 0..1 → 0..1 lissé */
const ease = (t: number) => t * t * (3 - 2 * t);
/** rebond : 0 sur le temps, 1 au milieu du temps */
const bounce = (b: number) => Math.sin(Math.PI * (((b % 1) + 1) % 1));
/** onde de période `p` temps */
const wave = (b: number, p: number, phase = 0) => Math.sin((TAU * b) / p + phase);
const pos = (v: number) => Math.max(0, v);

/** Le pas balancé (Brume) : on se balance d'un pied sur l'autre, les bras pompent. */
function balance(b: number, a: number): DancePose {
  const side = wave(b, 2); // un côté par temps
  const pump = bounce(b);
  return {
    bodyY: 0.05 * a * pump,
    bodyRy: 0.18 * a * wave(b, 4),
    bodyRz: 0.12 * a * side,
    joints: {
      buste: [0.08 * pump, 0.15 * a * wave(b, 4), -0.1 * a * side],
      tete: [0.18 * a * pump, 0, 0.15 * a * side],
      // bras ouverts en V (pas trop haut : la tête-nuage les cacherait), qui pompent sur le temps
      epauleG: [-0.2 * a, 0, -(0.7 + 0.45 * pump) * a],
      epauleD: [-0.2 * a, 0, (0.7 + 0.45 * pump) * a],
      hancheG: [0, 0, -0.18 * a * pos(side)],
      hancheD: [0, 0, 0.18 * a * pos(-side)],
    },
  };
}

/** Le running man (Rouge) : un genou monte pendant que l'autre pied glisse en arrière. */
function runningman(b: number, a: number): DancePose {
  const l = pos(wave(b, 2)); // jambe G levée sur les temps impairs
  const r = pos(-wave(b, 2));
  const arm = wave(b, 2);
  return {
    bodyY: 0.06 * a * bounce(b),
    bodyRy: 0,
    bodyRz: 0,
    joints: {
      buste: [0.22 * a, 0.12 * a * arm, 0],
      tete: [0.15 * a * bounce(b), 0, 0],
      hancheG: [-1.1 * a * l + 0.35 * a * r, 0, 0],
      genouG: [1.5 * a * l, 0, 0],
      chevilleG: [-0.3 * a * l, 0, 0],
      hancheD: [-1.1 * a * r + 0.35 * a * l, 0, 0],
      genouD: [1.5 * a * r, 0, 0],
      chevilleD: [-0.3 * a * r, 0, 0],
      // bras pliés, qui courent en opposition
      epauleG: [0.8 * a * arm, 0, -0.25],
      epauleD: [-0.8 * a * arm, 0, 0.25],
      coudeG: [-1.4 * a, 0, 0],
      coudeD: [-1.4 * a, 0, 0],
    },
  };
}

/** Le twist disco (Jaune) : hanches et buste se tordent, un doigt pointe vers le ciel. */
function twist(b: number, a: number): DancePose {
  const tw = wave(b, 2);
  const point = ease(pos(wave(b, 4))); // le bras D monte vers le ciel sur 2 temps, puis redescend
  return {
    bodyY: -0.08 * a + 0.04 * a * bounce(b),
    bodyRy: -0.35 * a * tw,
    bodyRz: 0.08 * a * wave(b, 4),
    joints: {
      buste: [0.05, 0.6 * a * tw, 0.12 * a * wave(b, 4)],
      tete: [0, -0.3 * a * tw, 0.12 * a * point],
      hancheG: [-0.35 * a, 0.3 * a * tw, 0],
      hancheD: [-0.35 * a, 0.3 * a * tw, 0],
      genouG: [0.7 * a, 0, 0],
      genouD: [0.7 * a, 0, 0],
      // doigt vers le ciel (bras D tendu en diagonale), bras G sur la hanche
      epauleD: [-0.4 * a * point, 0, (0.4 + 2.3 * point) * a],
      coudeD: [-0.3 * a * (1 - point), 0, 0],
      epauleG: [0.3 * a, 0, -(0.9 - 0.6 * point) * a],
      coudeG: [-1.2 * a, 0, 0],
    },
  };
}

/** Le charleston (Vert) : genoux qui se croisent, pieds qui frappent, bras en balancier. */
function charleston(b: number, a: number): DancePose {
  const kick = wave(b, 2);
  const knees = wave(b, 1); // les genoux s'ouvrent et se ferment à chaque temps
  return {
    bodyY: 0.04 * a * bounce(b),
    bodyRy: 0,
    bodyRz: 0.06 * a * kick,
    joints: {
      buste: [0.1 * a, 0, -0.1 * a * kick],
      tete: [0.1 * a * bounce(b), 0, 0.12 * a * kick],
      hancheG: [-0.7 * a * pos(kick), 0.5 * a * knees, 0],
      hancheD: [-0.7 * a * pos(-kick), -0.5 * a * knees, 0],
      genouG: [0.9 * a * pos(kick) + 0.3 * a, 0, 0],
      genouD: [0.9 * a * pos(-kick) + 0.3 * a, 0, 0],
      // bras en balancier, en opposition aux jambes, qui s'ouvrent sur le côté (lisible de face)
      epauleG: [-1.2 * a * kick, 0, -(0.35 + 0.55 * pos(-kick)) * a],
      epauleD: [1.2 * a * kick, 0, (0.35 + 0.55 * pos(kick)) * a],
      coudeG: [-0.6 * a, 0, 0],
      coudeD: [-0.6 * a, 0, 0],
    },
  };
}

/** Le moonwalk (Nuit) : un talon se lève pendant que l'autre pied glisse, buste en arrière. */
function moonwalk(b: number, a: number): DancePose {
  const l = pos(wave(b, 2));
  const r = pos(-wave(b, 2));
  const hit = hitEnvelope(b, 6); // à-coup sur le temps (sans saut d'une image)
  return {
    // glisse latérale continue (moonwalk de côté) : aller sur 2 temps, retour sur 2 temps
    bodyX: 0.12 * a * wave(b, 4),
    bodyY: 0.02 * a * bounce(b),
    bodyRy: 0.12 * a * wave(b, 4),
    bodyRz: -0.05 * a * wave(b, 4),
    joints: {
      buste: [-0.15 * a, 0, 0.06 * a * wave(b, 2)],
      tete: [0.25 * a * hit, 0.2 * a * wave(b, 4), 0],
      hancheG: [0.3 * a * r - 0.45 * a * l, 0, 0.1 * a * l],
      hancheD: [0.3 * a * l - 0.45 * a * r, 0, -0.1 * a * r],
      // talon levé : genou plié vers l'avant, pointe du pied au sol
      genouG: [1.3 * a * l, 0, 0],
      chevilleG: [-1.0 * a * l, 0, 0],
      genouD: [1.3 * a * r, 0, 0],
      chevilleD: [-1.0 * a * r, 0, 0],
      // bras pliés devant, claquement sur le temps
      epauleG: [-0.6 * a - 0.2 * a * hit, 0, -0.3],
      epauleD: [-0.6 * a - 0.2 * a * hit, 0, 0.3],
      coudeG: [-1.3 * a, 0, 0],
      coudeD: [-1.3 * a, 0, 0],
    },
  };
}

const DANCES: Record<DanceId, (b: number, a: number) => DancePose> = {
  balance,
  runningman,
  twist,
  charleston,
  moonwalk,
};

/** Pose de la danse `id` après `beats` temps ; `amount` 0..1 règle l'amplitude. */
export function dancePose(id: DanceId, beats: number, amount = 1): DancePose {
  return DANCES[id](beats, Math.max(0, Math.min(1.2, amount)));
}
