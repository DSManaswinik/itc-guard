import { AlertTriangle, CalendarClock } from 'lucide-react';
import { type ExtractionRecord } from '../types/invoice';
import { computeImsCutoff, isAtRiskJudgeResult } from '../types/judge';

interface CutoffBannerProps {
  records: ExtractionRecord[];
}

function formatInrWhole(amount: number): string {
  return `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: amount % 1 === 0 ? 0 : 2,
    maximumFractionDigits: amount % 1 === 0 ? 0 : 2,
  }).format(amount)}`;
}

export function CutoffBanner({ records }: CutoffBannerProps) {
  const cutoff = computeImsCutoff();

  let totalAtRisk = 0;
  let unjudgedCount = 0;

  for (const rec of records) {
    const j = rec.judgeResult;
    if (!j || !j.ims_action) {
      unjudgedCount += 1;
      continue;
    }
    if (!isAtRiskJudgeResult(j)) continue;
    totalAtRisk += j.tax_at_risk_inr ?? 0;
  }

  const isCritical = cutoff.urgency === 'critical';

  return (
    <div
      role="region"
      aria-label="14th cutoff reminder"
      className={`border-b border-line ${
        isCritical ? 'bg-warn-soft text-ink' : 'bg-[#0B192C] text-white'
      }`}
    >
      <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-xs">
        <div className="flex items-center gap-2 min-w-0">
          {isCritical ? (
            <AlertTriangle className="w-4 h-4 text-warn shrink-0" />
          ) : (
            <CalendarClock className="w-4 h-4 text-slate-300 shrink-0" />
          )}
          <span className="font-medium truncate sm:whitespace-normal">
            14th deadline: <strong className="tabular-nums">{cutoff.label}</strong>
            <span className="hidden sm:inline text-slate-300 font-normal">
              {isCritical
                ? ' — Unchecked bills are auto-accepted.'
                : ' · Unchecked bills are auto-accepted · GSTIN status: Demo data'}
            </span>
          </span>
        </div>

        {records.length > 0 && (
          <div className="flex items-center gap-3 shrink-0 tabular-nums font-medium">
            <span className={isCritical ? 'text-warn' : 'text-white'}>
              {formatInrWhole(totalAtRisk)} at risk
            </span>
            {unjudgedCount > 0 && (
              <span className={isCritical ? 'text-ink-muted' : 'text-slate-300'}>
                {unjudgedCount} unchecked
              </span>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
