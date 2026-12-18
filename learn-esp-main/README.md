# Learn ESP

ESP32(MicroPython)와 Three.js를 블루투스로 연결한 3D 대시보드입니다.
보드 없이도 체험할 수 있으며, [GitHub Pages 데모](https://safecorners.github.io/learn-esp/)에서 Web Bluetooth로 바로 연결할 수 있습니다.

## 주요 기능
- **3D 시각화**: ESP32 + 30P 확장 쉴드, HC-SR04, RGB LED, SG90 서보 실시간 동기화 및 배선·핀아웃 강조
- **양방향 BLE 제어**: RGB 색상·서보 각도 수동 제어 및 초음파 거리 연동(`auto_link`)
- **듀얼 실행 모드**: 로컬 FastAPI + Bleak 서버 또는 정적 웹(Mock + Web Bluetooth)

## 빠른 시작
```bash
# 1) 로컬 대시보드 실행 (http://127.0.0.1:8000)
uv sync
uv run uvicorn server.app:app --reload --host 127.0.0.1 --port 8000

# 2) ESP32 MicroPython 코드 업로드 (USB 연결 후)
uv run mpremote cp device/config.py :config.py + cp device/ble_nus.py :ble_nus.py + cp device/main.py :main.py + reset
```

## 기본 핀 배치 (`device/config.py`)
- **RGB LED (공통 음극)**: R `D26`, G `D25`, B `D33`
- **SG90 서보모터**: PWM `D18` (50Hz)
- **HC-SR04 초음파**: TRIG `D19`, ECHO `D21`

## 구조
- `device/` — ESP32 MicroPython 펌웨어 (BLE NUS, 센서·액추에이터 제어)
- `server/` — FastAPI WebSocket 허브 및 Bleak BLE 브릿지 · Mock 디바이스
- `web/` — Three.js 3D 대시보드 및 Web Bluetooth 클라이언트
