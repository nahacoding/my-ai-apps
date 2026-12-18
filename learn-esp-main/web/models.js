import * as THREE from "three";

const INK_HEX = 0x1b263b;
const inkLineMat = new THREE.LineBasicMaterial({ color: INK_HEX });
const inkShellMat = new THREE.MeshBasicMaterial({
  color: INK_HEX,
  side: THREE.BackSide,
});

function makeCanvasTexture(width, height, drawFn) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d");
  drawFn(ctx, width, height);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 16;
  tex.needsUpdate = true;
  return tex;
}

/** 직선형 파츠에 깔끔한 잉크 외곽선 추가 */
function addInkEdges(mesh, threshold = 24) {
  const edges = new THREE.EdgesGeometry(mesh.geometry, threshold);
  const lines = new THREE.LineSegments(edges, inkLineMat);
  lines.renderOrder = 2;
  mesh.add(lines);
  return mesh;
}

/** 원통/구/곡면 파츠에 툰 스타일 실루엣 외곽선 추가 */
function addInkShell(mesh, scale = 1.05) {
  const shell = new THREE.Mesh(mesh.geometry, inkShellMat);
  shell.scale.setScalar(scale);
  mesh.add(shell);
  return mesh;
}

function tagInteractive(root, id, label) {
  root.traverse((obj) => {
    if (obj.isMesh && obj.material !== inkShellMat) {
      obj.userData.interactive = id;
      obj.userData.label = label;
    }
  });
}

function celMat(color, opts = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: opts.roughness ?? 0.56,
    metalness: opts.metalness ?? 0.08,
    ...opts,
  });
}

/**
 * 실물 DuPont 암컷 커넥터 하우징 (1핀 또는 3핀 일체형 + 은색 래치 창 + 와이어 색상 링)
 */
export function createDuPontConnector({
  pins = 1,
  pitch = 0.275,
  height = 0.48,
  wireColors = [0x1e2430],
  orientation = "vertical", // "vertical" (+Y up) | "horizontalZ" (+Z out) | "horizontalNegZ" (-Z out)
  wireKeys = [],
  labels = [],
}) {
  const group = new THREE.Group();
  const housingMat = celMat(0x1b1f27, { roughness: 0.65, metalness: 0.05 });
  const latchMat = celMat(0xd5dde8, { roughness: 0.25, metalness: 0.72 });

  const w = 0.21;
  const d = pins === 1 ? 0.21 : (pins - 1) * pitch + 0.22;

  const body = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(w, height, d), housingMat), 32);
  body.castShadow = true;
  if (wireKeys.length === 1) {
    body.userData.wireKey = wireKeys[0];
    body.userData.interactive = `wire:${wireKeys[0]}`;
    body.userData.label = labels[0] || wireKeys[0];
  }
  group.add(body);

  // 각 핀별 은색 크림프 창 + 상단 컬러 부트
  for (let i = 0; i < pins; i++) {
    const zOff = (i - (pins - 1) / 2) * pitch;

    const latch = new THREE.Mesh(new THREE.BoxGeometry(0.025, 0.11, 0.09), latchMat);
    latch.position.set(w / 2 + 0.005, 0.03, zOff);
    group.add(latch);

    const colorHex = wireColors[i] ?? wireColors[0];
    const boot = new THREE.Mesh(
      new THREE.CylinderGeometry(0.058, 0.068, 0.09, 10),
      celMat(colorHex, { roughness: 0.45 })
    );
    boot.position.set(0, height / 2 + 0.04, zOff);
    if (wireKeys[i]) {
      boot.userData.wireKey = wireKeys[i];
      boot.userData.interactive = `wire:${wireKeys[i]}`;
      boot.userData.label = labels[i] || wireKeys[i];
    }
    group.add(boot);
  }

  if (orientation === "horizontalZ") {
    group.rotation.x = Math.PI / 2;
  } else if (orientation === "horizontalNegZ") {
    group.rotation.x = -Math.PI / 2;
  }

  return group;
}

/**
 * 1) 실물 기반 ESP32-WROOM-32 (30핀 USB-C) + ESP32/ESP32S 30P 확장 쉴드
 *    - 상단(-Z): 2x4 전원 블록(3V|5V / GND) + 13열 G/V/S (D13..EN)
 *    - 하단(+Z): 2x4 I2C 블록(GND/VCC/D21/D22) + 13열 G/V/S (D15..D23)
 *    - 좌측(-X): RPW-LED, USB-C, 노란 JUMP(5V-V-3.3V), Micro-USB, 47uF 콘덴서 x2, DC6.5-16V
 */
