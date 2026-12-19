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

  const navBtnClass =
    'inline-flex h-8 cursor-pointer items-center gap-1 rounded-md border border-stone-300 bg-white px-2.5 text-xs font-medium text-stone-700 transition-colors hover:bg-stone-100 disabled:cursor-not-allowed disabled:opacity-40 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-300 dark:hover:bg-white/[0.06]';

  return (
    <div className="flex flex-col items-center justify-between gap-3 border-t border-stone-200 bg-[#FAFAF8] px-4 py-3 text-xs text-stone-600 sm:flex-row dark:border-neutral-800 dark:bg-[#111113] dark:text-neutral-400">
      <div className="tabular-nums">
        Mostrando <span className="font-semibold text-stone-950 dark:text-white">{startItem}–{endItem}</span> de{' '}
        <span className="font-semibold text-stone-950 dark:text-white">{totalItems}</span>{' '}
        <span className="text-stone-400 dark:text-neutral-500">·</span> Pág.{' '}
        <span className="font-semibold text-stone-950 dark:text-white">{currentPage}</span>/{totalPages}
      </div>

      <div className="flex flex-wrap items-center justify-center gap-1">
        <button
          type="button"
          onClick={() => onPageChange(currentPage - 1)}
          disabled={currentPage === 1}
          className={navBtnClass}
        >
          <ChevronLeft className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
          <span>Anterior</span>
        </button>

        {pageNumbers[0] > 1 && (
          <>
            <button
              type="button"
              onClick={() => onPageChange(1)}
              className={`${navBtnClass} min-w-[32px] justify-center px-2 font-mono`}
            >
              1
            </button>
            {pageNumbers[0] > 2 && <span className="px-1 text-stone-400 dark:text-neutral-500">…</span>}
          </>
        )}

        {pageNumbers.map(p => (
          <button
            type="button"
            key={p}
            onClick={() => onPageChange(p)}
            aria-current={p === currentPage ? 'page' : undefined}
            className={`inline-flex h-8 min-w-[32px] cursor-pointer items-center justify-center rounded-md px-2 font-mono text-xs transition-colors ${
              p === currentPage
                ? 'bg-[#111112] font-semibold text-white dark:bg-[#FEC926] dark:text-neutral-950'
                : 'border border-stone-300 bg-white font-medium text-stone-700 hover:bg-stone-100 dark:border-neutral-700 dark:bg-transparent dark:text-neutral-300 dark:hover:bg-white/[0.06]'
            }`}
          >
            {p}
          </button>
        ))}

        {pageNumbers[pageNumbers.length - 1] < totalPages && (
          <>
            {pageNumbers[pageNumbers.length - 1] < totalPages - 1 && (
              <span className="px-1 text-stone-400 dark:text-neutral-500">…</span>
            )}
            <button
              type="button"
              onClick={() => onPageChange(totalPages)}
              className={`${navBtnClass} min-w-[32px] justify-center px-2 font-mono`}
            >
              {totalPages}
            </button>
          </>
        )}

        <button
          type="button"
          onClick={() => onPageChange(currentPage + 1)}
          disabled={currentPage === totalPages}
          className={navBtnClass}
        >
          <span>Siguiente</span>
          <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden="true" />
        </button>
      </div>
    </div>
  );
}
