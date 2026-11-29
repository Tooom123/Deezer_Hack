/**
 * Aspect « pâte à modeler » des persos : surfaces mates (pas de reflet plastique), grain fin
 * irrégulier (bosselures légères, comme modelé au doigt), et couture du visage lissée.
 * Appliqué une fois par copie du modèle (components/characters/CharacterDancer.tsx).
 */
import * as THREE from "three";

let grain: THREE.Texture | null = null;

/** Bruit doux, raccordable (bosses de la pâte), partagé par tous les persos. */
function clayGrain(): THREE.Texture {
  if (grain) return grain;
  const n = 128;
  const c = document.createElement("canvas");
  c.width = c.height = n;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(n, n);
  // bruit de valeurs lissé sur deux échelles, raccordable : bosses sans direction
  const layer = (g: number, seed: number) => {
    const r = (i: number, j: number) => {
      const x =
        Math.sin((((i % g) + g) % g) * 127.1 + (((j % g) + g) % g) * 311.7 + seed) * 43758.5453;
      return x - Math.floor(x);
    };
    return (x: number, y: number) => {
      const fx = (x / n) * g;
      const fy = (y / n) * g;
      const i = Math.floor(fx);
      const j = Math.floor(fy);
      const u = fx - i;
      const v = fy - j;
      const su = u * u * (3 - 2 * u);
      const sv = v * v * (3 - 2 * v);
      const a = r(i, j) + (r(i + 1, j) - r(i, j)) * su;
      const b = r(i, j + 1) + (r(i + 1, j + 1) - r(i, j + 1)) * su;
      return a + (b - a) * sv;
    };
  };
  const big = layer(8, 1.3);
  const small = layer(24, 7.9);
  for (let y = 0; y < n; y++)
    for (let x = 0; x < n; x++) {
      const v = 0.65 * big(x, y) + 0.35 * small(x, y);
      const g = Math.round(90 + 90 * v);
      const k = (y * n + x) * 4;
      img.data[k] = img.data[k + 1] = img.data[k + 2] = g;
      img.data[k + 3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  grain = new THREE.CanvasTexture(c);
  grain.wrapS = grain.wrapT = THREE.RepeatWrapping;
  grain.repeat.set(3, 3);
  return grain;
}

/** Normales moyennées entre sommets confondus : efface la ligne de couture d'un maillage lisse. */
function smoothSeams(geo: THREE.BufferGeometry): void {
  const pos = geo.getAttribute("position");
  const nor = geo.getAttribute("normal");
  if (!pos || !nor) return;
  const key = (i: number) =>
    `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  const sum = new Map<string, THREE.Vector3>();
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    const v = sum.get(k) ?? new THREE.Vector3();
    v.x += nor.getX(i);
    v.y += nor.getY(i);
    v.z += nor.getZ(i);
    sum.set(k, v);
  }
  for (let i = 0; i < pos.count; i++) {
    const v = sum.get(key(i))!.clone().normalize();
    nor.setXYZ(i, v.x, v.y, v.z);
  }
  nor.needsUpdate = true;
}

/**
 * Lisse une bande horizontale du maillage (y local entre `y0` et `y1`) : chaque sommet va vers
 * la moyenne de ses voisins, plusieurs passes. Efface une rainure modelée par erreur (Nuit a
 * une rainure tout autour de la tête, à hauteur des yeux).
 */
function smoothBand(geo: THREE.BufferGeometry, y0: number, y1: number, passes = 12): void {
  const pos = geo.getAttribute("position") as THREE.BufferAttribute;
  const index = geo.getIndex();
  if (!pos || !index) return;
  const key = (i: number) =>
    `${Math.round(pos.getX(i) * 1e4)},${Math.round(pos.getY(i) * 1e4)},${Math.round(pos.getZ(i) * 1e4)}`;
  // sommets confondus (coutures d'UV) = un seul point
  const id = new Int32Array(pos.count);
  const ids = new Map<string, number>();
  for (let i = 0; i < pos.count; i++) {
    const k = key(i);
    let v = ids.get(k);
    if (v === undefined) {
      v = ids.size;
      ids.set(k, v);
    }
    id[i] = v;
  }
  const n = ids.size;
  const P = new Float32Array(n * 3);
  for (let i = 0; i < pos.count; i++) {
    P[id[i]! * 3] = pos.getX(i);
    P[id[i]! * 3 + 1] = pos.getY(i);
    P[id[i]! * 3 + 2] = pos.getZ(i);
  }
  const nb: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
  for (let t = 0; t < index.count; t += 3) {
    const a = id[index.getX(t)]!;
    const b = id[index.getX(t + 1)]!;
    const c = id[index.getX(t + 2)]!;
    nb[a]!.add(b).add(c);
    nb[b]!.add(a).add(c);
    nb[c]!.add(a).add(b);
  }
  const band: number[] = [];
  for (let v = 0; v < n; v++) if (P[v * 3 + 1]! > y0 && P[v * 3 + 1]! < y1) band.push(v);
  for (let k = 0; k < passes; k++) {
    const next = new Float32Array(band.length * 3);
    band.forEach((v, j) => {
      let x = 0,
        y = 0,
        z = 0;
      for (const w of nb[v]!) {
        x += P[w * 3]!;
        y += P[w * 3 + 1]!;
        z += P[w * 3 + 2]!;
      }
      const m = nb[v]!.size || 1;
      next[j * 3] = (P[v * 3]! + x / m) / 2;
      next[j * 3 + 1] = (P[v * 3 + 1]! + y / m) / 2;
      next[j * 3 + 2] = (P[v * 3 + 2]! + z / m) / 2;
    });
    band.forEach((v, j) => {
      P[v * 3] = next[j * 3]!;
      P[v * 3 + 1] = next[j * 3 + 1]!;
      P[v * 3 + 2] = next[j * 3 + 2]!;
    });
  }
  for (let i = 0; i < pos.count; i++)
    pos.setXYZ(i, P[id[i]! * 3]!, P[id[i]! * 3 + 1]!, P[id[i]! * 3 + 2]!);
  pos.needsUpdate = true;
  geo.computeVertexNormals();
}

const done = new WeakSet<THREE.BufferGeometry>();

export function applyClay(model: THREE.Object3D, faceBand?: [number, number]): void {
  model.traverse((o) => {
    if (!(o instanceof THREE.Mesh)) return;
    const face = /^Visage|t[eê]te|head/i.test(o.name) || /^Visage/i.test(o.material?.name ?? "");
    if (face && !done.has(o.geometry)) {
      // la géométrie est partagée entre copies : on ne la lisse qu'une fois
      if (faceBand) smoothBand(o.geometry, faceBand[0], faceBand[1]);
      smoothSeams(o.geometry);
      done.add(o.geometry);
    }
    const mats = Array.isArray(o.material) ? o.material : [o.material];
    const next = mats.map((m) => {
      if (!(m instanceof THREE.MeshStandardMaterial)) return m;
      const c = m.clone();
      c.roughness = Math.max(c.roughness, face ? 0.68 : 0.82);
      c.metalness = 0;
      c.bumpMap = clayGrain();
      c.bumpScale = face ? 0.45 : 0.35;
      return c;
    });
    o.material = Array.isArray(o.material) ? next : next[0]!;
  });
}
