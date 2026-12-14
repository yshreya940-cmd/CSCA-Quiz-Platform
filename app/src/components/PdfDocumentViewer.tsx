import React, { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Download, ExternalLink, FileText, LoaderCircle } from 'lucide-react';
import { GlobalWorkerOptions, getDocument, type PDFDocumentProxy, type RenderTask } from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

interface PdfDocumentViewerProps {
  url: string;
  title: string;
  initialPage?: number;
  onPageChange?: (page: number) => void;
  className?: string;
}

/** Renders the supplied PDF itself so formulas, diagrams, and question order stay intact. */
export function PdfDocumentViewer({
  url,
  title,
  initialPage = 1,
  onPageChange,
  className = '',
}: PdfDocumentViewerProps) {
  const [document, setDocument] = useState<PDFDocumentProxy | null>(null);
  const [pageNumber, setPageNumber] = useState(1);
  const [pageInput, setPageInput] = useState('1');
  const [availableWidth, setAvailableWidth] = useState(600);
  const [zoom, setZoom] = useState('fit');
  const [loading, setLoading] = useState(true);
  const [rendering, setRendering] = useState(false);
  const [loadError, setLoadError] = useState('');
  const [renderError, setRenderError] = useState('');
  const [pageText, setPageText] = useState('');
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const scrollAreaRef = useRef<HTMLDivElement | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);
  const initialPageRef = useRef(initialPage);
  const onPageChangeRef = useRef(onPageChange);
  initialPageRef.current = initialPage;
  onPageChangeRef.current = onPageChange;

  useEffect(() => {
    let disposed = false;
    setDocument(null);
    setLoading(true);
    setRendering(false);
    setLoadError('');
    setRenderError('');
    setPageText('');
    const loadingTask = getDocument({
      url,
      cMapUrl: '/pdfjs/cmaps/',
      cMapPacked: true,
      standardFontDataUrl: '/pdfjs/standard_fonts/',
      wasmUrl: '/pdfjs/wasm/',
    });

    loadingTask.promise.then((pdf) => {
      if (disposed) return;
      const firstPage = Math.min(pdf.numPages, Math.max(1, Math.trunc(initialPageRef.current) || 1));
      setPageNumber(firstPage);
      setPageInput(String(firstPage));
      setDocument(pdf);
      setLoading(false);
    }).catch(() => {
      if (disposed) return;
      setLoading(false);
      setLoadError('This PDF could not be loaded. You can still open or download the original file.');
    });

    return () => {
      disposed = true;
      renderTaskRef.current?.cancel();
      void loadingTask.destroy().catch(() => undefined);
    };
  }, [url]);

  useEffect(() => {
    const element = scrollAreaRef.current;
    if (!element) return;
    const updateWidth = () => {
      const styles = window.getComputedStyle(element);
      const contentWidth = element.clientWidth - parseFloat(styles.paddingLeft) - parseFloat(styles.paddingRight);
      if (contentWidth > 0) setAvailableWidth(contentWidth);
    };
    const observer = new ResizeObserver(updateWidth);
    observer.observe(element);
    updateWidth();
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!document || !canvasRef.current) return;
    let cancelled = false;
    let ownTask: RenderTask | null = null;
    setRendering(true);
    setRenderError('');
    setPageText('');

    const renderPage = async () => {
      // A canvas may only have one PDF.js render in flight, even during resize or a quick page change.
      const previousTask = renderTaskRef.current;
      previousTask?.cancel();
      if (previousTask) await previousTask.promise.catch(() => undefined);
      if (cancelled) return;
      const page = await document.getPage(pageNumber);
      if (cancelled || !canvasRef.current) return;
      const canvas = canvasRef.current;
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Canvas is unavailable');
      const baseViewport = page.getViewport({ scale: 1 });
      const scale = zoom === 'fit' ? availableWidth / baseViewport.width : Number(zoom);
      const viewport = page.getViewport({ scale });
      const pixelRatio = window.devicePixelRatio || 1;
      canvas.width = Math.ceil(viewport.width * pixelRatio);
      canvas.height = Math.ceil(viewport.height * pixelRatio);
      canvas.style.width = `${viewport.width}px`;
      canvas.style.height = `${viewport.height}px`;
      ownTask = page.render({
        canvas,
        canvasContext: context,
        viewport,
        transform: pixelRatio === 1 ? undefined : [pixelRatio, 0, 0, pixelRatio, 0, 0],
      });
      renderTaskRef.current = ownTask;
      await ownTask.promise;
      if (cancelled) return;
      setRendering(false);
      onPageChangeRef.current?.(pageNumber);
      // The visual source remains the canvas; the PDF's text is provided separately for screen readers.
      try {
        const textContent = await page.getTextContent();
        if (!cancelled) {
          setPageText(textContent.items.map((item) => 'str' in item ? item.str : '').join(' '));
        }
      } catch {
        // Image-only papers do not always contain a text layer.
      }
    };

    void renderPage().catch((error: unknown) => {
      if (cancelled || (error instanceof Error && error.name === 'RenderingCancelledException')) return;
      setRendering(false);
      setRenderError('This page could not be displayed. Try another page or open the original PDF.');
    });

    return () => {
      cancelled = true;
      ownTask?.cancel();
    };
  }, [document, pageNumber, availableWidth, zoom]);

  const goToPage = (requestedPage: number) => {
    if (!document) return;
    const nextPage = Math.min(document.numPages, Math.max(1, Number.isFinite(requestedPage) ? Math.trunc(requestedPage) : pageNumber));
    setPageNumber(nextPage);
    setPageInput(String(nextPage));
    scrollAreaRef.current?.scrollTo({ top: 0, left: 0 });
  };

  const buttonClass = 'inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-600 transition hover:border-blue-300 hover:text-blue-700 disabled:cursor-not-allowed disabled:opacity-35';

  return (
    <section aria-label={title} className={`min-w-0 overflow-hidden rounded-2xl border border-slate-200 bg-white ${className}`}>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-200 px-3 py-3 sm:px-4">
        <div className="flex min-w-0 items-center gap-2">
          <FileText size={16} className="shrink-0 text-blue-600" aria-hidden="true" />
          <span className="text-xs font-semibold text-slate-600">Original PDF</span>
          <a href={url} target="_blank" rel="noreferrer" title={`Open ${title}`} className="inline-flex items-center gap-1 whitespace-nowrap text-xs text-blue-700 hover:underline">
            Open <ExternalLink size={12} aria-hidden="true" />
          </a>
          <a href={url} download title={`Download ${title}`} className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-slate-100 hover:text-blue-700" aria-label="Download original PDF">
            <Download size={15} aria-hidden="true" />
          </a>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <label className="sr-only" htmlFor={`pdf-zoom-${url}`}>Page zoom</label>
          <select id={`pdf-zoom-${url}`} value={zoom} onChange={(event) => setZoom(event.target.value)} className="h-9 rounded-lg border border-slate-200 bg-white px-2 text-xs text-slate-700" aria-label="Page zoom">
            <option value="fit">Fit width</option>
            <option value="1">100%</option>
            <option value="1.25">125%</option>
            <option value="1.5">150%</option>
          </select>
          <button type="button" className={buttonClass} disabled={!document || pageNumber <= 1} onClick={() => goToPage(pageNumber - 1)} aria-label="Previous page">
            <ChevronLeft size={17} aria-hidden="true" />
          </button>
          <form onSubmit={(event) => { event.preventDefault(); goToPage(Number(pageInput)); }} className="flex items-center gap-1.5 text-xs text-slate-500">
            <span>Page</span>
            <input aria-label="Page number" type="number" inputMode="numeric" min={1} max={document?.numPages ?? 1} disabled={!document} value={pageInput} onChange={(event) => setPageInput(event.target.value)} onBlur={() => goToPage(Number(pageInput))} className="h-9 w-12 rounded-lg border border-slate-200 bg-white text-center text-xs font-semibold text-slate-800" />
            <span className="whitespace-nowrap">of {document?.numPages ?? '—'}</span>
          </form>
          <button type="button" className={buttonClass} disabled={!document || pageNumber >= document.numPages} onClick={() => goToPage(pageNumber + 1)} aria-label="Next page">
            <ChevronRight size={17} aria-hidden="true" />
          </button>
        </div>
      </div>
      <div ref={scrollAreaRef} className="relative max-h-[78vh] min-h-80 overflow-auto bg-slate-100 p-3 sm:p-5" aria-busy={loading || rendering}>
        {(loading || rendering) && (
          <div role="status" className="sticky left-0 top-0 z-10 flex h-12 items-center justify-center gap-2 rounded-xl bg-white/95 text-xs text-slate-600 shadow-sm">
            <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
            {loading ? 'Loading original paper…' : `Rendering page ${pageNumber}…`}
          </div>
        )}
        {(loadError || renderError) && (
          <div role="alert" className="mx-auto max-w-md rounded-xl border border-blue-200 bg-blue-50 p-5 text-sm leading-relaxed text-blue-900">
            {loadError || renderError}
            <a href={url} target="_blank" rel="noreferrer" className="mt-3 block font-semibold underline">Open original PDF</a>
          </div>
        )}
        <canvas ref={canvasRef} role="img" aria-label={`${title}, page ${pageNumber}`} className={`mx-auto bg-white shadow-sm ${!document || loadError || renderError ? 'hidden' : ''}`} />
        <p className="sr-only" aria-label={`Text from page ${pageNumber}`}>{pageText || (document && !rendering ? 'The original page is displayed as an image. Open the PDF for its full contents.' : '')}</p>
      </div>
    </section>
  );
}
