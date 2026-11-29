"use client";

/**
 * La piste disco en vraie 3D, partagée par l'accueil, l'accueil de la Scène et la Scène :
 * - des dalles LED en volume (joints, léger relief, surface brillante) aux couleurs disco,
 *   qui reprennent les motifs de l'accueil (damier, anneau, balayage, paillettes) et changent
 *   à chaque temps ; une dalle qui s'éteint décroît comme une vraie LED ;
 * - une boule à facettes miroir (facettes une à une, reflets d'un environnement de pièce
 *   calculé sur place, sans fichier à télécharger) qui tourne et scintille sur le temps.
 * La perspective et le brouillard donnent la profondeur : les dalles du fond s'enfoncent
 * dans le noir, celles de devant sont grandes.
 */
import { useFrame, useThree } from "@react-three/fiber";
import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";

export const DISCO = ["#FF4FB8", "#22C3FF", "#FF8A00", "#C04DFF", "#FCFF60", "#36F1A4"];

const hash = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

/** Motif du temps `beat` (le même que l'ancien fond 2D de l'accueil). */
export function tileLit(c: number, r: number, cols: number, rows: number, beat: number): boolean {
  const k = ((beat % 4) + 4) % 4;
  const pattern = Math.floor(beat / 4) % 4;
  if (pattern === 0) return (c + r + beat) % 2 === 0;
  if (pattern === 1) {
    const d = Math.hypot(c - (cols - 1) / 2, (r - (rows - 1) / 2) * 1.2);
    const scale = cols / 12; // anneau à la même taille quelle que soit la finesse des dalles
    return Math.abs(d - k * 2.2 * scale) < 1.2 * scale;
  }
  if (pattern === 2) {
    // balayage par bandes de 2 dalles
    const band = Math.floor(c / 2);
    const last = Math.floor((cols - 1 - c) / 2);
    return band % 4 === k || last % 4 === k;
  }
  return hash(c * 31 + r * 7 + beat * 13) > 0.6; // paillettes
}

export interface ClubLive {
  /** temps musicaux écoulés */
  beats: number;
  /** 0..1 : la salle danse ensemble (tout s'allume davantage) ; règle aussi l'humeur */
  heat: number;
  /** 0..1 : niveau sonore de la musique (égaliseur du fond), si connu */
  level?: number;
}

/* ------------------------------------------------------------------ dalles */
export function LedFloor({
  live,
  cols = 28,
  rows = 20,
  size = 0.58,
  z0 = -7.5,
  gain = 1,
}: {
  live: ClubLive;
  cols?: number;
  rows?: number;
  /** pas d'une dalle (joint compris) */
  size?: number;
  /** bord du fond de la piste */
  z0?: number;
  /** intensité générale des dalles */
  gain?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const n = cols * rows;
  const glow = useRef(new Float32Array(n));
  const base = useMemo(
    () =>
      Array.from(
        { length: n },
        (_, i) => new THREE.Color(DISCO[Math.floor(hash(i) * DISCO.length)]!),
      ),
    [n],
  );
  const geo = useMemo(() => {
    const g = new THREE.BoxGeometry(size * 0.965, 0.06, size * 0.965);
    g.translate(0, -0.03, 0); // dessus des dalles à y = 0
    return g;
  }, [size]);
  const mat = useMemo(() => {
    const m = new THREE.MeshStandardMaterial({
      color: "#120c1c",
      roughness: 0.28,
      metalness: 0.2,
    });
    m.toneMapped = false; // couleurs disco franches (pas de délavage par le tone mapping)
    // la couleur de chaque dalle devient sa lumière propre (et non sa couleur de surface)
    m.onBeforeCompile = (sh) => {
      sh.fragmentShader = sh.fragmentShader.replace("#include <color_fragment>", "").replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
          #ifdef USE_COLOR
            totalEmissiveRadiance += vColor;
          #endif`,
      );
    };
    return m;
  }, []);

  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const d = new THREE.Object3D();
    const x0 = -((cols - 1) * size) / 2;
    for (let i = 0; i < n; i++) {
      const c = i % cols;
      const r = Math.floor(i / cols);
      d.position.set(x0 + c * size, 0, z0 + r * size);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
      m.setColorAt(i, new THREE.Color(0, 0, 0));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [cols, rows, size, z0, n]);

  const tmp = useMemo(() => new THREE.Color(), []);
  const mood = useMemo(() => new THREE.Color(), []);
  useFrame((_, dt) => {
    const m = ref.current;
    if (!m) return;
    moodColor(live.heat, "b", mood);
    const beat = Math.floor(live.beats);
    const ph = live.beats - beat;
    const pulse = Math.exp(-ph * 3.5);
    const bright = (0.5 + 0.3 * live.heat) * gain;
    const decay = Math.exp(-dt * 7);
    const g = glow.current;
    for (let i = 0; i < n; i++) {
      const on = tileLit(i % cols, Math.floor(i / cols), cols, rows, beat);
      g[i] = on ? 1 : g[i]! * decay;
      const k = (0.03 + 0.97 * g[i]! * (0.7 + 0.3 * pulse)) * bright;
      // les dalles prennent un peu la couleur de l'humeur de la salle
      m.setColorAt(i, tmp.copy(base[i]!).lerp(mood, 0.3).multiplyScalar(k));
    }
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });

  return <instancedMesh ref={ref} args={[geo, mat, n]} receiveShadow />;
}

