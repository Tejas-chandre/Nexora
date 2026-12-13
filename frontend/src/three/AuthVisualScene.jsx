/**
 * AuthVisualScene — quiet 3D companion for the auth split screen.
 * A small cluster of parts slowly drifting in formation. Deliberately
 * low-cost: no shadows, no postprocessing, capped dpr, frameloop pauses
 * when the tab is hidden.
 */

import { Canvas, useFrame } from '@react-three/fiber';
import { Environment, Lightformer, Float } from '@react-three/drei';
import { useRef } from 'react';
import useReducedMotion from '../hooks/useReducedMotion';
import { makeGearGeometry } from './gearGeometry.js';

const gearGeo = makeGearGeometry(12, 0.9, 0.2, 0.24);
const gearGeo2 = makeGearGeometry(9, 0.55, 0.15, 0.18);

function Cluster({ pointer, reduced }) {
  const world = useRef();
  const spin = useRef();
  const eased = useRef({ x: 0, y: 0 });
  const idle = useRef({ angle: 0 });
  useFrame((state, delta) => {
    if (!world.current || !spin.current || reduced) return;
    // Frame-rate independent smoothing so the motion stays jitter-free.
    const k = 1 - Math.pow(0.001, delta);
    const p = pointer.current;
    if (p.active && !reduced) {
      // Direct control: cursor X/Y drives rotation in every direction.
      eased.current.x += (state.pointer.x * 0.6 - eased.current.x) * k * 2;
      eased.current.y += (-state.pointer.y * 0.6 - eased.current.y) * k * 2;
      world.current.rotation.y = eased.current.x;
      world.current.rotation.x = eased.current.y;
    } else {
      // Idle: keep auto-rotating continuously when the pointer isn't moving.
      idle.current.angle += delta * 0.3;
      const tx = Math.sin(idle.current.angle) * 0.35;
      const ty = Math.cos(idle.current.angle * 0.6) * 0.2;
      eased.current.x += (tx - eased.current.x) * k * 1.5;
      eased.current.y += (ty - eased.current.y) * k * 1.5;
      world.current.rotation.y = eased.current.x;
      world.current.rotation.x = eased.current.y;
    }
    // Existing automatic animation preserved without conflict.
    spin.current.rotation.y += delta * 0.1;
    spin.current.rotation.x = Math.sin(state.clock.elapsedTime * 0.2) * 0.08;
  });
  return (
    <group ref={world}>
      <group ref={spin}>
        <Float speed={1.4} rotationIntensity={0.25} floatIntensity={0.7}>
          <mesh geometry={gearGeo} position={[0, 0.1, 0]}>
            <meshStandardMaterial color="#9fb0c3" metalness={0.9} roughness={0.32} />
          </mesh>
        </Float>
        <Float speed={1.8} rotationIntensity={0.3} floatIntensity={0.9}>
          <mesh geometry={gearGeo2} position={[1.5, -0.7, 0.4]}>
            <meshStandardMaterial color="#ffb224" metalness={0.75} roughness={0.3} />
          </mesh>
        </Float>
        <Float speed={1.2} rotationIntensity={0.2} floatIntensity={0.6}>
          <mesh position={[-1.5, -0.6, 0.3]} rotation={[Math.PI / 2, 0, 0]}>
            <torusGeometry args={[0.42, 0.13, 12, 36]} />
            <meshStandardMaterial color="#5b6b7d" metalness={0.85} roughness={0.38} />
          </mesh>
        </Float>
        <Float speed={1.6} rotationIntensity={0.3} floatIntensity={0.8}>
          <mesh position={[0.4, 1.2, -0.3]}>
            <boxGeometry args={[0.8, 0.5, 0.12]} />
            <meshStandardMaterial color="#5b6b7d" metalness={0.85} roughness={0.35} />
          </mesh>
        </Float>
      </group>
    </group>
  );
}

export default function AuthVisualScene() {
  const reduced = useReducedMotion();
  const pointer = useRef({ active: false });
  return (
    <div
      className="auth-visual-scene"
      aria-hidden="true"
      onPointerEnter={() => { pointer.current.active = true; }}
      onPointerLeave={() => { pointer.current.active = false; }}
    >
      <Canvas
        dpr={[1, 1.5]}
        camera={{ position: [0, 0, 6.2], fov: 50 }}
        gl={{ antialias: true, powerPreference: 'low-power' }}
      >
        <color attach="background" args={['#14181d']} />
        <ambientLight intensity={0.5} />
        <directionalLight position={[4, 6, 5]} intensity={1.3} />
        <directionalLight position={[-5, -2, -3]} intensity={0.4} color="#7cb8f5" />
        <Cluster pointer={pointer} reduced={reduced} />
        <Environment resolution={64}>
          <Lightformer intensity={1.8} position={[0, 4, 0]} rotation={[Math.PI / 2, 0, 0]} scale={[8, 8, 1]} color="#cfd8e3" />
          <Lightformer intensity={0.7} position={[4, 0, 0]} rotation={[0, -Math.PI / 2, 0]} scale={[5, 2, 1]} color="#ffb224" />
        </Environment>
      </Canvas>
    </div>
  );
}