export function createESP32WithShield() {
  const group = new THREE.Group();
  group.name = "esp32_shield_assembly";

  const pcbSideMat = celMat(0x161a22, { roughness: 0.52 });
  const blackPlasticMat = celMat(0x1b1f28, { roughness: 0.68 });
  const silverMat = celMat(0xdce3ec, { roughness: 0.28, metalness: 0.65 });
  const darkMetalMat = celMat(0x94a3b8, { roughness: 0.35, metalness: 0.6 });
  const goldMat = celMat(0xe5b942, { roughness: 0.28, metalness: 0.68 });
  const icBlackMat = celMat(0x14171f, { roughness: 0.65 });

  // --- A. 30P 확장 쉴드 기하 좌표 (1 unit ≈ 10 mm) ---
  const shieldW = 7.2;
  const shieldD = 5.8;
  const shieldH = 0.18;
  const pinStep = 0.275;

  // 15핀 소켓 X좌표: i=0(VIN/3V3) .. i=14(EN/D23)
  const socketX = (i) => -1.05 + i * pinStep;
  // 13열 메인 G/V/S 헤더 X좌표: col=0(D13/D15) .. col=12(EN/D23) -> 소켓 i=col+2 와 정확히 일렬 정렬!
  const mainColX = (col) => socketX(col + 2);
  // 좌측 4열 보조 헤더 X좌표: col=0..3 (메인 헤더와 0.475 간격 분리)
  const auxColX = (col) => -1.8 + col * pinStep;

  const topSocketZ = -1.27;
  const botSocketZ = 1.27;

  // 실물 84_bot.png / 84_top.png 기준: 안쪽(ESP32쪽)=G, 가운데=V, 바깥쪽(보드 끝)=S
  const topGvsZ = { G: -1.72, V: -1.995, S: -2.27 };
  const botGvsZ = { G: 1.72, V: 1.995, S: 2.27 };

  const topAuxZ = { inner: -1.86, outer: -2.14 }; // inner: 3V,3V,5V,5V | outer: GND x4
  const botAuxZ = { inner: 1.86, outer: 2.14 }; // cols: GND, VCC, D21, D22

  const topMainLabels = ["D13", "D12", "D14", "D27", "D26", "D25", "D33", "D32", "D35", "D34", "VN", "VP", "EN"];
  const botMainLabels = ["D15", "D2", "D4", "D16", "D17", "D5", "D18", "D19", "D21", "RX0", "TX0", "D22", "D23"];
  const botAuxLabels = ["GND", "VCC", "D21", "D22"];

  // 고해상도(2048x1650) 실크스크린 텍스처 — 실제 3D 핀 좌표와 1:1 매핑
  const shieldTex = makeCanvasTexture(2048, 1650, (ctx, cw, ch) => {
    const xToU = (x) => ((x + shieldW / 2) / shieldW) * cw;
    const zToV = (z) => ((z + shieldD / 2) / shieldD) * ch;

    // 블랙 솔더마스크 베이스
    ctx.fillStyle = "#181c24";
    ctx.fillRect(0, 0, cw, ch);

    // 미세한 구리 트레이스 패턴
    ctx.strokeStyle = "rgba(110, 130, 155, 0.22)";
    ctx.lineWidth = 4;
    for (let c = 0; c < 13; c++) {
      const u = xToU(mainColX(c));
      ctx.beginPath();
      ctx.moveTo(u, zToV(topSocketZ));
      ctx.lineTo(u, zToV(topGvsZ.S));
      ctx.moveTo(u, zToV(botSocketZ));
      ctx.lineTo(u, zToV(botGvsZ.S));
      ctx.stroke();
    }

    // 외곽 실크스크린 테두리
    ctx.strokeStyle = "rgba(241, 245, 249, 0.35)";
    ctx.lineWidth = 4;
    ctx.strokeRect(16, 16, cw - 32, ch - 32);

    // 중앙 보드 명칭 (ESP32 분리 보기 시 선명하게 보임)
    ctx.fillStyle = "#f1f5f9";
    ctx.font = "bold 46px monospace";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("ESP32 ESP32S 30P Expansion board", xToU(0.92), zToV(0.0));

    // 소켓 실크스크린 가이드 라인
    ctx.strokeStyle = "rgba(248, 250, 252, 0.72)";
    ctx.lineWidth = 5;
    ctx.strokeRect(
      xToU(socketX(0) - 0.16),
      zToV(topSocketZ - 0.14),
      xToU(socketX(14) + 0.16) - xToU(socketX(0) - 0.16),
      zToV(topSocketZ + 0.14) - zToV(topSocketZ - 0.14)
    );
    ctx.strokeRect(
      xToU(socketX(0) - 0.16),
      zToV(botSocketZ - 0.14),
      xToU(socketX(14) + 0.16) - xToU(socketX(0) - 0.16),
      zToV(botSocketZ + 0.14) - zToV(botSocketZ - 0.14)
    );

    // 상단/하단 13열 핀 번호 실크스크린 + 활성 핀 강조 배지
    const activeTop = { D26: "#ef4444", D25: "#22c55e", D33: "#3b82f6" };
    const activeBot = { D18: "#f59e0b", D19: "#14b8a6", D21: "#a855f7" };

    ctx.textAlign = "center";
    ctx.textBaseline = "middle";

    topMainLabels.forEach((lbl, c) => {
      const u = xToU(mainColX(c));
      const vLbl = zToV(-2.62);
      const accent = activeTop[lbl];
      if (accent) {
        ctx.fillStyle = accent;
        ctx.fillRect(u - 34, vLbl - 28, 68, 56);
        ctx.fillStyle = "#ffffff";
      } else {
        ctx.fillStyle = "#f8fafc";
      }
      ctx.font = "bold 32px monospace";
      ctx.fillText(lbl, u, vLbl);

      // 핀 열 정렬 눈금선
      ctx.strokeStyle = accent || "rgba(248,250,252,0.45)";
      ctx.lineWidth = accent ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(u, zToV(-2.44));
      ctx.lineTo(u, zToV(-2.36));
      ctx.stroke();
    });

    botMainLabels.forEach((lbl, c) => {
      const u = xToU(mainColX(c));
      const vLbl = zToV(2.62);
      const accent = activeBot[lbl];
      if (accent) {
        ctx.fillStyle = accent;
        ctx.fillRect(u - 34, vLbl - 28, 68, 56);
        ctx.fillStyle = "#ffffff";
      } else {
        ctx.fillStyle = "#f8fafc";
      }
      ctx.font = "bold 32px monospace";
      ctx.fillText(lbl, u, vLbl);

      ctx.strokeStyle = accent || "rgba(248,250,252,0.45)";
      ctx.lineWidth = accent ? 4 : 2;
      ctx.beginPath();
      ctx.moveTo(u, zToV(2.36));
      ctx.lineTo(u, zToV(2.44));
      ctx.stroke();
    });

    // 우측(+X) G / V / S 행 박스 실크스크린 (실물 84_bot.png & 84_top.png 동일!)
    const drawGvsBox = (zMap) => {
      const uBox = xToU(3.14);
      const boxW = 78;
      const rowColors = { G: "#64748b", V: "#dc2626", S: "#0f8b8d" };
      ["G", "V", "S"].forEach((ch) => {
        const v = zToV(zMap[ch]);
        ctx.fillStyle = rowColors[ch];
        ctx.fillRect(uBox - boxW / 2, v - 32, boxW, 64);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 4;
        ctx.strokeRect(uBox - boxW / 2, v - 32, boxW, 64);
        ctx.fillStyle = "#ffffff";
        ctx.font = "bold 46px monospace";
        ctx.fillText(ch, uBox, v + 2);
      });
    };
    drawGvsBox(topGvsZ);
    drawGvsBox(botGvsZ);

    // 상단 좌측 2x4 전원 블록 실크스크린: inner = 3V | 5V, outer = GND (실물 84_bot.png 정확 반영!)
    const auxLeftU = xToU(auxColX(0) - 0.16);
    const auxRightU = xToU(auxColX(3) + 0.16);
    const auxMidU = (auxLeftU + auxRightU) / 2;

    // 3V | 5V 박스 (inner 쪽 — ESP32 장착 상태에서도 100% 가독성 확보)
    const v35 = zToV(-1.58);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 3.5;
    ctx.strokeRect(auxLeftU, v35 - 19, auxRightU - auxLeftU, 38);
    ctx.beginPath();
    ctx.moveTo(auxMidU, v35 - 19);
    ctx.lineTo(auxMidU, v35 + 19);
    ctx.stroke();
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold 28px monospace";
    ctx.fillText("3V", (auxLeftU + auxMidU) / 2, v35 + 1);
    ctx.fillStyle = "#f87171";
    ctx.fillText("5V", (auxMidU + auxRightU) / 2, v35 + 1);

    // GND 박스 (outer 쪽)
    const vGnd = zToV(-2.54);
    ctx.fillStyle = "#334155";
    ctx.fillRect(auxLeftU, vGnd - 28, auxRightU - auxLeftU, 56);
    ctx.strokeStyle = "#f8fafc";
    ctx.lineWidth = 4;
    ctx.strokeRect(auxLeftU, vGnd - 28, auxRightU - auxLeftU, 56);
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 36px monospace";
    ctx.fillText("GND", auxMidU, vGnd + 2);

    // 하단 좌측 2x4 I2C 블록 실크스크린: GND, VCC, D21, D22 (실물 84_top.png 정확 반영!)
    botAuxLabels.forEach((lbl, c) => {
      const u = xToU(auxColX(c));
      ctx.fillStyle = "#e2e8f0";
      ctx.font = "bold 26px monospace";
      ctx.fillText(lbl, u, zToV(2.58));
    });

    // 좌측 전원부 실크스크린: RPW-LED, JUMP (5V / V / 3.3V), DC6.5-16V
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 34px monospace";
    ctx.textAlign = "left";
    ctx.fillText("RPW-LED", xToU(-3.45), zToV(-2.62));
    ctx.font = "bold 24px monospace";
    ctx.fillText("R1  U12", xToU(-3.42), zToV(-2.30));

    // 노란 JUMP 선택기 실크스크린
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 30px monospace";
    ctx.textAlign = "center";
    ctx.fillText("JUMP", xToU(-2.46), zToV(-2.05));
    ctx.textAlign = "right";
    ctx.font = "bold 28px monospace";
    ctx.fillStyle = "#fca5a5";
    ctx.fillText("5V", xToU(-2.66), zToV(-1.68));
    ctx.fillStyle = "#fde047";
    ctx.fillText("V", xToU(-2.66), zToV(-1.405));
    ctx.fillStyle = "#7dd3fc";
    ctx.fillText("3.3V", xToU(-2.66), zToV(-1.13));

    ctx.fillStyle = "#f8fafc";
    ctx.textAlign = "left";
    ctx.font = "bold 32px monospace";
    ctx.fillText("DC6.5-16V", xToU(-3.42), zToV(1.18));
  });

  const shieldMesh = addInkEdges(
    new THREE.Mesh(
      new THREE.BoxGeometry(shieldW, shieldH, shieldD),
      [pcbSideMat, pcbSideMat, celMat(0xffffff, { map: shieldTex, roughness: 0.44 }), pcbSideMat, pcbSideMat, pcbSideMat]
    )
  );
  shieldMesh.position.y = shieldH / 2;
  shieldMesh.castShadow = true;
  shieldMesh.receiveShadow = true;
  group.add(shieldMesh);

  // 4개 금도금 마운팅 홀 (실물 위치: 좌상/좌하/우상/우하)
  const holeRingGeo = new THREE.TorusGeometry(0.18, 0.045, 12, 24);
  const holeInnerGeo = new THREE.CylinderGeometry(0.145, 0.145, shieldH + 0.02, 20);
  const holeInnerMat = celMat(0xf8f6f1, { roughness: 0.9 });
  [
    [-2.22, -2.56],
    [-2.22, 2.56],
    [3.28, -1.48],
    [3.28, 1.48],
  ].forEach(([x, z]) => {
    const ring = new THREE.Mesh(holeRingGeo, goldMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, shieldH + 0.008, z);
    group.add(ring);
    const bore = new THREE.Mesh(holeInnerGeo, holeInnerMat);
    bore.position.set(x, shieldH / 2, z);
    group.add(bore);
  });

  // 좌측 전원 포트: USB-C, Micro-USB, DC 배럴잭, AMS1117, SS24 다이오드 x2, 47uF 콘덴서 x2
  const shieldUsbC = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.72, 0.28, 0.78), silverMat));
  shieldUsbC.position.set(-3.32, shieldH + 0.14, -1.52);
  shieldUsbC.castShadow = true;
  group.add(shieldUsbC);

  const shieldMicroUsb = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.22, 0.64), silverMat));
  shieldMicroUsb.position.set(-3.36, shieldH + 0.11, 0.22);
  shieldMicroUsb.castShadow = true;
  group.add(shieldMicroUsb);

  // AMS1117 레귤레이터 + SS24 쇼트키 다이오드 2개
  const regBody = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.14, 0.34), icBlackMat));
  regBody.position.set(-2.52, shieldH + 0.07, 0.22);
  group.add(regBody);
  const regTab = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.08, 0.26), silverMat));
  regTab.position.set(-2.24, shieldH + 0.04, 0.22);
  group.add(regTab);

  [
    [-2.85, -0.58],
    [-2.85, 0.82],
  ].forEach(([x, z]) => {
    const diode = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.36, 0.12, 0.2), icBlackMat));
    diode.position.set(x, shieldH + 0.06, z);
    group.add(diode);
  });

  // DC6.5-16V 배럴 잭 (실물 형태: 뒷면 사각 + 전면 원통 돌출 + 은색 중앙 핀)
  const dcBody = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(1.18, 0.88, 0.86), blackPlasticMat));
  dcBody.position.set(-3.04, shieldH + 0.44, 1.98);
  dcBody.castShadow = true;
  group.add(dcBody);
  const dcPin = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.09, 0.26, 14), silverMat);
  dcPin.rotation.z = Math.PI / 2;
  dcPin.position.set(-3.55, shieldH + 0.46, 1.98);
  group.add(dcPin);

  // CK 47 35V SMD 알루미늄 전해 콘덴서 2개 (실물 0983/0984 사진 그대로 2개!)
  const capTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    ctx.fillStyle = "#dce3ec";
    ctx.fillRect(0, 0, w, h);
    ctx.fillStyle = "#1b263b";
    ctx.fillRect(0, 0, w, 58);
    ctx.fillStyle = "#1b263b";
    ctx.textAlign = "center";
    ctx.font = "bold 46px monospace";
    ctx.fillText("CK", w / 2, 118);
    ctx.fillText("47", w / 2, 168);
    ctx.font = "bold 38px monospace";
    ctx.fillText("35V", w / 2, 214);
  });
  const capTopMat = celMat(0xffffff, { map: capTex, roughness: 0.35, metalness: 0.45 });
  [
    [-1.62, -0.45],
    [-1.62, 0.55],
  ].forEach(([x, z]) => {
    const base = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.08, 0.62), blackPlasticMat));
    base.position.set(x, shieldH + 0.04, z);
    group.add(base);
    const can = addInkShell(
      new THREE.Mesh(
        new THREE.CylinderGeometry(0.28, 0.28, 0.48, 22),
        [silverMat, capTopMat, silverMat]
      ),
      1.06
    );
    can.position.set(x, shieldH + 0.32, z);
    can.castShadow = true;
    group.add(can);
  });

  // 노란색 5V / V / 3.3V 점퍼 (5V-V 연결 + 3.3V 핀 노출 -> 조립 시 5V 설정 한눈에 확인!)
  const jumpBase = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.16, 0.84), blackPlasticMat));
  jumpBase.position.set(-2.46, shieldH + 0.08, -1.405);
  group.add(jumpBase);
  [-1.68, -1.405, -1.13].forEach((z) => {
    const jPin = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.42, 0.055), goldMat);
    jPin.position.set(-2.46, shieldH + 0.26, z);
    group.add(jPin);
  });
  const jumperCap = addInkEdges(
    new THREE.Mesh(new THREE.BoxGeometry(0.26, 0.44, 0.52), celMat(0xf5c518, { roughness: 0.4 }))
  );
  // 5V(-1.68)와 V(-1.405) 사이를 덮어 5V 레일 선택 표시
  jumperCap.position.set(-2.46, shieldH + 0.31, -1.54);
  jumperCap.castShadow = true;
  jumperCap.userData.interactive = "jumper";
  jumperCap.userData.label = "전압 점퍼 (JUMP): 5V–V 연결 (SG90 서보 · HC-SR04 5V 공급)";
  group.add(jumperCap);

  // 쉴드 빨간 전원 LED (RPW-LED / U12)
  const redLedMat = new THREE.MeshStandardMaterial({
    color: 0xff3b30,
    emissive: 0xe62e24,
    emissiveIntensity: 2.0,
  });
  const shieldPwrLed = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.09, 0.11), redLedMat));
  shieldPwrLed.position.set(-3.04, shieldH + 0.045, -2.14);
  group.add(shieldPwrLed);

  // --- B. 수컷 핀 헤더 (실물 정확 배치: 13열x3행 G/V/S 상·하 + 좌측 4열x2행 블록 상·하) ---
  const mainBaseGeo = new THREE.BoxGeometry(13 * pinStep + 0.08, 0.18, 3 * pinStep + 0.06);
  const topMainBase = addInkEdges(new THREE.Mesh(mainBaseGeo, blackPlasticMat));
  topMainBase.position.set(mainColX(6), shieldH + 0.09, topGvsZ.V);
  group.add(topMainBase);

  const botMainBase = addInkEdges(new THREE.Mesh(mainBaseGeo, blackPlasticMat));
  botMainBase.position.set(mainColX(6), shieldH + 0.09, botGvsZ.V);
  group.add(botMainBase);

  const auxBaseGeo = new THREE.BoxGeometry(4 * pinStep + 0.08, 0.18, 2 * pinStep + 0.06);
  const topAuxBase = addInkEdges(new THREE.Mesh(auxBaseGeo, blackPlasticMat));
  topAuxBase.position.set((auxColX(0) + auxColX(3)) / 2, shieldH + 0.09, (topAuxZ.inner + topAuxZ.outer) / 2);
  group.add(topAuxBase);

  const botAuxBase = addInkEdges(new THREE.Mesh(auxBaseGeo, blackPlasticMat));
  botAuxBase.position.set((auxColX(0) + auxColX(3)) / 2, shieldH + 0.09, (botAuxZ.inner + botAuxZ.outer) / 2);
  group.add(botAuxBase);

  // 총 수컷 핀 수: (13*3)*2 + (4*2)*2 = 78 + 16 = 94개
  const totalMalePins = 13 * 3 * 2 + 4 * 2 * 2;
  const instPins = new THREE.InstancedMesh(new THREE.BoxGeometry(0.056, 0.44, 0.056), silverMat, totalMalePins);
  const dummy = new THREE.Object3D();
  let pIdx = 0;

  for (let c = 0; c < 13; c++) {
    const x = mainColX(c);
    for (const z of [topGvsZ.G, topGvsZ.V, topGvsZ.S, botGvsZ.G, botGvsZ.V, botGvsZ.S]) {
      dummy.position.set(x, shieldH + 0.28, z);
      dummy.updateMatrix();
      instPins.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  for (let c = 0; c < 4; c++) {
    const x = auxColX(c);
    for (const z of [topAuxZ.inner, topAuxZ.outer, botAuxZ.inner, botAuxZ.outer]) {
      dummy.position.set(x, shieldH + 0.28, z);
      dummy.updateMatrix();
      instPins.setMatrixAt(pIdx++, dummy.matrix);
    }
  }
  instPins.instanceMatrix.needsUpdate = true;
  group.add(instPins);

  // 중앙 15핀 암컷 소켓 레일 2개 (ESP32 DevKit 장착부)
  const socketLen = 15 * pinStep + 0.1;
  const socketGeo = new THREE.BoxGeometry(socketLen, 0.52, 0.25);
  [topSocketZ, botSocketZ].forEach((z) => {
    const sock = addInkEdges(new THREE.Mesh(socketGeo, blackPlasticMat));
    sock.position.set(socketX(7), shieldH + 0.26, z);
    group.add(sock);

    // 15개 소켓 구멍 시각 표현
    for (let i = 0; i < 15; i++) {
      const hole = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.02, 0.11), icBlackMat);
      hole.position.set(socketX(i), shieldH + 0.525, z);
      group.add(hole);
    }
  });

  // --- C. ESP32-WROOM-32 30P DevKit (실물 IMG_0985.JPG 그대로 블랙 PCB + 30핀 전체 실크스크린) ---
  const devGroup = new THREE.Group();
  const devSeatedY = shieldH + 0.52;
  devGroup.position.set(0.87, devSeatedY, 0);

  const devW = 5.42;
  const devD = 2.86;
  const devH = 0.16;

  // DevKit 로컬 좌표 -> 보드 30핀 소켓과 정확히 수직 일치 (localX = socketX(i) - 0.87)
  const devPinLocalX = (i) => socketX(i) - 0.87;
  const devTopLabels = ["VIN", "GND", "D13", "D12", "D14", "D27", "D26", "D25", "D33", "D32", "D35", "D34", "VN", "VP", "EN"];
  const devBotLabels = ["3V3", "GND", "D15", "D2", "D4", "D16", "D17", "D5", "D18", "D19", "D21", "RX0", "TX0", "D22", "D23"];

  const devTex = makeCanvasTexture(2048, 1080, (ctx, cw, ch) => {
    const xToU = (x) => ((x + devW / 2) / devW) * cw;
    const zToV = (z) => ((z + devD / 2) / devD) * ch;

    ctx.fillStyle = "#161a22"; // 실물 블랙 PCB
    ctx.fillRect(0, 0, cw, ch);

    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 4;
    ctx.strokeRect(10, 10, cw - 20, ch - 20);

    // 30개 은색 납땜 패드 + 모든 핀 번호 실크스크린 (IMG_0985.JPG)
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (let i = 0; i < 15; i++) {
      const u = xToU(devPinLocalX(i));

      // 상단 핀 패드 + 라벨
      const vTopPad = zToV(topSocketZ);
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.arc(u, vTopPad, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#64748b";
      ctx.beginPath();
      ctx.arc(u, vTopPad, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 30px monospace";
      ctx.fillText(devTopLabels[i], u, zToV(-0.98));

      // 하단 핀 패드 + 라벨
      const vBotPad = zToV(botSocketZ);
      ctx.fillStyle = "#cbd5e1";
      ctx.beginPath();
      ctx.arc(u, vBotPad, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#64748b";
      ctx.beginPath();
      ctx.arc(u, vBotPad, 9, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 30px monospace";
      ctx.fillText(devBotLabels[i], u, zToV(0.98));
    }

    // EN / BOOT / PWR / D2 실크스크린 (IMG_0985.JPG 위치 일치)
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 36px monospace";
    ctx.fillText("EN", xToU(-2.22), zToV(-0.46));
    ctx.fillText("BOOT", xToU(-2.22), zToV(0.46));

    ctx.font = "bold 34px monospace";
    ctx.fillText("PWR", xToU(-0.08), zToV(-0.44));
    ctx.fillText("D2", xToU(-0.08), zToV(0.36));

    // 우측 끝 PCB 미앤더 안테나 (실물 블랙-온-블랙 미묘한 구리 패턴)
    ctx.strokeStyle = "#2b3240";
    ctx.lineWidth = 22;
    ctx.lineCap = "square";
    ctx.beginPath();
    const aL = xToU(2.05);
    const aR = xToU(2.58);
    ctx.moveTo(aL, zToV(-0.68));
    ctx.lineTo(aR, zToV(-0.68));
    ctx.lineTo(aR, zToV(-0.34));
    ctx.lineTo(aL + 34, zToV(-0.34));
    ctx.lineTo(aL + 34, zToV(0.0));
    ctx.lineTo(aR, zToV(0.0));
    ctx.lineTo(aR, zToV(0.34));
    ctx.lineTo(aL + 34, zToV(0.34));
    ctx.lineTo(aL + 34, zToV(0.68));
    ctx.stroke();
  });

  const devSideMat = celMat(0x141820, { roughness: 0.55 });
  const devPcb = addInkEdges(
    new THREE.Mesh(
      new THREE.BoxGeometry(devW, devH, devD),
      [devSideMat, devSideMat, celMat(0xffffff, { map: devTex, roughness: 0.45 }), devSideMat, devSideMat, devSideMat]
    )
  );
  devPcb.position.y = devH / 2;
  devPcb.castShadow = true;
  devPcb.receiveShadow = true;
  devGroup.add(devPcb);

  // DevKit 4모서리 마운팅 홀
  const devHoleRingGeo = new THREE.TorusGeometry(0.13, 0.032, 10, 20);
  [
    [-devW / 2 + 0.22, -devD / 2 + 0.22],
    [-devW / 2 + 0.22, devD / 2 - 0.22],
    [devW / 2 - 0.22, -devD / 2 + 0.22],
    [devW / 2 - 0.22, devD / 2 - 0.22],
  ].forEach(([x, z]) => {
    const r = new THREE.Mesh(devHoleRingGeo, silverMat);
    r.rotation.x = Math.PI / 2;
    r.position.set(x, devH + 0.008, z);
    devGroup.add(r);
  });

  // DevKit 하단 30개 수컷 헤더 핀 (분리 보기 시 소켓에 꽂히는 구조 가시화!)
  const devPinsInst = new THREE.InstancedMesh(new THREE.BoxGeometry(0.052, 0.46, 0.052), silverMat, 30);
  let dIdx = 0;
  for (let i = 0; i < 15; i++) {
    const x = devPinLocalX(i);
    for (const z of [topSocketZ, botSocketZ]) {
      dummy.position.set(x, -0.23, z);
      dummy.updateMatrix();
      devPinsInst.setMatrixAt(dIdx++, dummy.matrix);
    }
  }
  devPinsInst.instanceMatrix.needsUpdate = true;
  devGroup.add(devPinsInst);

  // ESP-WROOM-32 브러시드 니켈 RF 쉴드 캔 (IMG_0985.JPG 각인 충실 반영)
  const rfTex = makeCanvasTexture(768, 768, (ctx, w, h) => {
    const grad = ctx.createLinearGradient(0, 0, w, h);
    grad.addColorStop(0, "#d8dee6");
    grad.addColorStop(0.5, "#eef2f6");
    grad.addColorStop(1, "#c4ccd6");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#7c8796";
    ctx.lineWidth = 14;
    ctx.strokeRect(20, 20, w - 40, h - 40);

    // 우상단 핀홀 마크
    ctx.fillStyle = "#334155";
    ctx.beginPath();
    ctx.arc(130, 145, 16, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.translate(w / 2, h / 2);
    ctx.rotate(Math.PI / 2);
    ctx.fillStyle = "#334155";
    ctx.textAlign = "center";
    ctx.font = "bold 56px sans-serif";
    ctx.fillText("ESP-WROOM-32", 0, -175);
    ctx.font = "bold 74px sans-serif";
    ctx.fillText("CE", 0, -35);
    ctx.font = "600 32px monospace";
    ctx.fillText("FCC ID: 2AC7Z-ESP32WROOM32", 0, 165);
    ctx.restore();
  });

  // 모듈 PCB 캐리어 + 캐스텔레이션 패드
  const wroomBase = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(2.42, 0.08, 1.84), icBlackMat));
  wroomBase.position.set(1.45, devH + 0.04, 0);
  devGroup.add(wroomBase);

  const rfCan = addInkEdges(
    new THREE.Mesh(
      new THREE.BoxGeometry(1.74, 0.3, 1.66),
      [silverMat, silverMat, celMat(0xffffff, { map: rfTex, roughness: 0.32, metalness: 0.48 }), silverMat, silverMat, silverMat]
    )
  );
  rfCan.position.set(1.16, devH + 0.19, 0);
  rfCan.castShadow = true;
  devGroup.add(rfCan);

  // DevKit USB-C 포트 + EN / BOOT 버튼 + CH340C 16핀 UART IC + AMS1117 + A7C 탄탈 x2
  const devUsbC = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.28, 0.78), silverMat));
  devUsbC.position.set(-devW / 2 + 0.22, devH + 0.14, 0);
  devUsbC.castShadow = true;
  devGroup.add(devUsbC);

  [-0.82, 0.82].forEach((z) => {
    const frame = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.11, 0.24), silverMat));
    frame.position.set(-devW / 2 + 0.44, devH + 0.055, z);
    devGroup.add(frame);
    const cap = addInkEdges(new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.12, 14), icBlackMat), 40);
    cap.position.set(-devW / 2 + 0.44, devH + 0.135, z);
    devGroup.add(cap);
  });

  // CH340C 16-pin USB-UART IC (하단 중앙)
  const uartChip = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.96, 0.14, 0.42), icBlackMat));
  uartChip.position.set(-1.05, devH + 0.07, 0.22);
  devGroup.add(uartChip);
  for (let p = 0; p < 8; p++) {
    const px = -1.44 + p * 0.11;
    const legTop = new THREE.Mesh(new THREE.BoxGeometry(0.045, 0.05, 0.12), darkMetalMat);
    legTop.position.set(px, devH + 0.03, -0.02);
    devGroup.add(legTop);
    const legBot = legTop.clone();
    legBot.position.z = 0.46;
    devGroup.add(legBot);
  }

  // AMS1117 레귤레이터 + A7C 탄탈 커패시터 2개 (상단 중앙)
  const devReg = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.42, 0.13, 0.32), icBlackMat));
  devReg.position.set(-0.98, devH + 0.065, -0.45);
  devGroup.add(devReg);
  [-1.42, -0.52].forEach((x) => {
    const tant = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.12, 0.18), icBlackMat));
    tant.position.set(x, devH + 0.06, -0.48);
    devGroup.add(tant);
  });

  // PWR 빨간 LED + D2 블루/틸 상태 LED
  const devPwrLed = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.1), redLedMat));
  devPwrLed.position.set(-0.18, devH + 0.04, -0.2);
  devGroup.add(devPwrLed);

  const statusLedMat = new THREE.MeshStandardMaterial({
    color: 0x0f8b8d,
    emissive: 0x0f8b8d,
    emissiveIntensity: 1.8,
  });
  const statusLed = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.08, 0.1), statusLedMat));
  statusLed.position.set(-0.18, devH + 0.04, 0.16);
  devGroup.add(statusLed);

  group.add(devGroup);

  // --- D. 실제 배선용 정확 핀 앵커 (1핀 1연결, 중복 핀 절대 없음!) ---
  const anchorY = shieldH + 0.62;
  const plugY = shieldH + 0.38;

  const anchors = {
    // 상단 좌측 2x4 전원 블록 -> outer GND (col 0, IMG_0975 실물 배선과 동일!)
    rgbGnd: new THREE.Vector3(auxColX(0), anchorY, topAuxZ.outer),
    // 상단 G/V/S 바깥줄(S): D26(col 4), D25(col 5), D33(col 6)
    d26_S: new THREE.Vector3(mainColX(4), anchorY, topGvsZ.S),
    d25_S: new THREE.Vector3(mainColX(5), anchorY, topGvsZ.S),
    d33_S: new THREE.Vector3(mainColX(6), anchorY, topGvsZ.S),

    // 하단 D18(col 6): SG90 3핀 일체형 커넥터 -> G(갈색), V(빨강 5V), S(주황 PWM)
    d18_G: new THREE.Vector3(mainColX(6), anchorY, botGvsZ.G),
    d18_V: new THREE.Vector3(mainColX(6), anchorY, botGvsZ.V),
    d18_S: new THREE.Vector3(mainColX(6), anchorY, botGvsZ.S),

    // 하단 D19(col 7) & D21(col 8): HC-SR04 4개 개별 핀 -> Vcc(D19 V), Trig(D19 S), Echo(D21 S), Gnd(D21 G)
    d19_V: new THREE.Vector3(mainColX(7), anchorY, botGvsZ.V),
    d19_S: new THREE.Vector3(mainColX(7), anchorY, botGvsZ.S),
    d21_S: new THREE.Vector3(mainColX(8), anchorY, botGvsZ.S),
    d21_G: new THREE.Vector3(mainColX(8), anchorY, botGvsZ.G),
  };

  // 각 쉴드 핀에 꽂히는 DuPont 커넥터 생성
  const connectors = [
    {
      pos: [auxColX(0), plugY, topAuxZ.outer],
      pins: 1,
      wireColors: [0x1e2430],
      wireKeys: ["rgb_gnd"],
      labels: ["[RGB GND] 쉴드 상단 GND 블록 ↔ RGB LED '-' 핀"],
    },
    {
      pos: [mainColX(4), plugY, topGvsZ.S],
      pins: 1,
      wireColors: [0xdc3830],
      wireKeys: ["rgb_r"],
      labels: ["[RGB R] 쉴드 D26 (S · 바깥줄) ↔ RGB LED R 핀"],
    },
    {
      pos: [mainColX(5), plugY, topGvsZ.S],
      pins: 1,
      wireColors: [0x16a34a],
      wireKeys: ["rgb_g"],
      labels: ["[RGB G] 쉴드 D25 (S · 바깥줄) ↔ RGB LED G 핀"],
    },
    {
      pos: [mainColX(6), plugY, topGvsZ.S],
      pins: 1,
      wireColors: [0x2563eb],
      wireKeys: ["rgb_b"],
      labels: ["[RGB B] 쉴드 D33 (S · 바깥줄) ↔ RGB LED B 핀"],
    },
    // SG90 3핀 일체형 플러그 (D18 열 G-V-S 3핀에 그대로 수직 장착!)
    {
      pos: [mainColX(6), plugY, botGvsZ.V],
      pins: 3,
      wireColors: [0x78350f, 0xdc3830, 0xea8c1e],
      wireKeys: ["servo_gnd", "servo_vcc", "servo_pwm"],
      labels: [
        "[SG90 GND] D18 (G · 안쪽줄) 갈색선",
        "[SG90 5V] D18 (V · 가운데줄) 빨간선",
        "[SG90 PWM] D18 (S · 바깥줄) 주황선",
      ],
    },
    // HC-SR04 4개 개별 DuPont 플러그
    {
      pos: [mainColX(7), plugY, botGvsZ.V],
      pins: 1,
      wireColors: [0xdc3830],
      wireKeys: ["sonar_vcc"],
      labels: ["[HC-SR04 Vcc] 쉴드 D19 (V · 가운데줄 5V) ↔ 초음파 Vcc"],
    },
    {
      pos: [mainColX(7), plugY, botGvsZ.S],
      pins: 1,
      wireColors: [0x0f8b8d],
      wireKeys: ["sonar_trig"],
      labels: ["[HC-SR04 Trig] 쉴드 D19 (S · 바깥줄) ↔ 초음파 Trig"],
    },
    {
      pos: [mainColX(8), plugY, botGvsZ.S],
      pins: 1,
      wireColors: [0x7c3aed],
      wireKeys: ["sonar_echo"],
      labels: ["[HC-SR04 Echo] 쉴드 D21 (S · 바깥줄) ↔ 초음파 Echo"],
    },
    {
      pos: [mainColX(8), plugY, botGvsZ.G],
      pins: 1,
      wireColors: [0x1e2430],
      wireKeys: ["sonar_gnd"],
      labels: ["[HC-SR04 Gnd] 쉴드 D21 (G · 안쪽줄) ↔ 초음파 Gnd"],
    },
  ];

  // 먼저 보드 전체를 esp32 인터랙티브 태그 지정 후, 점퍼/커넥터 개별 태그 덮어쓰기
  tagInteractive(group, "esp32", "ESP32-WROOM-32 + 30P 확장 쉴드 (우측 PINOUT 탭에서 배선 확인)");
  jumperCap.userData.interactive = "jumper";
  jumperCap.userData.label = "노란 전압 점퍼 (JUMP): 5V–V 연결 (가운데 V 레일에 5V 공급)";

  connectors.forEach((spec) => {
    const conn = createDuPontConnector({
      pins: spec.pins,
      pitch: pinStep,
      wireColors: spec.wireColors,
      wireKeys: spec.wireKeys,
      labels: spec.labels,
    });
    conn.position.set(...spec.pos);
    group.add(conn);
  });

  // ESP32 분리 보기 (Exploded View) 애니메이션 상태
  let targetExploded = false;
  let explodeT = 0;

  function setExploded(flag) {
    targetExploded = Boolean(flag);
  }

  function update(dt) {
    const goal = targetExploded ? 1 : 0;
    explodeT += (goal - explodeT) * Math.min(1, dt * 8);
    devGroup.position.y = devSeatedY + explodeT * 1.65;
  }

  // 조립 라벨용 주요 포인트
  const pinBadges = {
    jump: new THREE.Vector3(-2.46, shieldH + 0.65, -1.54),
    rgbGnd: new THREE.Vector3(auxColX(0), shieldH + 0.72, topAuxZ.outer),
    d26: new THREE.Vector3(mainColX(4), shieldH + 0.72, topGvsZ.S),
    d25: new THREE.Vector3(mainColX(5), shieldH + 0.72, topGvsZ.S),
    d33: new THREE.Vector3(mainColX(6), shieldH + 0.72, topGvsZ.S),
    d18: new THREE.Vector3(mainColX(6), shieldH + 0.72, botGvsZ.V),
    d19: new THREE.Vector3(mainColX(7), shieldH + 0.72, botGvsZ.S),
    d21: new THREE.Vector3(mainColX(8), shieldH + 0.72, botGvsZ.S),
  };

  return {
    group,
    devGroup,
    statusLedMat,
    anchors,
    pinBadges,
    setExploded,
    update,
    calloutAnchor: new THREE.Vector3(0.65, 1.35, -0.15),
  };
}

