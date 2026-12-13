<?php

/**
 * Notificación opcional hacia el sidecar realtime-ws (/publish).
 * Si REALTIME_WS_PUBLISH_URL no está definido, no hace nada.
 */
class RealtimePublisher
{
    public static function accessChanged(?int $accessPointId = null): void
    {
        $url = getenv('REALTIME_WS_PUBLISH_URL');
        if ($url === false || trim((string) $url) === '') {
            return;
        }
        $url = trim((string) $url);
        $payload = json_encode(['access_point_id' => $accessPointId]);
        if ($payload === false) {
            return;
        }

        $secret = getenv('REALTIME_PUBLISH_SECRET') ?: '';
        if ($secret === '') {
            return;
        }
        $headers = "Content-Type: application/json\r\nX-Realtime-Secret: " . $secret . "\r\n";

        $ctx = stream_context_create([
            'http' => [
                'method' => 'POST',
                'header' => $headers,
                'content' => $payload,
                'timeout' => 0.4,
                'ignore_errors' => true,
            ],
        ]);
        // shortcut: no reintento; si el sidecar cae, el silent refresh no llega hasta el próximo evento
        @file_get_contents($url, false, $ctx);
    }
}
