'use strict';

/**
 * 외부 CDN 의존성 없이 브라우저 WebSocket으로 동작하는 경량 MQTT 3.1.1 클라이언트
 * - 128바이트 이상 가변 길이 패킷 인코딩/디코딩 지원
 * - 다중 브로커 폴백(443 포트 우선) 및 자동 재연결
 */
window.MasilMqttMini = (function () {
  const encoder = typeof TextEncoder !== 'undefined' ? new TextEncoder() : null;
  const decoder = typeof TextDecoder !== 'undefined' ? new TextDecoder('utf-8') : null;

  function encodeUtf8(str) {
    if (encoder) return encoder.encode(str);
    const utf8 = unescape(encodeURIComponent(str));
    const arr = new Uint8Array(utf8.length);
    for (let i = 0; i < utf8.length; i += 1) arr[i] = utf8.charCodeAt(i);
    return arr;
  }

  function decodeUtf8(bytes) {
    if (decoder) return decoder.decode(bytes);
    let s = '';
    for (let i = 0; i < bytes.length; i += 1) s += String.fromCharCode(bytes[i]);
    return decodeURIComponent(escape(s));
  }

  function encodeRemainingLength(len) {
    const out = [];
    let x = len;
    do {
      let digit = x % 128;
      x = Math.floor(x / 128);
      if (x > 0) digit |= 128;
      out.push(digit);
    } while (x > 0);
    return out;
  }

  function packStr(str) {
    const bytes = encodeUtf8(str);
    const len = bytes.length;
    const out = new Uint8Array(2 + len);
    out[0] = (len >> 8) & 0xff;
    out[1] = len & 0xff;
    out.set(bytes, 2);
    return out;
  }

  function concatArrays(parts) {
    let total = 0;
    for (let i = 0; i < parts.length; i += 1) total += parts[i].length;
    const out = new Uint8Array(total);
    let offset = 0;
    for (let i = 0; i < parts.length; i += 1) {
      out.set(parts[i], offset);
      offset += parts[i].length;
    }
    return out;
  }

  function buildConnectPacket(clientId, keepAliveSec) {
    const protoName = packStr('MQTT');
    const header = concatArrays([
      protoName,
      new Uint8Array([4, 0x02, (keepAliveSec >> 8) & 0xff, keepAliveSec & 0xff])
    ]);
    const payload = packStr(clientId);
    const remLen = encodeRemainingLength(header.length + payload.length);
    return concatArrays([new Uint8Array([0x10, ...remLen]), header, payload]);
  }

  function buildSubscribePacket(packetId, topic) {
    const varHeader = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff]);
    const topicBytes = packStr(topic);
    const qos = new Uint8Array([0]);
    const remLen = encodeRemainingLength(varHeader.length + topicBytes.length + qos.length);
    return concatArrays([new Uint8Array([0x82, ...remLen]), varHeader, topicBytes, qos]);
  }

  function buildPublishPacket(topic, message, retain) {
    const topicBytes = packStr(topic);
    const msgBytes = encodeUtf8(message);
    const remLen = encodeRemainingLength(topicBytes.length + msgBytes.length);
    const firstByte = retain ? 0x31 : 0x30;
    return concatArrays([new Uint8Array([firstByte, ...remLen]), topicBytes, msgBytes]);
  }

  function buildPingPacket() {
    return new Uint8Array([0xc0, 0x00]);
  }

  function buildDisconnectPacket() {
    return new Uint8Array([0xe0, 0x00]);
  }

  function connect(urls, options) {
    const opts = options || {};
    const onMessage = opts.onMessage || function () {};
    const onStatus = opts.onStatus || function () {};
    const topics = Array.isArray(opts.topics) ? opts.topics.slice() : [];
    const clientId = `masil_${Math.random().toString(36).slice(2, 10)}_${Date.now().toString(36).slice(-4)}`;

    let brokerIdx = 0;
    let ws = null;
    let closed = false;
    let connected = false;
    let hasConnectedCurrent = false;
    let primaryFailCount = 0;
    let packetIdSeq = 1;
    let rxBuffer = new Uint8Array(0);
    let pingTimer = null;
    let connectTimer = null;
    let reconnectTimer = null;

    function clearTimers() {
      if (pingTimer) { clearInterval(pingTimer); pingTimer = null; }
      if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
      if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null; }
    }

    function parseBuffer() {
      while (rxBuffer.length >= 2) {
        let multiplier = 1;
        let remLen = 0;
        let idx = 1;
        let encodedByte = 0;
        let complete = true;

        do {
          if (idx >= rxBuffer.length) {
            complete = false;
            break;
          }
          encodedByte = rxBuffer[idx];
          remLen += (encodedByte & 127) * multiplier;
          multiplier *= 128;
          idx += 1;
        } while ((encodedByte & 128) !== 0 && idx < 5);

        if (!complete || rxBuffer.length < idx + remLen) break;

        const packetType = rxBuffer[0] >> 4;
        const flags = rxBuffer[0] & 0x0f;
        const body = rxBuffer.subarray(idx, idx + remLen);
        rxBuffer = rxBuffer.subarray(idx + remLen);

        if (packetType === 2) {
          // CONNACK
          if (connectTimer) { clearTimeout(connectTimer); connectTimer = null; }
          connected = true;
          hasConnectedCurrent = true;
          if (brokerIdx === 0) primaryFailCount = 0;
          if (topics.length === 0) {
            onStatus('connected', urls[brokerIdx]);
          } else {
            topics.forEach((t) => sendSubscribe(t));
          }
          pingTimer = setInterval(() => {
            if (ws && ws.readyState === 1) {
              try { ws.send(buildPingPacket()); } catch (_) { /* ignore */ }
            }
          }, 20000);
        } else if (packetType === 9) {
          // SUBACK: 구독 완료 후 연결 준비 알림
          onStatus('connected', urls[brokerIdx]);
        } else if (packetType === 3) {
          // PUBLISH
          if (body.length < 2) continue;
          const topicLen = (body[0] << 8) | body[1];
          let pos = 2 + topicLen;
          if (pos > body.length) continue;
          const topic = decodeUtf8(body.subarray(2, pos));
          const qos = (flags >> 1) & 0x03;
          if (qos > 0) pos += 2;
          if (pos > body.length) continue;
          const payload = decodeUtf8(body.subarray(pos));
          onMessage(topic, payload);
        }
      }
    }

    function sendSubscribe(topic) {
      if (!ws || ws.readyState !== 1 || !connected) return;
      packetIdSeq = (packetIdSeq % 65534) + 1;
      try {
        ws.send(buildSubscribePacket(packetIdSeq, topic));
      } catch (_) { /* ignore */ }
    }

    function tryNextBroker(delayMs) {
      if (closed) return;
      clearTimers();
      const wasConnected = hasConnectedCurrent;
      hasConnectedCurrent = false;
      connected = false;
      onStatus('reconnecting', urls[brokerIdx]);
      reconnectTimer = setTimeout(() => {
        if (urls.length > 1) {
          if (brokerIdx === 0) {
            // 주 브로커에서 정상 연결 후 일시 끊김은 같은 주 브로커로 재연결해 사용자 간 브로커 분리를 방지
            if (wasConnected) {
              primaryFailCount = 0;
            } else {
              primaryFailCount += 1;
              if (primaryFailCount >= 2) {
                brokerIdx = 1;
                primaryFailCount = 0;
              }
            }
          } else {
            brokerIdx = (brokerIdx + 1) % urls.length;
          }
        }
        openSocket();
      }, delayMs || 1500);
    }

    function openSocket() {
      if (closed || typeof WebSocket === 'undefined') return;
      clearTimers();
      connected = false;
      rxBuffer = new Uint8Array(0);
      const url = urls[brokerIdx];
      onStatus('connecting', url);

      try {
        ws = new WebSocket(url, 'mqtt');
        ws.binaryType = 'arraybuffer';
      } catch (_) {
        tryNextBroker(1200);
        return;
      }

      connectTimer = setTimeout(() => {
        if (!connected && !closed) {
          try { ws.close(); } catch (_) { /* ignore */ }
          tryNextBroker(400);
        }
      }, 4500);

      ws.onopen = () => {
        if (closed) return;
        try {
          ws.send(buildConnectPacket(clientId, 30));
        } catch (_) {
          tryNextBroker(800);
        }
      };

      ws.onmessage = (ev) => {
        if (closed || !ev || !ev.data) return;
        const chunk = new Uint8Array(ev.data);
        rxBuffer = concatArrays([rxBuffer, chunk]);
        parseBuffer();
      };

      ws.onerror = () => {
        if (!connected && !closed) {
          tryNextBroker(800);
        }
      };

      ws.onclose = () => {
        if (!closed) {
          tryNextBroker(1800);
        }
      };
    }

    openSocket();

    return {
      subscribe(topic) {
        if (!topics.includes(topic)) topics.push(topic);
        sendSubscribe(topic);
      },
      publish(topic, message, options) {
        if (!ws || ws.readyState !== 1 || !connected) return false;
        const retain = Boolean(options && options.retain);
        try {
          ws.send(buildPublishPacket(topic, message, retain));
          return true;
        } catch (_) {
          return false;
        }
      },
      isConnected() {
        return connected;
      },
      close() {
        closed = true;
        clearTimers();
        if (ws) {
          try {
            if (ws.readyState === 1) ws.send(buildDisconnectPacket());
            ws.close();
          } catch (_) { /* ignore */ }
          ws = null;
        }
      }
    };
  }

  return { connect };
})();
