import React, { useCallback, useEffect, useRef, useState } from 'react';
import jsQR from 'jsqr';
import {
  AlertCircle,
  Camera,
  Flashlight,
  FlashlightOff,
  QrCode,
  RefreshCw,
  SwitchCamera,
  X,
} from 'lucide-react';
import Modal from '../ui/Modal';
import { parseEquipmentQrPayload } from '../../utils/qrParser';

export default function QrScannerModal({ isOpen, onClose, onScanSuccess, rawPayload = false }) {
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
    lastInvalidValueRef.current = '';
    onClose?.();
  }, [onClose, stopStream]);

  const handleDecodedValue = useCallback(
    (rawValue) => {
      const equipmentId = rawPayload && typeof rawValue === 'string' && rawValue.trim().length <= 500 ? rawValue.trim() : parseEquipmentQrPayload(rawValue);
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
    [onScanSuccess, stopStream, rawPayload]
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
          'La cámara requiere una conexión segura (HTTPS o localhost). Abre la app por HTTPS.'
        );
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setCameraError(
          'Tu navegador o dispositivo no permite acceder a la cámara en este contexto.'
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
          setCameraError('No fue posible iniciar la cámara. Verifica los permisos e intenta de nuevo.');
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
          'La cámara requiere una conexión segura (HTTPS o localhost). Abre la app por HTTPS.'
        );
        return;
      }

      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraState('error');
        setCameraError(
          'Tu navegador o dispositivo no permite acceder a la cámara en este contexto.'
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

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      titleId="qr-scanner-modal-title"
      overlayClassName="fixed inset-0 z-[70] flex items-center justify-center bg-black/75 backdrop-blur-sm sm:p-4 overflow-y-auto animate-fade-in"
      className="flex h-[100dvh] w-full max-w-[440px] flex-col overflow-hidden bg-[#111114] text-neutral-100 shadow-[0_28px_80px_-24px_rgba(0,0,0,0.9)] sm:h-auto sm:max-h-[90dvh] sm:rounded-xl sm:border sm:border-white/[0.12]"
    >
      {/* Franja superior de marca */}
      <div className="h-[2.5px] w-full shrink-0 bg-[#FEC926]" aria-hidden="true" />

      {/* Encabezado limpio sin cajas de iconos */}
      <div
        style={{ colorScheme: 'dark' }}
        className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.08] px-5 py-4"
      >
        <div className="flex min-w-0 items-center gap-3">
          <QrCode className="h-5 w-5 shrink-0 text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
          <div className="min-w-0">
            <h2 id="qr-scanner-modal-title" className="truncate text-[15px] font-semibold tracking-tight text-white">
              Escanear QR
            </h2>
            <p className="truncate text-xs text-neutral-400">
              Apunta la cámara a la etiqueta del equipo
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={handleClose}
          aria-label="Cerrar escáner QR"
          className="inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-md text-neutral-400 transition-colors hover:bg-white/[0.06] hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
        >
          <X className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>

      {/* Área de visor óptico */}
      <div style={{ colorScheme: 'dark' }} className="flex flex-1 flex-col justify-center gap-3.5 overflow-y-auto p-4 sm:p-5">
        <div className="relative flex aspect-[4/3] w-full items-center justify-center overflow-hidden rounded-lg border border-white/[0.09] bg-[#09090b]">
          <video
            ref={videoRef}
            playsInline
            muted
            autoPlay
            className={`h-full w-full object-cover ${cameraState === 'active' ? 'opacity-100' : 'opacity-0'}`}
          />

          {/* Retícula óptica de escaneo con haz animado */}
          {cameraState === 'active' && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="relative h-52 w-52">
                <span className="absolute left-0 top-0 h-6 w-6 border-l-2 border-t-2 border-[#FEC926]" />
                <span className="absolute right-0 top-0 h-6 w-6 border-r-2 border-t-2 border-[#FEC926]" />
                <span className="absolute bottom-0 left-0 h-6 w-6 border-b-2 border-l-2 border-[#FEC926]" />
                <span className="absolute bottom-0 right-0 h-6 w-6 border-b-2 border-r-2 border-[#FEC926]" />
                <div className="qr-scan-beam absolute inset-x-2 top-0" />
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
                  className={`inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border backdrop-blur-md transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926] ${
                    torchEnabled
                      ? 'border-[#FEC926] bg-[#FEC926] text-neutral-950'
                      : 'border-white/15 bg-black/70 text-white hover:bg-black/85'
                  }`}
                >
                  {torchEnabled ? (
                    <Flashlight className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  ) : (
                    <FlashlightOff className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                  )}
                </button>
              )}
              {cameras.length > 1 && (
                <button
                  type="button"
                  onClick={handleSwitchCamera}
                  aria-label="Cambiar cámara"
                  className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md border border-white/15 bg-black/70 text-white backdrop-blur-md transition-colors hover:bg-black/85 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
                >
                  <SwitchCamera className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                </button>
              )}
            </div>
          )}

          {/* Retículas discretas en las esquinas cuando la cámara no está activa */}
          {cameraState !== 'active' && (
            <>
              <div className="tech-auth-grid pointer-events-none absolute inset-0 opacity-70" aria-hidden="true" />
              <div className="pointer-events-none absolute inset-3.5" aria-hidden="true">
                <span className="absolute left-0 top-0 h-3.5 w-3.5 border-l border-t border-white/15" />
                <span className="absolute right-0 top-0 h-3.5 w-3.5 border-r border-t border-white/15" />
                <span className="absolute bottom-0 left-0 h-3.5 w-3.5 border-b border-l border-white/15" />
                <span className="absolute bottom-0 right-0 h-3.5 w-3.5 border-b border-r border-white/15" />
              </div>
            </>
          )}

          {/* Estado iniciando */}
          {cameraState === 'starting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 p-5 text-center">
              <span
                className="h-6 w-6 animate-spin rounded-full border-2 border-[#FEC926] border-t-transparent"
                aria-hidden="true"
              />
              <p className="text-xs font-medium text-neutral-300">Iniciando cámara…</p>
            </div>
          )}

          {/* Solicitud explícita de permiso de cámara */}
          {cameraState === 'permission-prompt' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 p-6 text-center">
              <Camera className="h-7 w-7 text-[#FEC926]" strokeWidth={1.6} aria-hidden="true" />
              <div className="max-w-[260px] space-y-1">
                <p className="text-sm font-semibold text-white">Permiso de cámara requerido</p>
                <p className="text-xs leading-relaxed text-neutral-400">
                  Habilita la cámara para leer la etiqueta QR del equipo.
                </p>
              </div>
              <button
                type="button"
                onClick={() => startCamera(selectedDeviceId)}
                className="client-action inline-flex min-h-[42px] cursor-pointer items-center gap-2 rounded-md bg-[#FEC926] px-4 py-2 text-xs font-semibold text-neutral-950 transition-colors hover:bg-[#f5bf18] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#FEC926]"
              >
                <Camera className="h-4 w-4" strokeWidth={1.75} aria-hidden="true" />
                <span>Permitir cámara</span>
              </button>
            </div>
          )}

          {/* Permiso de cámara denegado o bloqueado */}
          {cameraState === 'permission-denied' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 overflow-y-auto p-6 text-center">
              <AlertCircle className="h-6 w-6 shrink-0 text-[#FEC926]" strokeWidth={1.75} aria-hidden="true" />
              <div className="max-w-[280px] space-y-1.5">
                <p className="text-sm font-semibold text-white">Acceso a la cámara bloqueado</p>
                <p className="text-xs leading-relaxed text-neutral-400">
                  {cameraError || 'El permiso de cámara fue denegado.'} Actívalo en los{' '}
                  <span className="font-medium text-neutral-200">permisos del sitio</span> o en{' '}
                  <span className="font-medium text-neutral-200">Ajustes &gt; Aplicaciones &gt; Cámara</span>.
                </p>
              </div>
              <button
                type="button"
                onClick={() => startCamera(selectedDeviceId)}
                className="client-action inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-md bg-[#FEC926] px-4 py-2 text-xs font-semibold text-neutral-950 transition-colors hover:bg-[#f5bf18]"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Reintentar permiso</span>
              </button>
            </div>
          )}

          {/* Estado error de cámara */}
          {cameraState === 'error' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3.5 p-6 text-center">
              <AlertCircle className="h-6 w-6 text-neutral-400" strokeWidth={1.75} aria-hidden="true" />
              <p className="max-w-[280px] text-xs leading-relaxed text-neutral-300">{cameraError}</p>
              <button
                type="button"
                onClick={() => startCamera(selectedDeviceId)}
                className="client-action inline-flex min-h-[40px] cursor-pointer items-center gap-2 rounded-md border border-white/15 bg-white/[0.04] px-4 py-2 text-xs font-medium text-white transition-colors hover:bg-white/[0.08]"
              >
                <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
                <span>Reintentar cámara</span>
              </button>
            </div>
          )}
        </div>

        {/* Alerta inline de QR inválido o error de validación */}
        {scanError && (
          <div
            role="alert"
            className="flex items-start gap-2 rounded-md border border-red-500/30 bg-red-950/40 px-3.5 py-2.5 text-xs text-red-200"
          >
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" strokeWidth={1.75} aria-hidden="true" />
            <span>{scanError}</span>
          </div>
        )}
      </div>
    </Modal>
  );
}
