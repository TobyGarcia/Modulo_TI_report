import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  Flashlight,
  FlashlightOff,
  Keyboard,
  QrCode,
  RefreshCw,
  SwitchCamera,
  X,
} from 'lucide-react';
import Modal from '../ui/Modal';
import { parseEquipmentQrPayload } from '../../utils/qrParser';

export default function QrScannerModal({ isOpen, onClose, onScanSuccess }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null);
  const rafRef = useRef(null);
  const isActiveRef = useRef(false);
  const lastScanAttemptRef = useRef(0);
  const lastInvalidValueRef = useRef('');

  const [cameraState, setCameraState] = useState('starting'); // 'starting' | 'permission-prompt' | 'permission-denied' | 'active' | 'error'
  const [cameraError, setCameraError] = useState('');
  const [scanError, setScanError] = useState('');
  const [manualValue, setManualValue] = useState('');
  const [cameras, setCameras] = useState([]);
  const [selectedDeviceId, setSelectedDeviceId] = useState('');
  const [torchSupported, setTorchSupported] = useState(false);
  const [torchEnabled, setTorchEnabled] = useState(false);

  const stopStream = useCallback(() => {
    if (rafRef.current) {
      window.cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignorar errores al detener pistas ya cerradas
        }
      });
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setTorchEnabled(false);
    setTorchSupported(false);
  }, []);

  const handleClose = useCallback(() => {
    isActiveRef.current = false;
    stopStream();
    setScanError('');
    setCameraError('');
    setManualValue('');
    lastInvalidValueRef.current = '';
    onClose?.();
  }, [onClose, stopStream]);

  const handleDecodedValue = useCallback(
    (rawValue) => {
      const equipmentId = parseEquipmentQrPayload(rawValue);
      if (equipmentId) {
        isActiveRef.current = false;
        stopStream();
        setScanError('');
        onScanSuccess?.(equipmentId);
        return true;
      }

      if (rawValue && rawValue !== lastInvalidValueRef.current) {
        lastInvalidValueRef.current = rawValue;
        const preview = rawValue.length > 48 ? `${rawValue.slice(0, 48)}…` : rawValue;
        setScanError(`El QR escaneado no corresponde a un equipo válido (${preview}).`);
      }
      return false;
    },
    [onScanSuccess, stopStream]
  );

  const startCamera = useCallback(
    async (deviceIdOverride = '') => {
      stopStream();
      setCameraState('starting');
      setCameraError('');
      setScanError('');
      lastInvalidValueRef.current = '';

      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setCameraState('error');
        setCameraError(
          'La cámara requiere una conexión segura (HTTPS o localhost). Abre la app por HTTPS o usa el ingreso manual.'
        );
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setCameraError(
          'Tu navegador o dispositivo no permite acceder a la cámara en este contexto. Usa el ingreso manual.'
        );
        return;
      }

      try {
        const videoConstraints = deviceIdOverride
          ? { deviceId: { exact: deviceIdOverride } }
          : { facingMode: { ideal: 'environment' } };

        const stream = await navigator.mediaDevices.getUserMedia({
          video: videoConstraints,
          audio: false,
        });

        if (!isActiveRef.current) {
          stream.getTracks().forEach((track) => {
            try {
              track.stop();
            } catch {
              // Ignorar errores al detener pistas ya cerradas
            }
          });
          return;
        }

        streamRef.current = stream;

        const videoEl = videoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => {});
        }

        // Detectar soporte de linterna (torch)
        const [videoTrack] = stream.getVideoTracks();
        if (videoTrack && typeof videoTrack.getCapabilities === 'function') {
          const capabilities = videoTrack.getCapabilities();
          setTorchSupported(Boolean(capabilities?.torch));
        }

        // Enumerar cámaras disponibles para permitir cambio frontal/trasera
        if (typeof navigator.mediaDevices.enumerateDevices === 'function') {
          const devices = await navigator.mediaDevices.enumerateDevices();
          const videoInputs = devices.filter((d) => d.kind === 'videoinput');
          setCameras(videoInputs);
          const activeDeviceId = videoTrack?.getSettings?.()?.deviceId;
          if (activeDeviceId) {
            setSelectedDeviceId(activeDeviceId);
          }
        }

        setCameraState('active');
      } catch (err) {
        if (!isActiveRef.current) return;
        const errorName = err?.name || '';
        if (errorName === 'NotAllowedError' || errorName === 'PermissionDeniedError') {
          setCameraState('permission-denied');
          setCameraError(
            'El permiso de cámara fue denegado o está bloqueado.'
          );
        } else if (errorName === 'NotFoundError' || errorName === 'DevicesNotFoundError') {
          setCameraState('error');
          setCameraError('No se detectó ninguna cámara disponible en este dispositivo.');
        } else if (errorName === 'NotReadableError' || errorName === 'TrackStartError') {
          setCameraState('error');
          setCameraError(
            'La cámara está siendo utilizada por otra aplicación o no se pudo iniciar. Ciérrala e intenta de nuevo.'
          );
        } else {
          setCameraState('error');
          setCameraError('No fue posible iniciar la cámara. Puedes ingresar el ID del equipo manualmente.');
        }
      }
    },
    [stopStream]
  );

  // Verificar permisos e iniciar cámara al abrir modal; limpiar al cerrar o desmontar
  useEffect(() => {
    if (!isOpen) {
      isActiveRef.current = false;
      stopStream();
      return undefined;
    }

    isActiveRef.current = true;
    let cancelled = false;
    let permissionStatus = null;

    const handlePermissionChange = () => {
      if (cancelled || !isActiveRef.current || !permissionStatus) return;
      if (permissionStatus.state === 'granted') {
        startCamera();
      } else if (permissionStatus.state === 'denied') {
        stopStream();
        setCameraState('permission-denied');
        setCameraError('El permiso de cámara fue denegado o está bloqueado.');
      } else if (permissionStatus.state === 'prompt') {
        stopStream();
        setCameraState('permission-prompt');
      }
    };

    const initializeCamera = async () => {
      if (typeof window !== 'undefined' && window.isSecureContext === false) {
        setCameraState('error');
        setCameraError(
          'La cámara requiere una conexión segura (HTTPS o localhost). Abre la app por HTTPS o usa el ingreso manual.'
        );
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setCameraError(
          'Tu navegador o dispositivo no permite acceder a la cámara en este contexto. Usa el ingreso manual.'
        );
        return;
      }

      let queriedState = null;
      if (navigator.permissions && typeof navigator.permissions.query === 'function') {
        try {
          permissionStatus = await navigator.permissions.query({ name: 'camera' });
          if (cancelled || !isActiveRef.current) return;
          queriedState = permissionStatus.state;
          permissionStatus.onchange = handlePermissionChange;
        } catch {
          // Safari y algunos WebViews no soportan 'camera' en Permissions API
          queriedState = null;
        }
      }

      if (cancelled || !isActiveRef.current) return;

      if (queriedState === 'prompt') {
        setCameraState('permission-prompt');
        return;
      }

      if (queriedState === 'denied') {
        setCameraState('permission-denied');
        setCameraError('El permiso de cámara está bloqueado en tu navegador o dispositivo.');
        return;
      }

      startCamera();
    };

    initializeCamera();

    return () => {
      cancelled = true;
      isActiveRef.current = false;
      if (permissionStatus) {
        permissionStatus.onchange = null;
      }
      stopStream();
    };
  }, [isOpen, startCamera, stopStream]);

  // Bucle continuo de decodificación QR (BarcodeDetector nativo + fallback jsQR)
  useEffect(() => {
    if (!isOpen || cameraState !== 'active') return undefined;

    let detector = null;
    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        detector = new window.BarcodeDetector({ formats: ['qr_code'] });
      } catch {
        detector = null;
      }
    }

    let cancelled = false;

    const scanFrame = async (timestamp) => {
      if (cancelled || !isActiveRef.current) return;

      const video = videoRef.current;
      if (
        video &&
        video.readyState >= video.HAVE_ENOUGH_DATA &&
        video.videoWidth > 0 &&
        timestamp - lastScanAttemptRef.current >= 120
      ) {
        lastScanAttemptRef.current = timestamp;

        try {
          if (detector) {
            const barcodes = await detector.detect(video);
            if (!cancelled && isActiveRef.current && barcodes?.length > 0 && barcodes[0].rawValue) {
              const matched = handleDecodedValue(barcodes[0].rawValue);
              if (matched) return;
            }
          } else {
            const canvas = canvasRef.current || document.createElement('canvas');
            canvasRef.current = canvas;

            const maxDim = 720;
            const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
            const width = Math.max(1, Math.floor(video.videoWidth * scale));
            const height = Math.max(1, Math.floor(video.videoHeight * scale));

            if (canvas.width !== width || canvas.height !== height) {
              canvas.width = width;
              canvas.height = height;
            }

            const ctx = canvas.getContext('2d', { willReadFrequently: true });
            if (ctx) {
              ctx.drawImage(video, 0, 0, width, height);
              const imageData = ctx.getImageData(0, 0, width, height);
              const decoded = jsQR(imageData.data, width, height, {
                inversionAttempts: 'dontInvert',
              });
              if (!cancelled && isActiveRef.current && decoded?.data) {
                const matched = handleDecodedValue(decoded.data);
                if (matched) return;
              }
            }
          }
        } catch {
          // Si BarcodeDetector falla en algún navegador, desactivarlo para usar jsQR en el siguiente frame
          detector = null;
        }
      }

      if (!cancelled && isActiveRef.current) {
        rafRef.current = window.requestAnimationFrame(scanFrame);
      }
    };

    rafRef.current = window.requestAnimationFrame(scanFrame);

    return () => {
      cancelled = true;
      if (rafRef.current) {
        window.cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      }
    };
  }, [isOpen, cameraState, handleDecodedValue]);

  const handleToggleTorch = async () => {
    const [videoTrack] = streamRef.current?.getVideoTracks() || [];
    if (!videoTrack || !torchSupported) return;
    const nextState = !torchEnabled;
    try {
      await videoTrack.applyConstraints({ advanced: [{ torch: nextState }] });
      setTorchEnabled(nextState);
    } catch {
      setTorchSupported(false);
    }
  };

  const handleSwitchCamera = () => {
    if (cameras.length < 2) return;
    const currentIndex = cameras.findIndex((c) => c.deviceId === selectedDeviceId);
    const nextCamera = cameras[(currentIndex + 1) % cameras.length];
    if (nextCamera?.deviceId) {
      startCamera(nextCamera.deviceId);
    }
  };

  const handleManualSubmit = (e) => {
    e.preventDefault();
    const equipmentId = parseEquipmentQrPayload(manualValue);
    if (!equipmentId) {
      setScanError('Ingresa un ID numérico válido (ej. 123) o una URL con /scan/123.');
      return;
    }
    isActiveRef.current = false;
    stopStream();
    setScanError('');
    onScanSuccess?.(equipmentId);
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      titleId="qr-scanner-modal-title"
      overlayClassName="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4 overflow-y-auto animate-fade-in"
      className="w-full max-w-md h-[100dvh] sm:h-auto sm:max-h-[90dvh] overflow-y-auto bg-slate-950 text-white sm:rounded-3xl shadow-2xl sm:border border-slate-800"
    >
      {/* Encabezado */}
      <div className="flex items-center justify-between px-5 py-4 border-b border-slate-800 bg-slate-900/90">
        <div className="flex items-center gap-2.5">
          <div className="p-2 rounded-xl bg-amber-500/20 text-amber-400">
            <QrCode className="w-5 h-5" />
          </div>
          <div>
            <h2 id="qr-scanner-modal-title" className="text-sm font-black tracking-tight text-white">
              Escanear QR de Equipo
            </h2>
            <p className="text-[11px] text-slate-400">
              Apunta la cámara a la etiqueta del equipo
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar escáner QR"
          className="p-2 rounded-xl text-slate-400 hover:text-white hover:bg-slate-800 transition focus-visible:ring-2 focus-visible:ring-amber-400 outline-none"
        >
          <X className="w-5 h-5" />
        </button>
      </div>

      {/* Área de cámara */}
      <div className="p-4 space-y-4">
        <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-black border border-slate-800 flex items-center justify-center">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`w-full h-full object-cover ${cameraState === 'active' ? 'opacity-100' : 'opacity-0'}`}
          />

          {/* Retícula / overlay de escaneo */}
          {cameraState === 'active' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="w-52 h-52 relative">
                <span className="absolute top-0 left-0 w-7 h-7 border-t-4 border-l-4 border-amber-400 rounded-tl-xl" />
                <span className="absolute top-0 right-0 w-7 h-7 border-t-4 border-r-4 border-amber-400 rounded-tr-xl" />
                <span className="absolute bottom-0 left-0 w-7 h-7 border-b-4 border-l-4 border-amber-400 rounded-bl-xl" />
                <span className="absolute bottom-0 right-0 w-7 h-7 border-b-4 border-r-4 border-amber-400 rounded-br-xl" />
              </div>
            </div>
          )}

          {/* Controles flotantes de cámara (linterna y cambio de cámara) */}
          {cameraState === 'active' && (torchSupported || cameras.length > 1) && (
            <div className="absolute bottom-3 right-3 flex items-center gap-2">
              {torchSupported && (
                <button
                  type="button"
                  onClick={handleToggleTorch}
                  aria-label={torchEnabled ? 'Apagar linterna' : 'Encender linterna'}
                  className={`p-2.5 rounded-xl backdrop-blur-md border transition focus-visible:ring-2 focus-visible:ring-amber-400 outline-none ${
                    torchEnabled
                      ? 'bg-amber-500 text-slate-950 border-amber-400'
                      : 'bg-black/60 text-white border-white/20 hover:bg-black/80'
                  }`}
                >
                  {torchEnabled ? <Flashlight className="w-4 h-4" /> : <FlashlightOff className="w-4 h-4" />}
                </button>
              )}
              {cameras.length > 1 && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  aria-label="Cambiar cámara"
                  className="p-2.5 rounded-xl bg-black/60 hover:bg-black/80 text-white border border-white/20 backdrop-blur-md transition focus-visible:ring-2 focus-visible:ring-amber-400 outline-none"
                >
                  <SwitchCamera className="w-4 h-4" />
                </button>
              )}
            </div>
          )}

          {/* Estado iniciando */}
          {cameraState === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 text-slate-300 p-4 text-center">
              <Camera className="w-8 h-8 text-amber-400 animate-pulse" />
              <p className="text-xs font-semibold">Iniciando cámara…</p>
            </div>
          )}

          {/* Solicitud explícita de permiso de cámara */}
          {cameraState === 'permission-prompt' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-200 p-5 text-center bg-slate-900/95">
              <div className="p-3 rounded-2xl bg-amber-500/15 text-amber-400 border border-amber-500/30">
                <Camera className="w-7 h-7" />
              </div>
              <div className="space-y-1 max-w-xs">
                <p className="text-xs font-bold text-white">Permiso de cámara requerido</p>
                <p className="text-[11px] leading-relaxed text-slate-300">
                  Necesitamos acceso a tu cámara para leer el código QR del equipo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => startCamera(selectedDeviceId)}
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black text-slate-950 transition focus-visible:ring-2 focus-visible:ring-amber-300 outline-none"
              >
                <Camera className="w-4 h-4" />
                Permitir acceso a la cámara
              </button>
            </div>
          )}

          {/* Permiso de cámara denegado o bloqueado */}
          {cameraState === 'permission-denied' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2.5 text-slate-200 p-4 text-center bg-slate-900/95 overflow-y-auto">
              <AlertCircle className="w-7 h-7 text-amber-400 shrink-0" />
              <div className="space-y-1.5 max-w-xs">
                <p className="text-xs font-bold text-white">Acceso a la cámara bloqueado</p>
                <p className="text-[11px] leading-relaxed text-slate-300">
                  {cameraError || 'El permiso de cámara fue denegado.'} Habilítalo en los{' '}
                  <span className="font-semibold text-white">permisos del sitio</span> en tu navegador o en{' '}
                  <span className="font-semibold text-white">Ajustes &gt; Aplicaciones &gt; Permisos &gt; Cámara</span>{' '}
                  en Android.
                </p>
              </div>
              <button
                type="button"
                onClick={() => startCamera(selectedDeviceId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-amber-500 hover:bg-amber-400 text-xs font-black text-slate-950 transition focus-visible:ring-2 focus-visible:ring-amber-300 outline-none"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reintentar permiso
              </button>
            </div>
          )}

          {/* Estado error de cámara */}
          {cameraState === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-slate-200 p-5 text-center bg-slate-900/95">
              <AlertCircle className="w-8 h-8 text-amber-400" />
              <p className="text-xs leading-relaxed text-slate-300">{cameraError}</p>
              <button
                type="button"
                onClick={() => startCamera(selectedDeviceId)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-xs font-bold text-white border border-slate-700 transition"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Reintentar cámara
              </button>
            </div>
          )}
        </div>

        {/* Alerta inline de QR inválido o error de validación */}
        {scanError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-xl bg-red-950/80 border border-red-700/70 px-3 py-2.5 text-xs text-red-200"
          >
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <span>{scanError}</span>
          </div>
        )}

        {/* Entrada manual de respaldo */}
        <form onSubmit={handleManualSubmit} className="space-y-2 pt-1 border-t border-slate-800">
          <label
            htmlFor="manual-qr-input"
            className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400"
          >
            <Keyboard className="w-3.5 h-3.5 text-amber-400" />
            Ingreso manual (ID o URL del QR)
          </label>
          <div className="flex gap-2">
            <input
              id="manual-qr-input"
              type="text"
              value={manualValue}
              onChange={(e) => {
                setManualValue(e.target.value);
                if (scanError) setScanError('');
              }}
              placeholder="Ej. 123 o /scan/123"
              className="flex-1 px-3 py-2.5 rounded-xl bg-slate-900 border border-slate-700 text-xs text-white placeholder-slate-500 focus:ring-2 focus:ring-amber-400 focus:border-amber-400 outline-none"
            />
            <button
              type="submit"
              className="px-4 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 text-xs font-black transition shrink-0 focus-visible:ring-2 focus-visible:ring-amber-300 outline-none"
            >
              Abrir
            </button>
          </div>
        </form>
      </div>
    </Modal>
  );
}
