import React, { useState, useEffect } from 'react';

const SAMPLE_7DAY_TREND = [
  { day: 'Mon', moisture: 42, watered: false },
  { day: 'Tue', moisture: 34, watered: false },
  { day: 'Wed', moisture: 28, watered: true },
  { day: 'Thu', moisture: 44, watered: false },
  { day: 'Fri', moisture: 36, watered: false },
  { day: 'Sat', moisture: 29, watered: true },
  { day: 'Sun', moisture: 43, watered: false },
];

const SAMPLE_WATERING_HISTORY = [
  { id: 103, timestamp: '2026-12-03 08:30', triggerMoisture: '29%', durationSec: 4.4, status: 'COMPLETED' },
  { id: 102, timestamp: '2026-11-30 14:15', triggerMoisture: '28%', durationSec: 4.8, status: 'COMPLETED' },
  { id: 101, timestamp: '2026-11-27 19:45', triggerMoisture: '27%', durationSec: 5.0, status: 'COMPLETED' },
];

export default function TelemetryHistoryView({
  apiBaseUrl = import.meta?.env?.VITE_API_BASE_URL || '',
  initialTrendData = SAMPLE_7DAY_TREND,
  initialHistoryLogs = SAMPLE_WATERING_HISTORY,
}) {
  const [trendData, setTrendData] = useState(initialTrendData);
  const [historyLogs, setHistoryLogs] = useState(initialHistoryLogs);
  const [tankStatus, setTankStatus] = useState('NORMAL');
  const [sensorStatus, setSensorStatus] = useState('OK');
  const [syncState, setSyncState] = useState('READY');

  useEffect(() => {
    if (!apiBaseUrl) return;

    const controller = new AbortController();
    // 65s timeout to tolerate Render FastAPI cold-start wake-up
    const timeoutId = setTimeout(() => controller.abort(), 65000);

    async function fetchLiveTelemetry() {
      try {
        setSyncState('SYNCING');
        const [readingsRes, logsRes] = await Promise.all([
          fetch(`${apiBaseUrl}/sensor-readings?limit=7`, { signal: controller.signal }),
          fetch(`${apiBaseUrl}/irrigation-logs?limit=10`, { signal: controller.signal }),
        ]);

        if (readingsRes.ok) {
          const readings = await readingsRes.json();
          if (Array.isArray(readings) && readings.length > 0) {
            const latest = readings[0];
            if (latest.tank_status) setTankStatus(latest.tank_status);
            if (latest.sensor_status) setSensorStatus(latest.sensor_status);

            const normalizedTrend = readings
              .slice(0, 7)
              .reverse()
              .map((row) => ({
                day: new Date(row.recorded_at || Date.now()).toLocaleDateString('en-US', { weekday: 'short' }),
                moisture: Math.round(row.moisture_pct ?? row.moisture ?? 35),
                watered: (row.moisture_pct ?? 35) < 30,
              }));
            setTrendData(normalizedTrend);
          }
        }

        if (logsRes.ok) {
          const logs = await logsRes.json();
          if (Array.isArray(logs)) {
            const normalizedLogs = logs.map((item, idx) => ({
              id: item.id ?? idx + 1,
              timestamp: (item.recorded_at || item.timestamp || '').replace('T', ' ').slice(0, 16),
              triggerMoisture: `${Math.round(item.trigger_moisture ?? 28)}%`,
              durationSec: Number(item.duration_sec ?? 4.5).toFixed(1),
              status: item.status || 'COMPLETED',
            }));
            setHistoryLogs(normalizedLogs);
          }
        }
        setSyncState('LIVE');
      } catch {
        setSyncState('FALLBACK');
      } finally {
        clearTimeout(timeoutId);
      }
    }

    fetchLiveTelemetry();
    return () => {
      clearTimeout(timeoutId);
      controller.abort();
    };
  }, [apiBaseUrl]);

  const showCriticalAlert = tankStatus === 'EMPTY' || sensorStatus === 'DISCONNECTED';

  return (
    <div style={{ backgroundColor: '#F8F9FA', padding: '20px', fontFamily: 'sans-serif', color: '#1B4332' }}>
      {/* Critical Failsafe Alert Banner (Crimson #D90429) */}
      {showCriticalAlert && (
        <div style={{ backgroundColor: '#D90429', color: '#FFFFFF', padding: '12px 16px', borderRadius: '6px', marginBottom: '16px', fontWeight: 'bold' }}>
          {tankStatus === 'EMPTY'
            ? 'ALERT: Water Reservoir Empty! Autonomous pump locked out. Please refill tank.'
            : 'ALERT: Soil Moisture Sensor Disconnected! Hardware recovery required.'}
        </div>
      )}

      {/* 7-Day Moisture Trend View (Dual-Threshold Hysteresis: 30% - 45%) */}
      <section style={{ backgroundColor: '#FFFFFF', border: '1px solid #2D6A4F', borderRadius: '8px', padding: '16px', marginBottom: '20px' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '12px', flexWrap: 'wrap', gap: '8px' }}>
          <h3 style={{ margin: 0, color: '#1B4332' }}>7-Day Soil Moisture Trend</h3>
          <span style={{ fontSize: '12px', color: '#2D6A4F', fontWeight: 'bold' }}>
            Target Hysteresis: 30% – 45% | Source: {syncState}
          </span>
        </div>

        <div style={{ display: 'flex', alignItems: 'flex-end', justifyContent: 'space-around', height: '160px', borderBottom: '2px solid #1B4332', paddingTop: '20px' }}>
          {trendData.map((item, idx) => (
            <div key={idx} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', width: '12%' }}>
              <span style={{ fontSize: '11px', marginBottom: '4px', fontWeight: 'bold' }}>{item.moisture}%</span>
              <div
                style={{
                  width: '100%',
                  maxWidth: '32px',
                  height: `${Math.min(item.moisture * 2.5, 130)}px`,
                  backgroundColor: item.moisture < 30 ? '#D90429' : '#52B788',
                  borderRadius: '4px 4px 0 0',
                  transition: 'height 0.3s ease',
                }}
              />
              <span style={{ fontSize: '12px', marginTop: '6px' }}>{item.day}</span>
            </div>
          ))}
        </div>
      </section>

      {/* Read-Only Watering History Table (Zero Manual Actuation Controls) */}
      <section style={{ backgroundColor: '#FFFFFF', border: '1px solid #2D6A4F', borderRadius: '8px', padding: '16px' }}>
        <h3 style={{ marginTop: 0, color: '#1B4332' }}>Automated Watering History (View-Only)</h3>
        {historyLogs.length === 0 ? (
          <p style={{ color: '#2D6A4F' }}>No automated watering events recorded yet.</p>
        ) : (
          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left' }}>
              <thead>
                <tr style={{ backgroundColor: '#1B4332', color: '#FFFFFF' }}>
                  <th style={{ padding: '10px' }}>Timestamp</th>
                  <th style={{ padding: '10px' }}>Trigger Moisture</th>
                  <th style={{ padding: '10px' }}>Pump Duration</th>
                  <th style={{ padding: '10px' }}>Execution Status</th>
                </tr>
              </thead>
              <tbody>
                {historyLogs.map((log) => (
                  <tr key={log.id} style={{ borderBottom: '1px solid #E9ECEF' }}>
                    <td style={{ padding: '10px' }}>{log.timestamp}</td>
                    <td style={{ padding: '10px' }}>{log.triggerMoisture} (&lt; 30%)</td>
                    <td style={{ padding: '10px' }}>{log.durationSec}s (Max 10s)</td>
                    <td style={{ padding: '10px' }}>
                      <span style={{ backgroundColor: '#52B788', color: '#FFFFFF', padding: '3px 8px', borderRadius: '12px', fontSize: '12px' }}>
                        {log.status}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}