/**
 * 2) 실물 기반 RGB LED 모듈 (IMG_0977.JPG: 블랙 PCB, 3_clr, R1/R2/R3 151 저항, 2 마운팅홀, - R G B 핀)
 *    - 로컬 기준: -Z 방향에 4핀 수컷 헤더 (좌→우: -, R, G, B), +Z 방향에 마운팅홀 2개
 *    - 씬에서 rotation.y = Math.PI 로 배치 시 실제 실물 회전 그대로 ESP32를 향해 핀이 마주봄 (좌우 반전 없음!)
 */
export function createRGBLedModule() {
  const group = new THREE.Group();
  group.name = "rgb_led_module";

  const pcbW = 1.68;
  const pcbD = 1.92;
  const pcbH = 0.16;
  const pinPitch = 0.275;
  const pinXs = [-1.5 * pinPitch, -0.5 * pinPitch, 0.5 * pinPitch, 1.5 * pinPitch]; // -, R, G, B
  const pinLabels = ["-", "R", "G", "B"];
  const wireColors = [0x1e2430, 0xdc3830, 0x16a34a, 0x2563eb];
  const wireKeys = ["rgb_gnd", "rgb_r", "rgb_g", "rgb_b"];

  const tex = makeCanvasTexture(768, 880, (ctx, cw, ch) => {
    const xToU = (x) => ((x + pcbW / 2) / pcbW) * cw;
    const zToV = (z) => ((z + pcbD / 2) / pcbD) * ch;

    ctx.fillStyle = "#171b23"; // 실물 블랙 PCB
    ctx.fillRect(0, 0, cw, ch);

    ctx.strokeStyle = "rgba(248, 250, 252, 0.42)";
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 18, cw - 36, ch - 36);

    // 상단(-Z) 4핀 라벨: -  R  G  B (IMG_0977.JPG 실물 순서!)
    const badgeColors = ["#475569", "#dc3830", "#16a34a", "#2563eb"];
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    pinLabels.forEach((lbl, idx) => {
      const u = xToU(pinXs[idx]);
      const v = zToV(-0.62);
      ctx.fillStyle = badgeColors[idx];
      ctx.fillRect(u - 36, v - 32, 72, 64);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 50px monospace";
      ctx.fillText(lbl, u, v + 2);
    });

    // 저항 라벨 R1(좌), R2/R3(우) + 3_clr (IMG_0977.JPG)
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 46px monospace";
    ctx.fillText("R1", xToU(-0.6), zToV(-0.14));
    ctx.fillText("R2", xToU(0.56), zToV(-0.24));
    ctx.fillText("R3", xToU(0.6), zToV(0.28));
    ctx.font = "bold 52px monospace";
    ctx.fillText("3_clr", xToU(-0.24), zToV(0.42));
  });

  const pcbSide = celMat(0x161a22);
  const silverMat = celMat(0xdce3ec, { roughness: 0.28, metalness: 0.65 });
  const pcb = addInkEdges(
    new THREE.Mesh(
      new THREE.BoxGeometry(pcbW, pcbH, pcbD),
      [pcbSide, pcbSide, celMat(0xffffff, { map: tex, roughness: 0.45 }), pcbSide, pcbSide, pcbSide]
    )
  );
  pcb.position.y = pcbH / 2;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 하단(+Z) 2개 마운팅 홀 (IMG_0977.JPG 실물 디테일)
  const holeRingGeo = new THREE.TorusGeometry(0.14, 0.036, 10, 20);
  const holeBoreGeo = new THREE.CylinderGeometry(0.11, 0.11, pcbH + 0.02, 16);
  const paperMat = celMat(0xf8f6f1, { roughness: 0.9 });
  [-0.56, 0.56].forEach((x) => {
    const ring = new THREE.Mesh(holeRingGeo, silverMat);
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, pcbH + 0.008, 0.72);
    group.add(ring);
    const bore = new THREE.Mesh(holeBoreGeo, paperMat);
    bore.position.set(x, pcbH / 2, 0.72);
    group.add(bore);
  });

  // 151 SMD 저항 3개 (R1 좌, R2/R3 우)
  [
    [-0.48, 0.08],
    [0.44, -0.02],
    [0.44, 0.18],
  ].forEach(([x, z]) => {
    const r = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.065, 0.1), celMat(0x141821)));
    r.position.set(x, pcbH + 0.032, z);
    group.add(r);
  });

  // 4핀 수컷 헤더 베이스 + 4개 금속 핀 (-Z 방향 돌출)
  const headerBase = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.24, 0.22), celMat(0x1b1f28)));
  headerBase.position.set(0, pcbH + 0.06, -pcbD / 2 - 0.1);
  group.add(headerBase);

  pinXs.forEach((x) => {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.44), silverMat);
    pin.position.set(x, pcbH + 0.06, -pcbD / 2 - 0.28);
    group.add(pin);
  });

  // 5mm 고대비 디퓨즈 RGB LED 캡슐 (흰 배경에서도 또렷한 실루엣 + 선명한 발광 컬러)
  const ledZ = 0.04;
  // 하단 다크 베젤 칼라 + 베이스 플랜지
  const ledBezel = addInkShell(
    new THREE.Mesh(new THREE.CylinderGeometry(0.41, 0.43, 0.1, 24), celMat(0x252c3b, { roughness: 0.6 })),
    1.05
  );
  ledBezel.position.set(0, pcbH + 0.05, ledZ);
  group.add(ledBezel);

  const ledFlange = addInkShell(
    new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.37, 0.1, 24), celMat(0x94a3b8, { roughness: 0.4 })),
    1.07
  );
  ledFlange.position.set(0, pcbH + 0.14, ledZ);
  group.add(ledFlange);

  const ledMat = new THREE.MeshStandardMaterial({
    color: 0x9aa8ba,
    emissive: 0x0f8b8d,
    emissiveIntensity: 1.0,
    roughness: 0.32,
    metalness: 0.04,
  });

  const ledCyl = addInkShell(new THREE.Mesh(new THREE.CylinderGeometry(0.31, 0.31, 0.46, 28), ledMat), 1.095);
  ledCyl.position.set(0, pcbH + 0.42, ledZ);
  ledCyl.castShadow = true;
  group.add(ledCyl);

  const ledDome = addInkShell(
    new THREE.Mesh(new THREE.SphereGeometry(0.31, 28, 18, 0, Math.PI * 2, 0, Math.PI / 2), ledMat),
    1.095
  );
  ledDome.position.set(0, pcbH + 0.65, ledZ);
  group.add(ledDome);

  // 캡슐 허리 부분 미세 다크 림(탑뷰/흰 배경에서도 입체 형태 명확히 구분)
  const domeSeam = new THREE.Mesh(
    new THREE.TorusGeometry(0.315, 0.018, 8, 28),
    celMat(0x1b263b, { roughness: 0.7 })
  );
  domeSeam.rotation.x = Math.PI / 2;
  domeSeam.position.set(0, pcbH + 0.64, ledZ);
  group.add(domeSeam);

  // 상단 돔 위 선명한 하이라이트 캡 (발광 시 밝은 코어, 소등 시 어두운 리드 프레임 느낌)
  const coreMat = new THREE.MeshBasicMaterial({ color: 0x64748b });
  const core = new THREE.Mesh(new THREE.CircleGeometry(0.11, 18), coreMat);
  core.rotation.x = -Math.PI / 2;
  core.position.set(0, pcbH + 0.965, ledZ);
  group.add(core);

  const glowTex = makeCanvasTexture(256, 256, (ctx, w, h) => {
    const g = ctx.createRadialGradient(w / 2, h / 2, 8, w / 2, h / 2, w / 2);
    g.addColorStop(0, "rgba(255,255,255,0.68)");
    g.addColorStop(0.45, "rgba(255,255,255,0.22)");
    g.addColorStop(1, "rgba(255,255,255,0.0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
  });
  const glowDiscMat = new THREE.MeshBasicMaterial({
    map: glowTex,
    color: 0x0f8b8d,
    transparent: true,
    opacity: 0.55,
    depthWrite: false,
  });
  const glowDisc = new THREE.Mesh(new THREE.PlaneGeometry(3.4, 3.4), glowDiscMat);
  glowDisc.rotation.x = -Math.PI / 2;
  glowDisc.position.set(0, 0.025, ledZ);
  group.add(glowDisc);

  const pointLight = new THREE.PointLight(0x0f8b8d, 3.2, 6.5, 1.8);
  pointLight.position.set(0, 1.0, ledZ);
  group.add(pointLight);

  tagInteractive(group, "rgb", "RGB LED 모듈 (클릭: ON/OFF 토글)");

  // 4개 개별 DuPont 커넥터 (-, R, G, B)
  const connLabels = [
    "[RGB GND] RGB LED '-' 핀 ↔ 쉴드 상단 GND 블록",
    "[RGB R] RGB LED R 핀 ↔ 쉴드 D26 (S · 바깥줄)",
    "[RGB G] RGB LED G 핀 ↔ 쉴드 D25 (S · 바깥줄)",
    "[RGB B] RGB LED B 핀 ↔ 쉴드 D33 (S · 바깥줄)",
  ];
  pinXs.forEach((x, idx) => {
    const conn = createDuPontConnector({
      pins: 1,
      height: 0.46,
      wireColors: [wireColors[idx]],
      orientation: "horizontalNegZ",
      wireKeys: [wireKeys[idx]],
      labels: [connLabels[idx]],
    });
    conn.position.set(x, pcbH + 0.06, -pcbD / 2 - 0.44);
    group.add(conn);
  });

  function setRGB(r, g, b) {
    const color = new THREE.Color(r / 255, g / 255, b / 255);
    const brightness = Math.max(r, g, b) / 255;
    if (brightness > 0.02) {
      // 점등 시 채도가 유지되도록 흰색 혼합을 최소화해 흰 배경에서도 색상 선명하게 표시
      ledMat.color.copy(color).lerp(new THREE.Color(0xffffff), 0.16);
      ledMat.emissive.copy(color);
      ledMat.emissiveIntensity = 0.45 + brightness * 1.15;
      coreMat.color.copy(color).lerp(new THREE.Color(0xffffff), 0.55);
    } else {
      // 소등 시에도 흰 제도지 배경과 명확히 구분되는 쿨 슬레이트 반투명 디퓨저 톤
      ledMat.color.setHex(0x8c9bad);
      ledMat.emissive.setHex(0x000000);
      ledMat.emissiveIntensity = 0.0;
      coreMat.color.setHex(0x475569);
    }
    glowDiscMat.color.copy(color);
    glowDiscMat.opacity = brightness * 0.65;
    pointLight.color.copy(color);
    pointLight.intensity = brightness * 3.8;
  }

  const wireZ = -pcbD / 2 - 0.7;
  const wireY = pcbH + 0.06;

  return {
    group,
    setRGB,
    calloutAnchor: new THREE.Vector3(0, 1.05, ledZ),
    pinOffsets: {
      gnd: new THREE.Vector3(pinXs[0], wireY, wireZ),
      r: new THREE.Vector3(pinXs[1], wireY, wireZ),
      g: new THREE.Vector3(pinXs[2], wireY, wireZ),
      b: new THREE.Vector3(pinXs[3], wireY, wireZ),
    },
  };
}