/* -------------------------------------------------------- boule à facettes */
function useRoomEnv(): THREE.Texture | null {
  const gl = useThree((s) => s.gl);
  const tex = useMemo(() => {
    const pm = new THREE.PMREMGenerator(gl);
    const t = pm.fromScene(new RoomEnvironment(), 0.04).texture;
    pm.dispose();
    return t;
  }, [gl]);
  useEffect(() => () => tex.dispose(), [tex]);
  return tex;
}

export function MirrorBall({
  live,
  position = [0, 4.6, -2.5],
  radius = 0.75,
}: {
  live: ClubLive;
  position?: [number, number, number];
  radius?: number;
}) {
  const env = useRoomEnv();
  const spin = useRef<THREE.Group>(null);
  const facets = useRef<THREE.InstancedMesh>(null);
  const flare = useRef<THREE.Sprite>(null);
  const layout = useMemo(() => {
    const out: { pos: THREE.Vector3; q: THREE.Quaternion }[] = [];
    const rings = 16;
    const side = (Math.PI * radius) / rings;
    for (let i = 0; i < rings; i++) {
      const lat = -Math.PI / 2 + ((i + 0.5) / rings) * Math.PI;
      const ringR = Math.cos(lat) * radius;
      const count = Math.max(4, Math.round((2 * Math.PI * ringR) / side));
      for (let j = 0; j < count; j++) {
        const lon = (j / count) * Math.PI * 2 + (i % 2) * 0.1;
        const n = new THREE.Vector3(
          Math.cos(lat) * Math.cos(lon),
          Math.sin(lat),
          Math.cos(lat) * Math.sin(lon),
        );
        const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
        out.push({ pos: n.multiplyScalar(radius), q });
      }
    }
    return { items: out, side };
  }, [radius]);
  const count = layout.items.length;
  const geo = useMemo(
    () => new THREE.BoxGeometry(layout.side * 0.86, layout.side * 0.86, 0.025),
    [layout.side],
  );
  const mat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#e9e6f2",
        metalness: 1,
        roughness: 0.12,
        envMapIntensity: 1.6,
      }),
    [],
  );
  useEffect(() => {
    mat.envMap = env;
    mat.needsUpdate = true;
  }, [env, mat]);
  useEffect(() => {
    const m = facets.current;
    if (!m) return;
    const d = new THREE.Object3D();
    layout.items.forEach((f, i) => {
      d.position.copy(f.pos);
      d.quaternion.copy(f.q);
      d.updateMatrix();
      m.setMatrixAt(i, d.matrix);
      m.setColorAt(i, new THREE.Color("#ffffff"));
    });
    m.instanceMatrix.needsUpdate = true;
  }, [layout]);
  const flareTex = useMemo(() => {
    const c = document.createElement("canvas");
    c.width = c.height = 128;
    const ctx = c.getContext("2d")!;
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, "rgba(255,255,255,1)");
    g.addColorStop(0.15, "rgba(255,240,255,0.8)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
    // étoile à quatre branches
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.fillRect(62, 0, 4, 128);
    ctx.fillRect(0, 62, 128, 4);
    const t = new THREE.CanvasTexture(c);
    return t;
  }, []);
  useEffect(() => () => flareTex.dispose(), [flareTex]);

  const tmp = useMemo(() => new THREE.Color(), []);
  useFrame((_, dt) => {
    if (spin.current) spin.current.rotation.y += dt * (0.35 + 0.5 * live.heat);
    const m = facets.current;
    const ph = live.beats % 1;
    const pulse = Math.exp(-ph * 5);
    if (m) {
      // quelques facettes s'allument sur le temps (reflet d'un projecteur)
      const beat = Math.floor(live.beats);
      for (let i = 0; i < count; i++) {
        const spark = hash(i * 3 + beat * 17) > 0.93 ? 1 + 2.5 * pulse : 1;
        m.setColorAt(i, tmp.setScalar(spark));
      }
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    if (flare.current) {
      const s = radius * (1.4 + 1.6 * pulse);
      flare.current.scale.set(s, s, 1);
      (flare.current.material as THREE.SpriteMaterial).opacity = 0.25 + 0.6 * pulse;
      flare.current.material.rotation += dt * 0.6;
    }
  });

  return (
    <group position={position}>
      <mesh position={[0, 4, 0]}>
        <cylinderGeometry args={[0.012, 0.012, 8 - radius * 2, 6]} />
        <meshBasicMaterial color="#3a3348" />
      </mesh>
      <group ref={spin}>
        <mesh>
          <sphereGeometry args={[radius * 0.97, 32, 16]} />
          <meshBasicMaterial color="#0b0910" />
        </mesh>
        <instancedMesh ref={facets} args={[geo, mat, count]} />
      </group>
      <sprite ref={flare} position={[radius * 0.45, -radius * 0.3, radius * 0.9]}>
        <spriteMaterial
          map={flareTex}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          color="#ffd8ff"
        />
      </sprite>
      {/* la boule éclaire la piste de reflets colorés */}
      <pointLight color="#ff9ee6" intensity={6} distance={9} position={[0, -0.6, 0.6]} />
    </group>
  );
}

