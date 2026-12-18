// =========================================================
// Dual Transport: FastAPI WebSocket (local) OR Client Mock + Web Bluetooth (static/GitHub Pages)
// =========================================================

const NUS_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e";
const NUS_RX_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e";
const NUS_TX_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e";
const WEB_BLE_CHUNK_SIZE = 20;

function distanceToAuto(cm) {
  const clamped = Math.max(5.0, Math.min(60.0, cm));
  const ratio = (clamped - 5.0) / 55.0;
  const angle = Math.floor(ratio * 180);
  let rgb;
  if (ratio < 0.35) {
    rgb = [255, 45, 45];
  } else if (ratio < 0.7) {
    rgb = [255, 190, 20];
  } else {
    rgb = [30, 230, 130];
  }
  return { rgb, angle };
}

class LocalMockESP32 {
  constructor(onState) {
    this._onState = onState;
    this._timer = null;
    this.enabled = true;

    this.rgb = [0, 210, 255];
    this.servo = 90;
    this.autoLink = false;
    this.simWave = true;
    this.distance = 28.0;
    this.pins = {
      rgb: [26, 25, 33],
      servo: 18,
      trig: 19,
      echo: 21,
    };
    this._phase = 0.0;
  }

  snapshot() {
    return {
      t: "state",
      d: Math.round(this.distance * 10) / 10,
      rgb: [...this.rgb],
      servo: this.servo,
      auto: this.autoLink,
      pins: this.pins,
      source: "mock",
    };
  }

  start() {
    if (this._timer !== null) return;
    this._timer = setInterval(() => {
      if (!this.enabled) return;
      if (this.simWave) {
        this._phase += 0.08;
        this.distance = 34.0 + 26.0 * Math.sin(this._phase);
      }
      if (this.autoLink) {
        const mapped = distanceToAuto(this.distance);
        this.rgb = mapped.rgb;
        this.servo = mapped.angle;
      }
      this._onState(this.snapshot());
    }, 100);
  }

  stop() {
    if (this._timer !== null) {
      clearInterval(this._timer);
      this._timer = null;
    }
  }

  handleCommand(cmd) {
    if ("auto" in cmd) {
      this.autoLink = Boolean(cmd.auto);
    }
    if (Array.isArray(cmd.rgb) && cmd.rgb.length === 3) {
      this.autoLink = false;
      this.rgb = cmd.rgb.map((v) => Math.max(0, Math.min(255, Math.round(Number(v) || 0))));
    }
    if ("servo" in cmd) {
      this.autoLink = false;
      this.servo = Math.max(0, Math.min(180, Math.round(Number(cmd.servo) || 0)));
    }
    if (this.enabled) {
      this._onState(this.snapshot());
    }
  }

  handleSim(payload) {
    if ("wave" in payload) {
      this.simWave = Boolean(payload.wave);
    }
    if ("distance" in payload) {
      this.simWave = false;
      this.distance = Math.max(3.0, Math.min(120.0, Number(payload.distance) || 28.0));
    }
    if (this.autoLink) {
      const mapped = distanceToAuto(this.distance);
      this.rgb = mapped.rgb;
      this.servo = mapped.angle;
    }
    if (this.enabled) {
      this._onState(this.snapshot());
    }
  }
}

class WebBluetoothBridge {
  constructor(onState, onEvent) {
    this._onState = onState;
    this._onEvent = onEvent;
    this._device = null;
    this._rxChar = null;
    this._txChar = null;
    this._decoder = new TextDecoder("utf-8");
    this._encoder = new TextEncoder();
    this._rxBuffer = "";
    this._writeChain = Promise.resolve();
    this.connectedDevice = null;

    this._boundNotify = (ev) => this._handleNotify(ev);
    this._boundDisconnect = () => this._handleDisconnect();
  }

  get isSupported() {
    return typeof navigator !== "undefined" && Boolean(navigator.bluetooth?.requestDevice);
  }

  get isConnected() {
    return Boolean(this._device?.gatt?.connected && this._rxChar && this._txChar);
  }

