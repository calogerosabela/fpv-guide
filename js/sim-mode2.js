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

  // Реальний Mode 2: газ (0..1) тримається на позиції, yaw повертається до центру
  const input = { throttle: 0, yaw: 0, pitch: 0, roll: 0 };
  const vel = new THREE.Vector3();
  const worldUp = new THREE.Vector3(0, 1, 0);
  let yawAngle = 0;

  // Окремий контейнер для акро-обертання (щоб не конфліктував з pitch/roll стабілізацією)
  const trick = {
    active: null, // 'flip' | 'roll' | null
    dir: 1,
    total: Math.PI * 2,
    remaining: 0,
    speed: 0.18
  };

  function applyDeadbandAndExpo(v, deadband = 0.06, expo = 0.35) {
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
        input.yaw = applyDeadbandAndExpo(-nx, 0.06, 0.35);
        const visualDy = (1 - input.throttle * 2) * maxR;
        knob.style.transform = `translate(calc(-50% + ${dx}px), calc(-50% + ${visualDy}px))`;
      } else {
        input.roll = applyDeadbandAndExpo(nx, 0.07, 0.55);
        input.pitch = applyDeadbandAndExpo(ny, 0.07, 0.55);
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
    drone.rotation.set(0, 0, 0);
    vel.set(0, 0, 0);
    yawAngle = 0;
    trick.active = null;
    trick.remaining = 0;
    input.throttle = 0;
    input.yaw = 0;
    input.pitch = 0;
    input.roll = 0;
    syncLeftKnobVisual();
    resetGates();
  }

  function triggerFlip(dir = 1) {
    trick.active = 'flip';
    trick.dir = dir >= 0 ? 1 : -1;
    trick.total = Math.PI * 2;
    trick.remaining = Math.PI * 2;
    if (drone.position.y < 1.2) {
      drone.position.y = 1.6;
    }
    vel.y = Math.max(vel.y, 0.22);
    return true;
  }

  function triggerRoll(dir = 1) {
    trick.active = 'roll';
    trick.dir = dir >= 0 ? 1 : -1;
    trick.total = Math.PI * 2;
    trick.remaining = Math.PI * 2;
    if (drone.position.y < 1.2) {
      drone.position.y = 1.6;
    }
    vel.y = Math.max(vel.y, 0.18);
    return true;
  }

  function toggleCameraMode() {
    cameraMode = cameraMode === 'chase' ? 'fpv' : 'chase';
    camera.fov = cameraMode === 'fpv' ? 92 : 65;
    camera.updateProjectionMatrix();
    return cameraMode;
  }

  function update() {
    const spin = 0.14 + input.throttle * 0.36;
    props.forEach((p, i) => {
      p.rotation.y += i % 2 === 0 ? spin : -spin;
    });

    yawAngle += input.yaw * 0.032;

    const maxTilt = cameraMode === 'fpv' ? 0.38 : 0.45;
    const targetPitch = input.pitch * maxTilt;
    const targetRoll = input.roll * maxTilt;

    drone.rotation.order = 'YXZ';
    drone.rotation.y = yawAngle;

    let trickDeg = 0;
    if (trick.active) {
      const step = Math.min(trick.speed, trick.remaining);
      const done = trick.total - (trick.remaining - step);
      trickDeg = Math.round(THREE.MathUtils.radToDeg(done));
      const signedAngle = done * trick.dir;

      if (trick.active === 'flip') {
        drone.rotation.x = signedAngle;
        drone.rotation.z = 0;
      } else {
        drone.rotation.z = signedAngle;
        drone.rotation.x = 0;
      }

      trick.remaining -= step;
      if (trick.remaining <= 0.001) {
        trick.active = null;
        trick.remaining = 0;
        drone.rotation.x = 0;
        drone.rotation.z = 0;
      }
    } else {
      const tiltLerp = (Math.abs(input.pitch) > 0.01 || Math.abs(input.roll) > 0.01) ? 0.16 : 0.22;
      drone.rotation.x += (targetPitch - drone.rotation.x) * tiltLerp;
      drone.rotation.z += (targetRoll - drone.rotation.z) * tiltLerp;
    }

    const forward = new THREE.Vector3(0, 0, 1).applyAxisAngle(worldUp, yawAngle);
    const right = new THREE.Vector3().crossVectors(forward, worldUp).normalize();

    const hoverThrottle = 0.48;
    const climbForce = trick.active ? 0.008 : (input.throttle - hoverThrottle) * 0.022;

    const clampedPitch = THREE.MathUtils.clamp(drone.rotation.x, -maxTilt, maxTilt);
    const clampedRoll = THREE.MathUtils.clamp(drone.rotation.z, -maxTilt, maxTilt);
    const pitchAccel = (input.pitch * 0.65 + (clampedPitch / maxTilt) * 0.35) * 0.015;
    const rollAccel = (input.roll * 0.65 + (clampedRoll / maxTilt) * 0.35) * 0.015;

    vel.addScaledVector(forward, pitchAccel);
    vel.addScaledVector(right, rollAccel);
    vel.y += climbForce;
    vel.multiplyScalar(0.92);

    drone.position.add(vel);

    if (drone.position.y < -1.35) {
      reset();
    } else {
      drone.position.y = Math.min(drone.position.y, 14);
    }

    // Перевірка прольоту крізь кільця
    gates.forEach((g) => {
      if (!g.passed && drone.position.distanceTo(g.mesh.position) < 2.2) {
        g.passed = true;
        passedCount += 1;
        g.mesh.material.color.copy(gateMatDone.color);
      }
    });

    if (cameraMode === 'fpv') {
      const fpvOffset = new THREE.Vector3(0, 0.35, 1.35).applyAxisAngle(worldUp, yawAngle);
      const lookTarget = drone.position.clone().add(fpvOffset).addScaledVector(forward, 10);
      camera.position.copy(drone.position).add(fpvOffset);
      camera.lookAt(lookTarget);
    } else {
      const camOffset = new THREE.Vector3(0, 4.2, -9.5).applyAxisAngle(worldUp, yawAngle);
      camera.position.lerp(drone.position.clone().add(camOffset), 0.08);
      camera.lookAt(drone.position);
    }

    if (hudEl) {
      const alt = (drone.position.y + 1.6).toFixed(1);
      const thr = Math.round(input.throttle * 100);
      const camLabel = cameraMode === 'fpv' ? 'FPV' : 'Ззаду';
      const trickLabel =
        trick.active === 'flip'
          ? ` · Фліп ${trickDeg}°`
          : trick.active === 'roll'
          ? ` · Бочка ${trickDeg}°`
          : '';
      hudEl.textContent = `${camLabel} · Висота: ${alt} м · Газ: ${thr}% · Кільця: ${passedCount}/${gates.length}${trickLabel}`;
    }

    renderer.render(scene, camera);
  }

  return { resize, update, reset, toggleCameraMode, triggerFlip, triggerRoll };
}