/**
 * 3) 실물 기반 Tower Pro SG90 서보모터 (IMG_0974.JPG / 74_board.png)
 *    - 반투명 로열블루 케이스 + 내부 흰색 기어 트레인 + 실물 금/검정 라벨 + 구멍 뚫린 양팔 흰색 혼
 *    - 하단 측면에서 갈색(GND)-빨강(5V)-주황(PWM) 3선 리본 출구
 */
export function createServoSG90() {
  const group = new THREE.Group();
  group.name = "servo_sg90";

  const blueBodyMat = new THREE.MeshStandardMaterial({
    color: 0x1b52cc,
    roughness: 0.34,
    metalness: 0.06,
    transparent: true,
    opacity: 0.82,
  });

  const body = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(2.26, 2.18, 1.2), blueBodyMat));
  body.position.y = 1.09;
  body.castShadow = true;
  body.receiveShadow = true;
  group.add(body);

  // 내부 은색 모터 캔 + 흰색 기어 2개 (반투명 하우징 너머 실물처럼 비침)
  const motorCan = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 1.15, 16), celMat(0x94a3b8, { metalness: 0.5 }));
  motorCan.position.set(-0.46, 0.82, 0);
  group.add(motorCan);

  const whiteGearMat = celMat(0xf8fafc, { roughness: 0.45 });
  const internalGear1 = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.24, 18), whiteGearMat);
  internalGear1.position.set(0.54, 1.98, 0);
  group.add(internalGear1);
  const internalGear2 = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.24, 16), whiteGearMat);
  internalGear2.position.set(-0.08, 1.98, 0);
  group.add(internalGear2);

  // 좌우 마운팅 날개 + 나사 홀
  const wing = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(3.22, 0.22, 1.2), blueBodyMat));
  wing.position.y = 1.62;
  wing.castShadow = true;
  group.add(wing);

  const slotMat = celMat(0x0f172a, { roughness: 0.8 });
  [-1.38, 1.38].forEach((x) => {
    const hole = new THREE.Mesh(new THREE.CylinderGeometry(0.11, 0.11, 0.24, 12), slotMat);
    hole.position.set(x, 1.62, 0);
    group.add(hole);
  });

  // 상단 기어 하우징 돌출부 (대/소 원통)
  const gearTopBig = addInkShell(
    new THREE.Mesh(new THREE.CylinderGeometry(0.56, 0.56, 0.46, 24), blueBodyMat),
    1.05
  );
  gearTopBig.position.set(0.55, 2.4, 0);
  gearTopBig.castShadow = true;
  group.add(gearTopBig);

  const gearTopSmall = addInkShell(
    new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.27, 0.36, 18), blueBodyMat),
    1.06
  );
  gearTopSmall.position.set(-0.08, 2.34, 0);
  group.add(gearTopSmall);

  // 실물 74_board.png 스티커: 검정 바탕 + 금테 + 상단 "TOWER PRO™" + 중앙 금색 띠 "Micro Servo 9g" + 하단 "SG90"
  const labelTex = makeCanvasTexture(512, 420, (ctx, w, h) => {
    ctx.fillStyle = "#12151c";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#d9bd68";
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    ctx.fillStyle = "#e6ca75";
    ctx.textAlign = "center";
    ctx.font = "bold 54px Georgia, serif";
    ctx.fillText("TOWER PRO™", w / 2, 108);

    // 중앙 금색 메탈릭 밴드
    const grad = ctx.createLinearGradient(0, 145, 0, 290);
    grad.addColorStop(0, "#cbb05c");
    grad.addColorStop(0.5, "#f0dd98");
    grad.addColorStop(1, "#bfa34e");
    ctx.fillStyle = grad;
    ctx.fillRect(36, 148, w - 72, 138);

    ctx.fillStyle = "#151821";
    ctx.font = "bold 46px sans-serif";
    ctx.fillText("Micro Servo", w / 2, 206);
    ctx.font = "bold 44px sans-serif";
    ctx.fillText("9g", w / 2, 264);

    ctx.fillStyle = "#f0dd98";
    ctx.font = "bold 62px monospace";
    ctx.fillText("SG90", w / 2, 362);
  });

  const stickerMat = celMat(0xffffff, { map: labelTex, roughness: 0.42, metalness: 0.2 });
  const stickerFront = new THREE.Mesh(new THREE.PlaneGeometry(1.78, 1.38), stickerMat);
  stickerFront.position.set(0, 0.84, 0.61);
  group.add(stickerFront);
  const stickerBack = new THREE.Mesh(new THREE.PlaneGeometry(1.78, 1.38), stickerMat);
  stickerBack.rotation.y = Math.PI;
  stickerBack.position.set(0, 0.84, -0.61);
  group.add(stickerBack);

  // 케이블 출구 부싱 (우측 하단 -> ESP32 D18 방향)
  const cableBoot = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.18, 0.24, 0.42), celMat(0x1b1f28)));
  cableBoot.position.set(1.16, 0.34, 0);
  group.add(cableBoot);

  // 회전하는 흰색 양팔 서보 혼 (74_board.png 실물 형태 + 링키지 구멍)
  const hornPivot = new THREE.Group();
  hornPivot.position.set(0.55, 2.68, 0);

  const whiteMat = celMat(0xfdfcf9, { roughness: 0.42 });
  const hub = addInkShell(new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.35, 0.26, 20), whiteMat), 1.07);
  hub.castShadow = true;
  hornPivot.add(hub);

  const arm = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(2.74, 0.14, 0.34), whiteMat));
  arm.position.y = 0.08;
  arm.castShadow = true;
  hornPivot.add(arm);

  // 양쪽 암 링키지 홀 3개씩 + 0~180° 방향 표시 점
  const holeDotMat = celMat(0x94a3b8);
  [-1.12, -0.86, -0.6, 0.6, 0.86].forEach((x) => {
    const h = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 0.16, 10), holeDotMat);
    h.position.set(x, 0.08, 0);
    hornPivot.add(h);
  });

  const pointerMat = celMat(0x0f8b8d);
  const pointerDot = addInkShell(
    new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.19, 14), pointerMat),
    1.15
  );
  pointerDot.position.set(1.12, 0.09, 0);
  hornPivot.add(pointerDot);

  const screw = addInkShell(
    new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.08, 14), celMat(0xcbd5e1, { metalness: 0.65 })),
    1.12
  );
  screw.position.y = 0.17;
  hornPivot.add(screw);

  // 날개를 쉽게 잡을 수 있도록 살짝 여유 있는 투명 히트박스 추가
  const hornHitbox = new THREE.Mesh(
    new THREE.BoxGeometry(2.96, 0.44, 0.72),
    new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0, depthWrite: false })
  );
  hornHitbox.position.y = 0.08;
  hornPivot.add(hornHitbox);

  // 0~180° 점선 반원 각도 가이드
  const arcPoints = [];
  for (let deg = 0; deg <= 180; deg += 5) {
    const rad = THREE.MathUtils.degToRad(deg - 90);
    arcPoints.push(new THREE.Vector3(Math.cos(rad) * 1.75, 0.03, -Math.sin(rad) * 1.75));
  }
  const arcMat = new THREE.LineDashedMaterial({ color: 0x0f8b8d, dashSize: 0.16, gapSize: 0.12 });
  const arcLine = new THREE.Line(new THREE.BufferGeometry().setFromPoints(arcPoints), arcMat);
  arcLine.computeLineDistances();
  arcLine.position.set(0.55, 2.62, 0);
  group.add(arcLine);

  group.add(hornPivot);
  tagInteractive(group, "servo", "Tower Pro SG90 서보모터 (본체 클릭: 0°/90°/180° · 날개 드래그: 자유 회전)");
  tagInteractive(hornPivot, "servo_horn", "서보 날개 (드래그해서 0°~180° 각도 조절!)");

  let currentAngle = 90;
  let targetAngle = 90;

  function setTargetAngle(deg) {
    targetAngle = Math.max(0, Math.min(180, Number(deg)));
  }

  function setAngleImmediate(deg) {
    const clamped = Math.max(0, Math.min(180, Number(deg)));
    targetAngle = clamped;
    currentAngle = clamped;
    hornPivot.rotation.y = THREE.MathUtils.degToRad(currentAngle - 90);
  }

  function setHornHover(active) {
    pointerMat.emissive.setHex(active ? 0x14b8a6 : 0x000000);
    pointerMat.emissiveIntensity = active ? 0.9 : 0.0;
    arcMat.color.setHex(active ? 0xd97706 : 0x0f8b8d);
  }

  function getHornPivotWorldPos() {
    const pos = new THREE.Vector3();
    hornPivot.getWorldPosition(pos);
    return pos;
  }

  function worldPointToAngle(worldPt) {
    const localPt = group.worldToLocal(worldPt.clone());
    const dx = localPt.x - hornPivot.position.x;
    const dz = localPt.z - hornPivot.position.z;
    return THREE.MathUtils.radToDeg(Math.atan2(-dz, dx)) + 90;
  }

  function update(dt) {
    currentAngle += (targetAngle - currentAngle) * Math.min(1, dt * 12);
    hornPivot.rotation.y = THREE.MathUtils.degToRad(currentAngle - 90);
  }

  return {
    group,
    hornPivot,
    setTargetAngle,
    setAngleImmediate,
    setHornHover,
    getHornPivotWorldPos,
    worldPointToAngle,
    update,
    calloutAnchor: new THREE.Vector3(0.55, 2.95, 0),
    // 3선 평행 리본 출구: 갈색(GND), 빨강(5V), 주황(PWM)
    wireOrigins: {
      gnd: new THREE.Vector3(1.24, 0.34, -0.11),
      vcc: new THREE.Vector3(1.24, 0.34, 0.0),
      pwm: new THREE.Vector3(1.24, 0.34, 0.11),
    },
  };
}

