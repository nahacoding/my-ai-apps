import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import {
  createESP32WithShield,
  createFlowWire,
  createRGBLedModule,
  createServoSG90,
  createUltrasonicHCSR04,
} from "./models.js";
import { createTransport } from "./transport.js";

// =========================================================
// 1. Three.js 화이트 제도지 아이소메트릭 씬 구성
// =========================================================
const viewport = document.getElementById("viewport");
const tooltip = document.getElementById("tooltip");
const leaderSvg = document.getElementById("leader-svg");
const calloutLayer = document.getElementById("callout-layer");
const telemetryLayer = document.getElementById("telemetry-layer");
const pinBadgeLayer = document.getElementById("pin-badge-layer");

const PAPER_COLOR = 0xf8f6f1;
const scene = new THREE.Scene();
scene.background = new THREE.Color(PAPER_COLOR);
scene.fog = new THREE.Fog(PAPER_COLOR, 82, 155);

const isMobileViewport = () => window.innerWidth <= 860;

// 낮은 FOV로 정밀 테크니컬 일러스트레이션 비율 구현
const camera = new THREE.PerspectiveCamera(
  28,
  window.innerWidth / window.innerHeight,
  0.1,
  180
);

function getDefaultCameraPose() {
  if (!isMobileViewport()) {
    return {
      pos: new THREE.Vector3(16.2, 16.4, 22.4),
      target: new THREE.Vector3(1.5, 0.5, 0.2), // 데스크톱 우측 패널 여백 감안
    };
  }
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const portraitScale = THREE.MathUtils.clamp(1.1 / Math.max(0.4, aspect), 1.15, 2.35);
  const target = new THREE.Vector3(0.05, 0.35, -0.2);
  const offset = new THREE.Vector3(14.0, 16.5, 20.0).multiplyScalar(portraitScale);
  return { pos: target.clone().add(offset), target };
}

function getTopViewPose() {
  if (!isMobileViewport()) {
    return {
      pos: new THREE.Vector3(1.4, 29.8, 1.8),
      target: new THREE.Vector3(1.4, 0.2, -0.5),
    };
  }
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  const portraitScale = THREE.MathUtils.clamp(1.16 / Math.max(0.4, aspect), 1.15, 2.45);
  return {
    pos: new THREE.Vector3(0.1, 26.0 * portraitScale, 1.4),
    target: new THREE.Vector3(0.1, 0.2, -0.4),
  };
}

const initPose = getDefaultCameraPose();
camera.position.copy(initPose.pos);

