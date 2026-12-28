import React from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { Printer, ArrowLeft } from 'lucide-react';
import {
  QR_BRAND_KEYS,
  QR_BRAND_STYLES,
  resolveQrBrandKey,
  getQrGradientId,
  getQrForegroundFill,
} from '../utils/qrBrand';
import { formatInventoryNumber } from '../utils/inventoryNumber';

import logoAGR from '../assets/logotiposQR/AGR.png';
import logoAQR from '../assets/logotiposQR/AQR.png';
import logoASP from '../assets/logotiposQR/ASP.png';
import logoBLM from '../assets/logotiposQR/BLM.png';
import logoITZ from '../assets/logotiposQR/ITZ.png';
import logoMOS from '../assets/logotiposQR/MOS.png';

const logoMap = {
  AGR: logoAGR,
  AQR: logoAQR,
  ASP: logoASP,
  BLM: logoBLM,
  ITZ: logoITZ,
  MOS: logoMOS,
};

export default function LabelPrintView({ selectedEquipments, networkIp, onBack }) {
  let baseUrl = networkIp || window.location.origin;
  if (!baseUrl.startsWith('http://') && !baseUrl.startsWith('https://')) {
    baseUrl = `http://${baseUrl}:5173`;
  }
  baseUrl = baseUrl.replace(/\/$/, '');

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="p-6 max-w-6xl mx-auto">
      {/* Definiciones globales de degradados por empresa en SVG (siempre sincronizadas con QR_BRAND_KEYS) */}
      <svg
        width="0"
        height="0"
        className="absolute w-0 h-0 overflow-hidden pointer-events-none"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          {QR_BRAND_KEYS.map((brandKey) => {
            const style = QR_BRAND_STYLES[brandKey];
            return (
              <linearGradient
                key={brandKey}
                id={getQrGradientId(brandKey)}
                x1="0%"
                y1="0%"
                x2="100%"
                y2="100%"
              >
                <stop offset="0%" stopColor={style.gradientStart} />
                <stop offset="100%" stopColor={style.gradientEnd} />
              </linearGradient>
            );
          })}
        </defs>
      </svg>

      {/* Barra de Acciones Superior (Se oculta al imprimir) */}
      <div className="no-print flex flex-wrap justify-between items-center gap-3 bg-white dark:bg-[#141416] p-4 rounded-xl shadow-sm mb-6 border border-gray-200 dark:border-neutral-800">
        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="flex items-center space-x-2 text-gray-700 hover:text-black bg-gray-100 hover:bg-gray-200 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700 dark:hover:text-white px-3 py-2 rounded-lg text-sm font-medium transition"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Volver al Inventario</span>
          </button>
          <h2 className="text-lg font-bold text-black dark:text-white">
            Vista Previa de Etiquetas ({selectedEquipments.length} Seleccionados)
          </h2>
        </div>

        <button
          type="button"
          onClick={handlePrint}
          className="flex items-center space-x-2 px-5 py-2 text-sm font-bold text-black dark:text-black bg-[#ffcb24] hover:bg-[#e6b520] rounded-lg shadow transition"
        >
          <Printer className="w-4 h-4" />
          <span>Imprimir Etiquetas</span>
        </button>
      </div>

      {/* Grilla de Etiquetas Modernas con Degradados (Optimizado para Impresión) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4 print:grid-cols-4 print:gap-3">
        {selectedEquipments
          .filter((eq) => Number.isSafeInteger(Number(eq.id)) && Number(eq.id) > 0)
          .map((equipo) => {
            const hostname = String(equipo.hostname || equipo.serial || `EQ-${equipo.id}`).trim().toUpperCase();
            const qrUrl = `${baseUrl}/scan/${equipo.id}`;
            const brandKey = resolveQrBrandKey(equipo);
            const brandStyle = QR_BRAND_STYLES[brandKey];
            const logoSrc = logoMap[brandKey] || logoMap.ITZ;
            const logoDim = brandStyle.logoSize;
            const gradientFill = getQrForegroundFill(brandKey);

            return (
              <div
                key={equipo.id}
                data-qr-brand={brandKey}
                className="bg-white dark:bg-white border-2 border-black dark:border-neutral-900 rounded-2xl p-3.5 shadow-sm flex flex-col items-center justify-center print:border-black print:shadow-none print:break-inside-avoid relative overflow-hidden"
                style={{ minWidth: '135px' }}
              >
                {/* Barra de Acento Superior con Color Corporativo */}
                <div
                  className="absolute top-0 left-0 right-0 h-1.5 print:bg-black"
                  style={{ backgroundColor: brandStyle.accent }}
                />

                {/* QR Moderno con Degradado de Marca + Logo central (Aspect Ratio) */}
                <div className="p-2 bg-white dark:bg-white border border-gray-300 dark:border-gray-300 rounded-2xl shadow-sm mt-1 flex items-center justify-center">
                  <QRCodeSVG
                    value={qrUrl}
                    size={105}
                    level="H"
                    bgColor="#FFFFFF"
                    fgColor={gradientFill}
                    imageSettings={{
                      src: logoSrc,
                      x: undefined,
                      y: undefined,
                      height: logoDim.height,
                      width: logoDim.width,
                      excavate: true,
                    }}
                  />
                </div>

                {/* Número de inventario legible, para dictarlo o anotarlo */}
                {equipo.numero_inventario && (
                  <div className="mt-2 text-sm font-mono font-black tracking-wider text-black dark:text-black">
                    {formatInventoryNumber(equipo.numero_inventario)}
                  </div>
                )}

                {/* Hostname visible como identificador principal del QR */}
                <div className="mt-2 max-w-full break-all px-2.5 py-0.5 rounded-lg text-[11px] font-mono font-extrabold text-black dark:text-black tracking-wide text-center">
                  {hostname}
                </div>

                {/* Insignia con Número de Serie */}
                <div className="mt-1 max-w-full break-all bg-gray-100 dark:bg-gray-100 border border-gray-300 dark:border-gray-300 px-2.5 py-0.5 rounded-lg text-[9px] font-mono font-bold text-gray-700 dark:text-gray-700 print:text-black tracking-tight text-center shadow-2xs">
                  S/N: {equipo.serial || 'N/A'}
                </div>
              </div>
            );
          })}
      </div>
    </div>
  );
}