/* --------------------------------------------------------------- fumée */
let smokeTex: THREE.Texture | null = null;
/** Une volute de fumée (canevas) : plusieurs taches douces superposées, bords fondus. */
function smokeTexture(): THREE.Texture {
  if (smokeTex) return smokeTex;
  const c = document.createElement("canvas");
  c.width = c.height = 256;
  const ctx = c.getContext("2d")!;
  for (let i = 0; i < 26; i++) {
    const a = hash(i * 3.1) * Math.PI * 2;
    const r = hash(i * 7.7) * 70;
    const x = 128 + Math.cos(a) * r;
    const y = 128 + Math.sin(a) * r * 0.7;
    const s = 40 + hash(i * 1.3) * 60;
    const g = ctx.createRadialGradient(x, y, 0, x, y, s);
    g.addColorStop(0, "rgba(255,255,255,0.16)");
    g.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 256);
  }
  smokeTex = new THREE.CanvasTexture(c);
  return smokeTex;
}

/**
 * Fumée de boîte de nuit : des volutes qui dérivent lentement au ras de la piste, éclairées
 * par les couleurs disco (elles prennent la couleur des projecteurs, plus fort sur le temps).
 */
export function Haze({
  live,
  count = 26,
  spread = 9,
  depth = [-7, -0.5] as [number, number],
}: {
  live: ClubLive;
  count?: number;
  spread?: number;
  depth?: [number, number];
}) {
  const refs = useRef<(THREE.Sprite | null)[]>([]);
  const seeds = useMemo(
    () =>
      Array.from({ length: count }, (_, i) => ({
        x: (hash(i * 2.3) * 2 - 1) * spread,
        z: depth[0] + hash(i * 5.1) * (depth[1] - depth[0]),
        y: 0.15 + hash(i * 9.7) * 0.9,
        s: 3 + hash(i * 4.4) * 3.5,
        v: 0.08 + hash(i * 6.6) * 0.12,
        rot: hash(i * 8.8) * Math.PI * 2,
        col: new THREE.Color(DISCO[i % DISCO.length]!).lerp(new THREE.Color("#ffffff"), 0.35),
      })),
    [count, spread, depth],
  );
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const ph = live.beats % 1;
    const pulse = Math.exp(-ph * 3);
    refs.current.forEach((sp, i) => {
      if (!sp) return;
      const s = seeds[i]!;
      const x = ((s.x + t * s.v + spread) % (2 * spread)) - spread;
      sp.position.set(x, s.y + Math.sin(t * 0.3 + i) * 0.15, s.z);
      const m = sp.material as THREE.SpriteMaterial;
      m.rotation = s.rot + t * 0.04 * (i % 2 ? 1 : -1);
      // fondu aux bords pour que la volute qui reboucle n'apparaisse pas d'un coup
      const edge = Math.min(1, (spread - Math.abs(x)) / 2);
      m.opacity = edge * (0.1 + 0.06 * live.heat + 0.05 * pulse);
    });
  });
  const tex = smokeTexture();
  return (
    <group>
      {seeds.map((s, i) => (
        <sprite
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          scale={[s.s, s.s * 0.6, 1]}
          renderOrder={5}
        >
          <spriteMaterial
            map={tex}
            color={s.col}
            transparent
            depthWrite={false}
            blending={THREE.AdditiveBlending}
            opacity={0.3}
            fog={false}
          />
        </sprite>
      ))}
    </group>
  );
}

