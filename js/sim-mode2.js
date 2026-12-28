import * as THREE from 'three';

export function createFlightSim(container, hudEl) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x090f1d);
  scene.fog = new THREE.FogExp2(0x090f1d, 0.025);

  const camera = new THREE.PerspectiveCamera(65, 1, 0.1, 200);
  camera.position.set(0, 4.2, -9.5);

  const renderer = new THREE.WebGLRenderer({ antialias: true });
  renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
  container.appendChild(renderer.domElement);

  scene.add(new THREE.AmbientLight(0xffffff, 0.72));
  const dirLight = new THREE.DirectionalLight(0xffffff, 1.25);
  dirLight.position.set(12, 18, 10);
  scene.add(dirLight);

  const grid = new THREE.GridHelper(120, 120, 0x1e3a5f, 0x111b2e);
  grid.position.y = -1.6;
  scene.add(grid);

  // Траса з кілець
  const gateConfigs = [
    { pos: [0, 1.8, 14], rotY: 0 },
    { pos: [8, 2.8, 28], rotY: 0.45 },
    { pos: [-4, 2.2, 44], rotY: -0.35 }
  ];
  const gateMatIdle = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.35 });
  const gateMatDone = new THREE.MeshStandardMaterial({ color: 0x22c55e, roughness: 0.35 });

  const gates = gateConfigs.map((cfg, idx) => {
    const mesh = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.15, 14, 42), gateMatIdle.clone());
    mesh.position.set(...cfg.pos);
    mesh.rotation.y = cfg.rotY;
    scene.add(mesh);
    return { mesh, passed: false, index: idx };
  });

  let passedCount = 0;
  let cameraMode = 'chase'; // 'chase' | 'fpv'
  let flightMode = 'acro';  // 'acro' | 'angle'

  // Модель дрона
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

  // Світловий слід (trail)
  const trailMax = 48;
  const trailPoints = [];
  const trailGeo = new THREE.BufferGeometry();
  const trailPositions = new Float32Array(trailMax * 3);
  trailGeo.setAttribute('position', new THREE.BufferAttribute(trailPositions, 3));
  const trailMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.55 });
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

  // Mode 2: газ (0..1) тримається на позиції, yaw повертається до центру
  const input = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
  const vel = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  const localX = new THREE.Vector3(1, 0, 0);
  const localY = new THREE.Vector3(0, 1, 0);
  const localZ = new THREE.Vector3(0, 0, 1);

  const rates = { yaw: 0, pitch: 0, roll: 0 };
  const deltaQuat = new THREE.Quaternion();
  const axisQuat = new THREE.Quaternion();
  const upVec = new THREE.Vector3();
  const forwardVec = new THREE.Vector3();
  const thrustVec = new THREE.Vector3();

  let lastTime = performance.now();

  function applyDeadbandAndExpo(v, deadband = 0.05, expo = 0.35) {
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
        input.yaw = applyDeadbandAndExpo(-nx, 0.05, 0.3);
        const visualDy = (1 - input.throttle * 2) * maxR;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${visualDy}px))`;
      } else {
        input.roll = applyDeadbandAndExpo(nx, 0.05, 0.35);
        input.pitch = applyDeadbandAndExpo(ny, 0.05, 0.35);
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
    drone.position.set(0, 0, 0);
    drone.quaternion.identity();
    vel.set(0, 0, 0);
    rates.yaw = 0;
    rates.pitch = 0;
    rates.roll = 0;
    input.throttle = 0;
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
    camera.fov = cameraMode === 'fpv' ? 95 : 65;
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

    const spin = (8 + input.throttle * 34) * dt;
    props.forEach((p, i) => {
      p.rotation.y += i % 2 === 0 ? spin : -spin;
    });

    const maxYawRate = 3.2;
    const maxPitchRate = 6.8;
    const maxRollRate = 6.8;

    let targetPitchRate = input.pitch * maxPitchRate;
    let targetRollRate = input.roll * maxRollRate;
    const targetYawRate = input.yaw * maxYawRate;

    if (flightMode === 'angle') {
      const euler = new THREE.Euler().setFromQuaternion(drone.quaternion, 'YXZ');
      const maxAngle = 0.65;
      const desiredPitch = THREE.MathUtils.clamp(input.pitch * maxAngle, -maxAngle, maxAngle);
      const desiredRoll = THREE.MathUtils.clamp(input.roll * maxAngle, -maxAngle, maxAngle);
      targetPitchRate = (desiredPitch - euler.x) * 6.5;
      targetRollRate = (desiredRoll - euler.z) * 6.5;
    }

    const rateResponse = 1 - Math.exp(-18 * dt);
    rates.yaw += (targetYawRate - rates.yaw) * rateResponse;
    rates.pitch += (targetPitchRate - rates.pitch) * rateResponse;
    rates.roll += (targetRollRate - rates.roll) * rateResponse;

    deltaQuat.identity();
    if (Math.abs(rates.yaw) > 0.0001) {
      axisQuat.setFromAxisAngle(localY, rates.yaw * dt);
      deltaQuat.multiply(axisQuat);
    }
    if (Math.abs(rates.pitch) > 0.0001) {
      axisQuat.setFromAxisAngle(localX, rates.pitch * dt);
      deltaQuat.multiply(axisQuat);
    }
    if (Math.abs(rates.roll) > 0.0001) {
      axisQuat.setFromAxisAngle(localZ, rates.roll * dt);
      deltaQuat.multiply(axisQuat);
    }

    drone.quaternion.multiply(deltaQuat).normalize();

    upVec.copy(worldUp).applyQuaternion(drone.quaternion);
    const gravity = 14.5;
    const thrustMag = input.throttle * gravity * 2.15;

    thrustVec.copy(upVec).multiplyScalar(thrustMag);
    vel.addScaledVector(thrustVec, dt);
    vel.y -= gravity * dt;

    const drag = Math.exp(-1.45 * dt);
    vel.multiplyScalar(drag);

    drone.position.addScaledVector(vel, dt);

    if (drone.position.y < -1.35) {
      reset();
    } else {
      drone.position.y = Math.min(drone.position.y, 28);
    }

    pushTrailPoint(drone.position);

    gates.forEach((g) => {
      if (!g.passed && drone.position.distanceTo(g.mesh.position) < 2.3) {
        g.passed = true;
        passedCount += 1;
        g.mesh.material.color.copy(gateMatDone.color);
      }
    });

    forwardVec.set(0, 0, 1).applyQuaternion(drone.quaternion);

    if (cameraMode === 'fpv') {
      const fpvOffset = new THREE.Vector3(0, 0.35, 1.35).applyQuaternion(drone.quaternion);
      const lookTarget = drone.position.clone().add(fpvOffset).addScaledVector(forwardVec, 12);
      camera.position.copy(drone.position).add(fpvOffset);
      camera.lookAt(lookTarget);
    } else {
      const yawOnly = new THREE.Euler().setFromQuaternion(drone.quaternion, 'YXZ').y;
      const camOffset = new THREE.Vector3(0, 4.2, -9.5).applyAxisAngle(worldUp, yawOnly);
      camera.position.lerp(drone.position.clone().add(camOffset), 1 - Math.exp(-7 * dt));
      camera.lookAt(drone.position);
    }

    if (hudEl) {
      const alt = (drone.position.y + 1.6).toFixed(1);
      const thr = Math.round(input.throttle * 100);
      const camLabel = cameraMode === 'fpv' ? 'FPV' : 'Ззаду';
      hudEl.textContent = `${flightMode.toUpperCase()} · ${camLabel} · Висота: ${alt} м · Газ: ${thr}% · Кільця: ${passedCount}/${gates.length}`;
    }

    renderer.render(scene, camera);
  }

  return { resize, update, reset, toggleCameraMode, toggleFlightMode };
}
