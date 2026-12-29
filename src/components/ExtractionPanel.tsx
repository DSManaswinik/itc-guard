import { useMemo, useState, type ReactNode } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  FileSpreadsheet,
  Pencil,
  RotateCcw,
  ScanText,
  X,
} from 'lucide-react';
import {
  buildEnrichedInvoice,
  buildInvoiceCsv,
  checkGstinFormat,
  computeLineGstAtRisk,
  computeReconciliation,
  formatInr,
  taxTypeLabel,
  type ExtractedInvoice,
  type InvoiceLineItem,
  type TaxType,
} from '../types/invoice';
import { downloadTextFile } from '../lib/samples';
import { VerdictCard } from './VerdictCard';
import { PipelineProgress, type PipelineStage } from './PipelineProgress';
import type {
  BusinessType,
  CaChecklistItem,
  DocumentKind,
  JudgeResponse,
  RestaurantFivePercentOption,
} from '../types/judge';

type PanelTab = 'review' | 'lines' | 'json';

interface ExtractionPanelProps {
  fileName: string | null;
  hasDocument: boolean;
  isExtracting: boolean;
  error: string | null;
  rawData: ExtractedInvoice | null;
  reviewedData: ExtractedInvoice | null;
  hasManualEdits: boolean;
  onUpdateData: (next: ExtractedInvoice) => void;
  onResetEdits: () => void;
  onRetryExtract: () => void;
  onNotify: (message: string) => void;
  verdict: JudgeResponse | null;
  caChecklist: CaChecklistItem[];
  isJudging: boolean;
  judgeError: string | null;
  pipelineStage?: PipelineStage;
  activePresetTitle?: string | null;
  duplicateWarning?: string | null;
  isRcm: boolean;
  onToggleRcm: (next: boolean) => void;
  onRunJudge: (opts: {
    business_type: BusinessType;
    purchase_purpose: string;
    restaurant_charges_5pct_no_itc: RestaurantFivePercentOption | null;
    recipient_state: string;
    payment_date: string;
    is_rcm: boolean;
    doc_type: DocumentKind;
  }) => void;
  onToggleChecklistItem: (itemId: string) => void;
}

type EditableHeaderKey =
  | 'supplier_name'
  | 'supplier_gstin'
  | 'recipient_gstin'
  | 'invoice_number'
  | 'invoice_date'
  | 'place_of_supply_state'
  | 'tax_type'
  | 'subtotal_inr'
  | 'cgst_inr'
  | 'sgst_inr'
  | 'igst_inr'
  | 'total_inr';

const NUMERIC_HEADER_KEYS = new Set<EditableHeaderKey>([
  'subtotal_inr',
  'cgst_inr',
  'sgst_inr',
  'igst_inr',
  'total_inr',
]);