const renderer = new THREE.WebGLRenderer({
  antialias: true,
  powerPreference: "high-performance",
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
viewport.appendChild(renderer.domElement);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxPolarAngle = Math.PI / 2 - 0.05;
controls.minDistance = 3.2;
controls.maxDistance = 82;
controls.target.copy(initPose.target);

// 밝고 균일한 테크니컬 스튜디오 조명
const hemiLight = new THREE.HemisphereLight(0xffffff, 0xeae4d8, 1.35);
hemiLight.position.set(0, 24, 0);
scene.add(hemiLight);

const keyLight = new THREE.DirectionalLight(0xfffdf8, 1.25);
keyLight.position.set(14, 22, 12);
keyLight.castShadow = true;
keyLight.shadow.mapSize.set(2048, 2048);
keyLight.shadow.camera.near = 2;
keyLight.shadow.camera.far = 60;
keyLight.shadow.camera.left = -16;
keyLight.shadow.camera.right = 16;
keyLight.shadow.camera.top = 16;
keyLight.shadow.camera.bottom = -16;
keyLight.shadow.bias = -0.0004;
keyLight.shadow.normalBias = 0.025;
scene.add(keyLight);

const fillLight = new THREE.DirectionalLight(0xeef6ff, 0.45);
fillLight.position.set(-14, 10, -10);
scene.add(fillLight);

// 제도지 순수 그림자 바닥 (종이 색상을 그대로 유지하면서 그림자만 부드럽게 투사!)
const shadowFloor = new THREE.Mesh(
  new THREE.PlaneGeometry(160, 160),
  new THREE.ShadowMaterial({ opacity: 0.14, color: 0x1b263b })
);
shadowFloor.rotation.x = -Math.PI / 2;
shadowFloor.position.y = 0.0;
shadowFloor.receiveShadow = true;
scene.add(shadowFloor);

// 제도 그리드
const grid = new THREE.GridHelper(64, 64, 0xddd6c8, 0xe8e2d6);
grid.position.y = 0.005;
scene.add(grid);

// =========================================================
// 2. 하드웨어 3D 모델 배치 + 실물 1:1 핀 배선 (중복 핀 0개)
// =========================================================
const esp32 = createESP32WithShield();
esp32.group.position.set(-2.3, 0.01, -0.6);
scene.add(esp32.group);

const rgbLed = createRGBLedModule();
rgbLed.group.position.set(-1.45, 0.01, -5.85);
rgbLed.group.rotation.y = Math.PI; // 실물 IMG_0977 핀(-Z)이 ESP32(+Z) 쪽을 정면으로 향하도록 회전
scene.add(rgbLed.group);

const servo = createServoSG90();
servo.group.position.set(-3.3, 0.01, 4.45);
scene.add(servo.group);

const sonar = createUltrasonicHCSR04();
sonar.group.position.set(4.15, 0.01, -1.35);
sonar.group.rotation.y = 0; // 전방(+Z) 개방 공간으로 배치해 장애물 전 구간 100% 가시화
scene.add(sonar.group);

scene.updateMatrixWorld(true);
const toWorld = (obj, localVec) => localVec.clone().applyMatrix4(obj.matrixWorld);

const flowWires = {};
const wiresGroup = new THREE.Group();

function addWire(key, points, colorHex, label, pulseCount = 2, radius = 0.048) {
  const w = createFlowWire({ key, points, colorHex, label, pulseCount, radius });
  flowWires[key] = w;
  wiresGroup.add(w.mesh);
  return w;
}

/** 수직 핀(start) → 수평/수직 핀(end) 자연스러운 3D 아치 경로 생성 */
function buildArchPoints(start, end, { liftStart = 0.55, midPoints = [], exitDir = null }) {
  const pts = [
    start.clone(),
    start.clone().add(new THREE.Vector3(0, liftStart, 0)),
    ...midPoints,
  ];
  if (exitDir) {
    pts.push(end.clone().add(exitDir));
  }
  pts.push(end.clone());
  return pts;
}

// --- A. RGB LED 배선 (상단 GND 블록 + D26/D25/D33 S 바깥줄 ↔ RGB LED -, R, G, B) ---
const rgbGndStart = toWorld(esp32.group, esp32.anchors.rgbGnd);
const rgbGndEnd = toWorld(rgbLed.group, rgbLed.pinOffsets.gnd);
addWire(
  "rgb_gnd",
  buildArchPoints(rgbGndStart, rgbGndEnd, {
    liftStart: 0.72,
    midPoints: [
      new THREE.Vector3(-3.85, 1.95, -3.55),
      new THREE.Vector3(-2.15, 1.95, -3.72),
    ],
    exitDir: new THREE.Vector3(0, 0.22, 0.42),
  }),
  0x1e2430,
  "[RGB GND] 쉴드 상단 GND 블록 ↔ RGB LED '-' (검정)",
  1
);

const rgbRStart = toWorld(esp32.group, esp32.anchors.d26_S);
const rgbREnd = toWorld(rgbLed.group, rgbLed.pinOffsets.r);
addWire(
  "rgb_r",
  buildArchPoints(rgbRStart, rgbREnd, {
    liftStart: 0.55,
    midPoints: [new THREE.Vector3(-1.55, 1.38, -3.55)],
    exitDir: new THREE.Vector3(0, 0.16, 0.36),
  }),
  0xdc3830,
  "[RGB R] 쉴드 D26 (S · 바깥줄) ↔ RGB LED R (빨강)",
  2
);

const rgbGStart = toWorld(esp32.group, esp32.anchors.d25_S);
const rgbGEnd = toWorld(rgbLed.group, rgbLed.pinOffsets.g);
addWire(
  "rgb_g",
  buildArchPoints(rgbGStart, rgbGEnd, {
    liftStart: 0.68,
    midPoints: [new THREE.Vector3(-1.5, 1.62, -3.55)],
    exitDir: new THREE.Vector3(0, 0.18, 0.38),
  }),
  0x16a34a,
  "[RGB G] 쉴드 D25 (S · 바깥줄) ↔ RGB LED G (초록)",
  2
);

const rgbBStart = toWorld(esp32.group, esp32.anchors.d33_S);
const rgbBEnd = toWorld(rgbLed.group, rgbLed.pinOffsets.b);
addWire(
  "rgb_b",
  buildArchPoints(rgbBStart, rgbBEnd, {
    liftStart: 0.82,
    midPoints: [new THREE.Vector3(-1.42, 1.86, -3.52)],
    exitDir: new THREE.Vector3(0, 0.2, 0.4),
  }),
  0x2563eb,
  "[RGB B] 쉴드 D33 (S · 바깥줄) ↔ RGB LED B (파랑)",
  2
);

// --- B. SG90 서보 3선 리본 배선 (하단 D18 열 G-V-S 3핀 일체형 커넥터 직결!) ---
const sGndStart = toWorld(esp32.group, esp32.anchors.d18_G);
const sVccStart = toWorld(esp32.group, esp32.anchors.d18_V);
const sPwmStart = toWorld(esp32.group, esp32.anchors.d18_S);
const sGndEnd = toWorld(servo.group, servo.wireOrigins.gnd);
const sVccEnd = toWorld(servo.group, servo.wireOrigins.vcc);
const sPwmEnd = toWorld(servo.group, servo.wireOrigins.pwm);

addWire(
  "servo_gnd",
  [
    sGndStart,
    sGndStart.clone().add(new THREE.Vector3(0, 0.55, 0.08)),
    new THREE.Vector3(-1.32, 0.92, 2.72),
    new THREE.Vector3(-1.58, 0.42, 4.18),
    sGndEnd,
  ],
  0x78350f,
  "[SG90 GND] 쉴드 D18 (G · 안쪽줄) ↔ 서보 갈색선",
  1,
  0.044
);
addWire(
  "servo_vcc",
  [
    sVccStart,
    sVccStart.clone().add(new THREE.Vector3(0, 0.52, 0.08)),
    new THREE.Vector3(-1.26, 0.88, 2.86),
    new THREE.Vector3(-1.54, 0.42, 4.35),
    sVccEnd,
  ],
  0xdc3830,
  "[SG90 5V] 쉴드 D18 (V · 가운데줄 5V) ↔ 서보 빨간선",
  2,
  0.044
);
addWire(
  "servo_pwm",
  [
    sPwmStart,
    sPwmStart.clone().add(new THREE.Vector3(0, 0.48, 0.08)),
    new THREE.Vector3(-1.2, 0.84, 3.0),
    new THREE.Vector3(-1.5, 0.42, 4.52),
    sPwmEnd,
  ],
  0xea8c1e,
  "[SG90 PWM] 쉴드 D18 (S · 바깥줄) ↔ 서보 주황선",
  2,
  0.044
);

// --- C. HC-SR04 초음파 4선 배선 (D19 V/S, D21 S/G → 우측 통로 경유 → 초음파 후면 4핀) ---
const uVccStart = toWorld(esp32.group, esp32.anchors.d19_V);
const uTrigStart = toWorld(esp32.group, esp32.anchors.d19_S);
const uEchoStart = toWorld(esp32.group, esp32.anchors.d21_S);
const uGndStart = toWorld(esp32.group, esp32.anchors.d21_G);

const uVccEnd = toWorld(sonar.group, sonar.pinOffsets.vcc);
const uTrigEnd = toWorld(sonar.group, sonar.pinOffsets.trig);
const uEchoEnd = toWorld(sonar.group, sonar.pinOffsets.echo);
const uGndEnd = toWorld(sonar.group, sonar.pinOffsets.gnd);

addWire(
  "sonar_vcc",
  [
    uVccStart,
    uVccStart.clone().add(new THREE.Vector3(0, 0.62, 0)),
    new THREE.Vector3(1.52, 0.86, 1.48),
    new THREE.Vector3(1.62, 0.62, -1.9),
    new THREE.Vector3(3.15, 0.56, -2.55),
    uVccEnd,
  ],
  0xdc3830,
  "[HC-SR04 Vcc] 쉴드 D19 (V · 가운데줄 5V) ↔ 초음파 Vcc (빨강)",
  2
);
addWire(
  "sonar_trig",
  [
    uTrigStart,
    uTrigStart.clone().add(new THREE.Vector3(0, 0.56, 0)),
    new THREE.Vector3(1.62, 0.72, 1.72),
    new THREE.Vector3(1.74, 0.54, -2.05),
    new THREE.Vector3(3.52, 0.54, -2.72),
    uTrigEnd,
  ],
  0x0f8b8d,
  "[HC-SR04 Trig] 쉴드 D19 (S · 바깥줄) ↔ 초음파 Trig (틸)",
  2
);
addWire(
  "sonar_echo",
  [
    uEchoStart,
    uEchoStart.clone().add(new THREE.Vector3(0, 0.48, 0)),
    new THREE.Vector3(1.72, 0.58, 1.82),
    new THREE.Vector3(1.86, 0.46, -2.2),
    new THREE.Vector3(3.98, 0.52, -2.88),
    uEchoEnd,
  ],
  0x7c3aed,
  "[HC-SR04 Echo] 쉴드 D21 (S · 바깥줄) ↔ 초음파 Echo (보라)",
  2
);
addWire(
  "sonar_gnd",
  [
    uGndStart,
    uGndStart.clone().add(new THREE.Vector3(0, 0.7, 0)),
    new THREE.Vector3(1.42, 0.98, 1.25),
    new THREE.Vector3(1.5, 0.72, -1.75),
    new THREE.Vector3(4.35, 0.6, -3.05),
    uGndEnd,
  ],
  0x1e2430,
  "[HC-SR04 Gnd] 쉴드 D21 (G · 안쪽줄) ↔ 초음파 Gnd (검정)",
  1
);

scene.add(wiresGroup);

// =========================================================
// 3. 2D 프로젝션 콜아웃 카드, 와이어 텔레메트리 & 조립 핀 라벨
// =========================================================
const displayOpts = {
  callouts: !isMobileViewport(),
  telemetry: true,
  pinBadges: true,
  exploded: false,
  flow: true,
  grid: true,
};

let lockedWireKey = null;
let hoveredWireKey = null;

function applyWireHighlightState() {
  const activeKey = hoveredWireKey || lockedWireKey;
  Object.values(flowWires).forEach((w) => {
    if (!activeKey) w.setHighlight("normal");
    else w.setHighlight(w.key === activeKey ? "active" : "dim");
  });

  pinBadgeNodes.forEach(({ spec, el }) => {
    if (!activeKey) {
      el.classList.remove("badge-active", "badge-dim");
    } else if (spec.wires.includes(activeKey)) {
      el.classList.add("badge-active");
      el.classList.remove("badge-dim");
    } else {
      el.classList.remove("badge-active");
      el.classList.add("badge-dim");
    }
  });

  document.querySelectorAll(".interactive-pinout tbody tr").forEach((tr) => {
    tr.classList.toggle("active-wire-row", Boolean(activeKey && tr.dataset.wire === activeKey));
  });

  if (ui.btnClearWireFocus) {
    ui.btnClearWireFocus.classList.toggle("hidden", !lockedWireKey);
  }
}

const pinBadgeSpecs = [
  {
    id: "jump",
    text: "JUMP 5V–V",
    color: "#f5c518",
    isJump: true,
    dx: -36,
    dy: -24,
    wires: ["servo_vcc", "sonar_vcc"],
    getPos: () => toWorld(esp32.group, esp32.pinBadges.jump),
    onClick: () => focusWire("servo_vcc"),
  },
  {
    id: "rgb_gnd",
    text: "GND → RGB(-)",
    color: "#1e2430",
    dx: -24,
    dy: -38,
    wires: ["rgb_gnd"],
    getPos: () => toWorld(esp32.group, esp32.pinBadges.rgbGnd),
    onClick: () => toggleWireLock("rgb_gnd"),
  },
  {
    id: "d26",
    text: "D26·S (R)",
    color: "#dc3830",
    dx: -68,
    dy: -24,
    wires: ["rgb_r"],
    getPos: () => toWorld(esp32.group, esp32.pinBadges.d26),
    onClick: () => toggleWireLock("rgb_r"),
  },
  {
    id: "d25",
    text: "D25·S (G)",
    color: "#16a34a",
    dx: 0,
    dy: -54,
    wires: ["rgb_g"],
    getPos: () => toWorld(esp32.group, esp32.pinBadges.d25),
    onClick: () => toggleWireLock("rgb_g"),
  },
  {
    id: "d33",
    text: "D33·S (B)",
    color: "#2563eb",
    dx: 68,
    dy: -24,
    wires: ["rgb_b"],
    getPos: () => toWorld(esp32.group, esp32.pinBadges.d33),
    onClick: () => toggleWireLock("rgb_b"),
  },
  {
    id: "d18",
    text: "D18 G·V·S (SG90)",
    color: "#ea8c1e",
    dx: -84,
    dy: 46,
    wires: ["servo_gnd", "servo_vcc", "servo_pwm"],
    getPos: () => toWorld(esp32.group, esp32.pinBadges.d18),
    onClick: () => toggleWireLock("servo_pwm"),
  },
  {
    id: "d19",
    text: "D19 V·S (Vcc/Trig)",
    color: "#0f8b8d",
    dx: 12,
    dy: 84,
    wires: ["sonar_vcc", "sonar_trig"],
    getPos: () => toWorld(esp32.group, esp32.pinBadges.d19),
    onClick: () => toggleWireLock("sonar_trig"),
  },
  {
    id: "d21",
    text: "D21 G·S (Gnd/Echo)",
    color: "#7c3aed",
    dx: 92,
    dy: 46,
    wires: ["sonar_gnd", "sonar_echo"],
    getPos: () => toWorld(esp32.group, esp32.pinBadges.d21),
    onClick: () => toggleWireLock("sonar_echo"),
  },
];

const pinBadgeNodes = pinBadgeSpecs.map((spec) => {
  const el = document.createElement("div");
  el.className = spec.isJump ? "pin-badge badge-jump" : "pin-badge";
  el.innerHTML = spec.isJump
    ? `<span>${spec.text}</span>`
    : `<span class="pchip" style="background:${spec.color}"></span><span>${spec.text}</span>`;
  el.addEventListener("mouseenter", () => {
    hoveredWireKey = spec.wires[0];
    applyWireHighlightState();
  });
  el.addEventListener("mouseleave", () => {
    hoveredWireKey = null;
    applyWireHighlightState();
  });
  el.addEventListener("click", (e) => {
    e.stopPropagation();
    spec.onClick();
  });
  pinBadgeLayer.appendChild(el);
  return { spec, el };
});

const calloutSpecs = [
  {
    id: "rgb",
    icon: "RGB",
    title: "RGB LED",
    desc: "클릭해서 ON/OFF 토글",
    offsetX: -12,
    offsetY: -56,
    getAnchor: () => toWorld(rgbLed.group, rgbLed.calloutAnchor),
    onClick: () => ui.btnRgbToggle.click(),
  },
  {
    id: "sonar",
    icon: "US",
    title: "DISTANCE SENSOR",
    desc: "초음파로 전방 거리 측정",
    offsetX: 12,
    offsetY: -78,
    getAnchor: () => toWorld(sonar.group, sonar.calloutAnchor),
    onClick: () => focusComponent("sonar"),
  },
  {
    id: "obstacle",
    icon: "BOX",
    title: "TARGET BOX",
    desc: "상자를 앞뒤로 드래그해서 거리 변경",
    offsetX: 116,
    offsetY: 114,
    getAnchor: () => toWorld(sonar.group, sonar.getObstacleAnchor()),
    onClick: () => focusComponent("sonar"),
  },
  {
    id: "servo",
    icon: "9g",
    title: "SG90 SERVO",
    desc: "날개를 드래그해 0°~180° 회전",
    offsetX: -88,
    offsetY: -62,
    getAnchor: () => toWorld(servo.group, servo.calloutAnchor),
    onClick: () => cycleServo(),
  },
];

const calloutNodes = calloutSpecs.map((spec) => {
  const el = document.createElement("div");
  el.className = "callout-card";
  el.innerHTML = `
    <span class="callout-icon">${spec.icon}</span>
    <div>
      <h4>${spec.title}</h4>
      <p>${spec.desc}</p>
    </div>
  `;
  el.addEventListener("click", spec.onClick);
  calloutLayer.appendChild(el);
  return { spec, el };
});

const telemetrySpecs = [
  {
    id: "vcc",
    dotColor: "#dc4437",
    getPos: () => flowWires.servo_vcc.curve.getPointAt(0.55),
    getText: () => "5 V",
  },
  {
    id: "echo",
    dotColor: "#7c3aed",
    getPos: () => flowWires.sonar_echo.curve.getPointAt(0.55),
    getText: () => `ECHO ${((appState.distance * 58.2) / 1000).toFixed(1)} ms`,
  },
  {
    id: "pwm",
    dotColor: "#d99b26",
    getPos: () => flowWires.servo_pwm.curve.getPointAt(0.35),
    getText: () => `PWM ${Math.round(appState.servo)}°`,
  },
  {
    id: "rgb",
    dotColor: "#0f8b8d",
    getPos: () => toWorld(rgbLed.group, new THREE.Vector3(-1.45, 0.5, 0.05)),
    getText: () => `RGB ${appState.rgb.join("·")}`,
  },
  {
    id: "dist",
    isDist: true,
    getPos: () => toWorld(sonar.group, sonar.getMidMeasureAnchor()),
    getText: () => `${appState.distance.toFixed(1)} cm`,
  },
];

const telemetryNodes = telemetrySpecs.map((spec) => {
  const el = document.createElement("div");
  el.className = spec.isDist ? "wire-pill dist-pill" : "wire-pill";
  if (spec.isDist) {
    el.innerHTML = `<span class="wtext">28.0 cm</span>`;
  } else {
    el.innerHTML = `<span class="wdot" style="background:${spec.dotColor}"></span><span class="wtext"></span>`;
  }
  telemetryLayer.appendChild(el);
  return { spec, el, dot: el.querySelector(".wdot"), text: el.querySelector(".wtext") };
});

const projVec = new THREE.Vector3();
function projectToScreen(worldPos) {
  projVec.copy(worldPos).project(camera);
  if (projVec.z > 1) return null;
  const x = (projVec.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-projVec.y * 0.5 + 0.5) * window.innerHeight;
  return { x, y };
}

function updateOverlays() {
  const mobile = isMobileViewport();
  const minX = mobile ? 10 : 68;
  const maxRightX = mobile ? window.innerWidth - 10 : window.innerWidth - 392; // 데스크톱 우측 패널 여백
  const minY = mobile ? 58 : 64;
  const maxBottomY = mobile
    ? (mobilePanelOpen ? Math.round(window.innerHeight * 0.4) : window.innerHeight - 116)
    : window.innerHeight - 64;
  const svgParts = [];

  calloutNodes.forEach(({ spec, el }) => {
    if (!displayOpts.callouts) {
      el.style.display = "none";
      return;
    }
    const anchor = projectToScreen(spec.getAnchor());
    if (!anchor || anchor.x < minX || anchor.x > maxRightX || anchor.y < minY || anchor.y > maxBottomY) {
      el.style.display = "none";
      return;
    }
    const padX = mobile ? 76 : 150;
    const cardX = Math.max(padX, Math.min(maxRightX - (mobile ? 76 : 95), anchor.x + spec.offsetX * (mobile ? 0.55 : 1)));
    const cardY = Math.max(minY + 28, Math.min(maxBottomY - 12, anchor.y + spec.offsetY * (mobile ? 0.65 : 1)));
    el.style.display = "flex";
    el.style.left = `${cardX}px`;
    el.style.top = `${cardY}px`;

    // 점선 지시선 + 빈 틸 앵커 원
    const lineEndY = spec.offsetY < 0 ? cardY : cardY - 46;
    svgParts.push(
      `<line x1="${anchor.x.toFixed(1)}" y1="${anchor.y.toFixed(1)}" x2="${cardX.toFixed(1)}" y2="${lineEndY.toFixed(1)}" stroke="#1b263b" stroke-width="1.25" stroke-dasharray="3 3" opacity="0.65" />`,
      `<circle cx="${anchor.x.toFixed(1)}" cy="${anchor.y.toFixed(1)}" r="4" fill="#f8f6f1" stroke="#0f8b8d" stroke-width="2" />`
    );
  });

  // 조립용 핀 라벨 배지 프로젝션 (미세 지시선 포함)
  const badgeScale = mobile ? 0.65 : 1;
  pinBadgeNodes.forEach(({ spec, el }) => {
    if (!displayOpts.pinBadges) {
      el.style.display = "none";
      return;
    }
    const anchor = projectToScreen(spec.getPos());
    if (!anchor || anchor.x < minX || anchor.x > maxRightX || anchor.y < minY || anchor.y > maxBottomY) {
      el.style.display = "none";
      return;
    }
    const bx = Math.max(mobile ? 46 : 108, Math.min(maxRightX - (mobile ? 46 : 58), anchor.x + (spec.dx || 0) * badgeScale));
    const by = Math.max(minY + 18, Math.min(maxBottomY - 4, anchor.y + (spec.dy || -24) * badgeScale));
    el.style.display = "inline-flex";
    el.style.left = `${bx}px`;
    el.style.top = `${by}px`;

    const lineEndY = (spec.dy || -24) < 0 ? by : by - 18;
    svgParts.push(
      `<line x1="${anchor.x.toFixed(1)}" y1="${anchor.y.toFixed(1)}" x2="${bx.toFixed(1)}" y2="${lineEndY.toFixed(1)}" stroke="${spec.color}" stroke-width="1.3" opacity="0.72" />`,
      `<circle cx="${anchor.x.toFixed(1)}" cy="${anchor.y.toFixed(1)}" r="3.2" fill="${spec.color}" stroke="#ffffff" stroke-width="1.2" />`
    );
  });

  leaderSvg.innerHTML = svgParts.join("");

  telemetryNodes.forEach(({ spec, el, dot, text }) => {
    if (!displayOpts.telemetry && !spec.isDist) {
      el.style.display = "none";
      return;
    }
    const pt = projectToScreen(spec.getPos());
    if (!pt || pt.x < minX || pt.x > maxRightX || pt.y < minY || pt.y > maxBottomY) {
      el.style.display = "none";
      return;
    }
    el.style.display = "inline-flex";
    el.style.left = `${pt.x}px`;
    el.style.top = `${pt.y}px`;
    text.textContent = spec.getText();
    if (spec.id === "rgb" && dot) {
      dot.style.background = rgbToHex(...appState.rgb);
    }
  });
}

// =========================================================
// 4. UI 요소 & 앱 상태
// =========================================================
const ui = {
  statusDot: document.getElementById("status-dot"),
  statusModeLabel: document.getElementById("status-mode-label"),
  statusRate: document.getElementById("status-rate"),
  statusSub: document.getElementById("status-sub"),
  drawerBleState: document.getElementById("drawer-ble-state"),
  clockDate: document.getElementById("clock-date"),
  clockTime: document.getElementById("clock-time"),

  btnModeMock: document.getElementById("btn-mode-mock"),
  btnModeBle: document.getElementById("btn-mode-ble"),
  drawerModeMock: document.getElementById("drawer-mode-mock"),
  drawerModeBle: document.getElementById("drawer-mode-ble"),
  bleDrawerDesc: document.getElementById("ble-drawer-desc"),
  btnBleScan: document.getElementById("btn-ble-scan"),
  bleSelect: document.getElementById("ble-select"),
  btnBleConnect: document.getElementById("btn-ble-connect"),
  btnBleDisconnect: document.getElementById("btn-ble-disconnect"),
  bleSupportNote: document.getElementById("ble-support-note"),

  valDistance: document.getElementById("val-distance"),
  valEcho: document.getElementById("val-echo"),
  distanceBar: document.getElementById("distance-bar"),
  sonarChart: document.getElementById("sonar-chart"),
  mockSonarBox: document.getElementById("mock-sonar-box"),
  chkSimWave: document.getElementById("chk-sim-wave"),
  sldSimDistance: document.getElementById("sld-sim-distance"),

  pinRgb: document.getElementById("pin-rgb"),
  pinServo: document.getElementById("pin-servo"),
  pinSonar: document.getElementById("pin-sonar"),

  rgbLiveDot: document.getElementById("rgb-live-dot"),
  rgbPicker: document.getElementById("rgb-picker"),
  btnRgbToggle: document.getElementById("btn-rgb-toggle"),
  sldR: document.getElementById("sld-r"),
  sldG: document.getElementById("sld-g"),
  sldB: document.getElementById("sld-b"),
  valR: document.getElementById("val-r"),
  valG: document.getElementById("val-g"),
  valB: document.getElementById("val-b"),

  valServo: document.getElementById("val-servo"),
  valServoMs: document.getElementById("val-servo-ms"),
  sldServo: document.getElementById("sld-servo"),
  btnServoSweep: document.getElementById("btn-servo-sweep"),

  btnAutoRun: document.getElementById("btn-auto-run"),
  iconPlay: document.getElementById("icon-play"),
  iconStop: document.getElementById("icon-stop"),
  autoBadge: document.getElementById("auto-badge"),
  btnCopyCode: document.getElementById("btn-copy-code"),

  codeDist: document.getElementById("code-dist"),
  codeRgb: document.getElementById("code-rgb"),
  codeServo: document.getElementById("code-servo"),
  codeAuto: document.getElementById("code-auto"),
  codeLineRgb: document.getElementById("code-line-rgb"),
  codeLineServo: document.getElementById("code-line-servo"),
  codeLineAuto: document.getElementById("code-line-auto"),

  monDot: document.getElementById("mon-dot"),
  monLabel: document.getElementById("mon-label"),
  monState: document.getElementById("mon-state"),
  packetLog: document.getElementById("packet-log"),
  btnClearLog: document.getElementById("btn-clear-log"),

  optPinBadges: document.getElementById("opt-pin-badges"),
  optExploded: document.getElementById("opt-exploded"),
  optCallouts: document.getElementById("opt-callouts"),
  optTelemetry: document.getElementById("opt-telemetry"),
  optFlow: document.getElementById("opt-flow"),
  optGrid: document.getElementById("opt-grid"),
  optResetCam: document.getElementById("opt-reset-cam"),

  btnClearWireFocus: document.getElementById("btn-clear-wire-focus"),

  dockRotLeft: document.getElementById("dock-rot-left"),
  dockRotRight: document.getElementById("dock-rot-right"),
  dockZoomOut: document.getElementById("dock-zoom-out"),
  dockZoomIn: document.getElementById("dock-zoom-in"),
  dockTopView: document.getElementById("dock-top-view"),
  dockExploded: document.getElementById("dock-exploded"),
  dockReset: document.getElementById("dock-reset"),
  dockPinBadges: document.getElementById("dock-pin-badges"),
  dockFlow: document.getElementById("dock-flow"),
  dockLabels: document.getElementById("dock-labels"),
};

const appState = {
  mode: "mock",
  bleConnected: false,
  rgb: [0, 210, 255],
  lastNonZeroRgb: [15, 139, 141],
  servo: 90,
  distance: 28.0,
  autoLink: false,
  sweepTimer: null,
  sweepDir: 1,
  history: [],
};

// 실시간 시계 (DEC 18, 2026 / HH:MM:SS)
function updateClock() {
  const now = new Date();
  const months = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
  ui.clockDate.textContent = `${months[now.getMonth()]} ${String(now.getDate()).padStart(2, "0")}, ${now.getFullYear()}`;
  ui.clockTime.textContent = now.toTimeString().slice(0, 8);
}
updateClock();
setInterval(updateClock, 1000);

function rgbToHex(r, g, b) {
  return (
    "#" +
    [r, g, b]
      .map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0"))
      .join("")
  );
}

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function flashCodeLine(el) {
  el.classList.add("active-line");
  clearTimeout(el._t);
  el._t = setTimeout(() => el.classList.remove("active-line"), 420);
}

function addLog(dir, payload) {
  const text = typeof payload === "string" ? payload : JSON.stringify(payload);
  const el = document.createElement("div");
  el.className = `log-line log-${dir}`;
  const now = new Date().toTimeString().slice(0, 8);
  el.textContent = `${now} · ${dir.toUpperCase()} · ${text}`;
  ui.packetLog.appendChild(el);
  while (ui.packetLog.children.length > 40) {
    ui.packetLog.removeChild(ui.packetLog.firstChild);
  }
  ui.packetLog.scrollTop = ui.packetLog.scrollHeight;
}

function drawSonarChart() {
  const ctx = ui.sonarChart.getContext("2d");
  const w = ui.sonarChart.width;
  const h = ui.sonarChart.height;
  ctx.clearRect(0, 0, w, h);

  const hist = appState.history;
  if (hist.length < 2) return;

  ctx.strokeStyle = "#e6e0d3";
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(0, h * 0.5);
  ctx.lineTo(w, h * 0.5);
  ctx.stroke();

  const pts = hist.map((cm, i) => {
    const x = (i / (60 - 1)) * w;
    const norm = Math.max(0, Math.min(1, cm / 90));
    const y = h - 5 - norm * (h - 10);
    return [x, y];
  });

  const grad = ctx.createLinearGradient(0, 0, 0, h);
  grad.addColorStop(0, "rgba(15, 139, 141, 0.22)");
  grad.addColorStop(1, "rgba(15, 139, 141, 0.0)");

  ctx.beginPath();
  ctx.moveTo(pts[0][0], h);
  pts.forEach(([x, y]) => ctx.lineTo(x, y));
  ctx.lineTo(pts[pts.length - 1][0], h);
  ctx.closePath();
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.strokeStyle = "#0f8b8d";
  ctx.lineWidth = 2;
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(x, y) : ctx.lineTo(x, y)));
  ctx.stroke();
}

