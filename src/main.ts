import * as THREE from 'three';

// Placeholder scene. This file will be replaced by the real game entry point.
const container = document.getElementById('app');
if (!container) {
  throw new Error('Missing #app container');
}

const renderer = new THREE.WebGLRenderer({ antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.xr.enabled = true;
container.appendChild(renderer.domElement);

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x05060a);

const camera = new THREE.PerspectiveCamera(70, window.innerWidth / window.innerHeight, 0.1, 100);
camera.position.set(0, 1.6, 3);

const hemi = new THREE.HemisphereLight(0xbfd8ff, 0x202030, 1.2);
scene.add(hemi);

const box = new THREE.Mesh(
  new THREE.BoxGeometry(1, 1, 1),
  new THREE.MeshStandardMaterial({ color: 0x3aa7ff, roughness: 0.4, metalness: 0.2 }),
);
box.position.set(0, 1.5, -2);
scene.add(box);

window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

renderer.setAnimationLoop((time: number) => {
  box.rotation.x = time / 1500;
  box.rotation.y = time / 1000;
  renderer.render(scene, camera);
});

(window as unknown as { __game: { ready: boolean } }).__game = { ready: true };
