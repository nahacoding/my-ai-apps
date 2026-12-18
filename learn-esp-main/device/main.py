try:
    import asyncio
except ImportError:
    import uasyncio as asyncio

import gc
import json
import time

import machine
from machine import PWM, Pin

import config
from ble_nus import BLENusServer


class RGBLed:
    """공통 음극(- R G B) RGB LED PWM 제어."""

    def __init__(self, pin_r, pin_g, pin_b):
        self._r = PWM(Pin(pin_r), freq=1000)
        self._g = PWM(Pin(pin_g), freq=1000)
        self._b = PWM(Pin(pin_b), freq=1000)
        self.rgb = [0, 0, 0]
        self.set_rgb(0, 0, 0)

    def set_rgb(self, r, g, b):
        r = max(0, min(255, int(r)))
        g = max(0, min(255, int(g)))
        b = max(0, min(255, int(b)))
        self.rgb = [r, g, b]
        self._r.duty_u16(r * 257)
        self._g.duty_u16(g * 257)
        self._b.duty_u16(b * 257)


class ServoSG90:
    """Tower Pro SG90 (50Hz, 0.5ms ~ 2.4ms 펄스폭) 제어."""

    def __init__(self, pin):
        self._pwm = PWM(Pin(pin), freq=50)
        self.angle = 90
        self.set_angle(90)

    def set_angle(self, angle):
        angle = max(0, min(180, int(angle)))
        self.angle = angle
        # 50Hz(20ms) 기준: 0.5ms = 2.5%(1638), 2.4ms = 12.0%(7864)
        duty = int(1638 + (angle / 180.0) * (7864 - 1638))
        self._pwm.duty_u16(duty)


class HCSR04:
    """HC-SR04 초음파 거리 센서 (cm)."""

    def __init__(self, trig_pin, echo_pin):
        self._trig = Pin(trig_pin, Pin.OUT)
        self._echo = Pin(echo_pin, Pin.IN)
        self._trig.value(0)

    def read_cm(self):
        self._trig.value(0)
        time.sleep_us(2)
        self._trig.value(1)
        time.sleep_us(10)
        self._trig.value(0)

        duration = machine.time_pulse_us(self._echo, 1, 25_000)
        if duration < 0:
            return None
        cm = (duration / 2.0) / 29.1
        if cm < 2.0 or cm > 400.0:
            return None
        return round(cm, 1)


def _distance_to_auto(cm):
    """초음파 거리(5~60cm)에 따라 RGB 색상과 서보 각도를 자동 매핑."""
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


async def run():
    ble = BLENusServer(name=config.BLE_NAME)
    rgb_led = RGBLed(config.PIN_RGB_R, config.PIN_RGB_G, config.PIN_RGB_B)
    servo = ServoSG90(config.PIN_SERVO)
    sonar = HCSR04(config.PIN_TRIG, config.PIN_ECHO)
    status_led = Pin(config.PIN_STATUS_LED, Pin.OUT)

    auto_link = False
    last_distance = None
    tick = 0

    def send_state():
        msg = {
            "t": "state",
            "d": last_distance,
            "rgb": rgb_led.rgb,
            "servo": servo.angle,
            "auto": auto_link,
            "pins": {
                "rgb": [config.PIN_RGB_R, config.PIN_RGB_G, config.PIN_RGB_B],
                "servo": config.PIN_SERVO,
                "trig": config.PIN_TRIG,
                "echo": config.PIN_ECHO,
            },
        }
        ble.send_line(json.dumps(msg))

    print("ESP32 BLE Digital Twin advertising:", config.BLE_NAME)

    while True:
        # 1) 수신된 BLE JSON 명령 처리
        for line in ble.pop_lines():
            try:
                cmd = json.loads(line)
            except Exception:
                continue

            if cmd.get("t") != "cmd":
                continue

            if "auto" in cmd:
                auto_link = bool(cmd["auto"])
            if "rgb" in cmd and isinstance(cmd["rgb"], list) and len(cmd["rgb"]) == 3:
                auto_link = False
                rgb_led.set_rgb(cmd["rgb"][0], cmd["rgb"][1], cmd["rgb"][2])
            if "servo" in cmd:
                auto_link = False
                servo.set_angle(cmd["servo"])
            if cmd.get("ping") or "rgb" in cmd or "servo" in cmd or "auto" in cmd:
                send_state()

        # 2) 초음파 거리 측정
        dist = sonar.read_cm()
        if dist is not None:
            last_distance = dist

        # 3) 자동 연동 모드 적용
        if auto_link and last_distance is not None:
            auto_rgb, auto_angle = _distance_to_auto(last_distance)
            rgb_led.set_rgb(auto_rgb[0], auto_rgb[1], auto_rgb[2])
            servo.set_angle(auto_angle)

        # 4) BLE 연결 시 상태 송신 / 대기 시 내장 LED 깜빡임
        if ble.is_connected:
            status_led.value(1)
            send_state()
        else:
            status_led.value(1 if (tick % 10) < 2 else 0)

        tick += 1
        if tick % 50 == 0:
            gc.collect()

        await asyncio.sleep_ms(config.TELEMETRY_MS)


if __name__ == "__main__":
    asyncio.run(run())
