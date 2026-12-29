import { useRef, useState, type DragEvent } from 'react';
import {
  FileText,
  Image as ImageIcon,
  RotateCw,
  Upload,
  ZoomIn,
  ZoomOut,
  RefreshCw,
  Maximize2,
  ScanText,
} from 'lucide-react';
import { SAMPLE_INVOICES, type SampleInvoice } from '../lib/samples';
import { formatFileSize } from '../types/invoice';

export interface ActiveDocument {
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  previewUrl: string | null;
  base64Data: string | null;
  sampleImageUrl: string | null;
  isHistoryPreviewOnly: boolean;
}

interface DocumentViewerProps {
  document: ActiveDocument | null;
  isExtracting: boolean;
  hasExtraction: boolean;
  onFileSelected: (file: File) => void;
  onSelectSample: (sample: SampleInvoice) => void;
  onExtract: () => void;
  onClearDocument: () => void;
  onTriggerUpload: () => void;
}

export function DocumentViewer({
  document,
  isExtracting,
  hasExtraction,
  onFileSelected,
  onSelectSample,
  onExtract,
  onClearDocument,
  onTriggerUpload,
}: DocumentViewerProps) {
  const [isDragging, setIsDragging] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [rotation, setRotation] = useState(0);
  const [failedImages, setFailedImages] = useState<Record<string, boolean>>({});
  const dropInputRef = useRef<HTMLInputElement>(null);

  const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  };

  const handleDrop = (e: DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
    const file = e.dataTransfer.files?.[0];
    if (file) {
      setZoom(1);
      setRotation(0);
      onFileSelected(file);
    }
  };

  const isPdf = document?.mimeType === 'application/pdf';
  const canExtract = Boolean(document && (document.base64Data || document.sampleImageUrl));

  return (
    <section
      aria-label="Source invoice document"
      className="flex flex-col bg-surface border border-line rounded-xl overflow-hidden min-h-[340px] lg:min-h-[calc(100vh-196px)] min-w-0"
    >
      {/* Pane header */}
      <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-line bg-surface">
        <div className="min-w-0">
          <h2 className="text-sm font-semibold text-ink truncate">Source Document</h2>
          {document ? (
            <p className="text-xs text-ink-muted truncate tabular-nums mt-0.5">
              {document.fileName}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {document.mimeType === 'application/pdf' ? 'PDF' : document.mimeType.replace('image/', '').toUpperCase()}
              <span className="mx-1.5" aria-hidden="true">·</span>
              {formatFileSize(document.fileSizeBytes)}
            </p>
          ) : (
            <p className="text-xs text-ink-muted mt-0.5">PDF, JPG, PNG, or WebP up to 10 MB</p>
          )}
        </div>

        {document && (
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={onTriggerUpload}
              className="px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink border border-line rounded-md hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Replace
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setRotation(0);
                onClearDocument();
              }}
              className="px-2.5 py-1.5 text-xs font-medium text-ink-muted hover:text-ink rounded-md hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Clear
            </button>
          </div>
        )}
      </div>

      {/* Main body */}
      {!document ? (
        <div className="flex-1 flex flex-col justify-between p-5 gap-6">
          {/* Dropzone */}
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            onClick={() => dropInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault();
                dropInputRef.current?.click();
              }
            }}
            className={`flex-1 min-h-[260px] flex flex-col items-center justify-center text-center px-6 py-10 rounded-lg border border-dashed transition-colors cursor-pointer ${
              isDragging
                ? 'border-accent bg-accent-soft'
                : 'border-line-strong bg-canvas/60 hover:bg-canvas hover:border-accent/60'
            }`}
          >
            <input
              ref={dropInputRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  setZoom(1);
                  setRotation(0);
                  onFileSelected(file);
                }
                e.target.value = '';
              }}
            />
            <div className="w-11 h-11 rounded-lg bg-surface border border-line flex items-center justify-center mb-4 text-accent">
              <Upload className="w-5 h-5" strokeWidth={1.75} />
            </div>
            <p className="text-sm font-semibold text-ink">
              Upload a GST bill photo or PDF
            </p>
            <p className="text-xs text-ink-muted mt-1.5 max-w-xs leading-relaxed">
              Clear scans, PDFs, or phone photos up to 10 MB. Blurry or cropped bills are flagged automatically.
            </p>
            <span className="mt-5 min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap shrink-0">
              Choose File
            </span>
          </div>

          {/* Sample invoices */}
          <div>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-semibold text-ink-secondary">
                Try a DEMO sample invoice
              </h3>
              <span className="text-xs text-ink-muted">Runs live extraction · DEMO data</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {SAMPLE_INVOICES.map((sample) => {
                const imgFailed = failedImages[sample.id];
                return (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => {
                      setZoom(1);
                      setRotation(0);
                      onSelectSample(sample);
                    }}
                    className="group text-left border border-line rounded-lg overflow-hidden bg-surface hover:border-accent/60 transition-colors cursor-pointer flex flex-col"
                  >
                    <div className="aspect-[4/3] w-full bg-surface-muted overflow-hidden border-b border-line flex items-center justify-center">
                      {!imgFailed ? (
                        <img
                          src={sample.imageUrl}
                          alt={sample.label}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setFailedImages((prev) => ({ ...prev, [sample.id]: true }))
                          }
                          className="w-full h-full object-cover object-top group-hover:scale-[1.02] transition-transform duration-200"
                        />
                      ) : (
                        <div className="flex flex-col items-center justify-center gap-1.5 p-4 text-ink-muted">
                          <ImageIcon className="w-6 h-6" strokeWidth={1.5} />
                          <span className="text-xs font-medium text-center">{sample.label}</span>
                        </div>
                      )}
                    </div>
                    <div className="p-3">
                      <p className="text-xs font-semibold text-ink group-hover:text-accent transition-colors">
                        {sample.label}
                      </p>
                      <p className="text-[11px] text-ink-muted mt-0.5 leading-snug line-clamp-2">
                        {sample.caption}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      ) : (
        <>
          {/* Viewer toolbar */}
          {!isPdf && document.previewUrl && (
            <div className="flex items-center justify-between gap-2 px-4 py-2 border-b border-line bg-canvas/50">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Zoom out"
                  onClick={() => setZoom((z) => Math.max(0.5, Number((z - 0.25).toFixed(2))))}
                  className="p-1.5 rounded-md text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono tabular-nums text-ink-secondary w-12 text-center">
                  {Math.round(zoom * 100)}%
                </span>
                <button
                  type="button"
                  aria-label="Zoom in"
                  onClick={() => setZoom((z) => Math.min(3, Number((z + 0.25).toFixed(2))))}
                  className="p-1.5 rounded-md text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Rotate 90 degrees"
                  onClick={() => setRotation((r) => (r + 90) % 360)}
                  className="ml-1 p-1.5 rounded-md text-ink-secondary hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer"
                >
                  <RotateCw className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  aria-label="Reset view"
                  onClick={() => {
                    setZoom(1);
                    setRotation(0);
                  }}
                  className="ml-1 px-2 py-1 text-[11px] font-medium text-ink-secondary hover:text-ink hover:bg-surface-muted rounded-md transition-colors flex items-center gap-1 whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Maximize2 className="w-3 h-3" />
                  Fit
                </button>
              </div>

              {document.isHistoryPreviewOnly && (
                <span className="text-[11px] text-ink-muted whitespace-nowrap">
                  Thumbnail preview
                </span>
              )}
            </div>
          )}

          {/* Document canvas */}
          <div className="flex-1 overflow-auto bg-[#ECEFF3] p-4 flex items-start justify-center min-h-[380px] max-h-[640px] lg:max-h-[calc(100vh-290px)]">
            {isPdf && document.previewUrl ? (
              <object
                data={document.previewUrl}
                type="application/pdf"
                className="w-full h-[540px] lg:h-full min-h-[460px] rounded border border-line bg-white"
              >
                <div className="h-full flex flex-col items-center justify-center gap-3 p-8 text-center text-ink-secondary bg-white rounded border border-line">
                  <FileText className="w-10 h-10 text-ink-muted" strokeWidth={1.5} />
                  <p className="text-sm font-medium text-ink">{document.fileName}</p>
                  <p className="text-xs text-ink-muted max-w-xs">
                    Inline PDF preview is unavailable in this browser frame, but the full PDF is
                    ready for invoice extraction.
                  </p>
                </div>
              </object>
            ) : document.previewUrl ? (
              <div className="flex items-center justify-center min-w-full min-h-full">
                <img
                  src={document.previewUrl}
                  alt={`Uploaded invoice ${document.fileName}`}
                  referrerPolicy="no-referrer"
                  style={{
                    transform: `scale(${zoom}) rotate(${rotation}deg)`,
                    transformOrigin: 'center center',
                  }}
                  className="max-w-full h-auto rounded border border-line bg-white transition-transform duration-150 select-none"
                />
              </div>
            ) : (
              <div className="my-auto flex flex-col items-center justify-center text-center p-8 text-ink-muted">
                <FileText className="w-10 h-10 mb-3" strokeWidth={1.5} />
                <p className="text-sm font-medium text-ink">{document.fileName}</p>
                <p className="text-xs text-ink-muted mt-1 max-w-xs">
                  {document.isHistoryPreviewOnly
                    ? 'Original binary is not persisted in browser history. Re-upload the file to re-extract.'
                    : 'No inline preview available for this document.'}
                </p>
              </div>
            )}
          </div>

          {/* Primary extract action footer */}
          <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 border-t border-line bg-surface">
            <span className="text-xs text-ink-muted truncate min-w-0">
              {document.isHistoryPreviewOnly
                ? 'Saved in local history'
                : hasExtraction
                ? 'Bill read — see result on the right'
                : 'Ready to read this bill'}
            </span>
            {canExtract ? (
              <button
                type="button"
                onClick={onExtract}
                disabled={isExtracting}
                className="min-h-[44px] inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-accent hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isExtracting ? (
                  <>
                    <RefreshCw className="w-4 h-4 animate-spin" />
                    Reading invoice...
                  </>
                ) : (
                  <>
                    <ScanText className="w-4 h-4" />
                    {hasExtraction ? 'Re-read bill' : 'Check bill'}
                  </>
                )}
              </button>
            ) : (
              <button
                type="button"
                onClick={onTriggerUpload}
                className="min-h-[44px] inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Upload className="w-4 h-4" />
                Upload File
              </button>
            )}
          </div>
        </>
      )}
    </section>
  );
}
