# Commands

## Environment

```bash
uv sync
```

## Dashboard Server (FastAPI + BLE + Three.js)

```bash
uv run uvicorn server.app:app --reload --host 127.0.0.1 --port 8000
```

## mpremote

```bash
# 연결된 시리얼 포트 확인
uv run mpremote devs

# 저장 없이 즉시 실행
uv run mpremote run device/main.py

# 보드 파일 목록 확인
uv run mpremote ls

# 파일 업로드 후 리셋
uv run mpremote cp device/main.py :main.py + reset
uv run mpremote cp device/config.py :config.py + cp device/ble_nus.py :ble_nus.py + cp device/main.py :main.py + reset

# REPL 접속 (종료: Ctrl+])
uv run mpremote repl
```

## esptool

```bash
# 칩 정보 확인
uv run esptool chip-id

# 플래시 초기화
uv run esptool erase-flash

# 펌웨어 플래싱 (보드별 시작 주소 확인: 일반 ESP32=0x1000, S3/C3=0x0)
uv run esptool --baud 460800 write-flash 0x1000 <firmware.bin>
```
