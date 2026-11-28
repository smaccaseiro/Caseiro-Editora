import { useEffect, useRef, useState } from 'react';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, RenderTask } from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { AlertCircle, Loader2 } from 'lucide-react';
import { ReaderTheme } from '../types';

interface PdfCanvasViewerProps {
  source: string | ArrayBuffer;
  currentPage: number; // 1-based page number
  scalePercent: number; // 85..160
  theme: ReaderTheme;
  preserveOriginalColors?: boolean;
  onDocumentLoad: (numPages: number) => void;
  onError?: (message: string) => void;
}

export default function PdfCanvasViewer({
  source,
  currentPage,
  scalePercent,
  theme,
  preserveOriginalColors = false,
  onDocumentLoad,
  onError,
}: PdfCanvasViewerProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pdfDocRef = useRef<PDFDocumentProxy | null>(null);
  const loadingTaskRef = useRef<PDFDocumentLoadingTask | null>(null);
  const renderTaskRef = useRef<RenderTask | null>(null);

  const [containerWidth, setContainerWidth] = useState<number>(760);
  const [numPages, setNumPages] = useState<number>(0);
  const [isLoadingDoc, setIsLoadingDoc] = useState<boolean>(true);
  const [isRenderingPage, setIsRenderingPage] = useState<boolean>(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Track responsive container width
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateWidth = () => {
      const next = Math.max(280, el.clientWidth - 32);
      setContainerWidth((prev) => (Math.abs(prev - next) > 8 ? next : prev));
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  // Load PDF document when source changes
  useEffect(() => {
    let cancelled = false;
    setIsLoadingDoc(true);
    setErrorMsg(null);

    const loadDoc = async () => {
      try {
        const pdfjsLib = await import('pdfjs-dist');
        pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

        if (loadingTaskRef.current) {
          try {
            await loadingTaskRef.current.destroy();
          } catch {
            // ignore cleanup errors
          }
          loadingTaskRef.current = null;
          pdfDocRef.current = null;
        }

        const loadingTask =
          source instanceof ArrayBuffer
            ? pdfjsLib.getDocument({ data: new Uint8Array(source.slice(0)) })
            : pdfjsLib.getDocument({ url: source });

        loadingTaskRef.current = loadingTask;
        const doc = await loadingTask.promise;
        if (cancelled) {
          loadingTask.destroy().catch(() => {});
          return;
        }
        pdfDocRef.current = doc;
        setNumPages(doc.numPages);
        onDocumentLoad(doc.numPages);
      } catch (err: any) {
        if (!cancelled) {
          const message = 'Não foi possível abrir o ficheiro PDF. Verifique o ficheiro ou utilize o botão de descarga.';
          setErrorMsg(message);
          onError?.(err?.message || message);
        }
      } finally {
        if (!cancelled) {
          setIsLoadingDoc(false);
        }
      }
    };

    loadDoc();

    return () => {
      cancelled = true;
      if (renderTaskRef.current) {
        try {
          renderTaskRef.current.cancel();
        } catch {
          // ignore
        }
      }
      if (loadingTaskRef.current) {
        loadingTaskRef.current.destroy().catch(() => {});
        loadingTaskRef.current = null;
      }
    };
  }, [source]);

  // Render active page onto HiDPI canvas whenever page, width, or zoom changes
  useEffect(() => {
    const doc = pdfDocRef.current;
    const canvas = canvasRef.current;
    if (!doc || !canvas || numPages === 0) return;

    let cancelled = false;
    const safePage = Math.min(Math.max(1, currentPage), numPages);

    const renderPage = async () => {
      setIsRenderingPage(true);
      try {
        if (renderTaskRef.current) {
          try {
            renderTaskRef.current.cancel();
          } catch {
            // ignore
          }
          renderTaskRef.current = null;
        }

        const page = await doc.getPage(safePage);
        if (cancelled) return;

        const baseViewport = page.getViewport({ scale: 1 });
        const maxPaperWidth = Math.min(containerWidth, 860);
        const fitScale = maxPaperWidth / baseViewport.width;
        const zoomFactor = scalePercent / 100;
        const displayScale = Math.max(0.4, fitScale * zoomFactor);
        const outputScale = Math.min(window.devicePixelRatio || 1, 2.5);

        const viewport = page.getViewport({ scale: displayScale });

        canvas.width = Math.floor(viewport.width * outputScale);
        canvas.height = Math.floor(viewport.height * outputScale);
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;

        const ctx = canvas.getContext('2d');
        if (!ctx) return;

        ctx.setTransform(outputScale, 0, 0, outputScale, 0, 0);
        ctx.clearRect(0, 0, viewport.width, viewport.height);

        const task = page.render({
          canvasContext: ctx,
          viewport,
          canvas,
        });
        renderTaskRef.current = task;
        await task.promise;
      } catch (err: any) {
        if (err?.name !== 'RenderingCancelledException' && !cancelled) {
          console.warn('Erro ao renderizar página PDF:', err);
        }
      } finally {
        if (!cancelled) {
          setIsRenderingPage(false);
        }
      }
    };

    renderPage();

    return () => {
      cancelled = true;
    };
  }, [currentPage, numPages, containerWidth, scalePercent]);

  // Optical theme treatment for PDF paper
  const getCanvasFilterStyle = (): string | undefined => {
    if (preserveOriginalColors) return undefined;
    if (theme === 'sepia') return 'sepia(0.28) brightness(0.97) contrast(0.96)';
    if (theme === 'dark') return 'invert(0.88) hue-rotate(180deg) contrast(0.94)';
    return undefined;
  };

  return (
    <div
      ref={containerRef}
      className="flex-grow h-full overflow-auto flex flex-col items-center py-6 px-4 select-none"
    >
      {isLoadingDoc ? (
        <div className="flex flex-col items-center justify-center my-auto gap-3 py-16 opacity-80">
          <Loader2 className="w-7 h-7 animate-spin text-brand-gold" />
          <p className="text-xs font-medium tracking-wide">A preparar páginas do PDF...</p>
        </div>
      ) : errorMsg ? (
        <div className="my-auto max-w-md w-full rounded-xl border border-red-500/30 bg-red-500/10 p-6 text-center space-y-3">
          <AlertCircle className="w-7 h-7 text-red-400 mx-auto" />
          <p className="text-sm font-semibold">Não foi possível apresentar o PDF</p>
          <p className="text-xs opacity-80 leading-relaxed">{errorMsg}</p>
        </div>
      ) : (
        <div className="relative my-auto flex flex-col items-center">
          <div
            className={`relative rounded-lg overflow-hidden transition-shadow duration-200 ${
              theme === 'dark'
                ? 'shadow-[0_14px_40px_rgba(0,0,0,0.65)] ring-1 ring-white/10'
                : 'shadow-[0_12px_36px_rgba(15,23,42,0.14)] ring-1 ring-black/10'
            }`}
          >
            <canvas
              ref={canvasRef}
              style={{ filter: getCanvasFilterStyle() }}
              className="block bg-white transition-[filter] duration-200"
            />
            {isRenderingPage && (
              <div className="absolute inset-0 bg-black/10 backdrop-blur-[1px] flex items-center justify-center">
                <Loader2 className="w-6 h-6 animate-spin text-brand-gold" />
              </div>
            )}
          </div>
          <p className="mt-3 text-[11px] opacity-60 tabular-nums">
            Página {Math.min(currentPage, numPages)} de {numPages}
          </p>
        </div>
      )}
    </div>
  );
}
