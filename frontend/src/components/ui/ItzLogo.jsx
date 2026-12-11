import React from 'react';
import logoPrincipal from '../../assets/brand/itz-logo-principal.svg';
import logoBlanco from '../../assets/brand/itz-logo-blanco.svg';
import logoAmarillo from '../../assets/brand/itz-logo-amarillo.svg';
import isologoNegro from '../../assets/brand/itz-isologo-negro.svg';
import isologoBlanco from '../../assets/brand/itz-isologo-blanco.svg';
import isologoAmarillo from '../../assets/brand/itz-isologo-amarillo.svg';

/**
 * Componente oficial de marca ITZ Oil & Gas (Manual de Marca Septiembre 2026).
 * Usa los logotipos vectorizados SVG exportados de ITZAMNÁ LOGOS_VECTOR.ai,
 * garantizando proporción intacta y contraste aprobado según fondo:
 * - "principal": negro + acento #FEC926 (para fondos blancos)
 * - "blanco": blanco + acento #FEC926 (para fondos negros/oscuros)
 * - "amarillo": negro + acento blanco (para fondos amarillo #FEC926)
 * - "isologo-negro" | "isologo-blanco" | "isologo-amarillo": isotipo compacto
 */
const VARIANTS = {
  principal: logoPrincipal,
  blanco: logoBlanco,
  amarillo: logoAmarillo,
  'isologo-negro': isologoNegro,
  'isologo-blanco': isologoBlanco,
  'isologo-amarillo': isologoAmarillo,
};

export default function ItzLogo({
  variant = 'principal',
  className = 'h-9 w-auto',
  alt = 'ITZ Oil & Gas',
}) {
  const src = VARIANTS[variant] || logoPrincipal;
  return (
    <img
      src={src}
      alt={alt}
      draggable={false}
      className={`select-none object-contain shrink-0 ${className}`}
    />
  );
}