function renderJsonHighlighted(jsonText: string): ReactNode[] {
  const lines = jsonText.split('\n');
  return lines.map((line, idx) => {
    // Tokenize safely into key, value, punctuation using React spans (no raw HTML injection).
    const keyValueMatch = line.match(/^(\s*)("[^"]+")(\s*:\s*)(.*)$/);
    if (keyValueMatch) {
      const [, indent, key, colon, rest] = keyValueMatch;
      return (
        <div key={idx} className="leading-[1.6]">
          <span>{indent}</span>
          <span className="text-[#0F4C5C] font-medium">{key}</span>
          <span className="text-ink-muted">{colon}</span>
          <JsonValueToken value={rest} />
        </div>
      );
    }
    return (
      <div key={idx} className="leading-[1.6]">
        <JsonValueToken value={line} />
      </div>
    );
  });
}

function JsonValueToken({ value }: { value: string }) {
  const trimmed = value.trim();
  const hasComma = trimmed.endsWith(',');
  const core = hasComma ? trimmed.slice(0, -1) : trimmed;
  const leading = value.slice(0, value.length - value.trimStart().length);

  if (core.startsWith('"') && core.endsWith('"')) {
    return (
      <>
        <span>{leading}</span>
        <span className="text-[#166534]">{core}</span>
        {hasComma && <span className="text-ink-muted">,</span>}
      </>
    );
  }
  if (core === 'null') {
    return (
      <>
        <span>{leading}</span>
        <span className="text-[#B45309] italic">null</span>
        {hasComma && <span className="text-ink-muted">,</span>}
      </>
    );
  }
  if (/^-?\d+(\.\d+)?$/.test(core)) {
    return (
      <>
        <span>{leading}</span>
        <span className="text-[#1D4ED8]">{core}</span>
        {hasComma && <span className="text-ink-muted">,</span>}
      </>
    );
  }
  return <span className="text-ink-secondary">{value}</span>;
}

export function ExtractionPanel({
  fileName,
  hasDocument,
  isExtracting,
  error,
  rawData,
  reviewedData,
  hasManualEdits,
  onUpdateData,
  onResetEdits,
  onRetryExtract,
  onNotify,
  verdict,
  caChecklist,
  isJudging,
  judgeError,
  pipelineStage = null,
  activePresetTitle = null,
  duplicateWarning = null,
  isRcm,
  onToggleRcm,
  onRunJudge,
  onToggleChecklistItem,
}: ExtractionPanelProps) {
  const [activeTab, setActiveTab] = useState<PanelTab>('review');
  const [showInvoiceDetails, setShowInvoiceDetails] = useState(false);
  const [includeComputedRiskInJson, setIncludeComputedRiskInJson] = useState(false);
  const [editingField, setEditingField] = useState<EditableHeaderKey | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [copiedJson, setCopiedJson] = useState(false);
  const [editingLineIdx, setEditingLineIdx] = useState<number | null>(null);
  const [lineDraft, setLineDraft] = useState<InvoiceLineItem | null>(null);

  const reconciliation = useMemo(
    () => (reviewedData ? computeReconciliation(reviewedData) : null),
    [reviewedData]
  );

  const enriched = useMemo(
    () => (reviewedData ? buildEnrichedInvoice(reviewedData) : null),
    [reviewedData]
  );

  const jsonOutputString = useMemo(() => {
    if (!reviewedData) return '';
    if (includeComputedRiskInJson && enriched) {
      return JSON.stringify(enriched, null, 2);
    }
    return JSON.stringify(reviewedData, null, 2);
  }, [reviewedData, enriched, includeComputedRiskInJson]);

  const supplierGstinCheck = reviewedData ? checkGstinFormat(reviewedData.supplier_gstin) : null;
  const recipientGstinCheck = reviewedData ? checkGstinFormat(reviewedData.recipient_gstin) : null;

  const baseFileSlug = (fileName ?? 'invoice').replace(/\.[^.]+$/, '').replace(/[^a-zA-Z0-9_-]+/g, '-');

  const handleCopyJson = async () => {
    if (!jsonOutputString) return;
    try {
      await navigator.clipboard.writeText(jsonOutputString);
      setCopiedJson(true);
      onNotify('Copied extraction JSON to clipboard.');
      setTimeout(() => setCopiedJson(false), 1800);
    } catch {
      onNotify('Clipboard copy failed. Use Download JSON instead.');
    }
  };

  const handleDownloadJson = () => {
    if (!jsonOutputString) return;
    const suffix = includeComputedRiskInJson ? 'with-gst-at-risk' : 'schema';
    downloadTextFile(jsonOutputString, `${baseFileSlug}-${suffix}.json`, 'application/json');
    onNotify('Downloaded JSON extraction file.');
  };

  const handleDownloadCsv = () => {
    if (!reviewedData) return;
    const csv = buildInvoiceCsv([{ fileName: fileName ?? 'invoice', data: reviewedData }]);
    downloadTextFile(csv, `${baseFileSlug}-line-items.csv`, 'text/csv;charset=utf-8');
    onNotify('Downloaded line-items CSV.');
  };

  const startHeaderEdit = (key: EditableHeaderKey) => {
    if (!reviewedData) return;
    const val = reviewedData[key];
    setEditingField(key);
    setEditDraft(val === null ? '' : String(val));
  };

  const commitHeaderEdit = () => {
    if (!reviewedData || !editingField) return;
    const trimmed = editDraft.trim();
    const next: ExtractedInvoice = { ...reviewedData };

    if (editingField === 'tax_type') {
      const upper = trimmed.toUpperCase() as TaxType;
      next.tax_type = ['CGST_SGST', 'IGST', 'MIXED', 'UNKNOWN'].includes(upper)
        ? upper
        : 'UNKNOWN';
    } else if (NUMERIC_HEADER_KEYS.has(editingField)) {
      const numVal =
        !trimmed || trimmed.toLowerCase() === 'null'
          ? null
          : Number(trimmed.replace(/[₹,\s]/g, ''));
      const cleanNum = numVal !== null && Number.isFinite(numVal) ? numVal : null;
      if (editingField === 'subtotal_inr') next.subtotal_inr = cleanNum;
      else if (editingField === 'cgst_inr') next.cgst_inr = cleanNum;
      else if (editingField === 'sgst_inr') next.sgst_inr = cleanNum;
      else if (editingField === 'igst_inr') next.igst_inr = cleanNum;
      else if (editingField === 'total_inr') next.total_inr = cleanNum;
    } else {
      const cleanStr = !trimmed || trimmed.toLowerCase() === 'null' ? null : trimmed;
      if (editingField === 'supplier_name') next.supplier_name = cleanStr;
      else if (editingField === 'supplier_gstin') next.supplier_gstin = cleanStr;
      else if (editingField === 'recipient_gstin') next.recipient_gstin = cleanStr;
      else if (editingField === 'invoice_number') next.invoice_number = cleanStr;
      else if (editingField === 'invoice_date') next.invoice_date = cleanStr;
      else if (editingField === 'place_of_supply_state') next.place_of_supply_state = cleanStr;
    }

    onUpdateData(next);
    setEditingField(null);
    setEditDraft('');
  };

  const startLineEdit = (index: number) => {
    if (!reviewedData) return;
    setEditingLineIdx(index);
    setLineDraft({ ...reviewedData.line_items[index] });
  };

  const commitLineEdit = () => {
    if (!reviewedData || editingLineIdx === null || !lineDraft) return;
    const nextItems = reviewedData.line_items.map((item, i) =>
      i === editingLineIdx ? { ...lineDraft } : item
    );
    onUpdateData({ ...reviewedData, line_items: nextItems });
    setEditingLineIdx(null);
    setLineDraft(null);
  };

  const parseOptionalNumber = (raw: string): number | null => {
    const cleaned = raw.replace(/[₹,\s]/g, '').trim();
    if (!cleaned) return null;
    const num = Number(cleaned);
    return Number.isFinite(num) ? num : null;
  };

  return (
    <section
      aria-label="Invoice check results"
      className="flex flex-col bg-surface border border-line rounded-xl overflow-hidden min-h-[360px] lg:min-h-[calc(100vh-196px)] min-w-0"
    >
      {/* Top toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 border-b border-line bg-surface">
        <div
          role="tablist"
          aria-label="Result view"
          className="flex items-center gap-1 p-1 bg-surface-muted rounded-lg overflow-x-auto max-w-full"
        >
          {([
            { id: 'review', label: 'Summary' },
            { id: 'lines', label: reviewedData ? `Items (${reviewedData.line_items.length})` : 'Items' },
            { id: 'json', label: 'JSON' },
          ] as { id: PanelTab; label: string }[]).map((tab) => (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`min-h-[38px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {reviewedData && !isExtracting && (
          <div className="flex items-center gap-1.5 shrink-0">
            {hasManualEdits && (
              <button
                type="button"
                onClick={onResetEdits}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink border border-line rounded-md hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                title="Discard manual edits and restore raw extracted values"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                Reset
              </button>
            )}
            <button
              type="button"
              onClick={handleCopyJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink border border-line rounded-md hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {copiedJson ? <Check className="w-3.5 h-3.5 text-ok" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedJson ? 'Copied' : 'Copy JSON'}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink border border-line rounded-md hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Download className="w-3.5 h-3.5" />
              JSON
            </button>
            <button
              type="button"
              onClick={handleDownloadCsv}
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink border border-line rounded-md hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <FileSpreadsheet className="w-3.5 h-3.5" />
              CSV
            </button>
          </div>
        )}
      </div>

      {/* Content area */}
      <div className="flex-1 overflow-auto p-5">
        {pipelineStage && (
          <PipelineProgress stage={pipelineStage} presetTitle={activePresetTitle} />
        )}

        {/* Loading Skeleton */}
        {isExtracting && (
          <div className="space-y-6 animate-pulse" aria-busy="true" aria-label="Extracting invoice fields">
            <div className="h-10 bg-surface-muted rounded-lg w-full" />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-4">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="space-y-1.5 pb-3 border-b border-line">
                  <div className="h-3 bg-surface-muted rounded w-24" />
                  <div className="h-4 bg-surface-muted rounded w-44" />
                </div>
              ))}
            </div>
            <div className="space-y-2.5 pt-2">
              <div className="h-4 bg-surface-muted rounded w-36" />
              {Array.from({ length: 4 }).map((_, i) => (
                <div key={i} className="h-10 bg-surface-muted rounded w-full" />
              ))}
            </div>
          </div>
        )}

        {/* Error state */}
        {!isExtracting && error && (
          <div className="border border-err-border bg-err-soft rounded-xl p-5 flex flex-col gap-3">
            <div className="flex items-start gap-3">
              <AlertTriangle className="w-5 h-5 text-err shrink-0 mt-0.5" />
              <div className="min-w-0">
                <h3 className="text-sm font-semibold text-ink">We couldn&apos;t read this file</h3>
                <p className="text-xs text-ink-secondary mt-1 leading-relaxed">{error}</p>
              </div>
            </div>
            {hasDocument && (
              <div className="sm:pl-8">
                <button
                  type="button"
                  onClick={onRetryExtract}
                  className="min-h-[44px] px-4 py-2 text-sm font-semibold text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Try again
                </button>
              </div>
            )}
          </div>
        )}

        {/* Empty state */}
        {!isExtracting && !error && !reviewedData && (
          <div className="h-full min-h-[280px] flex flex-col items-center justify-center text-center px-4 sm:px-6 py-10">
            <div className="w-12 h-12 rounded-xl bg-accent-soft flex items-center justify-center mb-4 text-ink">
              <ScanText className="w-6 h-6" strokeWidth={1.75} />
            </div>
            <h3 className="text-base font-semibold text-ink">
              {hasDocument ? 'Ready to check this bill' : 'See your answer in seconds'}
            </h3>
            <p className="text-sm text-ink-muted mt-2 max-w-sm leading-relaxed">
              {hasDocument
                ? 'Tap Check Bill beneath your invoice to read the figures and check if you can claim GST credit.'
                : 'Upload a bill on the left — or tap any DEMO bill above — to get a clear Yes, No, or Ask CA answer before the 14th.'}
            </p>
          </div>
        )}

        {/* Populated states */}
        {!isExtracting && !error && reviewedData && reconciliation && (
          <>
            {/* Quality flag summary bar (always visible on Review & Line Items) */}
            {activeTab !== 'json' && (
              <div className="mb-5">
                {reviewedData.image_quality_flags.length > 0 ? (
                  <div className="border border-warn/30 bg-warn-soft rounded-lg px-4 py-3 flex items-start gap-3">
                    <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />
                    <div className="min-w-0">
                      <p className="text-xs font-semibold text-ink">
                        Image quality flags ({reviewedData.image_quality_flags.length})
                      </p>
                      <p className="text-xs text-ink-secondary mt-1 leading-relaxed">
                        {reviewedData.image_quality_flags.join(' · ')}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="border border-line bg-canvas/70 rounded-lg px-4 py-2.5 flex items-center gap-2.5">
                    <CheckCircle2 className="w-4 h-4 text-ok shrink-0" />
                    <p className="text-xs text-ink-secondary">
                      No image quality issues detected — clean, legible scan.
                    </p>
                  </div>
                )}
                {duplicateWarning && (
                  <div
                    role="alert"
                    className="mt-2.5 border border-err/30 bg-err-soft rounded-lg px-4 py-2.5 flex items-start gap-2.5"
                  >
                    <AlertTriangle className="w-4 h-4 text-err shrink-0 mt-0.5" />
                    <p className="text-xs text-ink leading-relaxed">{duplicateWarning}</p>
                  </div>
                )}
              </div>
            )}

            {/* Tab 1: Structured Review — RCM toggle, verdict first, invoice details collapsed by default */}
            {activeTab === 'review' && (
              <div className="space-y-4">
                {/* Reverse Charge Mechanism (RCM) toggle */}
                <div
                  className={`border rounded-xl px-4 py-3 transition-colors ${
                    isRcm
                      ? 'border-warn-border bg-warn-soft'
                      : 'border-line bg-surface'
                  }`}
                >
                  <div className="flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-ink">
                        Reverse Charge (RCM)
                      </p>
                      <p className="text-xs text-ink-secondary mt-0.5 leading-snug">
                        Turn on if you (the buyer) pay GST directly instead of the supplier.
                      </p>
                    </div>
                    <button
                      type="button"
                      role="switch"
                      aria-checked={isRcm}
                      aria-label="Flag invoice as Reverse Charge Mechanism (RCM)"
                      onClick={() => onToggleRcm(!isRcm)}
                      className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors cursor-pointer ${
                        isRcm
                          ? 'bg-warn border-warn'
                          : 'bg-surface-muted border-line-strong'
                      }`}
                    >
                      <span
                        className={`inline-block h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                          isRcm ? 'translate-x-6' : 'translate-x-1'
                        }`}
                      />
                    </button>
                  </div>
                  {isRcm && (
                    <p className="mt-2 pt-2 border-t border-warn-border text-xs text-ink flex items-start gap-2 leading-relaxed">
                      <AlertTriangle className="w-3.5 h-3.5 text-warn shrink-0 mt-0.5" />
                      <span>
                        Flagged as recipient-paid GST (RCM). Verify self-invoice and cash-ledger tax challan before claiming credit; the 180-day supplier payment rule does not apply.
                      </span>
                    </p>
                  )}
                </div>

                <VerdictCard
                  fileName={fileName}
                  verdict={verdict}
                  checklist={caChecklist}
                  isJudging={isJudging}
                  judgeError={judgeError}
                  isRcm={isRcm}
                  onRunJudge={onRunJudge}
                  onToggleChecklistItem={onToggleChecklistItem}
                  onNotify={onNotify}
                />

                {/* Expandable invoice details (closed by default) */}
                <div className="border border-line rounded-xl bg-surface overflow-hidden">
                  <button
                    type="button"
                    onClick={() => setShowInvoiceDetails((v) => !v)}
                    aria-expanded={showInvoiceDetails}
                    className="w-full min-h-[48px] px-4 py-3 bg-canvas/70 hover:bg-surface-muted transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
                  >
                    <span className="text-sm font-medium text-ink min-w-0 truncate">
                      Invoice details &amp; line items
                      <span className="block sm:inline text-xs font-normal text-ink-muted sm:ml-2 tabular-nums">
                        {reviewedData.total_inr !== null ? formatInr(reviewedData.total_inr, true) : 'Total unreadable'}
                        {' · '}
                        {reviewedData.line_items.length} item(s)
                      </span>
                    </span>
                    {showInvoiceDetails ? (
                      <ChevronUp className="w-4 h-4 text-ink-secondary shrink-0" />
                    ) : (
                      <ChevronDown className="w-4 h-4 text-ink-secondary shrink-0" />
                    )}
                  </button>

                  {showInvoiceDetails && (
                    <div className="p-4 space-y-6 border-t border-line">
                      {/* Summary metric strip (clean hairline dividers, tabular nums) */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 border-y border-line divide-y sm:divide-y-0 sm:divide-x divide-line">
                        <div className="py-3 px-3 sm:pl-0">
                          <p className="text-[11px] font-medium text-ink-muted">Taxable Subtotal</p>
                          <p className="text-base font-semibold text-ink tabular-nums mt-0.5">
                            {reviewedData.subtotal_inr !== null ? formatInr(reviewedData.subtotal_inr, true) : 'null'}
                          </p>
                        </div>
                        <div className="py-3 px-3">
                          <p className="text-[11px] font-medium text-ink-muted">Printed Total</p>
                          <p className="text-base font-semibold text-ink tabular-nums mt-0.5">
                            {reviewedData.total_inr !== null ? formatInr(reviewedData.total_inr, true) : 'null'}
                          </p>
                        </div>
                        <div className="py-3 px-3">
                          <p className="text-[11px] font-medium text-ink-muted">GST Amount</p>
                          <p className="text-base font-semibold text-ink tabular-nums mt-0.5">
                            {reconciliation.lineGstAtRiskSum !== null
                              ? formatInr(reconciliation.lineGstAtRiskSum, true)
                              : 'null'}
                          </p>
                        </div>
                        <div className="py-3 px-3 sm:pr-0">
                          <p className="text-[11px] font-medium text-ink-muted">Tax Regime</p>
                          <p className="text-sm font-semibold text-ink mt-1">
                            {taxTypeLabel(reviewedData.tax_type)}
                          </p>
                        </div>
                      </div>

                {/* Header fields grid */}
                <div>
                  <div className="flex items-center justify-between mb-3">
                    <h3 className="text-xs font-semibold text-ink">Header Fields</h3>
                    <span className="text-[11px] text-ink-muted">
                      {hasManualEdits ? 'Includes reviewer edits · Click any row to edit' : 'Click any row to edit for review'}
                    </span>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-x-8 border-t border-line">
                    {(
                      [
                        { key: 'supplier_name', label: 'Supplier Name' },
                        { key: 'invoice_number', label: 'Invoice Number', mono: true },
                        {
                          key: 'supplier_gstin',
                          label: 'Supplier GSTIN',
                          mono: true,
                          helper: supplierGstinCheck?.note,
                          helperTone:
                            supplierGstinCheck?.status === 'invalid_format'
                              ? 'warn'
                              : supplierGstinCheck?.status === 'valid_format'
                              ? 'ok'
                              : 'muted',
                        },
                        {
                          key: 'recipient_gstin',
                          label: 'Recipient GSTIN',
                          mono: true,
                          helper: recipientGstinCheck?.note,
                          helperTone:
                            recipientGstinCheck?.status === 'invalid_format'
                              ? 'warn'
                              : recipientGstinCheck?.status === 'valid_format'
                              ? 'ok'
                              : 'muted',
                        },
                        { key: 'invoice_date', label: 'Invoice Date (YYYY-MM-DD)', mono: true },
                        { key: 'place_of_supply_state', label: 'Place of Supply' },
                        { key: 'tax_type', label: 'Tax Type' },
                        { key: 'subtotal_inr', label: 'Subtotal (INR)', mono: true, numeric: true },
                        { key: 'cgst_inr', label: 'CGST (INR)', mono: true, numeric: true },
                        { key: 'sgst_inr', label: 'SGST (INR)', mono: true, numeric: true },
                        { key: 'igst_inr', label: 'IGST (INR)', mono: true, numeric: true },
                        { key: 'total_inr', label: 'Total (INR)', mono: true, numeric: true },
                      ] as {
                        key: EditableHeaderKey;
                        label: string;
                        mono?: boolean;
                        numeric?: boolean;
                        helper?: string;
                        helperTone?: 'ok' | 'warn' | 'muted';
                      }[]
                    ).map((field) => {
                      const val = reviewedData[field.key];
                      const rawVal = rawData?.[field.key];
                      const isEdited = rawData !== null && rawVal !== val;
                      const isEditing = editingField === field.key;

                      return (
                        <div
                          key={field.key}
                          className="group py-2.5 border-b border-line flex flex-col justify-center"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-[11px] font-medium text-ink-muted">
                              {field.label}
                              {isEdited && (
                                <span className="ml-1.5 text-accent">· Edited</span>
                              )}
                            </span>
                            {!isEditing && (
                              <button
                                type="button"
                                onClick={() => startHeaderEdit(field.key)}
                                aria-label={`Edit ${field.label}`}
                                className="opacity-0 group-hover:opacity-100 focus:opacity-100 p-1 text-ink-muted hover:text-accent rounded transition-opacity cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                              </button>
                            )}
                          </div>

                          {isEditing ? (
                            <div className="flex items-center gap-1.5 mt-1">
                              {field.key === 'tax_type' ? (
                                <select
                                  value={editDraft}
                                  onChange={(e) => setEditDraft(e.target.value)}
                                  className="flex-1 text-xs px-2 py-1 border border-accent rounded bg-surface text-ink focus:outline-none"
                                  autoFocus
                                >
                                  <option value="CGST_SGST">CGST_SGST</option>
                                  <option value="IGST">IGST</option>
                                  <option value="MIXED">MIXED</option>
                                  <option value="UNKNOWN">UNKNOWN</option>
                                </select>
                              ) : (
                                <input
                                  type="text"
                                  value={editDraft}
                                  placeholder="null"
                                  onChange={(e) => setEditDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if (e.key === 'Enter') commitHeaderEdit();
                                    if (e.key === 'Escape') setEditingField(null);
                                  }}
                                  className="flex-1 text-xs font-mono px-2 py-1 border border-accent rounded bg-surface text-ink focus:outline-none"
                                  autoFocus
                                />
                              )}
                              <button
                                type="button"
                                onClick={commitHeaderEdit}
                                aria-label="Save edit"
                                className="p-1.5 rounded bg-accent text-white hover:bg-accent-hover cursor-pointer"
                              >
                                <Check className="w-3 h-3" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setEditingField(null)}
                                aria-label="Cancel edit"
                                className="p-1.5 rounded border border-line text-ink-secondary hover:text-ink cursor-pointer"
                              >
                                <X className="w-3 h-3" />
                              </button>
                            </div>
                          ) : (
                            <button
                              type="button"
                              onClick={() => startHeaderEdit(field.key)}
                              className="text-left mt-0.5 cursor-pointer"
                            >
                              {val === null ? (
                                <span className="text-xs font-mono italic text-warn">
                                  null
                                </span>
                              ) : (
                                <span
                                  className={`text-[13px] font-medium text-ink break-words ${
                                    field.mono ? 'font-mono tabular-nums' : ''
                                  }`}
                                >
                                  {field.numeric && typeof val === 'number'
                                    ? formatInr(val, true)
                                    : field.key === 'tax_type'
                                    ? `${taxTypeLabel(val as TaxType)} (${val})`
                                    : String(val)}
                                </span>
                              )}
                            </button>
                          )}

                          {field.helper && !isEditing && (
                            <span
                              className={`text-[11px] mt-0.5 ${
                                field.helperTone === 'ok'
                                  ? 'text-ok'
                                  : field.helperTone === 'warn'
                                  ? 'text-warn'
                                  : 'text-ink-muted'
                              }`}
                            >
                              {field.helper}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>

                {/* Arithmetic reconciliation note (pure math, NOT ITC eligibility) */}
                <div className="border border-line rounded-lg p-4 bg-canvas/50">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                    <h3 className="text-xs font-semibold text-ink">Arithmetic Check</h3>
                    {reconciliation.isArithmeticConsistent === true && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-ok">
                        <CheckCircle2 className="w-3.5 h-3.5" />
                        Totals tie within ₹1.00
                      </span>
                    )}
                    {reconciliation.isArithmeticConsistent === false && (
                      <span className="inline-flex items-center gap-1 text-[11px] font-medium text-warn">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        Variance detected — inspect figures
                      </span>
                    )}
                    {reconciliation.isArithmeticConsistent === null && (
                      <span className="text-[11px] text-ink-muted">
                        Insufficient visible totals to cross-check
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                    <div>
                      <p className="text-ink-muted">Sum of line taxable values</p>
                      <p className="font-mono tabular-nums text-ink font-medium mt-0.5">
                        {reconciliation.lineTaxableSum !== null
                          ? formatInr(reconciliation.lineTaxableSum, true)
                          : 'null'}
                        {reconciliation.subtotalVariance !== null &&
                          Math.abs(reconciliation.subtotalVariance) > 0.01 && (
                            <span className="text-warn ml-1.5">
                              (Δ {formatInr(reconciliation.subtotalVariance, true)})
                            </span>
                          )}
                      </p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Subtotal + printed taxes</p>
                      <p className="font-mono tabular-nums text-ink font-medium mt-0.5">
                        {reconciliation.computedTotal !== null
                          ? formatInr(reconciliation.computedTotal, true)
                          : 'null'}
                        {reconciliation.totalVariance !== null &&
                          Math.abs(reconciliation.totalVariance) > 0.01 && (
                            <span className="text-warn ml-1.5">
                              (Δ {formatInr(reconciliation.totalVariance, true)})
                            </span>
                          )}
                      </p>
                    </div>
                    <div>
                      <p className="text-ink-muted">Sum of line GST at risk</p>
                      <p className="font-mono tabular-nums text-ink font-medium mt-0.5">
                        {reconciliation.lineGstAtRiskSum !== null
                          ? formatInr(reconciliation.lineGstAtRiskSum, true)
                          : 'null'}
                        {!reconciliation.allLinesHaveRisk &&
                          reviewedData.line_items.length > 0 && (
                            <span className="text-ink-muted ml-1">(partial)</span>
                          )}
                      </p>
                    </div>
                  </div>
                  <p className="text-[11px] text-ink-muted mt-3 pt-2.5 border-t border-line">
                    Extraction and arithmetic cross-check only. ITC eligibility is intentionally not
                    decided in this module.
                  </p>
                </div>

                {/* Compact preview of line items */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <h3 className="text-xs font-semibold text-ink">
                      Line Items ({reviewedData.line_items.length})
                    </h3>
                    <button
                      type="button"
                      onClick={() => setActiveTab('lines')}
                      className="text-xs font-medium text-accent hover:underline whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Edit or expand table
                    </button>
                  </div>
                  <LineItemsTable
                    items={reviewedData.line_items}
                    editable={false}
                    editingIndex={null}
                    draft={null}
                    onStartEdit={() => {}}
                    onChangeDraft={() => {}}
                    onCommitEdit={() => {}}
                    onCancelEdit={() => {}}
                  />
                </div>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Tab 2: Full Line Items Editor */}
            {activeTab === 'lines' && (
              <div className="space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-ink">Extracted Line Items</h3>
                    <p className="text-xs text-ink-muted mt-0.5">
                      GST at risk uses printed tax amount when visible, or computes taxable × GST%
                      when both are present.
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      const nextNo =
                        reviewedData.line_items.length > 0
                          ? Math.max(...reviewedData.line_items.map((i) => i.line_no)) + 1
                          : 1;
                      const newItem: InvoiceLineItem = {
                        line_no: nextNo,
                        description: '',
                        hsn_or_sac: null,
                        taxable_value_inr: null,
                        gst_rate_pct: null,
                        gst_amount_inr: null,
                      };
                      const nextItems = [...reviewedData.line_items, newItem];
                      onUpdateData({ ...reviewedData, line_items: nextItems });
                      setEditingLineIdx(nextItems.length - 1);
                      setLineDraft(newItem);
                    }}
                    className="px-3 py-1.5 text-xs font-medium text-accent border border-accent/30 bg-accent-soft hover:bg-accent/15 rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    Add Row
                  </button>
                </div>

                <LineItemsTable
                  items={reviewedData.line_items}
                  editable
                  editingIndex={editingLineIdx}
                  draft={lineDraft}
                  onStartEdit={startLineEdit}
                  onChangeDraft={(patch) =>
                    setLineDraft((prev) => (prev ? { ...prev, ...patch } : prev))
                  }
                  onParseNumber={parseOptionalNumber}
                  onCommitEdit={commitLineEdit}
                  onCancelEdit={() => {
                    setEditingLineIdx(null);
                    setLineDraft(null);
                  }}
                />
              </div>
            )}

            {/* Tab 3: Raw JSON */}
            {activeTab === 'json' && (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 pb-3 border-b border-line">
                  <div className="flex items-center gap-1 p-1 bg-surface-muted rounded-lg">
                    <button
                      type="button"
                      onClick={() => setIncludeComputedRiskInJson(false)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        !includeComputedRiskInJson
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      Exact Output Schema
                    </button>
                    <button
                      type="button"
                      onClick={() => setIncludeComputedRiskInJson(true)}
                      className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                        includeComputedRiskInJson
                          ? 'bg-surface text-ink shadow-xs'
                          : 'text-ink-secondary hover:text-ink'
                      }`}
                    >
                      With gst_at_risk_inr
                    </button>
                  </div>
                  <span className="text-[11px] text-ink-muted">
                    {includeComputedRiskInJson
                      ? 'Includes computed per-line GST at risk and source'
                      : 'Matches required extraction JSON schema'}
                  </span>
                </div>

                <pre className="font-mono text-xs bg-canvas border border-line rounded-lg p-4 overflow-x-auto tabular-nums">
                  <code>{renderJsonHighlighted(jsonOutputString)}</code>
                </pre>
              </div>
            )}
          </>
        )}
      </div>
    </section>
  );
}

