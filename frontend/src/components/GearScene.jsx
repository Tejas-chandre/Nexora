import { useEffect, useRef } from 'react';
import * as THREE from 'three';

export default function GearScene({ className }) {
  const mountRef = useRef(null);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(45, mount.clientWidth / mount.clientHeight, 0.1, 100);
    camera.position.set(0, 0.6, 5.2);

    const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.setSize(mount.clientWidth, mount.clientHeight);
    mount.appendChild(renderer.domElement);

    const ambient = new THREE.AmbientLight(0xffffff, 0.75);
    const key = new THREE.DirectionalLight(0xffffff, 2.1);
    key.position.set(3, 4, 5);
    const rim = new THREE.DirectionalLight(0x0891b2, 1.2);
    rim.position.set(-4, -2, -3);
    const fill = new THREE.DirectionalLight(0x94a3b8, 0.5);
    fill.position.set(-3, 2, 4);
    scene.add(ambient, key, rim, fill);

    // --- gear: ring + teeth + hub + spokes ---
    const gear = new THREE.Group();
    const accent = new THREE.MeshStandardMaterial({ color: 0x0891b2, metalness: 0.5, roughness: 0.4, emissive: 0x0e7490, emissiveIntensity: 0.15 });
    const steel = new THREE.MeshStandardMaterial({ color: 0x475569, metalness: 0.85, roughness: 0.28 });

    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.15, 0.22, 20, 64), accent);
    gear.add(ring);

    const teeth = new THREE.Group();
    const toothGeo = new THREE.BoxGeometry(0.34, 0.34, 0.5);
    for (let i = 0; i < 12; i++) {
      const t = new THREE.Mesh(toothGeo, accent);
      const a = (i / 12) * Math.PI * 2;
      t.position.set(Math.cos(a) * 1.55, Math.sin(a) * 1.55, 0);
      t.rotation.z = a;
      teeth.add(t);
    }
    gear.add(teeth);

    const hub = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.42, 0.55, 32), steel);
    hub.rotation.x = Math.PI / 2;
    gear.add(hub);

    const spokes = new THREE.Group();
    const spokeGeo = new THREE.BoxGeometry(0.16, 2.0, 0.3);
    for (let i = 0; i < 5; i++) {
      const s = new THREE.Mesh(spokeGeo, steel);
      s.rotation.z = (i / 5) * Math.PI * 2;
      spokes.add(s);
    }
    gear.add(spokes);

    const axle = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 3.4, 20), steel);
    axle.rotation.x = Math.PI / 2;
    gear.add(axle);
    scene.add(gear);

    // --- orbiting part pins (bolts) on a ring around the gear ---
    const pins = new THREE.Group();
    const pinGeo = new THREE.CapsuleGeometry(0.11, 0.4, 6, 12);
    for (let i = 0; i < 6; i++) {
      const p = new THREE.Mesh(pinGeo, accent.clone());
      p.material.color.setHSL(0.52 + i * 0.02, 0.7, 0.4 + i * 0.03);
      const a = (i / 6) * Math.PI * 2;
      p.userData = { angle: a, radius: 2.6, y: Math.sin(a * 2) * 0.3, speed: 0.25 + i * 0.03 };
      pins.add(p);
    }
    scene.add(pins);

    // --- particle field ---
    const starCount = 300;
    const pos = new Float32Array(starCount * 3);
    for (let i = 0; i < starCount; i++) {
      const r = 4 + Math.random() * 4;
      const th = Math.random() * Math.PI * 2;
      const ph = Math.acos(2 * Math.random() - 1);
      pos[i * 3] = r * Math.sin(ph) * Math.cos(th);
      pos[i * 3 + 1] = r * Math.sin(ph) * Math.sin(th) * 0.6;
      pos[i * 3 + 2] = r * Math.cos(ph) - 2;
    }
    const starGeo = new THREE.BufferGeometry();
    starGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const stars = new THREE.Points(starGeo, new THREE.PointsMaterial({ color: 0x0e7490, size: 0.05, transparent: true, opacity: 0.6 }));
    scene.add(stars);

    let raf = 0;
    let mx = 0, my = 0;
    const onMove = (e) => {
      mx = (e.clientX / window.innerWidth - 0.5) * 0.5;
      my = (e.clientY / window.innerHeight - 0.5) * 0.5;
    };
    window.addEventListener('mousemove', onMove);

    const clock = new THREE.Clock();
    const tick = () => {
      const t = clock.getElapsedTime();
      gear.rotation.z = t * 0.5;
      gear.rotation.x = 0.25 + Math.sin(t * 0.4) * 0.15 + my * 0.4;
      gear.rotation.y = Math.cos(t * 0.3) * 0.3 + mx * 0.6;
      gear.position.y = Math.sin(t * 0.8) * 0.12;

      pins.children.forEach((p, i) => {
        const u = p.userData;
        const a = u.angle + t * u.speed;
        p.position.set(Math.cos(a) * u.radius, u.y + Math.sin(t + i) * 0.2, Math.sin(a) * u.radius * 0.5);
        p.rotation.x = t * 0.8 + i;
      });

      stars.rotation.y = t * 0.03;
      camera.position.x += (mx * 1.2 - camera.position.x) * 0.04;
      camera.position.y += (my * 0.8 + 0.6 - camera.position.y) * 0.04;
      camera.lookAt(0, 0, 0);

      renderer.render(scene, camera);
      raf = requestAnimationFrame(tick);
    };
    tick();

    const onResize = () => {
      camera.aspect = mount.clientWidth / mount.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(mount.clientWidth, mount.clientHeight);
    };
    window.addEventListener('resize', onResize);

    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('resize', onResize);
      renderer.dispose();
      mount.removeChild(renderer.domElement);
      scene.traverse((o) => {
        if (o.geometry) o.geometry.dispose();
        if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => m.dispose());
      });
    };
  }, []);

  return <div ref={mountRef} className={className} />;
}
