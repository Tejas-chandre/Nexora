/**
 * Shared procedural gear geometry builder, memoised per parameter set so
 * multiple scenes reuse the same geometry instances.
 */
import * as THREE from 'three';

const cache = new Map();

export function makeGearGeometry(teeth, radius, toothDepth, thickness) {
  const key = `${teeth}:${radius}:${toothDepth}:${thickness}`;
  if (cache.has(key)) return cache.get(key);

  const shape = new THREE.Shape();
  const inner = radius - toothDepth;
  const step = (Math.PI * 2) / teeth;
  for (let i = 0; i < teeth; i++) {
    const a0 = i * step;
    const a1 = a0 + step * 0.38;
    const a2 = a0 + step * 0.5;
    const a3 = a0 + step * 0.88;
    if (i === 0) shape.moveTo(Math.cos(a0) * inner, Math.sin(a0) * inner);
    shape.absarc(0, 0, inner, a0, a1, false);
    shape.lineTo(Math.cos(a1) * radius, Math.sin(a1) * radius);
    shape.absarc(0, 0, radius, a1, a2, false);
    shape.lineTo(Math.cos(a2) * inner, Math.sin(a2) * inner);
    shape.absarc(0, 0, inner, a2, a3, false);
  }
  shape.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, radius * 0.22, 0, Math.PI * 2, true);
  shape.holes.push(hole);

  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thickness,
    bevelEnabled: true,
    bevelThickness: 0.02,
    bevelSize: 0.02,
    bevelSegments: 1,
    curveSegments: 6,
  });
  geo.center();
  cache.set(key, geo);
  return geo;
}