/* -------------------------------------------------- faisceaux volumétriques */
const beamVert = /* glsl */ `
  varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vColor;
  void main() {
    vH = uv.y;
    #ifdef USE_INSTANCING_COLOR
      vColor = instanceColor;
    #else
      vColor = vec3(1.0);
    #endif
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(position, 1.0);
    vN = normalize(normalMatrix * mat3(instanceMatrix) * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const beamFrag = /* glsl */ `
  uniform float uIntensity; varying float vH; varying vec3 vN; varying vec3 vV; varying vec3 vColor;
  void main() {
    float rim = pow(1.0 - abs(dot(vN, vV)), 1.4);
    float fade = smoothstep(0.0, 0.35, vH) * (0.2 + 0.8 * vH);
    float a = fade * (0.12 + 0.3 * (1.0 - rim)) * uIntensity;
    gl_FragColor = vec4(vColor * 1.4, a);
  }
`;

/**
 * Projecteurs de boîte : des cônes de lumière dans la fumée, qui balaient la salle et se
 * croisent ; plus intenses sur le temps et quand la salle danse.
 */
export function Beams({
  live,
  count = 6,
  width = 12,
  height = 7,
  z = -3,
}: {
  live: ClubLive;
  count?: number;
  width?: number;
  height?: number;
  z?: number;
}) {
  const ref = useRef<THREE.InstancedMesh>(null);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const geo = useMemo(() => {
    const g = new THREE.ConeGeometry(1.0, height + 1, 32, 1, true);
    g.translate(0, -(height + 1) / 2, 0);
    return g;
  }, [height]);
  const mat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: beamVert,
        fragmentShader: beamFrag,
        uniforms: { uIntensity: { value: 0.6 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [],
  );
  useEffect(() => {
    const m = ref.current;
    if (!m) return;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) m.setColorAt(i, c.set(DISCO[(i * 2) % DISCO.length]!));
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  }, [count]);
  useFrame(({ clock }) => {
    const m = ref.current;
    if (!m) return;
    const t = clock.elapsedTime * (0.45 + 0.35 * live.heat);
    for (let i = 0; i < count; i++) {
      const x = -width / 2 + (width * i) / Math.max(1, count - 1);
      dummy.position.set(x, height, z);
      dummy.rotation.set(0.35 + 0.2 * Math.sin(t * 0.7 + i), 0, Math.sin(t + i * 1.4) * 0.55);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
    const pulse = Math.exp(-(live.beats % 1) * 4);
    mat.uniforms.uIntensity!.value = 0.45 + 0.4 * live.heat + 0.45 * pulse;
  });
  return <instancedMesh ref={ref} args={[geo, mat, count]} frustumCulled={false} />;
}

/**
 * Lumières de la salle, communes aux pages : peu d'ambiance (on voit les contrastes), une
 * face chaude qui modèle les persos, deux contre-jours colorés qui dessinent leur silhouette,
 * et des projecteurs qui tournent au-dessus de la piste et passent sur eux en rythme.
 */
export function ClubLights({ live }: { live: ClubLive }) {
  const a = useRef<THREE.SpotLight>(null);
  const b = useRef<THREE.SpotLight>(null);
  const tA = useMemo(() => new THREE.Object3D(), []);
  const tB = useMemo(() => new THREE.Object3D(), []);
  const col = useMemo(() => new THREE.Color(), []);
  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const pulse = Math.exp(-(live.beats % 1) * 4);
    const bar = Math.floor(live.beats / 4);
    tA.position.set(Math.sin(t * 0.6) * 3, 0, Math.cos(t * 0.45) * 1.5 - 0.5);
    tB.position.set(Math.sin(t * 0.5 + 2) * 3, 0, Math.cos(t * 0.7 + 1) * 1.5 - 0.5);
    tA.updateMatrixWorld();
    tB.updateMatrixWorld();
    if (a.current) {
      a.current.intensity = 7 + 9 * pulse + 5 * live.heat;
      a.current.color.copy(col.set(DISCO[bar % DISCO.length]!));
    }
    if (b.current) {
      b.current.intensity = 7 + 9 * pulse + 5 * live.heat;
      b.current.color.copy(col.set(DISCO[(bar + 3) % DISCO.length]!));
    }
  });
  return (
    <>
      <hemisphereLight args={["#b9a6ff", "#14081f", 0.38]} />
      <directionalLight position={[2.5, 5, 6]} intensity={1.25} color="#ffe7d6" />
      <directionalLight position={[-5, 3.5, -5]} intensity={2.2} color="#22C3FF" />
      <directionalLight position={[5, 3, -5]} intensity={2} color="#FF4FB8" />
      <primitive object={tA} />
      <primitive object={tB} />
      <spotLight
        ref={a}
        position={[-3, 6.5, 2]}
        angle={0.42}
        penumbra={0.6}
        distance={16}
        decay={1.6}
        target={tA}
      />
      <spotLight
        ref={b}
        position={[3, 6.5, 2]}
        angle={0.42}
        penumbra={0.6}
        distance={16}
        decay={1.6}
        target={tB}
      />
    </>
  );
}

/* ------------------------------------------------------------ humeur */
/** Humeur de la salle selon l'ambiance (0..1) : calme (bleu nuit), chaud (violet, rose), feu. */
const MOODS = [
  { at: 0, a: "#1B2A8F", b: "#3A1C8C", c: "#0B5FA8" },
  { at: 0.45, a: "#7A1FD6", b: "#E0389C", c: "#2A7BFF" },
  { at: 0.75, a: "#E02E5A", b: "#FF8A00", c: "#C04DFF" },
  { at: 1, a: "#FF3D3D", b: "#FFC21F", c: "#FF4FB8" },
];
const tmpA = new THREE.Color();
const tmpB = new THREE.Color();
export function moodColor(heat: number, key: "a" | "b" | "c", out: THREE.Color): THREE.Color {
  const h = Math.max(0, Math.min(1, heat));
  let i = 0;
  while (i < MOODS.length - 2 && h > MOODS[i + 1]!.at) i++;
  const m0 = MOODS[i]!;
  const m1 = MOODS[i + 1]!;
  const t = (h - m0.at) / Math.max(1e-6, m1.at - m0.at);
  tmpA.set(m0[key]);
  tmpB.set(m1[key]);
  return out.copy(tmpA).lerp(tmpB, Math.max(0, Math.min(1, t)));
}

const skyVert = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const skyFrag = /* glsl */ `
  uniform vec3 uA; uniform vec3 uB; uniform vec3 uC; uniform float uT; uniform float uPulse; uniform float uHeat;
  varying vec2 vUv;
  float n2(vec2 p) { return sin(p.x) * sin(p.y); }
  void main() {
    vec2 p = vUv * vec2(3.0, 1.0);
    // nappes de couleur qui ondulent (aurore), plus vives et plus rapides quand ça chauffe
    float w = n2(p * 2.2 + vec2(uT * 0.12, uT * 0.05)) + 0.5 * n2(p * 4.1 - vec2(uT * 0.2, 0.0));
    vec3 col = mix(uA, uB, smoothstep(-0.8, 0.9, w + (vUv.x - 0.5)));
    col = mix(col, uC, smoothstep(0.4, 1.2, n2(p * 1.3 + uT * 0.07)) * 0.6);
    // halo de l'horizon, juste derrière la piste
    float horizon = exp(-pow((vUv.y - 0.06) * 7.0, 2.0));
    float fade = smoothstep(1.0, 0.05, vUv.y); // noir en haut
    vec3 c = col * (0.18 + 0.35 * uHeat) * fade + col * horizon * (0.5 + 0.6 * uPulse);
    gl_FragColor = vec4(c, 1.0);
  }
