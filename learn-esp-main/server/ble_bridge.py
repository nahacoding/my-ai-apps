import asyncio
import json
from typing import Any, Awaitable, Callable

from bleak import BleakClient, BleakScanner

NUS_SERVICE_UUID = "6e400001-b5a3-f393-e0a9-e50e24dcca9e"
NUS_RX_UUID = "6e400002-b5a3-f393-e0a9-e50e24dcca9e"
NUS_TX_UUID = "6e400003-b5a3-f393-e0a9-e50e24dcca9e"
DEFAULT_DEVICE_NAME = "esp32-twin"

StateCallback = Callable[[dict[str, Any]], Awaitable[None]]
EventCallback = Callable[[str, dict[str, Any]], Awaitable[None]]


class BLEBridge:
    """bleak 기반 ESP32 BLE (Nordic UART Service) 양방향 브리지."""

    def __init__(self, on_state: StateCallback, on_event: EventCallback) -> None:
        self._on_state = on_state
        self._on_event = on_event
        self._client: BleakClient | None = None
        self._rx_buf = bytearray()
        self._loop: asyncio.AbstractEventLoop | None = None
        self.connected_device: dict[str, str] | None = None

    @property
    def is_connected(self) -> bool:
        return self._client is not None and self._client.is_connected

    async def scan(self, timeout: float = 4.0) -> list[dict[str, Any]]:
        discovered = await BleakScanner.discover(timeout=timeout, return_adv=True)
        results: list[dict[str, Any]] = []
        for device, adv in discovered.values():
            raw_name = (device.name or adv.local_name or "").strip()
            uuids = [u.lower() for u in (adv.service_uuids or [])]
            has_nus = NUS_SERVICE_UUID in uuids
            # 이름 없는 기기는 제외 (단, NUS UUID를 가진 타겟은 유지)
            if not raw_name and not has_nus:
                continue
            name = raw_name or "ESP32-NUS"
            is_target = (
                DEFAULT_DEVICE_NAME.lower() in name.lower()
                or has_nus
                or "esp32" in name.lower()
            )
            results.append(
                {
                    "address": device.address,
                    "name": name,
                    "rssi": adv.rssi,
                    "is_target": is_target,
                }
            )
        results.sort(key=lambda d: (not d["is_target"], -(d["rssi"] or -999)))
        return results

    async def connect(self, address: str, name: str = "") -> None:
        await self.disconnect()
        self._loop = asyncio.get_running_loop()
        self._rx_buf = bytearray()

        client = BleakClient(
            address,
            disconnected_callback=self._handle_disconnect,
        )
        await client.connect(timeout=10.0)
        await client.start_notify(NUS_TX_UUID, self._handle_notify)
        self._client = client
        self.connected_device = {"address": address, "name": name or address}
        await self._on_event("connected", self.connected_device)
        await self.send_command({"t": "cmd", "ping": 1})

    async def disconnect(self) -> None:
        client = self._client
        self._client = None
        self.connected_device = None
        if client is not None:
            try:
                if client.is_connected:
                    await client.stop_notify(NUS_TX_UUID)
                    await client.disconnect()
            except Exception:
                pass

    def _handle_disconnect(self, _client: BleakClient) -> None:
        self._client = None
        prev = self.connected_device
        self.connected_device = None
        if self._loop is not None:
            self._loop.create_task(
                self._on_event("disconnected", prev or {})
            )

    def _handle_notify(self, _sender: Any, data: bytearray) -> None:
        self._rx_buf.extend(data)
        while b"\n" in self._rx_buf:
            idx = self._rx_buf.index(b"\n")
            raw = bytes(self._rx_buf[:idx])
            self._rx_buf = self._rx_buf[idx + 1 :]
            try:
                msg = json.loads(raw.decode("utf-8").strip())
                if isinstance(msg, dict):
                    msg["source"] = "ble"
                    if self._loop is not None:
                        self._loop.create_task(self._on_state(msg))
            except Exception:
                pass

    async def send_command(self, cmd: dict[str, Any]) -> None:
        if not self.is_connected or self._client is None:
            raise RuntimeError("BLE 디바이스가 연결되어 있지 않습니다.")
        payload = (json.dumps(cmd, separators=(",", ":")) + "\n").encode("utf-8")
        mtu = max(20, getattr(self._client, "mtu_size", 23) - 3)
        for i in range(0, len(payload), mtu):
            await self._client.write_gatt_char(
                NUS_RX_UUID,
                payload[i : i + mtu],
                response=False,
            )
