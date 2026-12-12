import React, { useState, useEffect } from 'react';
import { Radio, Wifi, Globe, RefreshCw, CheckCircle2, AlertCircle, Shield, ExternalLink } from 'lucide-react';
import { useApp } from '../../context/AppContext';
import apiClient from '../../api/client';
import { PopupModal } from '../shared/PopupModal';

interface Props {
  isOpen: boolean;
  onClose: () => void;
}

export const ServerConnectionModal: React.FC<Props> = ({ isOpen, onClose }) => {
  const {
    syncStatus,
    lastSyncedAt,
    serverUrl,
    setServerUrl,
    refreshCloudData,
    showToast,
  } = useApp();

  const [inputUrl, setInputUrl] = useState(serverUrl);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; latencyMs?: number; message?: string } | null>(null);
  const [activeClientsCount, setActiveClientsCount] = useState<number | null>(null);

  const NGROK_TUNNEL_URL = 'https://roping-udder-unsaid.ngrok-free.dev/api';
  const LOCAL_LAN_URL = 'http://10.10.118.212:8000/api';
  const LOCALHOST_URL = '/api';

  useEffect(() => {
    if (isOpen) {
      setInputUrl(serverUrl);
      handleTest(serverUrl);
      fetchDiagnostics();
    }
  }, [isOpen, serverUrl]);

  const fetchDiagnostics = async () => {
    try {
      const res = await apiClient.getSyncStatus();
      if (res && typeof res.active_devices_connected === 'number') {
        setActiveClientsCount(res.active_devices_connected);
      }
    } catch {
      setActiveClientsCount(null);
    }
  };

  const handleTest = async (urlToTest?: string) => {
    setTesting(true);
    const target = urlToTest || inputUrl;
    try {
      const startTime = performance.now();
      const testEndpoint = target.endsWith('/api')
        ? `${target.slice(0, -4)}/health`
        : `${target}/health`;

      const res = await fetch(testEndpoint, {
        method: 'GET',
        cache: 'no-store',
        headers: {
          'ngrok-skip-browser-warning': 'true',
        },
      });
      const contentType = res.headers.get('content-type') || '';
      const rawText = await res.text().catch(() => '');
      const latencyMs = Math.round(performance.now() - startTime);

      if (contentType.includes('text/html') || rawText.trimStart().startsWith('<') || rawText.includes('ERR_NGROK')) {
        setTestResult({ ok: false, message: 'Tunnel Offline — Start Cloud Server on host PC' });
      } else if (res.ok) {
        setTestResult({ ok: true, latencyMs, message: 'Server Reachable' });
      } else {
        setTestResult({ ok: false, message: `HTTP ${res.status}` });
      }
    } catch (err: any) {
      setTestResult({ ok: false, message: err?.message || 'Connection Refused' });
    } finally {
      setTesting(false);
    }
  };

  const handleSave = () => {
    const clean = inputUrl.trim().replace(/\/+$/, '');
    if (!clean) {
      showToast('Please enter a valid server URL', 'error');
      return;
    }
    setServerUrl(clean);
    showToast(`✓ Server updated: ${clean}`, 'success');
    onClose();
  };

  const handleSelectPreset = (url: string) => {
    setInputUrl(url);
    handleTest(url);
  };

  if (!isOpen) return null;

  return (
    <PopupModal
      isOpen={isOpen}
      onClose={onClose}
      layer="system"
      size="md"
      icon={<Radio size={20} strokeWidth={2.2} />}
      title="Cross-Device Sync & Server"
      subtitle="Configure server endpoint and real-time multi-device sync"
      closeLabel="Close server modal"
      footer={
        <div className="flex items-center justify-between gap-2 w-full flex-wrap">
          <button
            type="button"
            onClick={async () => {
              await refreshCloudData();
              await fetchDiagnostics();
            }}
            className="px-3 rounded-xl border border-[#DAF1DE] bg-white text-[#163832] text-xs font-bold transition flex items-center gap-1.5 cursor-pointer"
            style={{ minHeight: '44px' }}
          >
            <RefreshCw size={13} />
            <span>Force Sync</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 rounded-xl text-xs font-bold transition cursor-pointer"
              style={{
                minHeight: '44px',
                border: '1px solid #DAF1DE',
                backgroundColor: '#FFFFFF',
                color: '#235347',
              }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSave}
              className="px-5 rounded-xl bg-[#163832] text-white text-xs font-bold transition cursor-pointer flex items-center gap-1.5 shadow-xs"
              style={{ minHeight: '44px' }}
            >
              <CheckCircle2 size={14} />
              <span>Apply & Save</span>
            </button>
          </div>
        </div>
      }
    >
        {/* Live Diagnostics Pill */}
        <div
          className="space-y-2"
          style={{
            padding: '14px',
            borderRadius: '16px',
            border: '1px solid #DAF1DE',
            backgroundColor: '#F6FBF7',
          }}
        >
          <div className="flex items-center justify-between">
            <span className="text-xs font-bold text-[#051F20]">Connection State:</span>
            <div className="flex items-center gap-1.5">
              <span
                className={syncStatus === 'connected' ? 'animate-pulse' : syncStatus === 'syncing' ? 'animate-spin' : ''}
                style={{
                  width: '10px',
                  height: '10px',
                  borderRadius: '9999px',
                  display: 'inline-block',
                  backgroundColor:
                    syncStatus === 'connected'
                      ? '#163832'
                      : syncStatus === 'syncing'
                      ? '#F2B84B'
                      : '#D9534F',
                }}
              />
              <span className="text-xs font-bold capitalize text-[#163832]">
                {syncStatus === 'connected' ? 'Live Connected' : syncStatus}
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between text-xs text-[#235347]">
            <span>Latency / Health:</span>
            {testing ? (
              <span className="font-mono text-xs font-semibold" style={{ color: '#F2B84B' }}>Testing...</span>
            ) : testResult ? (
              <span
                className="font-mono text-xs font-semibold"
                style={{ color: testResult.ok ? '#163832' : '#D9534F' }}
              >
                {testResult.ok ? `${testResult.latencyMs}ms (${testResult.message})` : testResult.message}
              </span>
            ) : (
              <span className="font-mono text-xs text-[#235347]">Untested</span>
            )}
          </div>

          {activeClientsCount !== null && (
            <div className="flex items-center justify-between text-xs text-[#235347]">
              <span>Active Devices on Stream:</span>
              <span className="font-bold text-[#163832]">{activeClientsCount} connected</span>
            </div>
          )}

          {lastSyncedAt && (
            <div className="flex items-center justify-between text-xs text-[#235347]">
              <span>Last Synchronized:</span>
              <span>{lastSyncedAt.toLocaleTimeString()}</span>
            </div>
          )}
        </div>

        {/* Presets */}
        <div>
          <label className="block text-xs font-bold text-[#163832] mb-1.5">Quick Server Presets</label>
          <div className="grid grid-cols-1 gap-2">
            <button
              type="button"
              onClick={() => handleSelectPreset(NGROK_TUNNEL_URL)}
              className="p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer"
              style={{
                borderColor: inputUrl === NGROK_TUNNEL_URL ? '#163832' : '#DAF1DE',
                backgroundColor: inputUrl === NGROK_TUNNEL_URL ? 'rgba(218, 241, 222, 0.45)' : '#FFFFFF',
              }}
            >
              <Globe size={16} className="text-[#235347] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 flex-wrap">
                  <span className="text-xs font-bold text-[#051F20]">Public Tunnel (Cloud Sync)</span>
                  <span
                    className="px-2 py-0.5 rounded-full text-xs font-bold"
                    style={{ backgroundColor: '#DAF1DE', color: '#163832' }}
                  >
                    Recommended
                  </span>
                </div>
                <p className="text-xs text-[#235347] truncate font-mono">{NGROK_TUNNEL_URL}</p>
              </div>
            </button>

            <button
              type="button"
              onClick={() => handleSelectPreset(LOCAL_LAN_URL)}
              className="p-2.5 rounded-xl border text-left flex items-start gap-2.5 transition cursor-pointer"
              style={{
                borderColor: inputUrl === LOCAL_LAN_URL ? '#163832' : '#DAF1DE',
                backgroundColor: inputUrl === LOCAL_LAN_URL ? 'rgba(218, 241, 222, 0.45)' : '#FFFFFF',
              }}
            >
              <Wifi size={16} className="text-[#235347] shrink-0 mt-0.5" />
              <div className="min-w-0 flex-1">
                <span className="text-xs font-bold text-[#051F20]">Local Wi-Fi Network (LAN)</span>
                <p className="text-xs text-[#235347] truncate font-mono">{LOCAL_LAN_URL}</p>
              </div>
            </button>
          </div>
        </div>

        {/* Custom Server Input */}
        <div>
          <label className="block text-xs font-bold text-[#163832] mb-1">
            Server API Endpoint URL (Ngrok, LAN, or 24/7 Cloud Host)
          </label>
          <p className="text-xs text-[#235347] mb-2">
            Run <code className="font-mono font-bold">start-cloud-server.bat</code> on the host PC for Ngrok, or paste any live Render / Railway / Cloudflare API URL below.
          </p>
          <div className="flex items-center gap-2">
            <input
              type="text"
              value={inputUrl}
              onChange={(e) => setInputUrl(e.target.value)}
              placeholder="https://your-server.com/api"
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-[#8EB69B] bg-white text-xs font-mono text-[#051F20] font-medium focus:outline-none"
              style={{ minHeight: '44px' }}
            />
            <button
              type="button"
              onClick={() => handleTest()}
              disabled={testing}
              className="px-3 rounded-xl text-[#163832] text-xs font-bold transition flex items-center gap-1 cursor-pointer disabled:opacity-50"
              style={{
                minHeight: '44px',
                backgroundColor: '#F6FBF7',
                border: '1px solid #DAF1DE',
              }}
              title="Test connection"
            >
              <RefreshCw size={13} className={testing ? 'animate-spin' : ''} />
              <span>Test</span>
            </button>
          </div>
        </div>
    </PopupModal>
  );
};
export default ServerConnectionModal;
