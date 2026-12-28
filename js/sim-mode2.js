import * as THREE from 'three';

export function createFlightSim(container, hudEl) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x090f1d);
  scene.fog = new THREE.FogExp2(0x090f1d, 0.022);

  const camera = new THREE.PerspectiveCamera(68, 1, 0.1, 220);
  camera.position.set(0, 4.4, -10);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 0.75));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.3);
  dirLight.position.set(12, 20, 10);
  scene.add(dirLight);

  const grid = new THREE.GridHelper(140, 140, 0x1e3a5f, 0x111b2e);
  grid.position.y = -1.6;
  scene.add(grid);

  // Орієнтири на полі (маркери країв траси)
  const pylonGeo = new THREE.CylinderGeometry(0.18, 0.25, 4.5, 10);
  const pylonMat = new THREE.MeshStandardMaterial({ color: 0x38bdf8, emissive: 0x0c4a6e, roughness: 0.4 });
  [[-16, 0.65, 14], [16, 0.65, 14], [-16, 0.65, 44], [16, 0.65, 44]].forEach(([x, y, z]) => {
    const p = new THREE.Mesh(pylonGeo, pylonMat);
    p.position.set(x, y, z);
    scene.add(p);
  });

  // Траса з кілець
  const gateConfigs = [
    { pos: [0, 2.0, 14], rotY: 0 },
    { pos: [8, 3.0, 28], rotY: 0.45 },
    { pos: [-4, 2.4, 44], rotY: -0.35 }
  ];
  const gateMatIdle = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 });
  const gateMatDone = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.35 });

  const gates = gateConfigs.map((cfg, idx) => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(2.6, 0.15, 14, 42), gateMatIdle.clone());
    mesh.position.set(...cfg.pos);
    mesh.rotation.y = cfg.rotY;
    scene.add(mesh);
    return { mesh, passed: false, index: idx };
  });

  let passedCount = 0;
  let cameraMode = 'chase'; // 'chase' | 'fpv'
  let flightMode = 'acro';  // 'acro' | 'angle'
  let crashFlashTimer = 0;

  // Модель дрона
  const drone = new THREE.Group();
  const bodyMat = new THREE.MeshStandardMaterial({ color: 0x334155, metalness: 0.5, roughness: 0.4 });
  const body = new THREE.Mesh(new THREE.BoxGeometry(1.6, 0.32, 2.8), bodyMat);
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

  // Світловий слід (trail) за дроном
  const trailMax = 64;
  const trailPoints = [];
  const trailGeo = new THREE.BufferGeometry();
  const trailPositions = new Float32Array(trailMax * 3);
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  const trailMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.65 });
  const trailLine = new THREE.Line(trailGeo, trailMat);
  scene.add(trailLine);

  function pushTrailPoint(pos) {
    trailPoints.push(pos.clone());
    if (trailPoints.length > trailMax) trailPoints.shift();
    const arr = trailGeo.getAttribute('position').array;
    for (let i = 0; i < trailMax; i++) {
      const pt = trailPoints[Math.min(i, trailPoints.length - 1)] || pos;
      arr[i * 3] = pt.x;
      arr[i * 3 + 1] = pt.y;
      arr[i * 3 + 2] = pt.z;
    }
    trailGeo.getAttribute('position').needsUpdate = true;
    trailGeo.setDrawRange(0, trailPoints.length);
  }

  // Mode 2 стан
  const input = { throttle: 0.5, yaw: 0, pitch: 0, roll: 0 };
  const vel = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);

  let yaw = 0;
  let pitch = 0;
  let roll = 0;
  let lastTime = performance.now();

  function applyDeadbandAndExpo(v, deadband = 0.05, expo = 0.25) {
    const abs = Math.abs(v);
    if (abs < deadband) return 0;
    const norm = (abs - deadband) / (1 - deadband);
    const curved = norm * (1 - expo) + norm * norm * norm * expo;
    return Math.sign(v) * Math.min(1, curved);
  }

  function syncLeftKnobVisual() {
    const base = document.getElementById('joy-left');
    const knob = document.getElementById('knob-left');
    if (!base || !knob) return;
    const maxR = base.clientWidth * 0.36 || 36;
    const dx = -input.yaw * maxR;
    const dy = (1 - input.throttle * 2) * maxR;
    knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
  }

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

      const nx = dx / maxR;
      const ny = -dy / maxR;

      if (isLeft) {
        input.throttle = THREE.MathUtils.clamp((ny + 1) * 0.5, 0, 1);
        input.yaw = applyDeadbandAndExpo(-nx, 0.05, 0.25);
        const visualDy = (1 - input.throttle * 2) * maxR;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${visualDy}px))`;
      } else {
        input.roll = applyDeadbandAndExpo(nx, 0.05, 0.25);
        input.pitch = applyDeadbandAndExpo(ny, 0.05, 0.25);
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${dy}px))`;
      }
    }

    function resetStick() {
      activeId = null;
      if (isLeft) {
        input.yaw = 0;
        syncLeftKnobVisual();
      } else {
        input.roll = 0;
        input.pitch = 0;
        knob.style.transform = 'translate(-50%, -50%)';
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
  syncLeftKnobVisual();

  function resize() {
    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h);
    syncLeftKnobVisual();
  }
  window.addEventListener('resize', resize);

  function resetGates() {
    passedCount = 0;
    gates.forEach((g) => {
      g.passed = false;
      g.mesh.material.color.copy(gateMatIdle.color);
    });
  }

  function reset() {
    drone.position.set(0, 1.2, 0);
    drone.rotation.set(0, 0, 0);
    vel.set(0, 0, 0);
    yaw = 0;
    pitch = 0;
    roll = 0;
    input.throttle = 0.5;
    input.yaw = 0;
    input.pitch = 0;
    input.roll = 0;
    trailPoints.length = 0;
    trailGeo.setDrawRange(0, 0);
    syncLeftKnobVisual();
    resetGates();
  }

  function toggleCameraMode() {
    cameraMode = cameraMode === 'chase' ? 'fpv' : 'chase';
    camera.fov = cameraMode === 'fpv' ? 96 : 68;
    camera.updateProjectionMatrix();
    return cameraMode;
  }

  function toggleFlightMode() {
    flightMode = flightMode === 'acro' ? 'angle' : 'acro';
    trailMat.color.setHex(flightMode === 'acro' ? 0x38bdf8 : 0xf59e0b);
    return flightMode;
  }

  function update() {
    const now = performance.now();
    const dt = Math.min((now - lastTime) / 1000, 0.05);
    lastTime = now;

    const spin = (10 + input.throttle * 38) * dt;
    props.forEach((p, i) => {
      p.rotation.y += i % 2 === 0 ? spin : -spin;
    });

    yaw += input.yaw * 2.6 * dt;

    if (flightMode === 'acro') {
      pitch += input.pitch * 5.8 * dt;
      roll += input.roll * 5.8 * dt;
    } else {
      const targetPitch = input.pitch * 0.65;
      const targetRoll = input.roll * 0.65;
      pitch += (targetPitch - pitch) * Math.min(1, 10 * dt);
      roll += (targetRoll - roll) * Math.min(1, 10 * dt);
    }

    drone.rotation.order = 'YXZ';
    drone.rotation.y = yaw;
    drone.rotation.x = pitch;
    drone.rotation.z = roll;

    const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(worldUp, yaw);
    const right = new THREE.Vector3().crossVectors(forward, worldUp).normalize();

    const invertedFactor = Math.cos(pitch) * Math.cos(roll);
    const hoverSupport = invertedFactor < 0 ? 5.5 : 0;
    const verticalAccel = (input.throttle - 0.5) * 24 + hoverSupport;

    vel.addScaledVector(forward, input.pitch * 13 * dt);
    vel.addScaledVector(right, input.roll * 13 * dt);
    vel.y += verticalAccel * dt;

    const damping = Math.exp(-2.2 * dt);
    vel.multiplyScalar(damping);

    drone.position.addScaledVector(vel, dt);

    // Підсвічування при ударі об землю + м'який відскок/скидання
    if (crashFlashTimer > 0) {
      crashFlashTimer -= dt;
      bodyMat.emissive.setHex(0x7f1d1d);
    } else {
      bodyMat.emissive.setHex(0x000000);
    }

    if (drone.position.y < -1.35) {
      const impactSpeed = Math.abs(vel.y);
      if (impactSpeed > 6.5) {
        crashFlashTimer = 0.45;
        drone.position.y = -1.25;
        vel.set(vel.x * 0.3, 3.2, vel.z * 0.3);
        pitch *= 0.2;
        roll *= 0.2;
      } else {
        reset();
      }
    } else {
      drone.position.y = Math.min(drone.position.y, 26);
    }

    pushTrailPoint(drone.position);

    // Перевірка прольоту крізь кільця
    gates.forEach((g) => {
      if (!g.passed && drone.position.distanceTo(g.mesh.position) < 2.4) {
        g.passed = true;
        passedCount += 1;
        g.mesh.material.color.copy(gateMatDone.color);
      }
    });

    // Камери
    if (cameraMode === 'fpv') {
      const fpvOffset = new THREE.Vector3(0, 0.35, 1.35).applyEuler(drone.rotation);
      const lookDir = new THREE.Vector3(0, 0, 1).applyEuler(drone.rotation);
      camera.position.copy(drone.position).add(fpvOffset);
      camera.lookAt(camera.position.clone().addScaledVector(lookDir, 12));
    } else {
      const camOffset = new THREE.Vector3(0, 4.4, -10).applyAxisAngle(worldUp, yaw);
      camera.position.lerp(drone.position.clone().add(camOffset), 1 - Math.exp(-8 * dt));
      camera.lookAt(drone.position);
    }

    if (hudEl) {
      const alt = (drone.position.y + 1.6).toFixed(1);
      const thr = Math.round(input.throttle * 100);
      const camLabel = cameraMode === 'fpv' ? 'FPV' : 'Ззаду';
      const crashLabel = crashFlashTimer > 0 ? ' · УДАР' : '';
      hudEl.textContent = `${flightMode.toUpperCase()} · ${camLabel} · Висота: ${alt} м · Газ: ${thr}% · Кільця: ${passedCount}/${gates.length}${crashLabel}`;
    }

    renderer.render(scene, camera);
  }

  return { resize, update, reset, toggleCameraMode, toggleFlightMode };
}