function applyState(state) {
  if (Array.isArray(state.rgb) && state.rgb.length === 3) {
    const changed = state.rgb.some((v, i) => Number(v) !== appState.rgb[i]);
    appState.rgb = state.rgb.map(Number);
    if (appState.rgb.some((v) => v > 0)) {
      appState.lastNonZeroRgb = [...appState.rgb];
    }
    const [r, g, b] = appState.rgb;
    const hex = rgbToHex(r, g, b);
    ui.sldR.value = r;
    ui.sldG.value = g;
    ui.sldB.value = b;
    ui.valR.textContent = r;
    ui.valG.textContent = g;
    ui.valB.textContent = b;
    ui.rgbPicker.value = hex;
    ui.rgbLiveDot.style.background = r + g + b > 0 ? hex : "#cbd5e1";
    ui.btnRgbToggle.textContent = r + g + b > 0 ? "OFF" : "ON";
    ui.codeRgb.textContent = `${r}, ${g}, ${b}`;
    if (changed) flashCodeLine(ui.codeLineRgb);
    rgbLed.setRGB(r, g, b);
  }

  if (typeof state.servo === "number") {
    const changed = Math.round(state.servo) !== Math.round(appState.servo);
    appState.servo = state.servo;
    ui.sldServo.value = state.servo;
    ui.valServo.textContent = `${Math.round(state.servo)}°`;
    const pulseMs = 0.5 + (state.servo / 180) * 1.9;
    ui.valServoMs.textContent = `${pulseMs.toFixed(2)} ms`;
    ui.codeServo.textContent = `${Math.round(state.servo)}`;
    if (changed) flashCodeLine(ui.codeLineServo);
    servo.setTargetAngle(state.servo);
  }

  if (typeof state.d === "number") {
    appState.distance = state.d;
    ui.valDistance.textContent = `${state.d.toFixed(1)} cm`;
    const echoMs = (state.d * 58.2) / 1000;
    ui.valEcho.textContent = `${echoMs.toFixed(2)} ms`;
    ui.codeDist.textContent = state.d.toFixed(1);

    const pct = Math.max(2, Math.min(100, (state.d / 85) * 100));
    ui.distanceBar.style.width = `${pct}%`;
    ui.distanceBar.style.backgroundColor =
      state.d < 20 ? "#c94a38" : state.d < 42 ? "#d99b26" : "#0f8b8d";

    if (!ui.chkSimWave.checked && !draggingObstacle) {
      ui.sldSimDistance.value = state.d;
    }
    sonar.setDistance(state.d);
    appState.history.push(state.d);
    if (appState.history.length > 60) appState.history.shift();
    drawSonarChart();
  }

  if (typeof state.auto === "boolean") {
    appState.autoLink = state.auto;
    ui.codeAuto.textContent = state.auto ? "True" : "False";
    ui.codeLineAuto.classList.toggle("active-line", state.auto);
    ui.autoBadge.textContent = state.auto ? "AUTO-LINK ON" : "MANUAL";
    ui.autoBadge.classList.toggle("active", state.auto);
    ui.btnAutoRun.classList.toggle("running", state.auto);
    ui.iconPlay.classList.toggle("hidden", state.auto);
    ui.iconStop.classList.toggle("hidden", !state.auto);
  }

  if (state.pins) {
    if (Array.isArray(state.pins.rgb)) {
      const [r, g, b] = state.pins.rgb;
      ui.pinRgb.textContent = `R D${r} · G D${g} · B D${b}`;
    }
    if (state.pins.servo !== undefined) {
      ui.pinServo.textContent = `PWM D${state.pins.servo} · 50Hz`;
    }
    if (state.pins.trig !== undefined && state.pins.echo !== undefined) {
      ui.pinSonar.textContent = `TRIG D${state.pins.trig} · ECHO D${state.pins.echo}`;
    }
  }
}