`;

/**
 * Le fond derrière la piste : un ciel en nappes de couleur, un mur d'égaliseur LED qui bat sur
 * la musique et l'horizon qui s'embrase sur le temps. Les couleurs suivent l'humeur de la salle
 * (`live.heat`) : bleu nuit au calme, violet et rose quand ça chauffe, rouge-orange au feu.
 */
export function ClubBackdrop({
  live,
  z = -11,
  width = 40,
}: {
  live: ClubLive;
  z?: number;
  width?: number;
}) {
  const sky = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: skyVert,
        fragmentShader: skyFrag,
        uniforms: {
          uA: { value: new THREE.Color() },
          uB: { value: new THREE.Color() },
          uC: { value: new THREE.Color() },
          uT: { value: 0 },
          uPulse: { value: 0 },
          uHeat: { value: 0 },
        },
        depthWrite: false,
        fog: false,
      }),
    [],
  );
  const bars = useRef<THREE.InstancedMesh>(null);
  const N = 56;
  const geo = useMemo(() => new THREE.BoxGeometry(1, 1, 0.1), []);
  const mat = useMemo(() => {
    const m = new THREE.MeshBasicMaterial({ toneMapped: false, fog: false });
    return m;
  }, []);
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const col = useMemo(() => new THREE.Color(), []);
  const heat = useRef(0);
  useFrame(({ clock }, dt) => {
    const t = clock.elapsedTime;
    heat.current += (live.heat - heat.current) * Math.min(1, dt * 0.8); // l'humeur change en douceur
    const h = heat.current;
    const ph = live.beats % 1;
    const pulse = Math.exp(-ph * 4);
    const u = sky.uniforms;
    moodColor(h, "a", u.uA!.value);
    moodColor(h, "b", u.uB!.value);
    moodColor(h, "c", u.uC!.value);
    u.uT!.value = t * (0.6 + 1.4 * h);
    u.uPulse!.value = pulse * (0.4 + 0.6 * h);
    u.uHeat!.value = h;
    const m = bars.current;
    if (!m) return;
    const lvl = live.level ?? 0.5;
    const step = width / N;
    for (let i = 0; i < N; i++) {
      const x = -width / 2 + (i + 0.5) * step;
      const centre = 1 - Math.abs(x) / (width / 2);
      const wob = 0.5 + 0.5 * Math.sin(i * 0.9 + t * (2 + 3 * h)) * Math.sin(i * 0.37 - t * 1.3);
      const hgt =
        0.3 + (0.6 + 2.6 * h) * (0.35 + 0.65 * lvl) * wob * (0.5 + centre) * (0.6 + 0.6 * pulse);
      dummy.position.set(x, hgt / 2 - 0.2, z + 0.5);
      dummy.scale.set(step * 0.62, hgt, 1);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
      moodColor(Math.min(1, h + 0.25 * (1 - centre)), i % 3 === 0 ? "c" : i % 2 ? "a" : "b", col);
      m.setColorAt(i, col.multiplyScalar(0.35 + 0.65 * (0.4 + 0.6 * pulse) * (0.5 + h)));
    }
    m.instanceMatrix.needsUpdate = true;
    if (m.instanceColor) m.instanceColor.needsUpdate = true;
  });
  return (
    <group>
      <mesh position={[0, 7, z]} material={sky} renderOrder={-10}>
        <planeGeometry args={[width * 1.6, 18]} />
      </mesh>
      <instancedMesh ref={bars} args={[geo, mat, N]} frustumCulled={false} />
    </group>
  );
}

/* --------------------------------------------- aura d'un perso très en forme */
/**
 * Autour d'un perso dont l'énergie perso est haute : un anneau qui s'ouvre au sol sur chaque
 * temps, des étincelles qui tournent et montent en spirale, une colonne de lumière à sa couleur.
 * `getLevel()` 0..1 (0 = rien) ; tout apparaît et disparaît en fondu.
 */
export function EnergyAura({
  color,
  getLevel,
  getBeats,
}: {
  color: string;
  getLevel: () => number;
  getBeats: () => number;
}) {
  const ring = useRef<THREE.Mesh>(null);
  const ring2 = useRef<THREE.Mesh>(null);
  const pillar = useRef<THREE.Mesh>(null);
  const sparks = useRef<THREE.InstancedMesh>(null);
  const S = 18;
  const dummy = useMemo(() => new THREE.Object3D(), []);
  const c = useMemo(() => new THREE.Color(color).lerp(new THREE.Color("#ffffff"), 0.25), [color]);
  const lvl = useRef(0);
  const pillarMat = useMemo(
    () =>
      new THREE.ShaderMaterial({
        vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `uniform vec3 uC; uniform float uA; varying vec2 vUv;
          void main(){ float a = (1.0 - vUv.y) * (1.0 - vUv.y) * uA; gl_FragColor = vec4(uC * 1.6, a); }`,
        uniforms: { uC: { value: c }, uA: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    [c],
  );
  useFrame((_, dt) => {
    lvl.current += (getLevel() - lvl.current) * Math.min(1, dt * 2.5);
    const L = lvl.current;
    const b = getBeats();
    const ph = ((b % 1) + 1) % 1;
    const visible = L > 0.02;
    [ring, ring2].forEach((r, k) => {
      const m = r.current;
      if (!m) return;
      m.visible = visible;
      const p = (ph + k * 0.5) % 1;
      m.scale.setScalar(0.5 + p * 1.6);
      (m.material as THREE.MeshBasicMaterial).opacity = L * (1 - p) * 0.9;
    });
    if (pillar.current) {
      pillar.current.visible = visible;
      pillarMat.uniforms.uA!.value = L * (0.35 + 0.35 * Math.exp(-ph * 4));
    }
    const m = sparks.current;
    if (!m) return;
    m.visible = visible;
    for (let i = 0; i < S; i++) {
      const prog = (b * 0.25 + i / S) % 1;
      const a = i * 2.4 + b * 1.2;
      const r = 0.55 + 0.15 * Math.sin(i + b);
      dummy.position.set(Math.cos(a) * r, 0.1 + prog * 2.2, Math.sin(a) * r);
      const sc = 0.035 * L * Math.sin(Math.PI * prog) * (1 + Math.exp(-ph * 5));
      dummy.scale.setScalar(sc);
      dummy.updateMatrix();
      m.setMatrixAt(i, dummy.matrix);
    }
    m.instanceMatrix.needsUpdate = true;
  });
  return (
    <group>
      <mesh ref={ring} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.55, 0.62, 48]} />
        <meshBasicMaterial
          color={c}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={ring2} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.02, 0]}>
        <ringGeometry args={[0.55, 0.6, 48]} />
        <meshBasicMaterial
          color={c}
          transparent
          depthWrite={false}
          blending={THREE.AdditiveBlending}
          toneMapped={false}
        />
      </mesh>
      <mesh ref={pillar} position={[0, 1.4, 0]} material={pillarMat}>
        <cylinderGeometry args={[0.45, 0.7, 2.8, 32, 1, true]} />
      </mesh>
      <instancedMesh ref={sparks} args={[undefined, undefined, S]} frustumCulled={false}>
        <sphereGeometry args={[1, 8, 6]} />
        <meshBasicMaterial color={c} toneMapped={false} />
      </instancedMesh>
    </group>
  );
}
