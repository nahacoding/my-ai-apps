import asyncio
import math
from typing import Any, Awaitable, Callable

StateCallback = Callable[[dict[str, Any]], Awaitable[None]]


def _distance_to_auto(cm: float) -> tuple[list[int], int]:
    clamped = max(5.0, min(60.0, cm))
    ratio = (clamped - 5.0) / 55.0
    angle = int(ratio * 180)
    if ratio < 0.35:
        rgb = [255, 45, 45]
    elif ratio < 0.7:
        rgb = [255, 190, 20]
    else:
        rgb = [30, 230, 130]
    return rgb, angle


class MockESP32:
    """실물 ESP32가 연결되지 않았을 때 동일한 BLE 프로토콜로 동작하는 가상 디바이스."""

    def __init__(self, on_state: StateCallback) -> None:
        self._on_state = on_state
        self._task: asyncio.Task[None] | None = None
        self.enabled = True

        self.rgb: list[int] = [0, 210, 255]
        self.servo: int = 90
        self.auto_link: bool = False
        self.sim_wave: bool = True
        self.distance: float = 28.0
        self.pins = {
            "rgb": [26, 25, 33],
            "servo": 18,
            "trig": 19,
            "echo": 21,
        }
        self._phase = 0.0

    def snapshot(self) -> dict[str, Any]:
        return {
            "t": "state",
            "d": round(self.distance, 1),
            "rgb": list(self.rgb),
            "servo": self.servo,
            "auto": self.auto_link,
            "pins": self.pins,
            "source": "mock",
        }

    def start(self) -> None:
        if self._task is None or self._task.done():
            self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        if self._task is not None and not self._task.done():
            self._task.cancel()
            try:
                await self._task
            except asyncio.CancelledError:
                pass
        self._task = None

    async def handle_command(self, cmd: dict[str, Any]) -> None:
        if "auto" in cmd:
            self.auto_link = bool(cmd["auto"])
        if "rgb" in cmd and isinstance(cmd["rgb"], list) and len(cmd["rgb"]) == 3:
            self.auto_link = False
            self.rgb = [max(0, min(255, int(v))) for v in cmd["rgb"]]
        if "servo" in cmd:
            self.auto_link = False
            self.servo = max(0, min(180, int(cmd["servo"])))
        if self.enabled:
            await self._on_state(self.snapshot())

    async def handle_sim(self, payload: dict[str, Any]) -> None:
        if "wave" in payload:
            self.sim_wave = bool(payload["wave"])
        if "distance" in payload:
            self.sim_wave = False
            self.distance = max(3.0, min(120.0, float(payload["distance"])))
        if self.auto_link:
            self.rgb, self.servo = _distance_to_auto(self.distance)
        if self.enabled:
            await self._on_state(self.snapshot())

    async def _loop(self) -> None:
        while True:
            await asyncio.sleep(0.1)
            if not self.enabled:
                continue
            if self.sim_wave:
                self._phase += 0.08
                self.distance = 34.0 + 26.0 * math.sin(self._phase)
            if self.auto_link:
                self.rgb, self.servo = _distance_to_auto(self.distance)
            await self._on_state(self.snapshot())
