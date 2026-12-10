/**
 * Abre un Blob o documento jsPDF directamente en una nueva pestaña del navegador
 * usando el visor nativo de PDF. Si el navegador bloquea la pestaña emergente,
 * realiza una descarga directa como respaldo.
 */
export function openPdfInBrowser(source, filename = 'documento.pdf') {
  const blob = source instanceof Blob
    ? source
    : source?.output?.('blob');

  if (!blob) return;

  const pdfBlob = blob.type === 'application/pdf'
    ? blob
    : new Blob([blob], { type: 'application/pdf' });

  const blobUrl = URL.createObjectURL(pdfBlob);
  const win = window.open(blobUrl, '_blank');

  if (win) {
    win.opener = null;
  } else {
    const link = document.createElement('a');
    link.href = blobUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    link.remove();
  }

  window.setTimeout(() => {
    URL.revokeObjectURL(blobUrl);
  }, 60_000);
}
