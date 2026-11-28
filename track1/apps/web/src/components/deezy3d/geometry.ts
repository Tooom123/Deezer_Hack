import * as THREE from "three";

export type ShapeId = "bulle" | "haricot" | "goutte";

/** Hauteur de référence d'un corps de Deezy (unités de scène). */
export const BODY_H = 1.5;

/**
 * Profil de révolution (rayon, hauteur) du bas vers le haut, construit à partir du « beat » :
 * - bulle : un oval large ;
 * - haricot : une capsule haute et étroite ;
 * - goutte : pointe en haut, base large.
 */
export function profile(shape: ShapeId, roundness = 0.7): THREE.Vector2[] {
  const pts: THREE.Vector2[] = [];
  const n = 28;
  const w = 0.52 + 0.14 * roundness;
  for (let i = 0; i <= n; i++) {
    const t = i / n; // 0 = bas, 1 = haut
    let r: number;
    switch (shape) {
      case "haricot": {
        const cap = 0.3;
        if (t < cap) r = Math.sqrt(1 - ((cap - t) / cap) ** 2);
        else if (t > 1 - cap) r = Math.sqrt(1 - ((t - (1 - cap)) / cap) ** 2);
        else r = 1;
        r *= w * 0.82;
        break;
      }
      case "goutte": {
        // base arrondie, pointe douce vers le haut (courbe C2 sans décrochement)
        const base = Math.sin(Math.PI * Math.pow(t, 0.72));
        const taper = Math.pow(1 - t * 0.42, 0.65);
        r = w * 1.12 * base * taper;
        break;
      }
      default:
        r = w * 1.12 * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
    }
    pts.push(new THREE.Vector2(Math.max(0.0001, r), t * BODY_H));
  }
  pts[0]!.x = 0.0001;
  pts[n]!.x = 0.0001;
  return pts;
}

/** Rayon du corps à une hauteur donnée (pour poser yeux, ventre et bras sur la surface). */
export function radiusAt(shape: ShapeId, y: number, roundness = 0.7): number {
  const p = profile(shape, roundness);
  const t = Math.max(0, Math.min(1, y / BODY_H));
  const f = t * (p.length - 1);
  const i = Math.floor(f);
  const a = p[i]!;
  const b = p[Math.min(p.length - 1, i + 1)]!;
  return a.x + (b.x - a.x) * (f - i);
}

const cache = new Map<string, THREE.BufferGeometry>();

/** Géométries partagées entre tous les Deezy (une seule par forme / niveau de détail). */
export function bodyGeometry(
  shape: ShapeId,
  roundness: number,
  lod: "high" | "low",
): THREE.BufferGeometry {
  const r = Math.round(roundness * 10) / 10;
  const key = `${shape}-${r}-${lod}`;
  let g = cache.get(key);
  if (!g) {
    g = new THREE.LatheGeometry(profile(shape, r), lod === "high" ? 48 : 20);
    g.computeVertexNormals();
    cache.set(key, g);
  }
  return g;
}

export function shared<T extends THREE.BufferGeometry>(key: string, make: () => T): T {
  let g = cache.get(key) as T | undefined;
  if (!g) {
    g = make();
    cache.set(key, g);
  }
  return g;
}

/** Oval « beat » : une sphère étirée verticalement. */
export const ovalGeometry = (lod: "high" | "low") =>
  shared(
    `oval-${lod}`,
    () => new THREE.SphereGeometry(1, lod === "high" ? 24 : 12, lod === "high" ? 18 : 10),
  );