function applyStatus(status) {
  appState.mode = status.mode;
  appState.bleConnected = Boolean(status.ble_connected);

  const isMock = status.mode === "mock";
  ui.btnModeMock.classList.toggle("active", isMock);
  ui.btnModeBle.classList.toggle("active", !isMock);
  ui.drawerModeMock.classList.toggle("active", isMock);
  ui.drawerModeBle.classList.toggle("active", !isMock);

  ui.mockSonarBox.classList.toggle("hidden", !isMock);
  ui.chkSimWave.checked = Boolean(status.sim_wave);
  ui.btnBleConnect.classList.toggle("hidden", appState.bleConnected);
  ui.btnBleDisconnect.classList.toggle("hidden", !appState.bleConnected);

  if (isMock) {
    ui.statusDot.className = "status-dot ok";
    ui.monDot.className = "status-dot ok";
    ui.statusModeLabel.textContent = "MOCK MODE";
    ui.statusRate.textContent = "10 Hz";
    ui.statusSub.textContent = "가상 ESP32 연결됨";
    ui.drawerBleState.textContent = "MOCK";
    ui.monState.textContent = "MOCK RUNNING";
  } else if (appState.bleConnected) {
    ui.statusDot.className = "status-dot ok";
    ui.monDot.className = "status-dot ok";
    ui.statusModeLabel.textContent = "BLE LIVE";
    ui.statusRate.textContent = "NUS";
    const devName = status.ble_device?.name || "ESP32";
    ui.statusSub.textContent = devName;
    ui.drawerBleState.textContent = "CONNECTED";
    ui.monState.textContent = "BLE LIVE";
  } else {
    ui.statusDot.className = "status-dot";
    ui.monDot.className = "status-dot";
    ui.statusModeLabel.textContent = "BLE READY";
    ui.statusRate.textContent = "IDLE";
    ui.statusSub.textContent = "좌측 BLE 아이콘에서 연결";
    ui.drawerBleState.textContent = "WAITING";
    ui.monState.textContent = "WAITING";
  }
}

