import React, { useState, useEffect, useCallback } from 'react';
import { Terminal, RefreshCw, Play, Wifi, WifiOff, AlertTriangle } from 'lucide-react';

const PRESET_OPTIONS = [
  { id: 'hostname', label: 'Hostname (Windows / Linux)' },
  { id: 'whoami', label: 'Usuario actual (whoami)' },
  { id: 'os_win', label: 'Info Sistema (Windows)' },
  { id: 'ip_win', label: 'IPv4 (Windows)' },
  { id: 'os_linux', label: 'Info Sistema (Linux)' },
  { id: 'ip_linux', label: 'IP (Linux)' },
];

export default function RemoteBetaView({ token }) {
  const [status, setStatus] = useState(null);
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [hostname, setHostname] = useState('ITZCAMITMINIPC');
  const [hostOverride, setHostOverride] = useState('');
  const [port, setPort] = useState('22');
  const [preset, setPreset] = useState('hostname');
  const [customCommand, setCustomCommand] = useState('');
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    setError('');
    try {
      const res = await fetch('/api/remote/status', {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'No se pudo consultar el estado del agente');
      setStatus(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoadingStatus(false);
    }
  }, [token]);

  useEffect(() => {
    fetchStatus();
  }, [fetchStatus]);

  const handleRunTest = async (e) => {
    e.preventDefault();
    setRunning(true);
    setError('');
    setResult(null);

    try {
      const res = await fetch('/api/remote/test', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          hostname: hostname.trim(),
          hostOverride: hostOverride.trim() || undefined,
          port: Number.parseInt(port, 10) || 22,
          preset,
          customCommand: customCommand.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok && !data.target) {
        throw new Error(data.error || 'Error al ejecutar prueba remota');
      }
      setResult(data);
    } catch (err) {
      setError(err.message);
    } finally {
      setRunning(false);
    }
  };

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white p-5 rounded-2xl border border-neutral-200 shadow-sm">
        <div className="flex items-center gap-3">
          <div className="p-2.5 rounded-xl bg-amber-100 text-amber-800">
            <Terminal className="w-6 h-6" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-neutral-900">Acceso Remoto SSH (Beta)</h2>
            <p className="text-xs text-neutral-500">
              Puente vía agente local en 172.26.10.0/24 hacia equipos por hostname.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-3">
          {status && (
            <span
              className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-semibold ${
                status.connected
                  ? 'bg-emerald-100 text-emerald-800'
                  : 'bg-red-100 text-red-700'
              }`}
            >
              {status.connected ? <Wifi className="w-3.5 h-3.5" /> : <WifiOff className="w-3.5 h-3.5" />}
              {status.connected
                ? `Agente en línea (${status.agent?.bridgeHostname || 'LAN'})`
                : 'Agente desconectado'}
            </span>
          )}
          <button
            type="button"
            onClick={fetchStatus}
            disabled={loadingStatus}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-neutral-300 text-xs font-semibold text-neutral-700 hover:bg-neutral-100 disabled:opacity-50"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loadingStatus ? 'animate-spin' : ''}`} />
            Actualizar
          </button>
        </div>
      </div>

      {status && !status.enabled && (
        <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
          <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Módulo deshabilitado en este servidor</p>
            <p className="mt-0.5">
              Define <code className="font-mono">REMOTE_BETA_ENABLED=true</code> y{' '}
              <code className="font-mono">REMOTE_AGENT_TOKEN</code> en Render para habilitar el puente.
            </p>
          </div>
        </div>
      )}

      {error && (
        <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs font-medium">
          {error}
        </div>
      )}

      <form onSubmit={handleRunTest} className="bg-white p-5 rounded-2xl border border-neutral-200 shadow-sm space-y-4">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Hostname destino
            </label>
            <input
              type="text"
              value={hostname}
              onChange={(e) => setHostname(e.target.value)}
              placeholder="ITZCAMITMINIPC"
              className="w-full px-3 py-2 rounded-xl border border-neutral-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              IP directa opcional (172.26.10.x)
            </label>
            <input
              type="text"
              value={hostOverride}
              onChange={(e) => setHostOverride(e.target.value)}
              placeholder="Dejar vacío para usar hostname"
              className="w-full px-3 py-2 rounded-xl border border-neutral-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Puerto SSH
            </label>
            <input
              type="number"
              min="1"
              max="65535"
              value={port}
              onChange={(e) => setPort(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-neutral-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Comando de prueba predefinido
            </label>
            <select
              value={preset}
              onChange={(e) => setPreset(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-neutral-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-amber-400"
            >
              {PRESET_OPTIONS.map((opt) => (
                <option key={opt.id} value={opt.id}>
                  {opt.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-neutral-700 mb-1">
              Comando personalizado (opcional, reemplaza al preset)
            </label>
            <input
              type="text"
              value={customCommand}
              onChange={(e) => setCustomCommand(e.target.value)}
              placeholder="Ej: echo ok"
              className="w-full px-3 py-2 rounded-xl border border-neutral-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-amber-400"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={running || !status?.connected}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-black text-amber-400 font-semibold text-sm hover:bg-neutral-800 disabled:opacity-50"
          >
            <Play className="w-4 h-4" />
            {running ? 'Ejecutando...' : 'Probar SSH'}
          </button>
        </div>
      </form>

      {result && (
        <div className="bg-neutral-950 text-neutral-100 p-4 rounded-2xl border border-neutral-800 space-y-2 font-mono text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-neutral-800 text-neutral-400">
            <span>
              Destino: <strong className="text-white">{result.target || hostname}</strong> | Comando:{' '}
              <strong className="text-amber-300">{result.command}</strong>
            </span>
            <span>
              Estado:{' '}
              <strong className={result.ok ? 'text-emerald-400' : 'text-red-400'}>
                {result.ok ? 'OK' : `Error (code ${result.code ?? 'N/A'})`}
              </strong>{' '}
              {result.durationMs != null ? `(${result.durationMs} ms)` : ''}
            </span>
          </div>

          {result.error && <pre className="text-red-400 whitespace-pre-wrap">{result.error}</pre>}
          {result.stdout && <pre className="text-emerald-300 whitespace-pre-wrap">{result.stdout}</pre>}
          {result.stderr && <pre className="text-amber-300 whitespace-pre-wrap">{result.stderr}</pre>}
          {!result.stdout && !result.stderr && !result.error && (
            <p className="text-neutral-500">(Sin salida estándar)</p>
          )}
        </div>
      )}
    </div>
  );
}
