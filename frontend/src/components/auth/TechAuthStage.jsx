import React from 'react';
import ItzLogo from '../ui/ItzLogo';

/**
 * Escenario minimalista con estética de canal tecnológico para pantallas de acceso.
 * Usa líneas ortogonales de señal, pulsos ópticos en #FEC926 y retículas de encuadre
 * respetando prefers-reduced-motion y la zona segura oficial del logotipo ITZ.
 */
export default function TechAuthStage({
  title,
  headingId,
  children,
  footer = null,
}) {
  return (
    <div
      style={{ colorScheme: 'dark' }}
      className="tech-auth-stage relative flex min-h-dvh w-full items-center justify-center overflow-hidden bg-[#09090b] px-4 py-10 text-neutral-100 selection:bg-[#FEC926]/30 selection:text-white"
    >
      {/* Cuadrícula arquitectónica con máscara radial */}
      <div className="tech-auth-grid pointer-events-none absolute inset-0" aria-hidden="true" />

      {/* Barrido de escaneo horizontal sutil */}
      <div className="tech-auth-scanline pointer-events-none absolute inset-x-0 top-0" aria-hidden="true" />

      {/* Canales vectoriales de señal óptica (estética broadcast / tech channel) */}
      <svg
        className="pointer-events-none absolute inset-0 h-full w-full select-none"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        fill="none"
        aria-hidden="true"
      >
        <defs>
          <radialGradient id="tech-center-glow" cx="50%" cy="46%" r="48%">
            <stop offset="0%" stopColor="#FEC926" stopOpacity="0.09" />
            <stop offset="55%" stopColor="#FEC926" stopOpacity="0.02" />
            <stop offset="100%" stopColor="#09090b" stopOpacity="0" />
          </radialGradient>
        </defs>

        <rect width="1440" height="900" fill="url(#tech-center-glow)" />

        {/* Trazos base (pistas estáticas tenues) */}
        <g stroke="rgba(255,255,255,0.065)" strokeWidth="1">
          {/* Izquierda superior */}
          <path d="M 0 190 H 260 L 320 250 H 500" />
          {/* Izquierda media */}
          <path d="M 0 450 H 460" />
          {/* Izquierda inferior */}
          <path d="M 0 710 H 220 L 290 640 H 500" />
          {/* Derecha superior */}
          <path d="M 1440 220 H 1180 L 1120 280 H 940" />
          {/* Derecha media */}
          <path d="M 1440 450 H 980" />
          {/* Derecha inferior */}
          <path d="M 1440 680 H 1210 L 1140 610 H 940" />
          {/* Verticales de canal */}
          <path d="M 320 0 V 250" />
          <path d="M 1120 280 V 900" />
        </g>

        {/* Pulsos ópticos animados viajando por los canales */}
        <g strokeLinecap="round">
          <path
            d="M 0 190 H 260 L 320 250 H 500"
            stroke="#FEC926"
            strokeWidth="1.75"
            pathLength="100"
            className="tech-signal-beam tech-signal-gold-1"
          />
          <path
            d="M 0 450 H 460"
            stroke="#e4e4e7"
            strokeWidth="1.25"
            pathLength="100"
            className="tech-signal-beam tech-signal-white-1"
          />
          <path
            d="M 0 710 H 220 L 290 640 H 500"
            stroke="#FEC926"
            strokeWidth="1.5"
            pathLength="100"
            className="tech-signal-beam tech-signal-gold-2"
          />
          <path
            d="M 1440 220 H 1180 L 1120 280 H 940"
            stroke="#FEC926"
            strokeWidth="1.75"
            pathLength="100"
            className="tech-signal-beam tech-signal-gold-3"
          />
          <path
            d="M 1440 450 H 980"
            stroke="#e4e4e7"
            strokeWidth="1.25"
            pathLength="100"
            className="tech-signal-beam tech-signal-white-2"
          />
          <path
            d="M 1440 680 H 1210 L 1140 610 H 940"
            stroke="#FEC926"
            strokeWidth="1.5"
            pathLength="100"
            className="tech-signal-beam tech-signal-gold-4"
          />
          <path
            d="M 320 0 V 250"
            stroke="#FEC926"
            strokeWidth="1.25"
            pathLength="100"
            className="tech-signal-beam tech-signal-vert-1"
          />
          <path
            d="M 1120 280 V 900"
            stroke="#e4e4e7"
            strokeWidth="1.25"
            pathLength="100"
            className="tech-signal-beam tech-signal-vert-2"
          />
        </g>

        {/* Nodos de intersección */}
        <g>
          <circle cx="260" cy="190" r="2.5" fill="#FEC926" className="tech-node tech-node-1" />
          <circle cx="320" cy="250" r="3" fill="#FEC926" className="tech-node tech-node-2" />
          <circle cx="290" cy="640" r="2.5" fill="#e4e4e7" className="tech-node tech-node-3" />
          <circle cx="1180" cy="220" r="2.5" fill="#e4e4e7" className="tech-node tech-node-2" />
          <circle cx="1120" cy="280" r="3" fill="#FEC926" className="tech-node tech-node-1" />
          <circle cx="1140" cy="610" r="2.5" fill="#FEC926" className="tech-node tech-node-3" />
        </g>
      </svg>

      {/* Retículas discretas de encuadre en las esquinas del viewport */}
      <div className="pointer-events-none fixed inset-4 hidden sm:inset-6 sm:block" aria-hidden="true">
        <span className="absolute left-0 top-0 h-3.5 w-3.5 border-l border-t border-white/20" />
        <span className="absolute right-0 top-0 h-3.5 w-3.5 border-r border-t border-white/20" />
        <span className="absolute bottom-0 left-0 h-3.5 w-3.5 border-b border-l border-white/20" />
        <span className="absolute bottom-0 right-0 h-3.5 w-3.5 border-b border-r border-white/20" />
      </div>

      {/* Tarjeta principal centrada */}
      <main
        id="main-content"
        className="tech-card-enter relative z-10 w-full max-w-[420px] overflow-hidden rounded-xl border border-white/[0.11] bg-[#111114]/95 shadow-[0_28px_80px_-24px_rgba(0,0,0,0.9)] backdrop-blur-md"
      >
        {/* Barra superior animada de marca ITZ (#FEC926 con barrido de luz) */}
        <div className="tech-accent-bar relative h-[3px] w-full overflow-hidden bg-[#FEC926]/85" aria-hidden="true">
          <div className="tech-accent-sweep absolute inset-y-0 left-0 w-1/3" />
        </div>

        <div className="px-6 pb-7 pt-8 sm:px-8 sm:pb-8 sm:pt-9">
          {/* Zona segura oficial del logotipo vectorizado ITZ Oil & Gas */}
          <div className="tech-stagger-1 mb-7 flex flex-col items-center">
            <div className="py-1">
              <ItzLogo
                variant="blanco"
                className="h-14 w-auto sm:h-16"
                alt="ITZ Oil & Gas"
              />
            </div>

            {title && (
              <div className="mt-6 w-full border-t border-white/[0.08] pt-5">
                <h1
                  id={headingId}
                  className="text-lg font-semibold tracking-tight text-white"
                >
                  {title}
                </h1>
              </div>
            )}
          </div>

          <div className="tech-stagger-2">{children}</div>

          {footer && (
            <div className="tech-stagger-3 mt-6 border-t border-white/[0.08] pt-4">
              {footer}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