interface LineItemsTableProps {
  items: InvoiceLineItem[];
  editable: boolean;
  editingIndex: number | null;
  draft: InvoiceLineItem | null;
  onStartEdit: (idx: number) => void;
  onChangeDraft: (patch: Partial<InvoiceLineItem>) => void;
  onParseNumber?: (raw: string) => number | null;
  onCommitEdit: () => void;
  onCancelEdit: () => void;
}

function LineItemsTable({
  items,
  editable,
  editingIndex,
  draft,
  onStartEdit,
  onChangeDraft,
  onParseNumber,
  onCommitEdit,
  onCancelEdit,
}: LineItemsTableProps) {
  if (items.length === 0) {
    return (
      <div className="border border-line rounded-lg py-8 px-4 text-center text-xs text-ink-muted">
        No line items were extracted from this document.
      </div>
    );
  }

  let totalTaxable = 0;
  let allTaxablePresent = true;
  let totalPrintedTax = 0;
  let anyPrintedTax = false;
  let totalRisk = 0;
  let anyRisk = false;

  for (const item of items) {
    if (item.taxable_value_inr !== null) {
      totalTaxable += item.taxable_value_inr;
    } else {
      allTaxablePresent = false;
    }
    if (item.gst_amount_inr !== null) {
      totalPrintedTax += item.gst_amount_inr;
      anyPrintedTax = true;
    }
    const risk = computeLineGstAtRisk(item);
    if (risk.amount !== null) {
      totalRisk += risk.amount;
      anyRisk = true;
    }
  }

  return (
    <div className="border border-line rounded-lg overflow-x-auto">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="bg-canvas/80 border-b border-line text-ink-muted">
            <th className="py-2.5 px-3 text-left font-medium w-10">#</th>
            <th className="py-2.5 px-3 text-left font-medium min-w-[160px]">Description</th>
            <th className="py-2.5 px-3 text-left font-medium whitespace-nowrap">HSN / SAC</th>
            <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Taxable (₹)</th>
            <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">GST %</th>
            <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Printed Tax (₹)</th>
            <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">GST at Risk (₹)</th>
            {editable && <th className="py-2.5 px-2 text-right font-medium w-16">Edit</th>}
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {items.map((item, idx) => {
            const isEditing = editable && editingIndex === idx && draft !== null;
            const risk = computeLineGstAtRisk(item);

            if (isEditing && draft && onParseNumber) {
              return (
                <tr key={idx} className="bg-accent-soft/50">
                  <td className="py-2 px-2">
                    <input
                      type="number"
                      value={draft.line_no}
                      onChange={(e) => onChangeDraft({ line_no: Number(e.target.value) || 1 })}
                      className="w-10 px-1.5 py-1 border border-accent rounded bg-surface font-mono text-xs"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={draft.description}
                      onChange={(e) => onChangeDraft({ description: e.target.value })}
                      className="w-full px-1.5 py-1 border border-accent rounded bg-surface text-xs"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      value={draft.hsn_or_sac ?? ''}
                      placeholder="null"
                      onChange={(e) =>
                        onChangeDraft({ hsn_or_sac: e.target.value.trim() || null })
                      }
                      className="w-20 px-1.5 py-1 border border-accent rounded bg-surface font-mono text-xs"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      defaultValue={draft.taxable_value_inr ?? ''}
                      placeholder="null"
                      onChange={(e) =>
                        onChangeDraft({ taxable_value_inr: onParseNumber(e.target.value) })
                      }
                      className="w-24 px-1.5 py-1 border border-accent rounded bg-surface font-mono text-xs text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      defaultValue={draft.gst_rate_pct ?? ''}
                      placeholder="null"
                      onChange={(e) =>
                        onChangeDraft({ gst_rate_pct: onParseNumber(e.target.value) })
                      }
                      className="w-16 px-1.5 py-1 border border-accent rounded bg-surface font-mono text-xs text-right"
                    />
                  </td>
                  <td className="py-2 px-2">
                    <input
                      type="text"
                      defaultValue={draft.gst_amount_inr ?? ''}
                      placeholder="null"
                      onChange={(e) =>
                        onChangeDraft({ gst_amount_inr: onParseNumber(e.target.value) })
                      }
                      className="w-24 px-1.5 py-1 border border-accent rounded bg-surface font-mono text-xs text-right"
                    />
                  </td>
                  <td className="py-2 px-3 text-right font-mono tabular-nums text-ink-muted">
                    auto
                  </td>
                  <td className="py-2 px-2 text-right whitespace-nowrap">
                    <div className="inline-flex items-center gap-1">
                      <button
                        type="button"
                        onClick={onCommitEdit}
                        aria-label="Save line item"
                        className="p-1 rounded bg-accent text-white hover:bg-accent-hover cursor-pointer"
                      >
                        <Check className="w-3 h-3" />
                      </button>
                      <button
                        type="button"
                        onClick={onCancelEdit}
                        aria-label="Cancel line item edit"
                        className="p-1 rounded border border-line text-ink-secondary hover:text-ink cursor-pointer"
                      >
                        <X className="w-3 h-3" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            }

            return (
              <tr key={idx} className="hover:bg-canvas/50 transition-colors">
                <td className="py-2.5 px-3 font-mono tabular-nums text-ink-muted">
                  {item.line_no}
                </td>
                <td className="py-2.5 px-3 text-ink leading-snug">{item.description}</td>
                <td className="py-2.5 px-3 font-mono tabular-nums">
                  {item.hsn_or_sac !== null ? (
                    <span className="text-ink-secondary">{item.hsn_or_sac}</span>
                  ) : (
                    <span className="italic text-warn">null</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {item.taxable_value_inr !== null ? (
                    <span className="text-ink">{formatInr(item.taxable_value_inr)}</span>
                  ) : (
                    <span className="italic text-warn">null</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {item.gst_rate_pct !== null ? (
                    <span className="text-ink-secondary">{item.gst_rate_pct}%</span>
                  ) : (
                    <span className="italic text-warn">null</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                  {item.gst_amount_inr !== null ? (
                    <span className="text-ink">{formatInr(item.gst_amount_inr)}</span>
                  ) : (
                    <span className="italic text-ink-muted">null</span>
                  )}
                </td>
                <td className="py-2.5 px-3 text-right font-mono tabular-nums whitespace-nowrap">
                  {risk.amount !== null ? (
                    <div>
                      <span className="font-semibold text-accent">
                        {formatInr(risk.amount)}
                      </span>
                      <span className="block text-[10px] font-sans text-ink-muted">
                        {risk.source === 'printed' ? 'printed' : 'calc from rate'}
                      </span>
                    </div>
                  ) : (
                    <span className="italic text-warn">null</span>
                  )}
                </td>
                {editable && (
                  <td className="py-2.5 px-2 text-right">
                    <button
                      type="button"
                      onClick={() => onStartEdit(idx)}
                      aria-label={`Edit line ${item.line_no}`}
                      className="p-1 text-ink-muted hover:text-accent rounded cursor-pointer"
                    >
                      <Pencil className="w-3.5 h-3.5" />
                    </button>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr className="bg-canvas/80 border-t border-line font-semibold">
            <td colSpan={3} className="py-2.5 px-3 text-ink-secondary">
              Row Totals
            </td>
            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink">
              {allTaxablePresent ? formatInr(totalTaxable) : '—'}
            </td>
            <td className="py-2.5 px-3 text-right text-ink-muted">—</td>
            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-ink">
              {anyPrintedTax ? formatInr(totalPrintedTax) : '—'}
            </td>
            <td className="py-2.5 px-3 text-right font-mono tabular-nums text-accent">
              {anyRisk ? formatInr(totalRisk) : 'null'}
            </td>
            {editable && <td />}
          </tr>
        </tfoot>
      </table>
    </div>
  );
}
