import * as THREE from 'three';

export function createFlightSim(container, hudEl) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x090f1d);
  scene.fog = new THREE.FogExp2(0x090f1d, 0.03);

  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 150);
  camera.position.set(0, 4.2, -9.5);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 0.7));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.2);
  dirLight.position.set(10, 16, 8);
  scene.add(dirLight);

  const grid = new THREE.GridHelper(60, 60, 0x1e3a5f, 0x111b2e);
  grid.position.y = -1.6;
  scene.add(grid);

  // Орієнтир — кільце для прольоту
  const gate = new THREE.Mesh(
    new THREE.TorusGeometry(2.4, 0.14, 14, 40),
    new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 })
  );
  gate.position.set(0, 1.8, 14);
  scene.add(gate);

  // Модель дрона для симулятора
  const drone = new THREE.Group();
  const body = new THREE.Mesh(
    new THREE.BoxGeometry(1.6, 0.32, 2.8),
    new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 })
  );
  const nose = new THREE.Mesh(
    new THREE.BoxGeometry(0.7, 0.22, 0.6),
    new THREE.MeshStandardMaterial({ color: 0x22c55e })
  );
  nose.position.set(0, 0.12, 1.45);
  drone.add(body, nose);

  const props = [];
  const propGeo = new THREE.BoxGeometry(2.2, 0.04, 0.2);
  const propMat = new THREE.MeshStandardMaterial({ color: 0xf59e0b });
  [[2.4, 0.3, 2.4], [-2.4, 0.3, 2.4], [2.4, 0.3, -2.4], [-2.4, 0.3, -2.4]].forEach(([x, y, z]) => {
    const arm = new THREE.Mesh(
      new THREE.BoxGeometry(0.32, 0.14, 3.4),
      new THREE.MeshStandardMaterial({ color: 0x1e293b })
    );
    arm.position.set(x * 0.5, 0, z * 0.5);
    arm.lookAt(x, 0, z);
    drone.add(arm);

    const p = new THREE.Mesh(propGeo, propMat);
    p.position.set(x, y, z);
    drone.add(p);
    props.push(p);
  });
  scene.add(drone);

  const input = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
  const vel = new THREE.Vector3();
  let yawAngle = 0;

  function setupJoystick(baseId, knobId, isLeft) {
    const base = document.getElementById(baseId);
    const knob = document.getElementById(knobId);
    if (!base || !knob) return;
    let activeId = null;

    function updateStick(clientX, clientY) {
      const rect = base.getBoundingClientRect();
      const cx = rect.left + rect.width / 2;
      const cy = rect.top + rect.height / 2;
      const maxR = rect.width * 0.36;
      let dx = clientX - cx;
      let dy = clientY - cy;
      const dist = Math.hypot(dx, dy);
      if (dist > maxR) {
        dx = (dx / dist) * maxR;
        dy = (dy / dist) * maxR;
      }
      knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;

      const nx = dx / maxR;
      const ny = -dy / maxR;
      if (isLeft) {
        input.yaw = -nx;
        input.throttle = ny;
      } else {
        input.roll = nx;
        input.pitch = ny;
      }
    }

    function resetStick() {
      activeId = null;
      knob.style.transform = 'translate(-50%, -50%)';
      if (isLeft) {
        input.yaw = 0;
        input.throttle = 0;
      } else {
        input.roll = 0;
        input.pitch = 0;
      }
    }

    base.addEventListener('pointerdown', (e) => {
      activeId = e.pointerId;
      base.setPointerCapture(e.pointerId);
      updateStick(e.clientX, e.clientY);
    });
    base.addEventListener('pointermove', (e) => {
      if (e.pointerId === activeId) updateStick(e.clientX, e.clientY);
    });
    base.addEventListener('pointerup', (e) => {
      if (e.pointerId === activeId) resetStick();
    });
    base.addEventListener('pointercancel', (e) => {
      if (e.pointerId === activeId) resetStick();
    });
  }

  setupJoystick('joy-left', 'knob-left', true);
  setupJoystick('joy-right', 'knob-right', false);

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
  }
  window.addEventListener('resize', resize);

  function reset() {
    drone.position.set(0, 0, 0);
    drone.rotation.set(0, 0, 0);
    vel.set(0, 0, 0);
    yawAngle = 0;
  }

  function update() {
    const spin = 0.16 + Math.max(0, input.throttle) * 0.28;
    props.forEach((p, i) => {
      p.rotation.y += i % 2 === 0 ? spin : -spin;
    });

    yawAngle += input.yaw * 0.045;
    const targetPitch = input.pitch * 0.45;
    const targetRoll = input.roll * 0.45;

    drone.rotation.order = 'YXZ';
    drone.rotation.y = yawAngle;
    drone.rotation.x += (targetPitch - drone.rotation.x) * 0.15;
    drone.rotation.z += (targetRoll - drone.rotation.z) * 0.15;

    const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), yawAngle);
    const right = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), yawAngle);

    vel.addScaledVector(forward, input.pitch * 0.014);
    vel.addScaledVector(right, input.roll * 0.014);
    vel.y += input.throttle * 0.016;
    vel.multiplyScalar(0.92);

    drone.position.add(vel);
    drone.position.y = THREE.MathUtils.clamp(drone.position.y, -0.5, 10);

    const camOffset = new THREE.Vector3(0, 4.2, -9.5).applyAxisAngle(new THREE.Vector3(0, 1, 0), yawAngle);
    camera.position.lerp(drone.position.clone().add(camOffset), 0.08);
    camera.lookAt(drone.position);

    if (hudEl) {
      const alt = (drone.position.y + 1.6).toFixed(1);
      const thr = Math.round(Math.max(0, input.throttle) * 100);
      hudEl.textContent = `Mode 2 · Висота: ${alt} м · Газ: ${thr}%`;
    }

    renderer.render(scene, camera);
  }

  return { resize, update, reset };
}
