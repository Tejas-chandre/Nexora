/**
 * AssemblyScene — the landing-page 3D hero.
 *
 * Concept: an idle industrial environment where loose components — gears,
 * bearings, a shaft, bolts, a mounting plate — drift in space. Over the
 * first seconds each travels to its slot and locks in, one after another,
 * until a complete drivetrain stands assembled. Reads as: "scattered spare
 * parts become one working machine."
 *
 * Engineering notes:
 * - React Three Fiber + Drei only; choreography is a deterministic
 *   per-component ease driven in useFrame — no timeline library.
 * - Reflections are generated locally (Lightformer) — no network fetch,
 *   works fully offline.
 * - Rendering pauses when the hero scrolls off-screen (IntersectionObserver
 *   toggles the Canvas frameloop).
 * - Mobile: fewer components, no shadows, dpr capped at 1.5.
 * - prefers-reduced-motion: single static frame of the finished assembly
 *   (frameloop='demand').
 */

import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, ContactShadows } from '@react-three/drei';
import { useEffect, useMemo, useRef, useState } from 'react';
import * as THREE from 'three';
import useReducedMotion from '../hooks/useReducedMotion';
import { makeGearGeometry } from './gearGeometry.js';

/* ── Geometry (module-level, built once) ──────────────────────────────── */

const GEO = {
  gearBig: makeGearGeometry(14, 1.15, 0.22, 0.26),
  gearMid: makeGearGeometry(11, 0.8, 0.18, 0.22),
  gearSmall: makeGearGeometry(8, 0.52, 0.14, 0.18),
};

/* ── Materials (JSX fragments, reused by reference) ───────────────────── */

const steel = (rough = 0.32) => (
  <meshStandardMaterial color="#9fb0c3" metalness={0.92} roughness={rough} />
);
const darkSteel = <meshStandardMaterial color="#5b6b7d" metalness={0.88} roughness={0.38} />;
const amberMetal = <meshStandardMaterial color="#ffb224" metalness={0.75} roughness={0.28} />;
const brass = <meshStandardMaterial color="#c9974a" metalness={0.85} roughness={0.3} />;

/* ── Component meshes ─────────────────────────────────────────────────── */

function GearMesh({ geo, material, hubR = 0.2, ...props }) {
  return (
    <group {...props}>
      <mesh geometry={geo} castShadow receiveShadow>
        {material}
      </mesh>
      <mesh>
        <cylinderGeometry args={[hubR, hubR, 0.6, 20]} />
        {darkSteel}
      </mesh>
    </group>
  );
}

function BearingMesh({ scale = 1 }) {
  const balls = useMemo(() => {
    const arr = [];
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      arr.push([Math.cos(a) * 0.34, Math.sin(a) * 0.34]);
    }
    return arr;
  }, []);
  return (
    <group scale={scale}>
      <mesh castShadow receiveShadow rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.5, 0.14, 14, 40]} />
        {steel(0.25)}
      </mesh>
      <mesh rotation={[Math.PI / 2, 0, 0]}>
        <torusGeometry args={[0.22, 0.09, 12, 32]} />
        {darkSteel}
      </mesh>
      {balls.map(([x, y], i) => (
        <mesh key={i} position={[x, y, 0]}>
          <sphereGeometry args={[0.09, 12, 12]} />
          {brass}
        </mesh>
      ))}
    </group>
  );
}

function ShaftMesh({ length = 4.6, radius = 0.15 }) {
  return (
    <group>
      <mesh castShadow receiveShadow rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius, radius, length, 24]} />
        {steel(0.22)}
      </mesh>
      <mesh position={[length / 2 + 0.05, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius * 1.6, radius * 1.6, 0.1, 24]} />
        {darkSteel}
      </mesh>
      <mesh position={[-length / 2 - 0.05, 0, 0]} rotation={[0, 0, Math.PI / 2]}>
        <cylinderGeometry args={[radius * 1.6, radius * 1.6, 0.1, 24]} />
        {darkSteel}
      </mesh>
    </group>
  );
}

function BoltMesh({ scale = 1 }) {
  return (
    <group scale={scale}>
      <mesh castShadow>
        <cylinderGeometry args={[0.09, 0.09, 0.42, 12]} />
        {steel(0.3)}
      </mesh>
      <mesh position={[0, 0.24, 0]}>
        <cylinderGeometry args={[0.16, 0.16, 0.12, 6]} />
        {darkSteel}
      </mesh>
    </group>
  );
}

function PlateMesh({ w = 3.4, h = 1.1 }) {
  return (
    <mesh castShadow receiveShadow>
      <boxGeometry args={[w, h, 0.12]} />
      {darkSteel}
    </mesh>
  );
}

