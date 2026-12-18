import bluetooth
from micropython import const

_IRQ_CENTRAL_CONNECT = const(1)
_IRQ_CENTRAL_DISCONNECT = const(2)
_IRQ_GATTS_WRITE = const(3)
_IRQ_MTU_EXCHANGED = const(21)

_FLAG_WRITE = const(0x0008)
_FLAG_WRITE_NO_RESPONSE = const(0x0004)
_FLAG_NOTIFY = const(0x0010)
_FLAG_READ = const(0x0002)

# Nordic UART Service (NUS)
NUS_SERVICE_UUID = bluetooth.UUID("6E400001-B5A3-F393-E0A9-E50E24DCCA9E")
NUS_RX_UUID = bluetooth.UUID("6E400002-B5A3-F393-E0A9-E50E24DCCA9E")
NUS_TX_UUID = bluetooth.UUID("6E400003-B5A3-F393-E0A9-E50E24DCCA9E")

_NUS_SERVICE = (
    NUS_SERVICE_UUID,
    (
        (NUS_TX_UUID, _FLAG_NOTIFY | _FLAG_READ),
        (NUS_RX_UUID, _FLAG_WRITE | _FLAG_WRITE_NO_RESPONSE),
    ),
)


def _adv_payload(name, service_uuid):
    payload = bytearray()

    def _append(adv_type, value):
        payload.extend(bytes((len(value) + 1, adv_type)))
        payload.extend(value)

    _append(0x01, b"\x06")  # General Discoverable + BLE only
    _append(0x09, name.encode("utf-8"))
    uuid_bytes = bytes(service_uuid)
    if len(payload) + len(uuid_bytes) + 2 <= 31:
        _append(0x07, uuid_bytes)
    return payload


def _scan_resp_payload(service_uuid):
    payload = bytearray()
    uuid_bytes = bytes(service_uuid)
    payload.extend(bytes((len(uuid_bytes) + 1, 0x07)))
    payload.extend(uuid_bytes)
    return payload


class BLENusServer:
    """MicroPython 내장 bluetooth 모듈 기반 Nordic UART Service 서버."""

    def __init__(self, name="ESP32-3D-TWIN"):
        self._name = name
        self._ble = bluetooth.BLE()
        self._ble.active(True)
        try:
            self._ble.config(gap_name=name)
        except Exception:
            pass
        try:
            self._ble.config(mtu=256)
        except Exception:
            pass
        self._ble.irq(self._irq)

        ((self._tx_handle, self._rx_handle),) = self._ble.gatts_register_services(
            (_NUS_SERVICE,)
        )
        try:
            self._ble.gatts_set_buffer(self._rx_handle, 256, False)
            self._ble.gatts_set_buffer(self._tx_handle, 256, False)
        except Exception:
            pass

        self._connections = set()
        self._mtu = 20
        self._rx_buf = bytearray()
        self._rx_lines = []

        self._adv_data = _adv_payload(name, NUS_SERVICE_UUID)
        self._resp_data = _scan_resp_payload(NUS_SERVICE_UUID)
        self._advertise()

    @property
    def is_connected(self):
        return len(self._connections) > 0

    def _advertise(self, interval_us=100_000):
        self._ble.gap_advertise(
            interval_us,
            adv_data=self._adv_data,
            resp_data=self._resp_data,
        )

    def _irq(self, event, data):
        if event == _IRQ_CENTRAL_CONNECT:
            conn_handle, _, _ = data
            self._connections.add(conn_handle)
            self._mtu = 20
        elif event == _IRQ_CENTRAL_DISCONNECT:
            conn_handle, _, _ = data
            self._connections.discard(conn_handle)
            self._rx_buf = bytearray()
            self._advertise()
        elif event == _IRQ_MTU_EXCHANGED:
            _, mtu = data
            self._mtu = max(20, mtu - 3)
        elif event == _IRQ_GATTS_WRITE:
            conn_handle, value_handle = data
            if value_handle == self._rx_handle:
                chunk = self._ble.gatts_read(self._rx_handle)
                if chunk:
                    self._rx_buf.extend(chunk)
                    while b"\n" in self._rx_buf:
                        idx = self._rx_buf.index(b"\n")
                        raw_line = bytes(self._rx_buf[:idx])
                        self._rx_buf = self._rx_buf[idx + 1 :]
                        try:
                            line = raw_line.decode("utf-8").strip()
                            if line:
                                self._rx_lines.append(line)
                        except Exception:
                            pass

    def pop_lines(self):
        if not self._rx_lines:
            return []
        lines = self._rx_lines
        self._rx_lines = []
        return lines

    def send_line(self, text):
        if not self._connections:
            return
        payload = (text + "\n").encode("utf-8")
        chunk_size = self._mtu
        for conn_handle in tuple(self._connections):
            for i in range(0, len(payload), chunk_size):
                try:
                    self._ble.gatts_notify(
                        conn_handle, self._tx_handle, payload[i : i + chunk_size]
                    )
                except Exception:
                    pass