// =========================================================
// 5. 양방향 통신 (FastAPI WebSocket 또는 정적 Mock + Web Bluetooth)
// =========================================================
let transport = null;
let rxCounter = 0;

function sendWS(payload) {
  if (transport) {
    transport.send(payload);
  }
}

let cmdThrottleTimer = null;
let pendingCmd = null;
function sendCommandThrottled(cmd) {
  pendingCmd = { ...(pendingCmd || { t: "cmd" }), ...cmd };
  if (cmdThrottleTimer) return;
  sendWS(pendingCmd);
  pendingCmd = null;
  cmdThrottleTimer = setTimeout(() => {
    cmdThrottleTimer = null;
    if (pendingCmd) {
      sendWS(pendingCmd);
      pendingCmd = null;
    }
  }, 45);
}

function handleTransportMessage(msg) {
  if (msg.t === "state") {
    applyState(msg);
    rxCounter++;
    if (rxCounter % 10 === 1) {
      addLog("rx", `d=${msg.d}cm · rgb=[${msg.rgb}] · servo=${msg.servo}°`);
    }
  } else if (msg.t === "status") {
    applyStatus(msg);
  } else if (msg.t === "ble_devices") {
    ui.btnBleScan.disabled = false;
    ui.btnBleScan.textContent = "주변 BLE 기기 스캔";
    ui.bleSelect.innerHTML = "";
    if (!msg.devices.length) {
      ui.bleSelect.innerHTML = `<option value="">주변 기기 없음</option>`;
      addLog("sys", "No BLE devices found");
      return;
    }
    msg.devices.forEach((d) => {
      const opt = document.createElement("option");
      opt.value = d.address;
      opt.dataset.name = d.name;
      const star = d.is_target ? "★ " : "";
      opt.textContent = `${star}${d.name} (${d.rssi ?? "?"} dBm)`;
      ui.bleSelect.appendChild(opt);
    });
    addLog("sys", `Found ${msg.devices.length} BLE device(s)`);
  } else if (msg.t === "log") {
    addLog(msg.dir || "sys", msg.payload);
  } else if (msg.t === "error") {
    ui.btnBleScan.disabled = false;
    ui.btnBleScan.textContent = "주변 BLE 기기 스캔";
    addLog("err", msg.message);
  }
}

function configureTransportUI(activeTransport) {
  if (activeTransport.kind === "local") {
    ui.monLabel.textContent = "WEB BLE / LOCAL";
    ui.bleDrawerDesc.textContent =
      "브라우저 Web Bluetooth로 ESP32(NUS)에 직접 연결합니다. 서버 없이 정적 페이지로 동작합니다.";
    ui.btnBleScan.classList.add("hidden");
    ui.bleSelect.classList.add("hidden");
    ui.btnBleConnect.textContent = "BLE 기기 선택 및 연결";
    ui.bleSupportNote.classList.remove("hidden");
    if (activeTransport.bleSupported) {
      ui.bleSupportNote.classList.remove("warn");
      ui.bleSupportNote.textContent =
        "Chrome / Edge에서 버튼을 누르면 브라우저 BLE 기기 선택 창이 열립니다.";
    } else {
      ui.bleSupportNote.classList.add("warn");
      ui.bleSupportNote.textContent =
        "현재 브라우저는 Web Bluetooth를 지원하지 않습니다. Mock 시뮬레이션은 그대로 사용할 수 있으며, 실물 BLE 연결은 Chrome 또는 Edge를 사용해 주세요.";
      ui.btnBleConnect.disabled = true;
    }
  } else {
    ui.monLabel.textContent = "BLE / WS MONITOR";
    ui.bleSupportNote.classList.add("hidden");
  }
}