/* ── The part manifest ────────────────────────────────────────────────── */
/* scattered: world position + rotation while floating                     */
/* docked:    position + rotation in the finished assembly                 */

const PARTS = [
  {
    key: 'gear-big',
    node: <GearMesh geo={GEO.gearBig} material={steel(0.3)} hubR={0.26} />,
    scattered: { pos: [-5.2, 2.3, -1.2], rot: [0.4, 0.7, 0] },
    docked: { pos: [0, 0, 0.9], rot: [0, 0, 0] },
  },
  {
    key: 'gear-mid-a',
    node: <GearMesh geo={GEO.gearMid} material={amberMetal} hubR={0.2} />,
    scattered: { pos: [5.4, 2.6, -0.8], rot: [0.6, 0.2, 0.5] },
    docked: { pos: [1.5, 0.35, 0.55], rot: [0, 0, 0.35] },
  },
  {
    key: 'gear-mid-b',
    node: <GearMesh geo={GEO.gearMid} material={steel(0.35)} hubR={0.2} />,
    scattered: { pos: [-4.8, -2.7, 0.6], rot: [0.3, 0.9, 0.2] },
    docked: { pos: [-1.45, -0.3, 0.55], rot: [0, 0, 0.2] },
  },
  {
    key: 'gear-small',
    node: <GearMesh geo={GEO.gearSmall} material={brass} hubR={0.14} />,
    scattered: { pos: [3.9, -2.9, -1.4], rot: [0.8, 0.4, 0.3] },
    docked: { pos: [0.7, 1.15, 0.2], rot: [0, 0, 0.8] },
  },
  {
    key: 'bearing-a',
    node: (
      <group rotation={[0, Math.PI / 2, 0]}>
        <BearingMesh scale={0.9} />
      </group>
    ),
    scattered: { pos: [-6.1, -0.6, -2.2], rot: [0.5, 0.5, 0.6] },
    docked: { pos: [-2.05, 0, 0], rot: [0, 0, 0] },
  },
  {
    key: 'bearing-b',
    node: (
      <group rotation={[0, Math.PI / 2, 0]}>
        <BearingMesh scale={0.9} />
      </group>
    ),
    scattered: { pos: [6.3, 0.8, -1.8], rot: [0.7, 0.3, 0.4] },
    docked: { pos: [2.05, 0, 0], rot: [0, 0, 0] },
  },
  {
    key: 'shaft',
    node: <ShaftMesh length={4.6} radius={0.15} />,
    scattered: { pos: [0.5, 5.4, -2.6], rot: [0.9, 0.2, 0.4] },
    docked: { pos: [0, 0, 0], rot: [0, 0, 0] },
  },
  {
    key: 'plate',
    node: (
      <group rotation={[Math.PI / 2, 0, 0]}>
        <PlateMesh w={3.4} h={1.1} />
      </group>
    ),
    scattered: { pos: [-3.4, 4.6, -3], rot: [0.4, 0.6, 0.2] },
    docked: { pos: [0, -1.35, -0.1], rot: [0, 0, 0] },
  },
  {
    key: 'bolt-a',
    node: <BoltMesh scale={1.1} />,
    scattered: { pos: [2.9, 4.4, -1.6], rot: [0.6, 0.4, 0.8] },
    docked: { pos: [-1.45, -1.35, 0.28], rot: [0, 0, 0] },
  },
  {
    key: 'bolt-b',
    node: <BoltMesh scale={1.1} />,
    scattered: { pos: [-2.6, -4.6, -1.4], rot: [0.3, 0.7, 0.5] },
    docked: { pos: [1.45, -1.35, 0.28], rot: [0, 0, 0] },
  },
];

/* ── Docking choreography ─────────────────────────────────────────────── */

const EASE = (t) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const DUR = 2.6;

/**
 * One component: floats at its scattered pose (bob + independent rotation),
 * then eases to its docked slot during [start, start + DUR] seconds. After
 * docking it inherits the core group's slow rotation.
 */
function DockingPart({ index, start, scattered, docked, children }) {
  const ref = useRef();
  const clock = useRef(0);

  useFrame((state, delta) => {
    if (!ref.current) return;
    clock.current += delta;
    const t = clock.current;
    const local = Math.min(Math.max((t - start) / DUR, 0), 1);
    const e = EASE(local);

    const bob = Math.sin(t * 0.9 + index * 1.7) * 0.14;
    ref.current.position.set(
      scattered.pos[0] + (docked.pos[0] - scattered.pos[0]) * e,
      scattered.pos[1] + bob * (1 - e) + (docked.pos[1] - scattered.pos[1]) * e,
      scattered.pos[2] + (docked.pos[2] - scattered.pos[2]) * e
    );

    // Independent wobble fades as the part locks in
    const wob = (1 - e) * 0.35;
    ref.current.rotation.set(
      scattered.rot[0] * (1 - e) + docked.rot[0] + wob * 0.6,
      scattered.rot[1] * (1 - e) + docked.rot[1] + t * 0.12 * (1 - e),
      scattered.rot[2] * (1 - e) + docked.rot[2] + wob
    );
  });

  return <group ref={ref}>{children}</group>;
}

