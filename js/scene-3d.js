import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createDroneScene(container, onSelectPart) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0b1120);
  scene.fog = new THREE.FogExp2(0x0b1120, 0.045);

  const camera = new THREE.PerspectiveCamera(45, 1, 0.1, 100);
  camera.position.set(7.5, 5.2, 7.8);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.07;
  controls.minDistance = 3.2;
  controls.maxDistance = 18;
  controls.target.set(0, 0.2, 0);

  scene.add(new THREE.AmbientLight(0xffffff, 0.65));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.15);
  dirLight.position.set(8, 12, 6);
  scene.add(dirLight);
  const rimLight = new THREE.DirectionalLight(0x38bdf8, 0.55);
  rimLight.position.set(-8, 4, -8);
  scene.add(rimLight);

  const grid = new THREE.GridHelper(22, 22, 0x1e293b, 0x131c31);
  grid.position.y = -1.6;
  scene.add(grid);

  const droneGroup = new THREE.Group();
  scene.add(droneGroup);

  const partMeshes = [];
  const explodeOffsets = new Map();
  const basePositions = new Map();

  function registerPart(obj, partId, explodeY = 0) {
    obj.userData.partId = partId;
    obj.traverse(child => {
      if (child.isMesh) {
        child.userData.partId = partId;
        partMeshes.push(child);
      }
    });
    basePositions.set(obj, obj.position.clone());
    explodeOffsets.set(obj, explodeY);
    droneGroup.add(obj);
    return obj;
  }

  // Рама 10"
  const frameGroup = new THREE.Group();
  const carbonMat = new THREE.MeshStandardMaterial({ color: 0x273043, roughness: 0.55, metalness: 0.35 });
  const standoffMat = new THREE.MeshStandardMaterial({ color: 0x94a3b8, metalness: 0.8, roughness: 0.3 });

  frameGroup.add(new THREE.Mesh(new THREE.BoxGeometry(2.0, 0.14, 3.4), carbonMat.clone()));
  const armGeo = new THREE.BoxGeometry(0.36, 0.14, 8.3);
  const arm1 = new THREE.Mesh(armGeo, carbonMat.clone());
  arm1.rotation.y = Math.PI / 4;
  const arm2 = new THREE.Mesh(armGeo, carbonMat.clone());
  arm2.rotation.y = -Math.PI / 4;
  frameGroup.add(arm1, arm2);

  const standoffGeo = new THREE.CylinderGeometry(0.08, 0.08, 1.05, 10);
  [[-0.8, 0.52, -1.45], [0.8, 0.52, -1.45], [-0.8, 0.52, 1.45], [0.8, 0.52, 1.45]].forEach(([x, y, z]) => {
    const s = new THREE.Mesh(standoffGeo, standoffMat);
    s.position.set(x, y, z);
    frameGroup.add(s);
  });

  const topPlate = new THREE.Mesh(new THREE.BoxGeometry(1.9, 0.1, 3.2), carbonMat.clone());
  topPlate.position.set(0, 1.05, 0);
  frameGroup.add(topPlate);
  registerPart(frameGroup, 'frame', -0.45);

  // Мотори та пропелери
  const motorPos = [[2.85, 0.25, 2.85], [-2.85, 0.25, 2.85], [2.85, 0.25, -2.85], [-2.85, 0.25, -2.85]];
  const motorsGroup = new THREE.Group();
  const propsGroup = new THREE.Group();
  const motorMat = new THREE.MeshStandardMaterial({ color: 0x64748b, metalness: 0.8, roughness: 0.25 });
  const propMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, transparent: true, opacity: 0.82 });

  motorPos.forEach(([x, y, z]) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.38, 20), motorMat.clone());
    m.position.set(x, y, z);
    motorsGroup.add(m);

    const pHub = new THREE.Group();
    pHub.position.set(x, y + 0.24, z);
    const bladeGeo = new THREE.BoxGeometry(2.45, 0.03, 0.2);
    const b1 = new THREE.Mesh(bladeGeo, propMat.clone());
    const b2 = new THREE.Mesh(bladeGeo, propMat.clone());
    b2.rotation.y = Math.PI / 2;
    pHub.add(b1, b2);
    pHub.rotation.y = Math.random() * Math.PI;
    propsGroup.add(pHub);
  });
  registerPart(motorsGroup, 'motors', 0.15);
  registerPart(propsGroup, 'props', 0.95);

  // Електроніка
  const esc = new THREE.Mesh(new THREE.BoxGeometry(1.15, 0.16, 1.15), new THREE.MeshStandardMaterial({ color: 0x10b981, roughness: 0.4 }));
  esc.position.set(0, 0.22, 0.1);
  registerPart(esc, 'esc', 0.25);

  const fc = new THREE.Mesh(new THREE.BoxGeometry(1.05, 0.14, 1.05), new THREE.MeshStandardMaterial({ color: 0x3b82f6, roughness: 0.4 }));
  fc.position.set(0, 0.46, 0.1);
  registerPart(fc, 'fc', 0.75);

  const rx = new THREE.Mesh(new THREE.BoxGeometry(0.55, 0.12, 0.45), new THREE.MeshStandardMaterial({ color: 0xa855f7, roughness: 0.45 }));
  rx.position.set(0, 0.22, 1.2);
  registerPart(rx, 'rx', 0.45);

  const vtxMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.35, metalness: 0.4 });
  const vtx = new THREE.Mesh(new THREE.BoxGeometry(0.95, 0.28, 0.85), vtxMat);
  vtx.position.set(0, 0.32, -1.05);
  registerPart(vtx, 'vtx', 0.65);

  const camMat = new THREE.MeshStandardMaterial({ color: 0xef4444, roughness: 0.35 });
  const cam = new THREE.Mesh(new THREE.BoxGeometry(0.65, 0.55, 0.5), camMat);
  cam.position.set(0, 0.42, 1.62);
  registerPart(cam, 'camera', 0.3);

  // Антени
  const antGroup = new THREE.Group();
  const antMat = new THREE.MeshStandardMaterial({ color: 0xe2e8f0, metalness: 0.6, roughness: 0.3 });
  const ant1 = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 1.15, 12), antMat.clone());
  ant1.position.set(0, 1.35, -1.35);
  const tip1 = new THREE.Mesh(new THREE.SphereGeometry(0.16, 16, 16), new THREE.MeshStandardMaterial({ color: 0xf97316 }));
  tip1.position.set(0, 1.93, -1.35);
  antGroup.add(ant1, tip1);

  const ant2Group = new THREE.Group();
  const ant2 = new THREE.Mesh(new THREE.CylinderGeometry(0.055, 0.055, 1.1, 12), antMat.clone());
  ant2.position.set(0.32, 1.33, -1.38);
  ant2.rotation.z = -0.25;
  const tip2 = new THREE.Mesh(new THREE.SphereGeometry(0.14, 16, 16), new THREE.MeshStandardMaterial({ color: 0x38bdf8 }));
  tip2.position.set(0.45, 1.87, -1.38);
  ant2Group.add(ant2, tip2);
  ant2Group.visible = false;
  antGroup.add(ant2Group);
  registerPart(antGroup, 'antenna', 1.15);

  // LiPo зверху + конденсатор
  const lipo = new THREE.Mesh(new THREE.BoxGeometry(1.35, 0.72, 2.2), new THREE.MeshStandardMaterial({ color: 0x06b6d4, roughness: 0.4 }));
  lipo.position.set(0, 1.46, 0.05);
  registerPart(lipo, 'lipo', 1.45);

  const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.55, 16), new THREE.MeshStandardMaterial({ color: 0x14b8a6, roughness: 0.35 }));
  cap.rotation.x = Math.PI / 2;
  cap.position.set(0.62, 0.25, -0.55);
  registerPart(cap, 'capacitor', 0.35);

  // Клік по деталі
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  let downX = 0, downY = 0;

  renderer.domElement.addEventListener('pointerdown', (e) => {
    downX = e.clientX;
    downY = e.clientY;
  });
  renderer.domElement.addEventListener('pointerup', (e) => {
    if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
    const rect = renderer.domElement.getBoundingClientRect();
    pointer.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
    pointer.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
    raycaster.setFromCamera(pointer, camera);
    const hits = raycaster.intersectObjects(partMeshes, false);
    if (hits.length > 0 && hits[0].object.userData.partId) {
      onSelectPart?.(hits[0].object.userData.partId);
    }
  });

  let exploded = false;
  let currentMode = 'analog';
  let selectedId = null;

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  function update() {
    propsGroup.children.forEach((p, idx) => {
      p.rotation.y += idx % 2 === 0 ? 0.04 : -0.04;
    });
    basePositions.forEach((basePos, obj) => {
      const targetY = basePos.y + (exploded ? (explodeOffsets.get(obj) || 0) : 0);
      obj.position.y += (targetY - obj.position.y) * 0.1;
    });
    controls.update();
    renderer.render(scene, camera);
  }

  return {
    resize,
    update,
    setMode(mode) {
      currentMode = mode;
      const isDigital = mode === 'digital';
      vtxMat.color.setHex(isDigital ? 0x38bdf8 : 0xf59e0b);
      camMat.color.setHex(isDigital ? 0x0ea5e9 : 0xef4444);
      ant2Group.visible = isDigital;
      this.highlightPart(selectedId);
    },
    toggleExplode() {
      exploded = !exploded;
      return exploded;
    },
    resetCamera() {
      camera.position.set(7.5, 5.2, 7.8);
      controls.target.set(0, 0.2, 0);
      controls.update();
    },
    highlightPart(partId) {
      selectedId = partId;
      partMeshes.forEach(mesh => {
        if (!mesh.material.emissive) return;
        if (partId && mesh.userData.partId === partId) {
          mesh.material.emissive.setHex(currentMode === 'digital' ? 0x0c4a6e : 0x78350f);
        } else {
          mesh.material.emissive.setHex(0x000000);
        }
      });
    }
  };
}