async function initTransport() {
  transport = await createTransport({
    onMessage: handleTransportMessage,
    onDisconnect: () => {
      ui.statusDot.className = "status-dot err";
      ui.monDot.className = "status-dot err";
      ui.monState.textContent = "RECONNECTING";
    },
  });
  configureTransportUI(transport);
  transport.start();
}

initTransport();

// =========================================================
// 6. 레일 드로어, 모바일 바텀시트, 탭, 컨트롤, 독 이벤트
// =========================================================
const railButtons = document.querySelectorAll(".rail-btn");
const rightColumnEl = document.getElementById("right-column");
const btnCloseSheet = document.getElementById("btn-close-sheet");
const drawers = {
  parts: document.getElementById("drawer-parts"),
  ble: document.getElementById("drawer-ble"),
  settings: document.getElementById("drawer-settings"),
};

let mobilePanelOpen = false;

function openDrawer(name) {
  mobilePanelOpen = name === "panel";
  if (rightColumnEl) {
    rightColumnEl.classList.toggle("mobile-open", mobilePanelOpen);
  }
  Object.entries(drawers).forEach(([k, el]) => {
    el.classList.toggle("hidden", k !== name);
  });
  railButtons.forEach((b) => {
    const target = b.dataset.drawer;
    b.classList.toggle("active", name ? target === name : target === "none");
  });
  document.body.classList.toggle("mobile-overlay-open", Boolean(name));
}

if (btnCloseSheet) {
  btnCloseSheet.addEventListener("click", () => openDrawer(null));
}

railButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    const target = btn.dataset.drawer;
    if (target === "none") {
      openDrawer(null);
      return;
    }
    if (target === "panel") {
      openDrawer(mobilePanelOpen ? null : "panel");
      return;
    }
    const isOpen = !drawers[target].classList.contains("hidden");
    openDrawer(isOpen ? null : target);
  });
});

// 탭 전환 (CONTROL / PINOUT / SPECS)
document.querySelectorAll(".tab-btn").forEach((btn) => {
  btn.addEventListener("click", () => {
    const tab = btn.dataset.tab;
    document.querySelectorAll(".tab-btn").forEach((b) => b.classList.toggle("active", b === btn));
    document.querySelectorAll(".tab-pane").forEach((p) => p.classList.toggle("active", p.id === `tab-${tab}`));
  });
});

// 모드 전환 (Mock / BLE)
function switchMode(mode) {
  sendWS({ t: "set_mode", mode });
  if (mode === "ble" && !appState.bleConnected) {
    openDrawer("ble");
  }
}
ui.btnModeMock.onclick = () => switchMode("mock");
ui.btnModeBle.onclick = () => switchMode("ble");
ui.drawerModeMock.onclick = () => switchMode("mock");
ui.drawerModeBle.onclick = () => switchMode("ble");

ui.btnBleScan.onclick = () => {
  ui.btnBleScan.disabled = true;
  ui.btnBleScan.textContent = "스캔 중 (4초)...";
  sendWS({ t: "ble_scan" });
};

ui.btnBleConnect.onclick = () => {
  if (transport?.kind === "local") {
    sendWS({ t: "ble_connect" });
    return;
  }
  const address = ui.bleSelect.value;
  if (!address) {
    addLog("err", "먼저 BLE 스캔 후 기기를 선택하세요.");
    return;
  }
  const opt = ui.bleSelect.selectedOptions[0];
  sendWS({ t: "ble_connect", address, name: opt?.dataset?.name || address });
};

ui.btnBleDisconnect.onclick = () => sendWS({ t: "ble_disconnect" });

// 설정 토글 동기화
let topViewActive = false;
function syncDisplayToggles() {
  grid.visible = displayOpts.grid;
  esp32.setExploded(displayOpts.exploded);
  ui.optPinBadges.checked = displayOpts.pinBadges;
  ui.optExploded.checked = displayOpts.exploded;
  ui.optCallouts.checked = displayOpts.callouts;
  ui.optTelemetry.checked = displayOpts.telemetry;
  ui.optFlow.checked = displayOpts.flow;
  ui.optGrid.checked = displayOpts.grid;
  ui.dockPinBadges.classList.toggle("active", displayOpts.pinBadges);
  ui.dockExploded.classList.toggle("active", displayOpts.exploded);
  ui.dockTopView.classList.toggle("active", topViewActive);
  ui.dockFlow.classList.toggle("active", displayOpts.flow);
  ui.dockLabels.classList.toggle("active", displayOpts.callouts);
}

function toggleExplodedView(nextVal) {
  displayOpts.exploded = typeof nextVal === "boolean" ? nextVal : !displayOpts.exploded;
  if (displayOpts.exploded && topViewActive) {
    // 수직 탑뷰에서 보드 분리를 누르면 소켓·핀 결합 구조가 바로 보이도록 입체 각도로 전환
    topViewActive = false;
    camera.position.set(5.4, 9.6, 9.2);
    controls.target.set(-1.5, 1.0, -0.5);
    controls.update();
  }
  syncDisplayToggles();
}

ui.optPinBadges.onchange = () => { displayOpts.pinBadges = ui.optPinBadges.checked; syncDisplayToggles(); };
ui.optExploded.onchange = () => toggleExplodedView(ui.optExploded.checked);
ui.optCallouts.onchange = () => { displayOpts.callouts = ui.optCallouts.checked; syncDisplayToggles(); };
ui.optTelemetry.onchange = () => { displayOpts.telemetry = ui.optTelemetry.checked; syncDisplayToggles(); };
ui.optFlow.onchange = () => { displayOpts.flow = ui.optFlow.checked; syncDisplayToggles(); };
ui.optGrid.onchange = () => { displayOpts.grid = ui.optGrid.checked; syncDisplayToggles(); };

ui.dockPinBadges.onclick = () => { displayOpts.pinBadges = !displayOpts.pinBadges; syncDisplayToggles(); };
ui.dockExploded.onclick = () => toggleExplodedView();
ui.dockFlow.onclick = () => { displayOpts.flow = !displayOpts.flow; syncDisplayToggles(); };
ui.dockLabels.onclick = () => { displayOpts.callouts = !displayOpts.callouts; syncDisplayToggles(); };

// 카메라 포커스 / 상단 조립 뷰 / 배선 하이라이트 / 회전 / 줌
function resetCamera() {
  topViewActive = false;
  lockedWireKey = null;
  hoveredWireKey = null;
  applyWireHighlightState();
  const pose = getDefaultCameraPose();
  camera.position.copy(pose.pos);
  controls.target.copy(pose.target);
  smoothVelocity.set(0, 0, 0);
  controls.update();
  syncDisplayToggles();
}

function toggleTopAssemblyView() {
  topViewActive = !topViewActive;
  smoothVelocity.set(0, 0, 0);
  if (topViewActive) {
    displayOpts.pinBadges = true;
    const pose = getTopViewPose();
    camera.position.copy(pose.pos);
    controls.target.copy(pose.target);
  } else {
    const pose = getDefaultCameraPose();
    camera.position.copy(pose.pos);
    controls.target.copy(pose.target);
  }
  controls.update();
  syncDisplayToggles();
}

function focusWire(wireKey) {
  const w = flowWires[wireKey];
  if (!w) return;
  lockedWireKey = wireKey;
  topViewActive = false;
  applyWireHighlightState();
  syncDisplayToggles();
  const mid = w.curve.getPointAt(0.32);
  // 모바일 바텀시트가 열려 있으면 상단 가시 영역 중앙에 핀이 보이도록 타겟을 살짝 아래로 보정
  const target = mid.clone();
  if (isMobileViewport() && mobilePanelOpen) {
    target.z += 1.4;
  }
  controls.target.copy(target);
  const camOffset = isMobileViewport() ? new THREE.Vector3(3.6, 10.2, 6.8) : new THREE.Vector3(2.8, 7.6, 5.2);
  camera.position.copy(target).add(camOffset);
  controls.update();
}

function toggleWireLock(wireKey) {
  if (lockedWireKey === wireKey) {
    lockedWireKey = null;
    applyWireHighlightState();
  } else {
    focusWire(wireKey);
  }
}

document.querySelectorAll(".interactive-pinout tbody tr").forEach((tr) => {
  const key = tr.dataset.wire;
  if (!key) return;
  tr.addEventListener("mouseenter", () => {
    hoveredWireKey = key;
    applyWireHighlightState();
  });
  tr.addEventListener("mouseleave", () => {
    hoveredWireKey = null;
    applyWireHighlightState();
  });
  tr.addEventListener("click", () => toggleWireLock(key));
});

if (ui.btnClearWireFocus) {
  ui.btnClearWireFocus.onclick = () => {
    lockedWireKey = null;
    hoveredWireKey = null;
    applyWireHighlightState();
  };
}