/* ── Scene content ────────────────────────────────────────────────────── */

function SceneContent({ reduced, isMobile }) {
  const world = useRef();
  const core = useRef();
  const pointerEased = useRef({ x: 0, y: 0 });

  useFrame((state, delta) => {
    // Whole-scene mouse parallax (frame-rate independent easing)
    if (world.current) {
      const k = 1 - Math.pow(0.001, delta);
      pointerEased.current.x += (state.pointer.x - pointerEased.current.x) * k;
      pointerEased.current.y += (state.pointer.y - pointerEased.current.y) * k;
      world.current.rotation.y = pointerEased.current.x * 0.12;
      world.current.rotation.x = -pointerEased.current.y * 0.07;
    }
    // Finished assembly keeps a slow, machine-like turn
    if (core.current) core.current.rotation.z += delta * 0.14;
  });

  // Docking schedule; reduced motion renders the finished state only
  const t0 = 1.2;
  const stagger = isMobile ? 0.55 : 0.42;
  const parts = isMobile ? PARTS.slice(0, 7) : PARTS;

  return (
    <>
      <color attach="background" args={['#14181d']} />
      <fog attach="fog" args={['#14181d', 9, 22]} />

      <ambientLight intensity={0.35} />
      <directionalLight
        position={[6, 8, 5]}
        intensity={1.6}
        castShadow={!isMobile}
        shadow-mapSize={[1024, 1024]}
        shadow-camera-left={-8}
        shadow-camera-right={8}
        shadow-camera-top={8}
        shadow-camera-bottom={-8}
      />
      <directionalLight position={[-7, 3, -4]} intensity={0.5} color="#7cb8f5" />
      <pointLight position={[0, -3, 4]} intensity={18} distance={12} color="#ffb224" />

      <group ref={world}>
        <group ref={core}>
          {parts.map((p, i) =>
            reduced ? (
              // Finished assembly, single static frame
              <group
                key={p.key}
                position={p.docked.pos}
                rotation={p.docked.rot}
              >
                {p.node}
              </group>
            ) : (
              <DockingPart
                key={p.key}
                index={i}
                start={t0 + i * stagger}
                scattered={p.scattered}
                docked={p.docked}
              >
                {p.node}
              </DockingPart>
            )
          )}
        </group>
      </group>

      <ContactShadows
        position={[0, -3.4, 0]}
        opacity={0.42}
        scale={22}
        blur={2.6}
        far={6}
        color="#000000"
      />

      <Environment resolution={128}>
        <Lightformer intensity={2.2} position={[0, 5, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[10, 10, 1]} color="#cfd8e3" />
        <Lightformer intensity={0.9} position={[-5, 1, -1]} rotation={[0, Math.PI / 2, 0]} scale={[6, 2, 1]} color="#7cb8f5" />
        <Lightformer intensity={0.8} position={[5, -1, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[6, 2, 1]} color="#ffb224" />
      </Environment>
    </>
  );
}

/* ── Exported hero wrapper ────────────────────────────────────────────── */

export default function AssemblyScene() {
  const reduced = useReducedMotion();
  const [isMobile, setIsMobile] = useState(
    () => window.matchMedia?.('(max-width: 760px)').matches ?? false
  );
  const [visible, setVisible] = useState(true);
  const wrapRef = useRef(null);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 760px)');
    const onMq = (e) => setIsMobile(e.matches);
    mq.addEventListener('change', onMq);
    return () => mq.removeEventListener('change', onMq);
  }, []);

  // Pause rendering when the hero scrolls out of view
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(
      ([entry]) => setVisible(entry.isIntersecting),
      { threshold: 0.02 }
    );
    io.observe(el);
    return () => io.disconnect();
  }, []);

  return (
    <div ref={wrapRef} className="hero-3d" aria-hidden="true">
      <Canvas
        frameloop={visible ? (reduced ? 'demand' : 'always') : 'never'}
        dpr={[1, isMobile ? 1.5 : 1.75]}
        camera={{ position: [0, 0.6, 8.2], fov: 42 }}
        shadows={!isMobile}
        gl={{ antialias: true, powerPreference: 'high-performance' }}
      >
        <SceneContent reduced={reduced} isMobile={isMobile} />
      </Canvas>
    </div>
  );
}
