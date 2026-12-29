import { useMemo, useState } from 'react';
import { AlertTriangle, Download, FileSpreadsheet, Search, Trash2, Upload } from 'lucide-react';
import {
  buildInvoiceCsv,
  computeReconciliation,
  formatInr,
  taxTypeLabel,
  type ExtractionRecord,
  type TaxType,
} from '../types/invoice';
import { downloadTextFile } from '../lib/samples';
import {
  itcClaimableDisplayLabel,
  type ItcClaimable,
} from '../types/judge';
import { computeDuplicateRecordIds } from '../lib/safetyChecks';

interface HistoryViewProps {
  records: ExtractionRecord[];
  onSelectRecord: (record: ExtractionRecord) => void;
  onDeleteRecord: (id: string) => void;
  onClearAll: () => void;
  onTriggerUpload: () => void;
  onNotify: (message: string) => void;
}

export function HistoryView({
  records,
  onSelectRecord,
  onDeleteRecord,
  onClearAll,
  onTriggerUpload,
  onNotify,
}: HistoryViewProps) {
  const [query, setQuery] = useState('');
  const [taxFilter, setTaxFilter] = useState<'ALL' | TaxType>('ALL');
  const [itcFilter, setItcFilter] = useState<'ALL' | 'UNJUDGED' | 'IMS_REJECT' | ItcClaimable>('ALL');
  const [flaggedOnly, setFlaggedOnly] = useState(false);

  const duplicateIds = useMemo(() => computeDuplicateRecordIds(records), [records]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return records.filter((rec) => {
      const d = rec.reviewedData;
      const j = rec.judgeResult;
      if (taxFilter !== 'ALL' && d.tax_type !== taxFilter) return false;
      if (flaggedOnly && d.image_quality_flags.length === 0) return false;
      if (itcFilter === 'UNJUDGED' && j) return false;
      if (itcFilter === 'IMS_REJECT' && j?.ims_action !== 'REJECT') return false;
      if (
        itcFilter !== 'ALL' &&
        itcFilter !== 'UNJUDGED' &&
        itcFilter !== 'IMS_REJECT' &&
        j?.itc_claimable !== itcFilter
      ) {
        return false;
      }
      if (!q) return true;
      return (
        rec.fileName.toLowerCase().includes(q) ||
        (d.supplier_name ?? '').toLowerCase().includes(q) ||
        (d.supplier_gstin ?? '').toLowerCase().includes(q) ||
        (d.invoice_number ?? '').toLowerCase().includes(q) ||
        (j?.primary_clause ?? '').toLowerCase().includes(q)
      );
    });
  }, [records, query, taxFilter, itcFilter, flaggedOnly]);

  const handleExportBatchJson = () => {
    const payload = filtered.map((r) => ({
      file_name: r.fileName,
      extracted_at: r.extractedAt,
      extraction: r.reviewedData,
      verdict: r.judgeResult ?? null,
      ca_checklist: r.caChecklist ?? [],
    }));
    downloadTextFile(
      JSON.stringify(payload, null, 2),
      'itc-guard-extracted-batch.json',
      'application/json'
    );
    onNotify(`Exported ${filtered.length} invoice records as JSON.`);
  };

  const handleExportBatchCsv = () => {
    const csv = buildInvoiceCsv(
      filtered.map((r) => ({ fileName: r.fileName, data: r.reviewedData }))
    );
    downloadTextFile(csv, 'itc-guard-extracted-batch.csv', 'text/csv;charset=utf-8');
    onNotify(`Exported ${filtered.length} invoice records as CSV.`);
  };

  if (records.length === 0) {
    return (
      <div className="bg-surface border border-line rounded-xl p-12 text-center">
        <h2 className="text-lg font-semibold text-ink">No extracted invoices saved yet</h2>
        <p className="text-sm text-ink-muted mt-2 max-w-md mx-auto leading-relaxed">
          Every invoice you extract in the Workbench is automatically stored in this browser so you
          can search, revisit, and export batches as JSON or CSV.
        </p>
        <button
          type="button"
          onClick={onTriggerUpload}
          className="mt-6 inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-accent hover:bg-accent-hover rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="w-3.5 h-3.5" />
          Upload First Invoice
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {/* Header & actions */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-xl font-semibold text-ink tracking-tight">Extraction History</h1>
          <p className="text-xs text-ink-muted mt-1 tabular-nums">
            {records.length} saved in local browser storage
            <span className="mx-1.5" aria-hidden="true">·</span>
            {filtered.length} shown
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleExportBatchJson}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink border border-line bg-surface rounded-md hover:bg-surface-muted disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </button>
          <button
            type="button"
            onClick={handleExportBatchCsv}
            disabled={filtered.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink border border-line bg-surface rounded-md hover:bg-surface-muted disabled:opacity-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <FileSpreadsheet className="w-3.5 h-3.5" />
            Export CSV
          </button>
          <button
            type="button"
            onClick={onClearAll}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-err hover:bg-err-soft border border-line bg-surface rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            Clear All
          </button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="bg-surface border border-line rounded-xl p-3 flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="w-4 h-4 text-ink-muted absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search supplier, GSTIN, invoice number, or filename..."
            className="w-full pl-9 pr-3 py-2 text-xs bg-canvas border border-line rounded-lg text-ink placeholder:text-ink-muted focus:outline-none focus:border-accent"
          />
        </div>

        <div className="flex items-center gap-1 p-1 bg-surface-muted rounded-lg overflow-x-auto">
          {(['ALL', 'CGST_SGST', 'IGST', 'MIXED', 'UNKNOWN'] as ('ALL' | TaxType)[]).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTaxFilter(t)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                taxFilter === t
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              {t === 'ALL' ? 'All Types' : taxTypeLabel(t)}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-1 p-1 bg-surface-muted rounded-lg overflow-x-auto">
          {(
            [
              { id: 'ALL', label: 'All' },
              { id: 'NO', label: 'ITC: No' },
              { id: 'PARTIAL', label: 'ITC: Partial' },
              { id: 'ASK_CA', label: 'ITC: Ask CA' },
              { id: 'YES', label: 'ITC: Yes' },
              { id: 'IMS_REJECT', label: 'IMS: Reject' },
              { id: 'UNJUDGED', label: 'Unjudged' },
            ] as const
          ).map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setItcFilter(item.id)}
              className={`px-2.5 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                itcFilter === item.id
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>

        <label className="inline-flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none whitespace-nowrap px-2">
          <input
            type="checkbox"
            checked={flaggedOnly}
            onChange={(e) => setFlaggedOnly(e.target.checked)}
            className="rounded border-line-strong accent-accent"
          />
          Quality flags only
        </label>
      </div>

      {/* Table */}
      <div className="bg-surface border border-line rounded-xl overflow-x-auto">
        {filtered.length === 0 ? (
          <div className="py-12 text-center text-xs text-ink-muted">
            No extraction records match the current filters.
          </div>
        ) : (
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-canvas/80 border-b border-line text-ink-muted">
                <th className="py-2.5 px-4 text-left font-medium">Supplier & File</th>
                <th className="py-2.5 px-3 text-left font-medium whitespace-nowrap">Invoice No.</th>
                <th className="py-2.5 px-3 text-left font-medium whitespace-nowrap">Date</th>
                <th className="py-2.5 px-3 text-left font-medium whitespace-nowrap">Tax Type</th>
                <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">Total (₹)</th>
                <th className="py-2.5 px-3 text-right font-medium whitespace-nowrap">GST at Risk (₹)</th>
                <th className="py-2.5 px-3 text-left font-medium whitespace-nowrap">Verdict</th>
                <th className="py-2.5 px-3 text-left font-medium whitespace-nowrap">Quality</th>
                <th className="py-2.5 px-4 text-right font-medium w-24">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {filtered.map((rec) => {
                const d = rec.reviewedData;
                const recon = computeReconciliation(d);
                const flagCount = d.image_quality_flags.length;

                return (
                  <tr
                    key={rec.id}
                    className="hover:bg-canvas/60 transition-colors cursor-pointer"
                    onClick={() => onSelectRecord(rec)}
                  >
                    <td className="py-3 px-4 min-w-[200px]">
                      <p className="font-medium text-ink">
                        {d.supplier_name ?? <span className="italic text-warn">Unknown supplier</span>}
                      </p>
                      <p className="text-[11px] text-ink-muted font-mono mt-0.5 truncate max-w-[260px]">
                        {d.supplier_gstin ?? 'GSTIN null'} · {rec.fileName}
                      </p>
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                      {d.invoice_number ?? <span className="italic text-warn">null</span>}
                      {duplicateIds.has(rec.id) && (
                        <span className="block font-sans text-[10px] font-medium text-err mt-0.5">
                          Possible duplicate
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                      {d.invoice_date ?? <span className="italic text-warn">null</span>}
                    </td>
                    <td className="py-3 px-3 text-ink-secondary whitespace-nowrap">
                      {taxTypeLabel(d.tax_type)}
                      {rec.isRcm && (
                        <span className="block text-[10px] font-semibold text-warn mt-0.5">
                          RCM
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                      {d.total_inr !== null ? formatInr(d.total_inr) : <span className="italic text-warn">null</span>}
                    </td>
                    <td className="py-3 px-3 text-right font-mono tabular-nums text-accent font-medium whitespace-nowrap">
                      {rec.judgeResult && rec.judgeResult.tax_at_risk_inr !== null
                        ? formatInr(rec.judgeResult.tax_at_risk_inr)
                        : recon.lineGstAtRiskSum !== null
                        ? formatInr(recon.lineGstAtRiskSum)
                        : <span className="italic text-warn">null</span>}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {rec.judgeResult && rec.judgeResult.ims_action ? (
                        <div>
                          <span className="font-semibold text-ink">
                            {rec.judgeResult.ims_action}
                          </span>
                          <span className="mx-1 text-ink-muted" aria-hidden="true">/</span>
                          <span
                            className={`font-semibold ${
                              rec.judgeResult.itc_claimable === 'YES'
                                ? 'text-ok'
                                : rec.judgeResult.itc_claimable === 'NO'
                                ? 'text-err'
                                : 'text-warn'
                            }`}
                          >
                            ITC: {itcClaimableDisplayLabel(rec.judgeResult.itc_claimable)}
                          </span>
                          {rec.judgeResult.business_type && (
                            <span className="block text-[10px] text-ink-muted mt-0.5">
                              {rec.judgeResult.business_type}
                            </span>
                          )}
                          {rec.judgeResult.gstr3b_note && (
                            <span className="block text-[10px] text-warn mt-0.5">
                              {rec.judgeResult.gstr3b_note}
                            </span>
                          )}
                          {rec.caChecklist && rec.caChecklist.length > 0 && (
                            <span className="block text-[10px] text-ink-muted font-mono tabular-nums">
                              CA {rec.caChecklist.filter((i) => i.checked).length}/{rec.caChecklist.length}
                            </span>
                          )}
                        </div>
                      ) : (
                        <span className="text-ink-muted">Unjudged</span>
                      )}
                    </td>
                    <td className="py-3 px-3 whitespace-nowrap">
                      {flagCount > 0 ? (
                        <span className="inline-flex items-center gap-1 text-warn font-medium">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          {flagCount} {flagCount === 1 ? 'flag' : 'flags'}
                        </span>
                      ) : (
                        <span className="text-ink-muted">Clean</span>
                      )}
                    </td>
                    <td
                      className="py-3 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <button
                        type="button"
                        onClick={() => onSelectRecord(rec)}
                        className="text-xs font-medium text-accent hover:underline mr-3 cursor-pointer"
                      >
                        Open
                      </button>
                      <button
                        type="button"
                        onClick={() => onDeleteRecord(rec.id)}
                        aria-label={`Delete ${rec.fileName}`}
                        className="p-1 text-ink-muted hover:text-err rounded transition-colors align-middle cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