function focusComponent(id) {
  const map = {
    esp32: new THREE.Vector3(-2.1, 0.7, -0.6),
    rgb: new THREE.Vector3(-1.45, 0.5, -5.85),
    servo: new THREE.Vector3(-3.3, 1.4, 4.45),
    sonar: new THREE.Vector3(4.15, 0.9, -0.2),
  };
  const target = map[id];
  if (!target) return;
  topViewActive = false;
  syncDisplayToggles();
  const offset = camera.position.clone().sub(controls.target).normalize().multiplyScalar(10.5);
  controls.target.copy(target);
  camera.position.copy(target).add(offset);
  controls.update();
}

document.querySelectorAll(".part-item").forEach((btn) => {
  btn.addEventListener("click", () => {
    focusComponent(btn.dataset.focus);
    if (isMobileViewport()) {
      openDrawer(null);
    }
  });
});

function orbitStep(angleRad) {
  const offset = camera.position.clone().sub(controls.target);
  offset.applyAxisAngle(new THREE.Vector3(0, 1, 0), angleRad);
  camera.position.copy(controls.target).add(offset);
  controls.update();
}

function zoomStep(factor) {
  const offset = camera.position.clone().sub(controls.target);
  const nextLen = THREE.MathUtils.clamp(offset.length() * factor, controls.minDistance, controls.maxDistance);
  offset.setLength(nextLen);
  camera.position.copy(controls.target).add(offset);
  controls.update();
}

ui.dockRotLeft.onclick = () => orbitStep(Math.PI / 8);
ui.dockRotRight.onclick = () => orbitStep(-Math.PI / 8);
ui.dockZoomIn.onclick = () => zoomStep(0.84);
ui.dockZoomOut.onclick = () => zoomStep(1.18);
ui.dockTopView.onclick = toggleTopAssemblyView;
ui.dockReset.onclick = resetCamera;
ui.optResetCam.onclick = resetCamera;

// Auto-Link (하단 Run/Stop 버튼)
ui.btnAutoRun.onclick = () => {
  stopSweep();
  sendWS({ t: "cmd", auto: !appState.autoLink });
};

ui.btnCopyCode.onclick = async () => {
  const payload = JSON.stringify({ t: "cmd", rgb: appState.rgb, servo: Math.round(appState.servo), auto: appState.autoLink });
  try {
    await navigator.clipboard.writeText(payload);
    addLog("sys", `Copied JSON: ${payload}`);
  } catch {
    addLog("sys", payload);
  }
};

ui.chkSimWave.onchange = () => sendWS({ t: "sim", wave: ui.chkSimWave.checked });
ui.sldSimDistance.oninput = () => {
  ui.chkSimWave.checked = false;
  sendWS({ t: "sim", distance: Number(ui.sldSimDistance.value) });
};

function sendRGBFromSliders() {
  const rgb = [Number(ui.sldR.value), Number(ui.sldG.value), Number(ui.sldB.value)];
  applyState({ rgb, auto: false });
  sendCommandThrottled({ rgb });
}

ui.sldR.oninput = sendRGBFromSliders;
ui.sldG.oninput = sendRGBFromSliders;
ui.sldB.oninput = sendRGBFromSliders;

ui.rgbPicker.oninput = () => {
  const rgb = hexToRgb(ui.rgbPicker.value);
  applyState({ rgb, auto: false });
  sendCommandThrottled({ rgb });
};

ui.btnRgbToggle.onclick = () => {
  const isOn = appState.rgb.some((v) => v > 0);
  const next = isOn ? [0, 0, 0] : [...appState.lastNonZeroRgb];
  applyState({ rgb: next, auto: false });
  sendWS({ t: "cmd", rgb: next });
};

document.querySelectorAll(".swatch").forEach((btn) => {
  btn.onclick = () => {
    const rgb = btn.dataset.rgb.split(",").map(Number);
    applyState({ rgb, auto: false });
    sendWS({ t: "cmd", rgb });
  };
});

function stopSweep() {
  if (appState.sweepTimer) {
    clearInterval(appState.sweepTimer);
    appState.sweepTimer = null;
    ui.btnServoSweep.classList.remove("active");
  }
}

function cycleServo() {
  stopSweep();
  const next = appState.servo < 45 ? 90 : appState.servo < 135 ? 180 : 0;
  applyState({ servo: next, auto: false });
  sendWS({ t: "cmd", servo: next });
}

ui.sldServo.oninput = () => {
  stopSweep();
  const angle = Number(ui.sldServo.value);
  applyState({ servo: angle, auto: false });
  sendCommandThrottled({ servo: angle });
};

document.querySelectorAll("[data-angle]").forEach((btn) => {
  btn.onclick = () => {
    stopSweep();
    const angle = Number(btn.dataset.angle);
    applyState({ servo: angle, auto: false });
    sendWS({ t: "cmd", servo: angle });
  };
});

ui.btnServoSweep.onclick = () => {
  if (appState.sweepTimer) {
    stopSweep();
    return;
  }
  ui.btnServoSweep.classList.add("active");
  appState.sweepTimer = setInterval(() => {
    let next = appState.servo + appState.sweepDir * 15;
    if (next >= 180) {
      next = 180;
      appState.sweepDir = -1;
    } else if (next <= 0) {
      next = 0;
      appState.sweepDir = 1;
    }
    applyState({ servo: next, auto: false });
    sendWS({ t: "cmd", servo: next });
  }, 150);
};

ui.btnClearLog.onclick = () => {
  ui.packetLog.innerHTML = "";
};

// =========================================================
// 7. 3D Raycasting + 3D 장애물 상자 · 서보 날개 직접 드래그
// =========================================================
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();
const dragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -0.5);
const servoDragPlane = new THREE.Plane(new THREE.Vector3(0, 1, 0), -2.68);
const dragHitPoint = new THREE.Vector3();
const interactiveRoots = [wiresGroup, esp32.group, rgbLed.group, servo.group, sonar.group];

let pointerDownPos = null;
let draggingObstacle = false;
let draggingServoHorn = false;
let servoLastRawAngle = 0;
let servoAccumAngle = 90;
let dragSendTimer = null;

function setPointerFromEvent(ev) {
  const rect = renderer.domElement.getBoundingClientRect();
  pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
  pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
}

function getHit(ev) {
  setPointerFromEvent(ev);
  raycaster.setFromCamera(pointer, camera);
  const hits = raycaster.intersectObjects(interactiveRoots, true);
  return hits.find((h) => h.object.userData?.interactive) || null;
}

renderer.domElement.addEventListener("pointerdown", (ev) => {
  pointerDownPos = { x: ev.clientX, y: ev.clientY };
  const hit = getHit(ev);
  if (hit && hit.object.userData.interactive === "servo_horn") {
    draggingServoHorn = true;
    controls.enabled = false;
    stopSweep();
    servo.setHornHover(true);
    const pivotW = servo.getHornPivotWorldPos();
    servoDragPlane.set(new THREE.Vector3(0, 1, 0), -pivotW.y);
    if (raycaster.ray.intersectPlane(servoDragPlane, dragHitPoint)) {
      servoLastRawAngle = servo.worldPointToAngle(dragHitPoint);
    }
    servoAccumAngle = appState.servo;
    renderer.domElement.style.cursor = "grabbing";
    return;
  }
  if (hit && hit.object.userData.interactive === "obstacle" && appState.mode === "mock") {
    draggingObstacle = true;
    controls.enabled = false;
    renderer.domElement.style.cursor = "ew-resize";
    ui.chkSimWave.checked = false;
  }
});

renderer.domElement.addEventListener("pointermove", (ev) => {
  if (draggingServoHorn) {
    setPointerFromEvent(ev);
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(servoDragPlane, dragHitPoint)) {
      const rawAngle = servo.worldPointToAngle(dragHitPoint);
      let delta = rawAngle - servoLastRawAngle;
      while (delta > 180) delta -= 360;
      while (delta < -180) delta += 360;
      servoLastRawAngle = rawAngle;
      servoAccumAngle = THREE.MathUtils.clamp(servoAccumAngle + delta, 0, 180);

      const deg = Math.round(servoAccumAngle);
      servo.setAngleImmediate(deg);
      applyState({ servo: deg, auto: false });
      sendCommandThrottled({ servo: deg });

      const pulseMs = 0.5 + (deg / 180) * 1.9;
      tooltip.textContent = `SG90 날개 각도: ${deg}° (${pulseMs.toFixed(2)} ms)`;
      tooltip.style.left = `${ev.clientX + 14}px`;
      tooltip.style.top = `${ev.clientY + 14}px`;
      tooltip.classList.remove("hidden");
    }
    return;
  }

  if (draggingObstacle) {
    setPointerFromEvent(ev);
    raycaster.setFromCamera(pointer, camera);
    if (raycaster.ray.intersectPlane(dragPlane, dragHitPoint)) {
      const localPt = sonar.group.worldToLocal(dragHitPoint.clone());
      const cm = sonar.localZToCm(localPt.z);
      sonar.setDistance(cm);
      ui.sldSimDistance.value = cm;
      if (!dragSendTimer) {
        sendWS({ t: "sim", distance: Number(cm.toFixed(1)) });
        dragSendTimer = setTimeout(() => {
          dragSendTimer = null;
        }, 45);
      }
    }
    tooltip.classList.add("hidden");
    return;
  }

  const hit = getHit(ev);
  if (hit) {
    const wireKey = hit.object.userData.wireKey || null;
    if (hoveredWireKey !== wireKey) {
      hoveredWireKey = wireKey;
      applyWireHighlightState();
    }
    const kind = hit.object.userData.interactive;
    servo.setHornHover(kind === "servo_horn");
    renderer.domElement.style.cursor =
      kind === "obstacle" ? "ew-resize" : kind === "servo_horn" ? "grab" : "pointer";
    tooltip.textContent = hit.object.userData.label;
    tooltip.style.left = `${ev.clientX + 14}px`;
    tooltip.style.top = `${ev.clientY + 14}px`;
    tooltip.classList.remove("hidden");
  } else {
    servo.setHornHover(false);
    if (hoveredWireKey !== null) {
      hoveredWireKey = null;
      applyWireHighlightState();
    }
    renderer.domElement.style.cursor = "grab";
    tooltip.classList.add("hidden");
  }
});

