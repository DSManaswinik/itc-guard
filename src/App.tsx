import { useEffect, useRef, useState } from 'react';
import { Upload } from 'lucide-react';
import { DocumentViewer, type ActiveDocument } from './components/DocumentViewer';
import { ExtractionPanel } from './components/ExtractionPanel';
import { HistoryView } from './components/HistoryView';
import { SchemaView } from './components/SchemaView';
import {
  createThumbnailDataUrl,
  fileToBase64,
  loadImageUrlAsBase64,
  type SampleInvoice,
} from './lib/samples';
import { loadHistoryRecords, saveHistoryRecords } from './lib/storage';
import { renderPresetInvoicePng, type DemoPreset } from './lib/demoPresets';
import { QuickDemoPresets } from './components/QuickDemoPresets';
import type { PipelineStage } from './components/PipelineProgress';
import {
  checkGstinFormat,
  computeReconciliation,
  type ExtractedInvoice,
  type ExtractionRecord,
} from './types/invoice';
import { CutoffBanner } from './components/CutoffBanner';
import { StepFlowBar, type FlowStep } from './components/StepFlowBar';
import type {
  BusinessType,
  CaChecklistItem,
  DocumentKind,
  JudgeResponse,
  RestaurantFivePercentOption,
} from './types/judge';
import { findDuplicateRecords } from './lib/safetyChecks';

type ActiveRoute = 'workbench' | 'history' | 'schema';

const ALLOWED_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
]);

const MAX_UPLOAD_BYTES = 10 * 1024 * 1024; // 10 MB
const CLIENT_TIMEOUT_MS = 60_000;