  async connect() {
    if (!this.isSupported) {
      throw new Error("이 브라우저는 Web Bluetooth를 지원하지 않습니다. Chrome 또는 Edge를 사용하세요.");
    }

    const device = await navigator.bluetooth.requestDevice({
      filters: [
        { services: [NUS_SERVICE_UUID] },
        { namePrefix: "esp32" },
        { namePrefix: "ESP32" },
      ],
      optionalServices: [NUS_SERVICE_UUID],
    });

    await this.disconnect();

    this._device = device;
    this._rxBuffer = "";
    this._decoder = new TextDecoder("utf-8");
    device.addEventListener("gattserverdisconnected", this._boundDisconnect);

    const server = await device.gatt.connect();
    const service = await server.getPrimaryService(NUS_SERVICE_UUID);
    const rxChar = await service.getCharacteristic(NUS_RX_UUID);
    const txChar = await service.getCharacteristic(NUS_TX_UUID);

    txChar.addEventListener("characteristicvaluechanged", this._boundNotify);
    await txChar.startNotifications();

    this._rxChar = rxChar;
    this._txChar = txChar;
    this.connectedDevice = {
      address: device.id,
      name: device.name || "ESP32-NUS",
    };

    this._onEvent("connected", this.connectedDevice);
    await this.sendCommand({ t: "cmd", ping: 1 });
  }

  async disconnect() {
    const device = this._device;
    const txChar = this._txChar;

    this._rxChar = null;
    this._txChar = null;
    this._device = null;
    this.connectedDevice = null;
    this._rxBuffer = "";

    if (txChar) {
      try {
        txChar.removeEventListener("characteristicvaluechanged", this._boundNotify);
        if (device?.gatt?.connected) {
          await txChar.stopNotifications();
        }
      } catch {
        // Ignore cleanup errors on already-disconnected devices.
      }
    }

    if (device) {
      device.removeEventListener("gattserverdisconnected", this._boundDisconnect);
      try {
        if (device.gatt?.connected) {
          device.gatt.disconnect();
        }
      } catch {
        // Ignore disconnect errors.
      }
    }
  }

  _handleDisconnect() {
    const prev = this.connectedDevice || {};
    if (this._txChar) {
      try {
        this._txChar.removeEventListener("characteristicvaluechanged", this._boundNotify);
      } catch {
        // Ignore.
      }
    }
    this._rxChar = null;
    this._txChar = null;
    this._device = null;
    this.connectedDevice = null;
    this._rxBuffer = "";
    this._onEvent("disconnected", prev);
  }

  _handleNotify(event) {
    const value = event.target?.value;
    if (!value) return;
    const chunk = this._decoder.decode(value, { stream: true });
    this._rxBuffer += chunk;

    let idx;
    while ((idx = this._rxBuffer.indexOf("\n")) !== -1) {
      const raw = this._rxBuffer.slice(0, idx).trim();
      this._rxBuffer = this._rxBuffer.slice(idx + 1);
      if (!raw) continue;
      try {
        const msg = JSON.parse(raw);
        if (msg && typeof msg === "object") {
          msg.source = "ble";
          this._onState(msg);
        }
      } catch {
        // Ignore partial or malformed lines.
      }
    }
  }

  sendCommand(cmd) {
    if (!this.isConnected || !this._rxChar) {
      return Promise.reject(new Error("BLE 디바이스가 연결되어 있지 않습니다."));
    }
    const payload = this._encoder.encode(`${JSON.stringify(cmd)}\n`);
    const rxChar = this._rxChar;

    const writeTask = async () => {
      for (let i = 0; i < payload.length; i += WEB_BLE_CHUNK_SIZE) {
        if (!this.isConnected || this._rxChar !== rxChar) return;
        const slice = payload.subarray(i, i + WEB_BLE_CHUNK_SIZE);
        if (rxChar.properties?.writeWithoutResponse && typeof rxChar.writeValueWithoutResponse === "function") {
          await rxChar.writeValueWithoutResponse(slice);
        } else if (typeof rxChar.writeValueWithResponse === "function") {
          await rxChar.writeValueWithResponse(slice);
        } else {
          await rxChar.writeValue(slice);
        }
      }
    };

    this._writeChain = this._writeChain.then(writeTask, writeTask);
    return this._writeChain;
  }
}

class LocalTransport {
  constructor(handlers) {
    this.kind = "local";
    this._handlers = handlers;
    this.mode = "mock";
    this.mock = new LocalMockESP32((state) => this._onDeviceState(state));
    this.ble = new WebBluetoothBridge(
      (state) => this._onDeviceState(state),
      (event, info) => this._onBleEvent(event, info)
    );
    this.bleSupported = this.ble.isSupported;
  }

  start() {
    this.mock.start();
    this._handlers.onMessage({
      t: "log",
      dir: "sys",
      payload: this.bleSupported
        ? "Standalone mode ready (Client Mock + Web Bluetooth)"
        : "Standalone mode ready (Client Mock — Web Bluetooth는 Chrome/Edge 지원)",
    });
    this._handlers.onMessage(this._statusPayload());
    this._handlers.onMessage(this.mock.snapshot());
  }

