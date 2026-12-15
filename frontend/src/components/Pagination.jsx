import React from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';

export default function Pagination({
  currentPage = 1,
  totalPages = 1,
  totalItems = 0,
  pageSize = 20,
  onPageChange
}) {
  if (totalItems === 0 || totalPages <= 1) {
    return null;
  }

  const startItem = (currentPage - 1) * pageSize + 1;
  const endItem = Math.min(currentPage * pageSize, totalItems);

  // Generar la lista de números de página a mostrar
  const getPageNumbers = () => {
    const pages = [];
    const maxVisible = 5;
    let start = Math.max(1, currentPage - Math.floor(maxVisible / 2));
    let end = Math.min(totalPages, start + maxVisible - 1);

    if (end - start + 1 < maxVisible) {
      start = Math.max(1, end - maxVisible + 1);
    }

    for (let i = start; i <= end; i++) {
      pages.push(i);
    }
    return pages;
  };

  const pageNumbers = getPageNumbers();

  return (
    <div className="flex flex-col sm:flex-row items-center justify-between gap-4 px-4 py-3 bg-white border-t border-[#E5E5E2] text-xs text-neutral-600 rounded-b-2xl">
      <div className="tabular-nums">
        Página <span className="font-bold text-black">{currentPage}</span> de{' '}
        <span className="font-bold text-black">{totalPages}</span> · Mostrando{' '}
        <span className="font-bold text-black">{startItem}</span> a{' '}
        <span className="font-bold text-black">{endItem}</span> de{' '}
        <span className="font-bold text-black">{totalItems}</span> resultados ({pageSize} por página)
      </div>

      <div className="flex items-center space-x-1">
        <button
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className="flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:border-black hover:text-black disabled:opacity-40 disabled:cursor-not-allowed transition font-semibold focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
        >
          <ChevronLeft className="w-4 h-4" />
          <span>Anterior</span>
        </button>

        {pageNumbers[0] > 1 && (
          <>
            <button
              onClick={() => onPageChange(1)}
              className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:border-black hover:text-black font-semibold focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
            >
              1
            </button>
            {pageNumbers[0] > 2 && <span className="px-1 text-neutral-400">...</span>}
          </>
        )}

        {pageNumbers.map(p => (
          <button
            key={p}
            onClick={() => onPageChange(p)}
            className={`px-3 py-1.5 rounded-lg font-bold tabular-nums transition focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none ${
              p === currentPage
                ? 'bg-black dark:bg-[#FEC926] text-[#FEC926] dark:text-black shadow-sm'
                : 'border border-neutral-300 bg-white text-neutral-700 hover:border-black hover:text-black'
            }`}
          >
            {p}
          </button>
        ))}

        {pageNumbers[pageNumbers.length - 1] < totalPages && (
          <>
            {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
              <span className="px-1 text-neutral-400">...</span>
            )}
            <button
              onClick={() => onPageChange(totalPages)}
              className="px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:border-black hover:text-black font-semibold focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
            >
              {totalPages}
            </button>
          </>
        )}

        <button
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className="flex items-center space-x-1 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-700 hover:border-black hover:text-black disabled:opacity-40 disabled:cursor-not-allowed transition font-semibold focus-visible:ring-2 focus-visible:ring-[#FEC926] outline-none"
        >
          <span>Siguiente</span>
          <ChevronRight className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