async function fetchWithTimeout(
  input: RequestInfo | URL,
  init: RequestInit,
  timeoutMs = CLIENT_TIMEOUT_MS
): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(input, { ...init, signal: controller.signal });
  } catch (err) {
    if (err instanceof DOMException && err.name === 'AbortError') {
      throw new Error(
        `Request timed out after ${Math.round(timeoutMs / 1000)} seconds. No result was shown — please try again.`
      );
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

export default function App() {
  const [route, setRoute] = useState<ActiveRoute>('workbench');
  const [history, setHistory] = useState<ExtractionRecord[]>(() => loadHistoryRecords());

  const [document, setDocument] = useState<ActiveDocument | null>(null);
  const [activeRecordId, setActiveRecordId] = useState<string | null>(null);
  const [rawData, setRawData] = useState<ExtractedInvoice | null>(null);
  const [reviewedData, setReviewedData] = useState<ExtractedInvoice | null>(null);
  const [hasManualEdits, setHasManualEdits] = useState(false);
  const [isRcm, setIsRcm] = useState(false);

  const [isExtracting, setIsExtracting] = useState(false);
  const [extractionError, setExtractionError] = useState<string | null>(null);
  const [verdict, setVerdict] = useState<JudgeResponse | null>(null);
  const [caChecklist, setCaChecklist] = useState<CaChecklistItem[]>([]);
  const [isJudging, setIsJudging] = useState(false);
  const [judgeError, setJudgeError] = useState<string | null>(null);
  const [pipelineStage, setPipelineStage] = useState<PipelineStage>(null);
  const [activePresetTitle, setActivePresetTitle] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const headerFileInputRef = useRef<HTMLInputElement>(null);
  const toastTimerRef = useRef<number | null>(null);

  useEffect(() => {
    saveHistoryRecords(history);
  }, [history]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    };
  }, []);

  const notify = (message: string) => {
    setToast(message);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), 3000);
  };

  const triggerUpload = () => {
    headerFileInputRef.current?.click();
  };

  const runServerExtraction = async (payload: {
    fileName: string;
    mimeType: string;
    base64Data: string;
    fileSizeBytes: number;
    previewUrl: string | null;
    sampleImageUrl: string | null;
  }) => {
    setIsExtracting(true);
    setExtractionError(null);

    try {
      const response = await fetchWithTimeout('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mimeType: payload.mimeType,
          base64Data: payload.base64Data,
          fileName: payload.fileName,
        }),
      });

      const body = (await response.json().catch(() => ({}))) as {
        data?: ExtractedInvoice;
        error?: string;
      };

      if (!response.ok || !body.data) {
        throw new Error(body.error || `Extraction failed (HTTP ${response.status}).`);
      }

      const extracted = body.data;
      setRawData(extracted);
      setReviewedData(extracted);
      setHasManualEdits(false);
      setIsRcm(false);
      setVerdict(null);
      setCaChecklist([]);
      setJudgeError(null);

      const thumbnailDataUrl = payload.previewUrl
        ? await createThumbnailDataUrl(payload.previewUrl, payload.mimeType)
        : null;

      const recordId = `ext_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
      const newRecord: ExtractionRecord = {
        id: recordId,
        fileName: payload.fileName,
        mimeType: payload.mimeType,
        fileSizeBytes: payload.fileSizeBytes,
        extractedAt: new Date().toISOString(),
        thumbnailDataUrl,
        sampleImageUrl: payload.sampleImageUrl,
        rawData: extracted,
        reviewedData: extracted,
        hasManualEdits: false,
      };

      setActiveRecordId(recordId);
      setHistory((prev) => [newRecord, ...prev]);
      notify(`Extracted ${extracted.line_items.length} line item(s) from ${payload.fileName}.`);
      return { recordId, extracted };
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Unable to extract invoice.';
      setExtractionError(message);
      return null;
    } finally {
      setIsExtracting(false);
    }
  };

  const handleFileSelected = async (file: File) => {
    const mimeType = file.type || (file.name.toLowerCase().endsWith('.pdf') ? 'application/pdf' : '');
    if (!ALLOWED_TYPES.has(mimeType)) {
      notify('Unsupported file format. Upload only PDF, JPG, PNG, or WebP files up to 10 MB.');
      return;
    }
    if (file.size > MAX_UPLOAD_BYTES) {
      notify('File exceeds the 10 MB limit. Upload a smaller PDF, JPG, PNG, or WebP file.');
      return;
    }

    try {
      const { base64Data, dataUrl } = await fileToBase64(file);
      const nextDoc: ActiveDocument = {
        fileName: file.name,
        mimeType,
        fileSizeBytes: file.size,
        previewUrl: dataUrl,
        base64Data,
        sampleImageUrl: null,
        isHistoryPreviewOnly: false,
      };
      setDocument(nextDoc);
      setRawData(null);
      setReviewedData(null);
      setHasManualEdits(false);
      setActiveRecordId(null);
      setExtractionError(null);
      setRoute('workbench');
    } catch {
      notify('Could not read the selected file.');
    }
  };

  const handleSelectSample = async (sample: SampleInvoice) => {
    setRoute('workbench');
    setExtractionError(null);
    setRawData(null);
    setReviewedData(null);
    setHasManualEdits(false);
    setActiveRecordId(null);

    try {
      const loaded = await loadImageUrlAsBase64(sample.imageUrl);
      const nextDoc: ActiveDocument = {
        fileName: sample.fileName,
        mimeType: loaded.mimeType,
        fileSizeBytes: loaded.sizeBytes,
        previewUrl: loaded.dataUrl,
        base64Data: loaded.base64Data,
        sampleImageUrl: sample.imageUrl,
        isHistoryPreviewOnly: false,
      };
      setDocument(nextDoc);

      await runServerExtraction({
        fileName: nextDoc.fileName,
        mimeType: nextDoc.mimeType,
        base64Data: loaded.base64Data,
        fileSizeBytes: loaded.sizeBytes,
        previewUrl: loaded.dataUrl,
        sampleImageUrl: sample.imageUrl,
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to load sample invoice.';
      setExtractionError(message);
    }
  };

  const handleSelectPreset = async (preset: DemoPreset) => {
    setRoute('workbench');
    setExtractionError(null);
    setJudgeError(null);
    setRawData(null);
    setReviewedData(null);
    setHasManualEdits(false);
    setVerdict(null);
    setCaChecklist([]);
    setActiveRecordId(null);
    setActivePresetTitle(preset.title);
    setPipelineStage('extracting');

    try {
      const loaded = preset.sampleImageUrl
        ? await loadImageUrlAsBase64(preset.sampleImageUrl)
        : preset.renderSpec
        ? await renderPresetInvoicePng(preset.renderSpec)
        : null;

      if (!loaded) {
        throw new Error('Demo preset image could not be prepared.');
      }

      const nextDoc: ActiveDocument = {
        fileName: preset.fileName,
        mimeType: loaded.mimeType,
        fileSizeBytes: loaded.sizeBytes,
        previewUrl: loaded.dataUrl,
        base64Data: loaded.base64Data,
        sampleImageUrl: preset.sampleImageUrl,
        isHistoryPreviewOnly: false,
      };
      setDocument(nextDoc);

      const extractedResult = await runServerExtraction({
        fileName: nextDoc.fileName,
        mimeType: nextDoc.mimeType,
        base64Data: loaded.base64Data,
        fileSizeBytes: loaded.sizeBytes,
        previewUrl: loaded.dataUrl,
        sampleImageUrl: preset.sampleImageUrl,
      });

      if (!extractedResult) {
        return;
      }

      // Step 2: Run client-side GSTIN & arithmetic pre-checks before Sec 17(5) judge
      setPipelineStage('rules');
      checkGstinFormat(extractedResult.extracted.supplier_gstin);
      checkGstinFormat(extractedResult.extracted.recipient_gstin);
      computeReconciliation(extractedResult.extracted);
      await new Promise((resolve) => window.setTimeout(resolve, 450));

      // Step 3: Run server-side deterministic rules + Section 17(5) judge
      setPipelineStage('judging');
      await runJudgeRequest(extractedResult.extracted, extractedResult.recordId, {
        business_type: preset.defaultBusinessType,
        purchase_purpose: '',
        restaurant_charges_5pct_no_itc: null,
        recipient_state: '',
        payment_date: '',
        is_rcm: false,
        doc_type: 'TAX_INVOICE',
      });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Failed to run demo preset.';
      setExtractionError(message);
    } finally {
      setPipelineStage(null);
      setActivePresetTitle(null);
    }
  };

  const handleExtractActive = async () => {
    if (!document) return;
    let base64Data = document.base64Data;
    let previewUrl = document.previewUrl;
    let fileSizeBytes = document.fileSizeBytes;
    let mimeType = document.mimeType;

    if (!base64Data && document.sampleImageUrl) {
      const loaded = await loadImageUrlAsBase64(document.sampleImageUrl);
      base64Data = loaded.base64Data;
      previewUrl = loaded.dataUrl;
      fileSizeBytes = loaded.sizeBytes;
      mimeType = loaded.mimeType;
    }

    if (!base64Data) {
      notify('Re-upload the original file to run extraction again.');
      return;
    }

    await runServerExtraction({
      fileName: document.fileName,
      mimeType,
      base64Data,
      fileSizeBytes,
      previewUrl,
      sampleImageUrl: document.sampleImageUrl,
    });
  };

  const handleUpdateReviewedData = (next: ExtractedInvoice) => {
    setReviewedData(next);
    setHasManualEdits(true);
    if (activeRecordId) {
      setHistory((prev) =>
        prev.map((rec) =>
          rec.id === activeRecordId
            ? { ...rec, reviewedData: next, hasManualEdits: true }
            : rec
        )
      );
    }
  };

  const handleResetEdits = () => {
    if (!rawData) return;
    setReviewedData(rawData);
    setHasManualEdits(false);
    if (activeRecordId) {
      setHistory((prev) =>
        prev.map((rec) =>
          rec.id === activeRecordId
            ? { ...rec, reviewedData: rawData, hasManualEdits: false }
            : rec
        )
      );
    }
    notify('Restored original extracted values.');
  };

  const handleClearDocument = () => {
    setDocument(null);
    setRawData(null);
    setReviewedData(null);
    setHasManualEdits(false);
    setIsRcm(false);
    setActiveRecordId(null);
    setExtractionError(null);
    setVerdict(null);
    setCaChecklist([]);
    setJudgeError(null);
    setPipelineStage(null);
    setActivePresetTitle(null);
  };

  const handleToggleRcm = (next: boolean) => {
    setIsRcm(next);
    if (activeRecordId) {
      setHistory((prev) =>
        prev.map((rec) =>
          rec.id === activeRecordId ? { ...rec, isRcm: next } : rec
        )
      );
    }
    notify(
      next
        ? 'Flagged as Reverse Charge (RCM) — recipient pays GST.'
        : 'Reverse Charge (RCM) flag cleared.'
    );
  };

  const runJudgeRequest = async (
    invoiceData: ExtractedInvoice,
    recordId: string | null,
    opts: {
      business_type: BusinessType;
      purchase_purpose: string;
      restaurant_charges_5pct_no_itc: RestaurantFivePercentOption | null;
      recipient_state: string;
      payment_date: string;
      is_rcm: boolean;
      doc_type: DocumentKind;
    }
  ) => {
    setIsJudging(true);
    setJudgeError(null);

    try {
      const response = await fetchWithTimeout('/api/judge', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          invoice: invoiceData,
          business_type: opts.business_type,
          purchase_purpose: opts.purchase_purpose || null,
          restaurant_charges_5pct_no_itc: opts.restaurant_charges_5pct_no_itc,
          recipient_state: opts.recipient_state || null,
          payment_date: opts.payment_date || null,
          is_rcm: opts.is_rcm,
          doc_type: opts.doc_type,
        }),
      });

      const data = (await response.json().catch(() => ({}))) as JudgeResponse & { error?: string };
      if (!response.ok || !data.ims_action || !data.itc_claimable) {
        throw new Error(data.error || `Eligibility check failed (HTTP ${response.status}).`);
      }

      const nextChecklist: CaChecklistItem[] = (data.ca_questions ?? []).map((q, idx) => ({
        id: `ca_${idx}_${Date.now()}`,
        text: q,
        checked: false,
      }));

      setVerdict(data);
      setCaChecklist(nextChecklist);

      if (recordId) {
        setHistory((prev) =>
          prev.map((rec) =>
            rec.id === recordId
              ? { ...rec, isRcm: opts.is_rcm, judgeResult: data, caChecklist: nextChecklist }
              : rec
          )
        );
      }

      notify(`IMS: ${data.ims_action} · ITC: ${data.itc_claimable} (conf ${data.confidence.toFixed(2)}).`);
    } catch (err) {
      setJudgeError(err instanceof Error ? err.message : 'Unable to evaluate eligibility.');
    } finally {
      setIsJudging(false);
    }
  };

  const handleRunJudge = async (opts: {
    business_type: BusinessType;
    purchase_purpose: string;
    restaurant_charges_5pct_no_itc: RestaurantFivePercentOption | null;
    recipient_state: string;
    payment_date: string;
    is_rcm: boolean;
    doc_type: DocumentKind;
  }) => {
    if (!reviewedData) return;
    await runJudgeRequest(reviewedData, activeRecordId, opts);
  };

  const handleToggleChecklistItem = (itemId: string) => {
    setCaChecklist((prev) => {
      const updated = prev.map((item) =>
        item.id === itemId ? { ...item, checked: !item.checked } : item
      );
      if (activeRecordId) {
        setHistory((records) =>
          records.map((rec) =>
            rec.id === activeRecordId ? { ...rec, caChecklist: updated } : rec
          )
        );
      }
      return updated;
    });
  };

  const handleOpenHistoryRecord = (record: ExtractionRecord) => {
    setDocument({
      fileName: record.fileName,
      mimeType: record.mimeType,
      fileSizeBytes: record.fileSizeBytes,
      previewUrl: record.sampleImageUrl ?? record.thumbnailDataUrl,
      base64Data: null,
      sampleImageUrl: record.sampleImageUrl,
      isHistoryPreviewOnly: !record.sampleImageUrl,
    });
    setActiveRecordId(record.id);
    setRawData(record.rawData);
    setReviewedData(record.reviewedData);
    setHasManualEdits(record.hasManualEdits);
    setIsRcm(Boolean(record.isRcm));
    setVerdict(record.judgeResult ?? null);
    setCaChecklist(record.caChecklist ?? []);
    setJudgeError(null);
    setExtractionError(null);
    setRoute('workbench');
  };

  const handleDeleteHistoryRecord = (id: string) => {
    setHistory((prev) => prev.filter((r) => r.id !== id));
    if (activeRecordId === id) {
      setActiveRecordId(null);
    }
    notify('Removed record from history.');
  };

  const handleClearAllHistory = () => {
    setHistory([]);
    setActiveRecordId(null);
    notify('Cleared extraction history.');
  };

  const currentFlowStep: FlowStep = verdict
    ? 'verdict'
    : document || isExtracting || isJudging || pipelineStage
    ? 'check'
    : 'upload';

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink overflow-x-hidden">
      {/* Hidden shared file input for top-bar CTA & Replace action */}
      <input
        ref={headerFileInputRef}
        type="file"
        accept="application/pdf,image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileSelected(file);
          e.target.value = '';
        }}
      />

      {/* Top Bar: Brand | Nav links | Primary CTA — fits cleanly at 375px */}
      <header className="sticky top-0 z-30 bg-surface/95 backdrop-blur-sm border-b border-line">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 min-h-14 py-2 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="#workbench"
            onClick={(e) => {
              e.preventDefault();
              setRoute('workbench');
            }}
            className="text-base sm:text-lg font-bold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            ITC Guard
          </a>

          <nav aria-label="Primary navigation" className="flex items-center gap-3 sm:gap-6 text-xs sm:text-sm font-medium min-w-0">
            {([
              { id: 'workbench', label: 'Check' },
              {
                id: 'history',
                label: history.length > 0 ? `History (${history.length})` : 'History',
              },
              { id: 'schema', label: 'Schema' },
            ] as { id: ActiveRoute; label: string }[]).map((link) => {
              const active = route === link.id;
              return (
                <button
                  key={link.id}
                  type="button"
                  onClick={() => setRoute(link.id)}
                  className={`min-h-[40px] py-1 px-1 whitespace-nowrap shrink-0 transition-colors cursor-pointer border-b-2 ${
                    active
                      ? 'text-ink font-semibold border-accent'
                      : 'text-ink-secondary border-transparent hover:text-ink'
                  }`}
                >
                  {link.label}
                </button>
              );
            })}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={triggerUpload}
              className="min-h-[40px] inline-flex items-center gap-1.5 px-3 sm:px-4 py-2 text-xs font-semibold text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Upload className="w-3.5 h-3.5 shrink-0" />
              <span className="hidden sm:inline">Upload Invoice</span>
              <span className="sm:hidden">Upload</span>
            </button>
          </div>
        </div>
      </header>

      <CutoffBanner records={history} />
      {route === 'workbench' && <StepFlowBar currentStep={currentFlowStep} />}

      {/* Main workspace */}
      <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 py-5">
        {route === 'workbench' && (
          <>
            {!document && !reviewedData && !isExtracting && (
              <QuickDemoPresets
                disabled={Boolean(pipelineStage)}
                onSelectPreset={handleSelectPreset}
              />
            )}
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
              <div className="lg:col-span-5">
                <DocumentViewer
                  document={document}
                  isExtracting={isExtracting}
                  hasExtraction={Boolean(reviewedData)}
                  onFileSelected={handleFileSelected}
                  onSelectSample={handleSelectSample}
                  onExtract={handleExtractActive}
                  onClearDocument={handleClearDocument}
                  onTriggerUpload={triggerUpload}
                />
              </div>
              <div className="lg:col-span-7">
                <ExtractionPanel
                  fileName={document?.fileName ?? null}
                  hasDocument={Boolean(document)}
                  isExtracting={isExtracting}
                  error={extractionError}
                  rawData={rawData}
                  reviewedData={reviewedData}
                  hasManualEdits={hasManualEdits}
                  onUpdateData={handleUpdateReviewedData}
                  onResetEdits={handleResetEdits}
                  onRetryExtract={handleExtractActive}
                  onNotify={notify}
                  verdict={verdict}
                  caChecklist={caChecklist}
                  isJudging={isJudging}
                  judgeError={judgeError}
                  pipelineStage={pipelineStage}
                  activePresetTitle={activePresetTitle}
                  duplicateWarning={(() => {
                    if (!reviewedData) return null;
                    const dup = findDuplicateRecords(reviewedData, history, activeRecordId);
                    if (!dup) return null;
                    const first = dup.matches[0];
                    const dateLabel = new Date(first.extractedAt).toLocaleDateString('en-IN');
                    return `Possible duplicate invoice: same supplier GSTIN (${dup.key.supplierGstin}), invoice number (${dup.key.invoiceNumber}), and ${dup.key.financialYear}. Matches "${first.fileName}" saved on ${dateLabel}.`;
                  })()}
                  isRcm={isRcm}
                  onToggleRcm={handleToggleRcm}
                  onRunJudge={handleRunJudge}
                  onToggleChecklistItem={handleToggleChecklistItem}
                />
              </div>
            </div>
          </>
        )}

        {route === 'history' && (
          <HistoryView
            records={history}
            onSelectRecord={handleOpenHistoryRecord}
            onDeleteRecord={handleDeleteHistoryRecord}
            onClearAll={handleClearAllHistory}
            onTriggerUpload={triggerUpload}
            onNotify={notify}
          />
        )}

        {route === 'schema' && <SchemaView onNotify={notify} />}
      </main>

      {/* Advisory footer */}
      <footer className="border-t border-line bg-surface mt-auto">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center justify-between gap-2 text-xs text-ink-muted">
          <span className="font-medium text-ink-secondary">
            Advisory only. Never acts on the GST portal.
          </span>
          <span>ITC Guard · GSTIN status lookup uses Demo data</span>
        </div>
      </footer>

      {/* Toast notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 bg-ink text-white text-xs font-medium px-4 py-2.5 rounded-lg shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}
