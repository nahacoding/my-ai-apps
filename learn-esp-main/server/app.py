from contextlib import asynccontextmanager
from pathlib import Path
from typing import Any

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from server.ble_bridge import BLEBridge
from server.mock_device import MockESP32

WEB_DIR = Path(__file__).resolve().parent.parent / "web"


class TwinHub:
    """Three.js WebSocket 클라이언트와 Mock/BLE 디바이스를 연결하는 중앙 허브."""

    def __init__(self) -> None:
        self.clients: set[WebSocket] = set()
        self.mode: str = "mock"  # "mock" | "ble"
        self.mock = MockESP32(on_state=self._on_device_state)
        self.ble = BLEBridge(
            on_state=self._on_device_state,
            on_event=self._on_ble_event,
        )
        self.last_state: dict[str, Any] = self.mock.snapshot()

    def status_payload(self) -> dict[str, Any]:
        return {
            "t": "status",
            "mode": self.mode,
            "ble_connected": self.ble.is_connected,
            "ble_device": self.ble.connected_device,
            "sim_wave": self.mock.sim_wave,
        }

    async def broadcast(self, message: dict[str, Any]) -> None:
        dead: list[WebSocket] = []
        for ws in list(self.clients):
            try:
                await ws.send_json(message)
            except Exception:
                dead.append(ws)
        for ws in dead:
            self.clients.discard(ws)

    async def _on_device_state(self, state: dict[str, Any]) -> None:
        if state.get("source") != self.mode:
            return
        self.last_state = state
        await self.broadcast(state)

    async def _on_ble_event(self, event: str, info: dict[str, Any]) -> None:
        if event == "connected":
            self.mode = "ble"
            self.mock.enabled = False
        elif event == "disconnected" and self.mode == "ble":
            pass
        await self.broadcast({"t": "log", "dir": "sys", "payload": f"BLE {event}: {info}"})
        await self.broadcast(self.status_payload())

    async def set_mode(self, mode: str) -> None:
        if mode not in ("mock", "ble"):
            return
        self.mode = mode
        self.mock.enabled = mode == "mock"
        await self.broadcast(self.status_payload())
        if mode == "mock":
            self.last_state = self.mock.snapshot()
            await self.broadcast(self.last_state)

    async def handle_ws_message(self, ws: WebSocket, data: dict[str, Any]) -> None:
        msg_type = data.get("t")

        if msg_type == "cmd":
            await self.broadcast({"t": "log", "dir": "tx", "payload": data})
            if self.mode == "mock":
                await self.mock.handle_command(data)
            else:
                try:
                    await self.ble.send_command(data)
                except Exception as exc:
                    await ws.send_json({"t": "error", "message": str(exc)})

        elif msg_type == "sim":
            await self.mock.handle_sim(data)
            await self.broadcast(self.status_payload())

        elif msg_type == "set_mode":
            await self.set_mode(str(data.get("mode", "mock")))

        elif msg_type == "ble_scan":
            await ws.send_json({"t": "log", "dir": "sys", "payload": "BLE 스캔 중..."})
            try:
                devices = await self.ble.scan(timeout=4.0)
                await ws.send_json({"t": "ble_devices", "devices": devices})
            except Exception as exc:
                await ws.send_json({"t": "error", "message": f"BLE 스캔 실패: {exc}"})

        elif msg_type == "ble_connect":
            address = str(data.get("address", ""))
            name = str(data.get("name", ""))
            if not address:
                await ws.send_json({"t": "error", "message": "연결할 BLE 주소가 없습니다."})
                return
            await self.broadcast({"t": "log", "dir": "sys", "payload": f"BLE 연결 시도: {name or address}"})
            try:
                await self.ble.connect(address, name=name)
            except Exception as exc:
                await ws.send_json({"t": "error", "message": f"BLE 연결 실패: {exc}"})
                await self.broadcast(self.status_payload())

        elif msg_type == "ble_disconnect":
            await self.ble.disconnect()
            await self.broadcast({"t": "log", "dir": "sys", "payload": "BLE 연결 해제"})
            await self.broadcast(self.status_payload())


hub = TwinHub()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    hub.mock.start()
    try:
        yield
    finally:
        await hub.mock.stop()
        await hub.ble.disconnect()


app = FastAPI(title="Learn ESP", lifespan=lifespan)


@app.get("/")
async def index() -> FileResponse:
    return FileResponse(WEB_DIR / "index.html")


@app.get("/api/health")
async def health() -> dict[str, Any]:
    return {"ok": True, **hub.status_payload()}


@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket) -> None:
    await ws.accept()
    hub.clients.add(ws)
    try:
        await ws.send_json(hub.status_payload())
        await ws.send_json(hub.last_state)
        while True:
            data = await ws.receive_json()
            if isinstance(data, dict):
                await hub.handle_ws_message(ws, data)
    except WebSocketDisconnect:
        pass
    finally:
        hub.clients.discard(ws)


app.mount("/static", StaticFiles(directory=WEB_DIR), name="static")
app.mount("/", StaticFiles(directory=WEB_DIR, html=True), name="web")