window.addEventListener("pointerup", (ev) => {
  if (draggingServoHorn) {
    draggingServoHorn = false;
    controls.enabled = true;
    servo.setHornHover(false);
    renderer.domElement.style.cursor = "grab";
    tooltip.classList.add("hidden");
    sendWS({ t: "cmd", servo: Math.round(appState.servo) });
    return;
  }
  if (draggingObstacle) {
    draggingObstacle = false;
    controls.enabled = true;
    renderer.domElement.style.cursor = "grab";
    return;
  }
  if (!pointerDownPos) return;
  const dist = Math.hypot(ev.clientX - pointerDownPos.x, ev.clientY - pointerDownPos.y);
  pointerDownPos = null;
  if (dist > 6) return;

  const hit = getHit(ev);
  if (!hit) {
    if (lockedWireKey) {
      lockedWireKey = null;
      applyWireHighlightState();
    }
    return;
  }
  const target = hit.object.userData.interactive;
  if (hit.object.userData.wireKey) {
    toggleWireLock(hit.object.userData.wireKey);
    return;
  }
  if (target === "rgb") ui.btnRgbToggle.click();
  else if (target === "servo") cycleServo();
  else if (target === "jumper") focusWire("servo_vcc");
});

// =========================================================
// 8. 키보드 카메라 이동 (WASD / 방향키 / Q·E / Shift / R)
// =========================================================
const pressedKeys = new Set();
const moveForward = new THREE.Vector3();
const moveRight = new THREE.Vector3();
const moveDelta = new THREE.Vector3();
const smoothVelocity = new THREE.Vector3();
const worldUp = new THREE.Vector3(0, 1, 0);

function isTypingTarget(el) {
  if (!el) return false;
  const tag = el.tagName;
  return tag === "INPUT" || tag === "SELECT" || tag === "TEXTAREA" || el.isContentEditable;
}

window.addEventListener("keydown", (ev) => {
  if (isTypingTarget(ev.target)) return;
  const code = ev.code;
  if (
    code === "KeyW" || code === "KeyA" || code === "KeyS" || code === "KeyD" ||
    code === "KeyQ" || code === "KeyE" ||
    code === "ArrowUp" || code === "ArrowDown" || code === "ArrowLeft" || code === "ArrowRight" ||
    code === "ShiftLeft" || code === "ShiftRight"
  ) {
    ev.preventDefault();
    pressedKeys.add(code);
  } else if (code === "KeyR") {
    ev.preventDefault();
    resetCamera();
  } else if (code === "KeyT") {
    ev.preventDefault();
    toggleTopAssemblyView();
  } else if (code === "KeyX") {
    ev.preventDefault();
    toggleExplodedView();
  } else if (code === "Escape") {
    lockedWireKey = null;
    hoveredWireKey = null;
    applyWireHighlightState();
  }
});

window.addEventListener("keyup", (ev) => pressedKeys.delete(ev.code));
window.addEventListener("blur", () => {
  pressedKeys.clear();
  smoothVelocity.set(0, 0, 0);
});

function updateKeyboardMove(dt) {
  const fwdInput =
    (pressedKeys.has("KeyW") || pressedKeys.has("ArrowUp") ? 1 : 0) -
    (pressedKeys.has("KeyS") || pressedKeys.has("ArrowDown") ? 1 : 0);
  const rightInput =
    (pressedKeys.has("KeyD") || pressedKeys.has("ArrowRight") ? 1 : 0) -
    (pressedKeys.has("KeyA") || pressedKeys.has("ArrowLeft") ? 1 : 0);
  const upInput =
    (pressedKeys.has("KeyE") ? 1 : 0) -
    (pressedKeys.has("KeyQ") ? 1 : 0);

  const speed = (pressedKeys.has("ShiftLeft") || pressedKeys.has("ShiftRight")) ? 18.0 : 8.5;

  camera.getWorldDirection(moveForward);
  moveForward.y = 0;
  if (moveForward.lengthSq() > 1e-6) moveForward.normalize();
  moveRight.crossVectors(moveForward, worldUp).normalize();

  moveDelta.set(0, 0, 0);
  if (fwdInput !== 0) moveDelta.addScaledVector(moveForward, fwdInput);
  if (rightInput !== 0) moveDelta.addScaledVector(moveRight, rightInput);
  if (upInput !== 0) moveDelta.y += upInput;

  if (moveDelta.lengthSq() > 0) {
    moveDelta.normalize().multiplyScalar(speed);
  }

  smoothVelocity.lerp(moveDelta, Math.min(1, dt * 12));

  if (smoothVelocity.lengthSq() > 1e-5) {
    const stepX = smoothVelocity.x * dt;
    const stepY = smoothVelocity.y * dt;
    const stepZ = smoothVelocity.z * dt;

    camera.position.x += stepX;
    camera.position.z += stepZ;
    controls.target.x += stepX;
    controls.target.z += stepZ;

    const nextCamY = camera.position.y + stepY;
    const nextTargetY = controls.target.y + stepY;
    if (nextCamY >= 1.2 && nextCamY <= 34 && nextTargetY >= 0.0 && nextTargetY <= 18) {
      camera.position.y = nextCamY;
      controls.target.y = nextTargetY;
    }
  }
}

// =========================================================
// 9. 렌더 루프 (60fps + 전류 펄스 + 2D 오버레이 프로젝션)
// =========================================================
const clock = new THREE.Clock();

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.1);
  const t = clock.elapsedTime;

  updateKeyboardMove(dt);
  controls.update();
  esp32.update(dt);
  servo.update(dt);
  sonar.update(dt);

  // 와이어 전류 흐름 펄스 업데이트
  const showFlow = displayOpts.flow;
  const [r, g, b] = appState.rgb;
  flowWires.rgb_gnd.update(dt, showFlow && (r + g + b > 0), 0.35);
  flowWires.rgb_r.update(dt, showFlow && r > 5, 0.35 + (r / 255) * 0.7);
  flowWires.rgb_g.update(dt, showFlow && g > 5, 0.35 + (g / 255) * 0.7);
  flowWires.rgb_b.update(dt, showFlow && b > 5, 0.35 + (b / 255) * 0.7);
  flowWires.servo_vcc.update(dt, showFlow, 0.45);
  flowWires.servo_gnd.update(dt, showFlow, 0.35);
  flowWires.servo_pwm.update(dt, showFlow, 0.65);
  flowWires.sonar_vcc.update(dt, showFlow, 0.45);
  flowWires.sonar_gnd.update(dt, showFlow, 0.35);
  flowWires.sonar_trig.update(dt, showFlow, 0.75);
  flowWires.sonar_echo.update(dt, showFlow, 0.85);

  if (appState.mode === "ble" && appState.bleConnected) {
    esp32.statusLedMat.emissiveIntensity = 2.4;
  } else {
    esp32.statusLedMat.emissiveIntensity = 0.6 + 1.4 * (0.5 + 0.5 * Math.sin(t * 4));
  }

  renderer.render(scene, camera);
  updateOverlays();
}

syncDisplayToggles();
animate();

let lastWasMobile = isMobileViewport();
window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);

  const nowMobile = isMobileViewport();
  if (nowMobile !== lastWasMobile) {
    lastWasMobile = nowMobile;
    if (!nowMobile && mobilePanelOpen) {
      openDrawer(null);
    }
    const pose = topViewActive ? getTopViewPose() : getDefaultCameraPose();
    camera.position.copy(pose.pos);
    controls.target.copy(pose.target);
    controls.update();
  }
});