/**
 * 4) 실물 기반 HC-SR04 초음파 센서 (IMG_0975.JPG) + 드래그 가능한 3D 장애물
 *    - 로열블루 PCB, 4모서리 마운팅홀, T/R 라벨, 상단 은색 4MHz 크리스탈, 메쉬 그릴 내부 알루미늄 콘
 *    - 하단 중앙 4핀(Vcc, Trig, Echo, Gnd) 100% 개방 노출 + 앞/뒷면 양쪽 실크스크린 + 4개 개별 DuPont 커넥터
 */
export function createUltrasonicHCSR04() {
  const group = new THREE.Group();
  group.name = "ultrasonic_hcsr04";

  const pcbW = 4.32;
  const pcbH = 1.98;
  const pcbD = 0.16;
  const pcbCenterY = 1.32;
  const pinPitch = 0.275;
  // 전면(+Z) 기준 좌→우: Vcc, Trig, Echo, Gnd (IMG_0975.JPG 100% 일치!)
  const pinXs = [-1.5 * pinPitch, -0.5 * pinPitch, 0.5 * pinPitch, 1.5 * pinPitch];
  const pinLabels = ["Vcc", "Trig", "Echo", "Gnd"];
  const wireColors = [0xdc3830, 0x0f8b8d, 0x7c3aed, 0x1e2430];
  const wireKeys = ["sonar_vcc", "sonar_trig", "sonar_echo", "sonar_gnd"];

  // 전면 실크스크린 (+Z)
  const frontTex = makeCanvasTexture(1024, 470, (ctx, cw, ch) => {
    const xToU = (x) => ((x + pcbW / 2) / pcbW) * cw;

    ctx.fillStyle = "#1d428a"; // 실물 HC-SR04 블루 PCB
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = "rgba(255,255,255,0.65)";
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, cw - 24, ch - 24);

    // 좌상 T, 우상 R (IMG_0975.JPG)
    ctx.fillStyle = "#ffffff";
    ctx.font = "bold 56px monospace";
    ctx.textAlign = "center";
    ctx.fillText("T", 104, 72);
    ctx.fillText("R", cw - 104, 72);

    // 중앙 상단 HC-SR04 (크리스탈 바로 아래)
    ctx.font = "bold 54px monospace";
    ctx.fillText("HC-SR04", cw / 2, 198);

    // 하단 중앙 4핀 라벨 (세로 배치, IMG_0975.JPG 그대로!)
    const badgeHex = ["#dc3830", "#0f8b8d", "#7c3aed", "#334155"];
    pinLabels.forEach((lbl, idx) => {
      const u = xToU(pinXs[idx]);
      ctx.fillStyle = badgeHex[idx];
      ctx.fillRect(u - 30, ch - 148, 60, 124);
      ctx.save();
      ctx.translate(u, ch - 86);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 34px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(lbl, 0, 2);
      ctx.restore();
    });
  });

  // 후면 실크스크린 (-Z, 보드 뒤에서 봐도 핀 순서 즉시 판독!)
  const backTex = makeCanvasTexture(1024, 470, (ctx, cw, ch) => {
    // BoxGeometry -Z face: u=0 is +X, u=cw is -X
    const xToBackU = (x) => ((-x + pcbW / 2) / pcbW) * cw;

    ctx.fillStyle = "#1a3b7c";
    ctx.fillRect(0, 0, cw, ch);
    ctx.strokeStyle = "rgba(255,255,255,0.45)";
    ctx.lineWidth = 6;
    ctx.strokeRect(12, 12, cw - 24, ch - 24);

    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.font = "bold 36px monospace";
    ctx.textAlign = "center";
    ctx.fillText("HC-SR04 (BACK)", cw / 2, 62);

    const badgeHex = ["#dc3830", "#0f8b8d", "#7c3aed", "#334155"];
    pinLabels.forEach((lbl, idx) => {
      const u = xToBackU(pinXs[idx]);
      ctx.fillStyle = badgeHex[idx];
      ctx.fillRect(u - 30, ch - 138, 60, 114);
      ctx.save();
      ctx.translate(u, ch - 82);
      ctx.rotate(-Math.PI / 2);
      ctx.fillStyle = "#ffffff";
      ctx.font = "bold 32px monospace";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(lbl, 0, 2);
      ctx.restore();
    });
  });

  const blueSide = celMat(0x1a3b7c);
  const silverMat = celMat(0xdce3ec, { roughness: 0.28, metalness: 0.65 });
  const goldMat = celMat(0xe5b942, { roughness: 0.3, metalness: 0.6 });

  const pcb = addInkEdges(
    new THREE.Mesh(new THREE.BoxGeometry(pcbW, pcbH, pcbD), [
      blueSide,
      blueSide,
      blueSide,
      blueSide,
      celMat(0xffffff, { map: frontTex, roughness: 0.45 }),
      celMat(0xffffff, { map: backTex, roughness: 0.48 }),
    ])
  );
  pcb.position.y = pcbCenterY;
  pcb.castShadow = true;
  pcb.receiveShadow = true;
  group.add(pcb);

  // 4모서리 마운팅 홀
  const mHoleGeo = new THREE.TorusGeometry(0.11, 0.028, 8, 18);
  [
    [-pcbW / 2 + 0.2, pcbCenterY + pcbH / 2 - 0.2],
    [pcbW / 2 - 0.2, pcbCenterY + pcbH / 2 - 0.2],
    [-pcbW / 2 + 0.2, pcbCenterY - pcbH / 2 + 0.2],
    [pcbW / 2 - 0.2, pcbCenterY - pcbH / 2 + 0.2],
  ].forEach(([x, y]) => {
    const r = new THREE.Mesh(mHoleGeo, goldMat);
    r.position.set(x, y, pcbD / 2 + 0.008);
    group.add(r);
  });

  // 후면 IC 칩 3개 (MAX232, LM324, MCU)
  [-1.2, 0.0, 1.2].forEach((x) => {
    const ic = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.42, 0.1), celMat(0x181d27)));
    ic.position.set(x, pcbCenterY + 0.14, -pcbD / 2 - 0.05);
    group.add(ic);
  });

  // 양쪽 끝에만 놓이는 슬림 개방형 거치대 (중앙 4핀과 DuPont 커넥터 100% 개방 가시화!)
  const footMat = celMat(0xe8e2d5, { roughness: 0.6 });
  [-1.78, 1.78].forEach((x) => {
    const foot = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(0.76, 0.36, 0.84), footMat));
    foot.position.set(x, 0.18, 0);
    foot.castShadow = true;
    foot.receiveShadow = true;
    group.add(foot);
  });

  // 트윈 알루미늄 초음파 트랜스듀서 + 검은 메쉬 그릴 + 내부 은색 콘 (75_wiring.png 고증!)
  const aluMat = celMat(0xd6dee8, { roughness: 0.28, metalness: 0.52 });
  const meshTex = makeCanvasTexture(384, 384, (ctx, w, h) => {
    ctx.fillStyle = "#181d25";
    ctx.fillRect(0, 0, w, h);

    // 내부 반사 알루미늄 콘
    const rad = ctx.createRadialGradient(w * 0.46, h * 0.46, 12, w / 2, h / 2, w * 0.48);
    rad.addColorStop(0, "#d5dde8");
    rad.addColorStop(0.28, "#8896a8");
    rad.addColorStop(0.65, "#3a4556");
    rad.addColorStop(1, "#141922");
    ctx.fillStyle = rad;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, w * 0.48, 0, Math.PI * 2);
    ctx.fill();

    // 촘촘한 흑색 철망 와이어 메쉬
    ctx.strokeStyle = "rgba(18, 22, 30, 0.85)";
    ctx.lineWidth = 5;
    for (let i = 0; i <= w; i += 18) {
      ctx.beginPath();
      ctx.moveTo(i, 0);
      ctx.lineTo(i, h);
      ctx.moveTo(0, i);
      ctx.lineTo(w, i);
      ctx.stroke();
    }
  });

  [-1.26, 1.26].forEach((x) => {
    const can = addInkShell(new THREE.Mesh(new THREE.CylinderGeometry(0.76, 0.76, 1.08, 32), aluMat), 1.05);
    can.rotation.x = Math.PI / 2;
    can.position.set(x, pcbCenterY, 0.62);
    can.castShadow = true;
    group.add(can);

    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.7, 0.065, 10, 32), aluMat);
    rim.position.set(x, pcbCenterY, 1.16);
    group.add(rim);

    const grille = new THREE.Mesh(
      new THREE.CircleGeometry(0.64, 30),
      celMat(0xffffff, { map: meshTex, roughness: 0.45 })
    );
    grille.position.set(x, pcbCenterY, 1.17);
    group.add(grille);
  });

  // 4MHz 은색 타원형 크리스탈 (상단 중앙, IMG_0975.JPG 위치!)
  const crystal = addInkShell(new THREE.Mesh(new THREE.CapsuleGeometry(0.15, 0.56, 8, 16), silverMat), 1.08);
  crystal.rotation.z = Math.PI / 2;
  crystal.position.set(0, pcbCenterY + 0.68, 0.22);
  group.add(crystal);

  // 4핀 수컷 헤더 + 노출된 금속 핀 (하단 중앙, 뒤쪽 -Z로 꺾인 실물 연결)
  const pinY = pcbCenterY - pcbH / 2 + 0.14;
  const headerBar = addInkEdges(new THREE.Mesh(new THREE.BoxGeometry(1.16, 0.22, 0.22), celMat(0x1b1f28)));
  headerBar.position.set(0, pinY, -pcbD / 2 - 0.1);
  group.add(headerBar);

  pinXs.forEach((x) => {
    const pin = new THREE.Mesh(new THREE.BoxGeometry(0.055, 0.055, 0.42), silverMat);
    pin.position.set(x, pinY, -pcbD / 2 - 0.26);
    group.add(pin);
  });

  // 바닥 위 틸(Teal) 점선 거리 측정선
  const measureLineGeo = new THREE.BufferGeometry().setFromPoints([
    new THREE.Vector3(0, 0.06, 1.2),
    new THREE.Vector3(0, 0.06, 4.0),
  ]);
  const measureLineMat = new THREE.LineDashedMaterial({
    color: 0x0f8b8d,
    dashSize: 0.22,
    gapSize: 0.14,
  });
  const measureLine = new THREE.Line(measureLineGeo, measureLineMat);
  measureLine.computeLineDistances();
  group.add(measureLine);

  // 초음파 파동 아크 링 3개
  const rings = [];
  const ringGeo = new THREE.RingGeometry(0.28, 0.35, 32);
  for (let i = 0; i < 3; i++) {
    const rMat = new THREE.MeshBasicMaterial({
      color: 0x0f8b8d,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, rMat);
    ring.position.set(0, pcbCenterY, 1.22);
    group.add(ring);
    rings.push({ mesh: ring, mat: rMat, offset: i / 3 });
  }

  // 드래그 가능한 3D 타겟 상자 (크래프트/테라코타 박스 + 반사판 타겟 마크)
  const obstacleGroup = new THREE.Group();
  obstacleGroup.position.set(0, 0, 4.0);

  const boxW = 1.9;
  const boxH = 1.6;
  const boxD = 1.45;

  const boxTopTex = makeCanvasTexture(512, 512, (ctx, w, h) => {
    ctx.fillStyle = "#d8a06a";
    ctx.fillRect(0, 0, w, h);
    // 상자 덮개 중앙 접합선 + 테이프
    ctx.fillStyle = "#e6c39a";
    ctx.fillRect(0, h / 2 - 44, w, 88);
    ctx.strokeStyle = "#8a5a32";
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(0, h / 2);
    ctx.lineTo(w, h / 2);
    ctx.stroke();
    ctx.strokeStyle = "rgba(27,38,59,0.22)";
    ctx.lineWidth = 10;
    ctx.strokeRect(18, 18, w - 36, h - 36);
  });

  const boxTargetTex = makeCanvasTexture(512, 430, (ctx, w, h) => {
    ctx.fillStyle = "#cb8e58";
    ctx.fillRect(0, 0, w, h);
    ctx.strokeStyle = "#8a5a32";
    ctx.lineWidth = 8;
    ctx.strokeRect(18, 18, w - 36, h - 36);

    // 초음파 반사 타겟 십자 마크
    ctx.strokeStyle = "#1b263b";
    ctx.lineWidth = 8;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 118, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = "#0f8b8d";
    ctx.lineWidth = 10;
    ctx.beginPath();
    ctx.arc(w / 2, h / 2, 64, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(w / 2 - 148, h / 2);
    ctx.lineTo(w / 2 + 148, h / 2);
    ctx.moveTo(w / 2, h / 2 - 148);
    ctx.lineTo(w / 2, h / 2 + 148);
    ctx.stroke();
  });

  const boxSideMat = celMat(0xc88b55, { roughness: 0.62 });
  const boxTopMat = celMat(0xffffff, { map: boxTopTex, roughness: 0.6 });
  const boxTargetMat = celMat(0xffffff, { map: boxTargetTex, roughness: 0.58 });

  const boxMesh = addInkEdges(
    new THREE.Mesh(new THREE.BoxGeometry(boxW, boxH, boxD), [
      boxSideMat,
      boxSideMat,
      boxTopMat,
      boxSideMat,
      boxSideMat,
      boxTargetMat, // -Z 면이 초음파 센서를 정면으로 바라봄
    ])
  );
  boxMesh.position.y = boxH / 2;
  boxMesh.castShadow = true;
  boxMesh.receiveShadow = true;
  obstacleGroup.add(boxMesh);

  const ringHalo = new THREE.Mesh(
    new THREE.RingGeometry(1.22, 1.32, 32),
    new THREE.MeshBasicMaterial({ color: 0x0f8b8d, transparent: true, opacity: 0.35, side: THREE.DoubleSide })
  );
  ringHalo.rotation.x = -Math.PI / 2;
  ringHalo.position.y = 0.03;
  obstacleGroup.add(ringHalo);

  group.add(obstacleGroup);

  tagInteractive(group, "sonar", "HC-SR04 초음파 거리 센서 (Vcc · Trig · Echo · Gnd)");
  tagInteractive(obstacleGroup, "obstacle", "장애물 상자 (마우스로 앞뒤 드래그!)");

  // 4개 개별 DuPont 커넥터 (-Z 뒤쪽 연결)
  const connLabels = [
    "[HC-SR04 Vcc] 초음파 Vcc ↔ 쉴드 D19 (V · 가운데줄 5V)",
    "[HC-SR04 Trig] 초음파 Trig ↔ 쉴드 D19 (S · 바깥줄)",
    "[HC-SR04 Echo] 초음파 Echo ↔ 쉴드 D21 (S · 바깥줄)",
    "[HC-SR04 Gnd] 초음파 Gnd ↔ 쉴드 D21 (G · 안쪽줄)",
  ];
  pinXs.forEach((x, idx) => {
    const conn = createDuPontConnector({
      pins: 1,
      height: 0.44,
      wireColors: [wireColors[idx]],
      orientation: "horizontalNegZ",
      wireKeys: [wireKeys[idx]],
      labels: [connLabels[idx]],
    });
    conn.position.set(x, pinY, -pcbD / 2 - 0.42);
    group.add(conn);
  });

  let currentCm = 28;
  let targetCm = 28;
  let pulsePhase = 0;

  function cmToLocalZ(cm) {
    const clamped = Math.max(4, Math.min(85, Number(cm)));
    return 1.85 + ((clamped - 4) / 81) * 5.0;
  }

  function localZToCm(z) {
    const ratio = (z - 1.85) / 5.0;
    return Math.max(4, Math.min(85, 4 + ratio * 81));
  }

  function setDistance(cm) {
    if (cm === null || cm === undefined || Number.isNaN(Number(cm))) return;
    targetCm = Math.max(4, Math.min(85, Number(cm)));
  }

  function update(dt) {
    currentCm += (targetCm - currentCm) * Math.min(1, dt * 11);
    const obsZ = cmToLocalZ(currentCm);
    obstacleGroup.position.z = obsZ;

    const posAttr = measureLine.geometry.attributes.position;
    posAttr.setXYZ(1, 0, 0.06, obsZ - 0.74);
    posAttr.needsUpdate = true;
    measureLine.computeLineDistances();

    const colorHex = currentCm < 20 ? 0xc94a38 : currentCm < 42 ? 0xd99b26 : 0x0f8b8d;
    measureLineMat.color.setHex(colorHex);

    const beamLen = Math.max(0.4, obsZ - 1.85);
    pulsePhase = (pulsePhase + dt * 1.1) % 1;
    rings.forEach(({ mesh, mat, offset }) => {
      const p = (pulsePhase + offset) % 1;
      mesh.position.z = 1.22 + p * beamLen;
      const s = 0.65 + p * (0.65 + beamLen * 0.22);
      mesh.scale.set(s, s, 1);
      mat.color.setHex(colorHex);
      mat.opacity = (1 - p) * 0.58;
    });
  }

  const wireZ = -pcbD / 2 - 0.66;

  return {
    group,
    obstacleGroup,
    setDistance,
    localZToCm,
    update,
    calloutAnchor: new THREE.Vector3(0, 2.42, 0.4),
    getObstacleAnchor: () => new THREE.Vector3(0, 1.72, obstacleGroup.position.z),
    getMidMeasureAnchor: () => new THREE.Vector3(0, 0.25, (1.2 + obstacleGroup.position.z - 0.74) * 0.5),
    pinOffsets: {
      vcc: new THREE.Vector3(pinXs[0], pinY, wireZ),
      trig: new THREE.Vector3(pinXs[1], pinY, wireZ),
      echo: new THREE.Vector3(pinXs[2], pinY, wireZ),
      gnd: new THREE.Vector3(pinXs[3], pinY, wireZ),
    },
  };
}

/**
 * 5) 잉크 외곽선 점퍼 와이어 + 하이라이트 / 딤 지원 + 애니메이션 전류 흐름 펄스
 */
export function createFlowWire({
  key,
  points,
  colorHex,
  label = "",
  pulseCount = 2,
  radius = 0.048,
}) {
  const curve = new THREE.CatmullRomCurve3(points, false, "catmullrom", 0.45);
  const geo = new THREE.TubeGeometry(curve, 44, radius, 10, false);
  const mat = celMat(colorHex, { roughness: 0.44, transparent: true, opacity: 1.0 });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.userData.wireKey = key;
  mesh.userData.interactive = `wire:${key}`;
  mesh.userData.label = label;

  const shellGeo = new THREE.TubeGeometry(curve, 44, radius + 0.015, 10, false);
  const shellMat = new THREE.MeshBasicMaterial({
    color: INK_HEX,
    side: THREE.BackSide,
    transparent: true,
    opacity: 1.0,
  });
  const shell = new THREE.Mesh(shellGeo, shellMat);
  mesh.add(shell);

  // 전류 흐름 펄스 구체들
  const pulses = [];
  const pulseGeo = new THREE.SphereGeometry(0.082, 12, 10);
  const pulseMat = new THREE.MeshBasicMaterial({ color: 0xffffff });
  for (let i = 0; i < pulseCount; i++) {
    const dot = new THREE.Mesh(pulseGeo, pulseMat);
    mesh.add(dot);
    pulses.push({ dot, offset: i / pulseCount });
  }

  let phase = 0;
  let dimmed = false;

  function setHighlight(mode) {
    // mode: "normal" | "active" | "dim"
    dimmed = mode === "dim";
    if (mode === "active") {
      mat.opacity = 1.0;
      mat.emissive.setHex(colorHex);
      mat.emissiveIntensity = 0.55;
      shellMat.color.setHex(0xffffff);
      shellMat.opacity = 1.0;
      mesh.renderOrder = 5;
    } else if (mode === "dim") {
      mat.opacity = 0.2;
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0.0;
      shellMat.color.setHex(INK_HEX);
      shellMat.opacity = 0.14;
      mesh.renderOrder = 1;
    } else {
      mat.opacity = 1.0;
      mat.emissive.setHex(0x000000);
      mat.emissiveIntensity = 0.0;
      shellMat.color.setHex(INK_HEX);
      shellMat.opacity = 1.0;
      mesh.renderOrder = 2;
    }
  }

  function update(dt, active, speed = 0.55) {
    phase = (phase + dt * speed) % 1;
    pulses.forEach(({ dot, offset }) => {
      dot.visible = active && !dimmed;
      if (dot.visible) {
        curve.getPointAt((phase + offset) % 1, dot.position);
      }
    });
  }

  return {
    key,
    label,
    mesh,
    curve,
    midPoint: curve.getPointAt(0.5),
    setHighlight,
    update,
  };
}