  _statusPayload() {
    return {
      t: "status",
      mode: this.mode,
      ble_connected: this.ble.isConnected,
      ble_device: this.ble.connectedDevice,
      sim_wave: this.mock.simWave,
    };
  }

  _onDeviceState(state) {
    if (state.source !== this.mode) return;
    this._handlers.onMessage(state);
  }

  _onBleEvent(event, info) {
    if (event === "connected") {
      this.mode = "ble";
      this.mock.enabled = false;
    }
    this._handlers.onMessage({
      t: "log",
      dir: "sys",
      payload: `BLE ${event}: ${info?.name || info?.address || ""}`.trim(),
    });
    this._handlers.onMessage(this._statusPayload());
  }

  send(data) {
    const type = data?.t;

    if (type === "cmd") {
      this._handlers.onMessage({ t: "log", dir: "tx", payload: data });
      if (this.mode === "mock") {
        this.mock.handleCommand(data);
      } else {
        this.ble.sendCommand(data).catch((err) => {
          this._handlers.onMessage({ t: "error", message: err?.message || String(err) });
        });
      }
      return;
    }

    if (type === "sim") {
      this.mock.handleSim(data);
      this._handlers.onMessage(this._statusPayload());
      return;
    }

    if (type === "set_mode") {
      const next = data.mode === "ble" ? "ble" : "mock";
      this.mode = next;
      this.mock.enabled = next === "mock";
      this._handlers.onMessage(this._statusPayload());
      if (next === "mock") {
        this._handlers.onMessage(this.mock.snapshot());
      }
      return;
    }

    if (type === "ble_connect") {
      this._handlers.onMessage({ t: "log", dir: "sys", payload: "Web Bluetooth 기기 선택창 열기..." });
      this.ble.connect().catch((err) => {
        if (err?.name === "NotFoundError") {
          this._handlers.onMessage({ t: "log", dir: "sys", payload: "BLE 기기 선택이 취소되었습니다." });
        } else {
          this._handlers.onMessage({ t: "error", message: `BLE 연결 실패: ${err?.message || err}` });
        }
        this._handlers.onMessage(this._statusPayload());
      });
      return;
    }

    if (type === "ble_disconnect") {
      this.ble.disconnect().then(() => {
        this._handlers.onMessage({ t: "log", dir: "sys", payload: "BLE 연결 해제" });
        this._handlers.onMessage(this._statusPayload());
      });
    }
  }
}

class WebSocketTransport {
  constructor(handlers) {
    this.kind = "ws";
    this.bleSupported = true;
    this._handlers = handlers;
    this._ws = null;
  }

  start() {
    this._connect();
  }

  _connect() {
    const proto = location.protocol === "https:" ? "wss" : "ws";
    const ws = new WebSocket(`${proto}://${location.host}/ws`);
    this._ws = ws;

    ws.onopen = () => {
      this._handlers.onMessage({ t: "log", dir: "sys", payload: "WebSocket connected (FastAPI)" });
    };

    ws.onclose = () => {
      this._handlers.onDisconnect?.();
      setTimeout(() => this._connect(), 1500);
    };

    ws.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        this._handlers.onMessage(msg);
      } catch {
        // Ignore malformed messages.
      }
    };
  }

  send(payload) {
    if (this._ws && this._ws.readyState === WebSocket.OPEN) {
      this._ws.send(JSON.stringify(payload));
    }
  }
}

async function detectFastAPIBackend() {
  const params = new URLSearchParams(location.search);
  const forced = params.get("backend");
  if (forced === "static" || forced === "local") return false;
  if (forced === "ws" || forced === "fastapi") return true;

  // GitHub Pages 및 로컬 파일 열기에서는 불필요한 /api/health 404 요청 생략
  if (location.protocol === "file:" || location.hostname.endsWith(".github.io")) {
    return false;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 900);
  try {
    const res = await fetch("/api/health", {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!res.ok) return false;
    const data = await res.json();
    return Boolean(data && data.ok === true);
  } catch {
    return false;
  } finally {
    clearTimeout(timeout);
  }
}

export async function createTransport(handlers) {
  const hasFastAPI = await detectFastAPIBackend();
  const transport = hasFastAPI
    ? new WebSocketTransport(handlers)
    : new LocalTransport(handlers);
  return transport;
}
