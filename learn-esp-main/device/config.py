# ESP32-WROOM-32 (30핀 DevKit + 확장 쉴드) 핀 배치 설정
# 실제 배선과 다르면 여기 번호만 수정해서 업로드하면 됩니다.

BLE_NAME = "esp32-twin"

# RGB LED 모듈 (- R G B, 공통 음극)
PIN_RGB_R = 26
PIN_RGB_G = 25
PIN_RGB_B = 33

# Tower Pro SG90 서보모터 (신호선: 주황/노랑, VCC: 5V, GND: 갈색)
PIN_SERVO = 18

# HC-SR04 초음파 센서 (VCC: 5V, Echo 5V -> ESP32 3.3V 분압 저항 권장)
PIN_TRIG = 19
PIN_ECHO = 21

# 보드 내장 LED (BLE 대기: 깜빡임 / 연결됨: 점등)
PIN_STATUS_LED = 2

# 텔레메트리 전송 주기 (ms) - 100ms = 10Hz
TELEMETRY_MS = 100
