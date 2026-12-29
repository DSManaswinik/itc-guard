import { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Copy,
  Download,
  Loader2,
  XCircle,
} from 'lucide-react';
import {
  BUSINESS_TYPES,
  imsActionDisplayLabel,
  itcClaimableDisplayLabel,
  type BusinessType,
  type CaChecklistItem,
  type DocumentKind,
  type JudgeResponse,
  type RestaurantFivePercentOption,
} from '../types/judge';
import { downloadTextFile } from '../lib/samples';

interface JudgeContextOptions {
  business_type: BusinessType;
  purchase_purpose: string;
  restaurant_charges_5pct_no_itc: RestaurantFivePercentOption | null;
  recipient_state: string;
  payment_date: string;
  is_rcm: boolean;
  doc_type: DocumentKind;
}

interface VerdictCardProps {
  fileName: string | null;
  verdict: JudgeResponse | null;
  checklist: CaChecklistItem[];
  isJudging: boolean;
  judgeError: string | null;
  isRcm: boolean;
  onRunJudge: (opts: JudgeContextOptions) => void;
  onToggleChecklistItem: (itemId: string) => void;
  onNotify: (message: string) => void;
}

function formatInrPlain(amount: number | null): string {
  if (amount === null || !Number.isFinite(amount)) return '—';
  const hasPaise = Math.abs(amount % 1) > 0.004;
  return `₹${new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: hasPaise ? 2 : 0,
    maximumFractionDigits: hasPaise ? 2 : 0,
  }).format(amount)}`;
}

function getPlainVerdictCopy(verdict: JudgeResponse): {
  headline: string;
  sublabel: string;
  tone: 'ok' | 'err' | 'warn';
} {
  if (verdict.itc_claimable === 'YES' && verdict.ims_action === 'ACCEPT') {
    return {
      headline: 'You can claim this credit',
      sublabel: 'Eligible input tax credit',
      tone: 'ok',
    };
  }
  if (verdict.itc_claimable === 'NO') {
    return {
      headline: "Don't claim this credit",
      sublabel:
        verdict.gstr3b_note ||
        (verdict.ims_action === 'REJECT' ? 'Reject this invoice before the 14th' : 'Reverse this credit in GSTR-3B'),
      tone: 'err',
    };
  }
  return {
    headline: 'Ask your CA',
    sublabel:
      verdict.itc_claimable === 'PARTIAL'
        ? 'Mixed bill — only part of this credit may be claimable'
        : 'Confirm before the 14th deadline',
    tone: 'warn',
  };
}

export function VerdictCard({
  fileName,
  verdict,
  checklist,
  isJudging,
  judgeError,
  isRcm,
  onRunJudge,
  onToggleChecklistItem,
  onNotify,
}: VerdictCardProps) {
  const [showContext, setShowContext] = useState(false);
  // Closed by default so small shop owners see verdict first
  const [showDetails, setShowDetails] = useState(false);
  const [copiedVerdict, setCopiedVerdict] = useState(false);

  const [businessType, setBusinessType] = useState<BusinessType | ''>(
    verdict?.business_type ?? ''
  );
  const [purchasePurpose, setPurchasePurpose] = useState<string>(
    verdict?.purchase_purpose ?? ''
  );
  const [restaurant5Pct, setRestaurant5Pct] = useState<RestaurantFivePercentOption | ''>(
    verdict?.restaurant_charges_5pct_no_itc ?? ''
  );
  const [validationError, setValidationError] = useState<string | null>(null);
  const [recipientState, setRecipientState] = useState('');
  const [paymentDate, setPaymentDate] = useState('');
  const [docType, setDocType] = useState<DocumentKind>('TAX_INVOICE');

  const businessTypeSelectRef = useRef<HTMLSelectElement>(null);

  useEffect(() => {
    setBusinessType(verdict?.business_type ?? '');
    setPurchasePurpose(verdict?.purchase_purpose ?? '');
    setRestaurant5Pct(verdict?.restaurant_charges_5pct_no_itc ?? '');
    setValidationError(null);
    setShowDetails(false);
  }, [
    fileName,
    verdict?.judged_at,
    verdict?.business_type,
    verdict?.purchase_purpose,
    verdict?.restaurant_charges_5pct_no_itc,
  ]);

  const triggerJudge = () => {
    if (!businessType) {
      setValidationError('Please select your business type first.');
      businessTypeSelectRef.current?.focus();
      return;
    }
    if (businessType === 'Restaurant/Catering' && !restaurant5Pct) {
      setValidationError('Please answer whether you charge 5% GST without input credit.');
      return;
    }
    setValidationError(null);
    onRunJudge({
      business_type: businessType,
      purchase_purpose: purchasePurpose.trim(),
      restaurant_charges_5pct_no_itc:
        businessType === 'Restaurant/Catering'
          ? (restaurant5Pct as RestaurantFivePercentOption)
          : null,
      recipient_state: recipientState.trim(),
      payment_date: paymentDate.trim(),
      is_rcm: isRcm,
      doc_type: docType,
    });
  };

  const baseFileSlug = (fileName ?? 'invoice')
    .replace(/\.[^.]+$/, '')
    .replace(/[^a-zA-Z0-9_-]+/g, '-');

  const handleCopyVerdictJson = async () => {
    if (!verdict) return;
    try {
      await navigator.clipboard.writeText(JSON.stringify(verdict, null, 2));
      setCopiedVerdict(true);
      onNotify('Copied result JSON.');
      setTimeout(() => setCopiedVerdict(false), 1800);
    } catch {
      onNotify('Could not copy. Use Download JSON instead.');
    }
  };

  const handleDownloadVerdictJson = () => {
    if (!verdict) return;
    downloadTextFile(
      JSON.stringify(verdict, null, 2),
      `${baseFileSlug}-verdict.json`,
      'application/json'
    );
    onNotify('Downloaded result JSON.');
  };

  const checkedCount = checklist.filter((i) => i.checked).length;
  const plainCopy = verdict ? getPlainVerdictCopy(verdict) : null;

  return (
    <div className="border border-line rounded-xl bg-surface overflow-hidden">
      {/* Verdict-first hero when result exists */}
      {verdict && plainCopy && !isJudging && (
        <div
          className={`p-5 sm:p-6 border-b ${
            plainCopy.tone === 'ok'
              ? 'bg-ok-soft border-ok-border'
              : plainCopy.tone === 'err'
              ? 'bg-err-soft border-err-border'
              : 'bg-warn-soft border-warn-border'
          }`}
        >
          {/* Biggest thing on the card: plain-language verdict paired with icon */}
          <div className="flex items-start gap-3">
            {plainCopy.tone === 'ok' && (
              <CheckCircle2 className="w-8 h-8 text-ok shrink-0 mt-0.5" strokeWidth={2.2} />
            )}
            {plainCopy.tone === 'err' && (
              <XCircle className="w-8 h-8 text-err shrink-0 mt-0.5" strokeWidth={2.2} />
            )}
            {plainCopy.tone === 'warn' && (
              <AlertTriangle className="w-8 h-8 text-warn shrink-0 mt-0.5" strokeWidth={2.2} />
            )}
            <div className="min-w-0 flex-1">
              <p
                className={`text-xs font-semibold uppercase tracking-wide ${
                  plainCopy.tone === 'ok'
                    ? 'text-ok'
                    : plainCopy.tone === 'err'
                    ? 'text-err'
                    : 'text-warn'
                }`}
              >
                {plainCopy.sublabel}
              </p>
              <h2 className="text-2xl sm:text-3xl font-bold text-ink tracking-tight leading-tight mt-0.5">
                {plainCopy.headline}
              </h2>
            </div>
          </div>

          {/* Large aligned ₹ at risk */}
          <div className="mt-5 pt-4 border-t border-black/10 flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <p className="text-xs font-medium text-ink-secondary">Tax at risk</p>
              <p className="text-3xl sm:text-4xl font-bold text-ink tabular-nums tracking-tight mt-0.5">
                {formatInrPlain(verdict.tax_at_risk_inr)}
              </p>
            </div>
            <div className="text-left sm:text-right">
              <p className="text-xs font-medium text-ink-secondary">Action before 14th</p>
              <p className="text-sm font-semibold text-ink mt-1">
                {imsActionDisplayLabel(verdict.ims_action)}
              </p>
              <p className="text-xs text-ink-muted tabular-nums mt-0.5">
                Bill GST: {formatInrPlain(verdict.invoice_gst_inr)}
              </p>
            </div>
          </div>

          {/* One-line reason */}
          <p className="text-sm text-ink mt-4 leading-relaxed">
            {verdict.one_line_summary}
          </p>

          {/* Compact business type context & any safety flags */}
          {(verdict.business_type || verdict.purchase_purpose || isRcm) && (
            <p className="text-xs text-ink-secondary mt-2.5 leading-relaxed">
              {verdict.business_type && (
                <>
                  Business: <strong className="text-ink">{verdict.business_type}</strong>
                </>
              )}
              {isRcm && (
                <>
                  {verdict.business_type ? ' · ' : ''}
                  <strong className="text-warn">RCM (buyer pays GST)</strong>
                </>
              )}
              {verdict.restaurant_charges_5pct_no_itc && (
                <>
                  {' · '}5% GST without credit:{' '}
                  <strong className="text-ink">
                    {verdict.restaurant_charges_5pct_no_itc === 'YES'
                      ? 'Yes'
                      : verdict.restaurant_charges_5pct_no_itc === 'NO'
                      ? 'No'
                      : 'Not sure'}
                  </strong>
                </>
              )}
              {verdict.purchase_purpose && (
                <>
                  {' · '}Used for: <strong className="text-ink">{verdict.purchase_purpose}</strong>
                </>
              )}
            </p>
          )}

          {verdict.safety_flags && verdict.safety_flags.length > 0 && (
            <div className="mt-3 p-3 rounded-lg bg-white/80 border border-warn-border space-y-1">
              {verdict.safety_flags.map((flag, i) => (
                <p key={i} className="text-xs font-medium text-ink leading-relaxed flex items-start gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 text-warn shrink-0 mt-0.5" />
                  <span>{flag}</span>
                </p>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Loading state */}
      {isJudging && (
        <div className="p-6 text-center space-y-2 border-b border-line" aria-busy="true">
          <Loader2 className="w-6 h-6 text-ink animate-spin mx-auto" />
          <p className="text-sm font-semibold text-ink">Judging eligibility</p>
          <p className="text-xs text-ink-muted">Checking Section 17(5) rules for your business...</p>
        </div>
      )}

      {/* Friendly error state */}
      {judgeError && !isJudging && (
        <div className="p-5 bg-err-soft border-b border-err-border flex items-start gap-3">
          <XCircle className="w-5 h-5 text-err shrink-0 mt-0.5" />
          <div className="min-w-0">
            <p className="text-sm font-semibold text-ink">We couldn&apos;t finish this check</p>
            <p className="text-xs text-ink-secondary mt-1 leading-relaxed">{judgeError}</p>
          </div>
        </div>
      )}

      {/* Check controls: Business type + optional purpose + primary action */}
      <div className="p-4 sm:p-5 space-y-3.5 bg-surface">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="text-sm font-semibold text-ink">
              {verdict ? 'Re-check with different details' : 'Check if you can claim credit'}
            </h3>
            <p className="text-xs text-ink-muted mt-0.5">
              GSTIN status lookup uses Demo data.
            </p>
          </div>
          <button
            type="button"
            onClick={() => setShowContext((s) => !s)}
            className="min-h-[38px] inline-flex items-center gap-1 px-3 py-1.5 text-xs font-medium text-ink-secondary hover:text-ink border border-line rounded-lg hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            More options
            {showContext ? <ChevronUp className="w-3.5 h-3.5" /> : <ChevronDown className="w-3.5 h-3.5" />}
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-12 gap-3">
          <label className="sm:col-span-5 flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink">
              Business type <span className="text-err" aria-hidden="true">*</span>
            </span>
            <select
              ref={businessTypeSelectRef}
              required
              aria-invalid={Boolean(validationError && !businessType)}
              value={businessType}
              onChange={(e) => {
                const next = e.target.value as BusinessType | '';
                setBusinessType(next);
                if (next !== 'Restaurant/Catering') setRestaurant5Pct('');
                if (next) setValidationError(null);
              }}
              className={`min-h-[44px] px-3 py-2 border rounded-lg bg-surface text-ink text-sm focus:outline-none focus:border-accent ${
                validationError && !businessType ? 'border-err' : 'border-line-strong'
              }`}
            >
              <option value="">Select business type...</option>
              {BUSINESS_TYPES.map((type) => (
                <option key={type} value={type}>
                  {type}
                </option>
              ))}
            </select>
          </label>

          <label className="sm:col-span-7 flex flex-col gap-1.5">
            <span className="text-xs font-medium text-ink">
              What was this purchase used for?{' '}
              <span className="text-ink-muted font-normal">(optional)</span>
            </span>
            <input
              type="text"
              maxLength={500}
              value={purchasePurpose}
              onChange={(e) => setPurchasePurpose(e.target.value)}
              placeholder="e.g. taxable resale, team lunch, office chairs"
              className="min-h-[44px] px-3 py-2 border border-line-strong rounded-lg bg-surface text-ink placeholder:text-ink-muted text-sm focus:outline-none focus:border-accent"
            />
          </label>

          {businessType === 'Restaurant/Catering' && (
            <div className="sm:col-span-12 pt-2.5 border-t border-line flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2.5">
              <span className="text-xs font-medium text-ink">
                Do you charge 5% GST without input credit?{' '}
                <span className="text-err" aria-hidden="true">*</span>
              </span>
              <div
                className="flex flex-wrap items-center gap-4"
                role="radiogroup"
                aria-label="Do you charge 5% GST without input credit?"
              >
                {(
                  [
                    { value: 'YES', label: 'Yes' },
                    { value: 'NO', label: 'No' },
                    { value: 'NOT_SURE', label: 'Not sure' },
                  ] as { value: RestaurantFivePercentOption; label: string }[]
                ).map((opt) => (
                  <label
                    key={opt.value}
                    className="min-h-[38px] inline-flex items-center gap-2 text-sm text-ink cursor-pointer select-none"
                  >
                    <input
                      type="radio"
                      name="restaurant-5pct-no-itc"
                      value={opt.value}
                      checked={restaurant5Pct === opt.value}
                      onChange={() => {
                        setRestaurant5Pct(opt.value);
                        setValidationError(null);
                      }}
                      className="w-4 h-4 accent-accent cursor-pointer"
                    />
                    {opt.label}
                  </label>
                ))}
              </div>
            </div>
          )}
        </div>

        {validationError && (
          <p className="text-xs font-medium text-err flex items-center gap-1.5" role="alert">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            {validationError}
          </p>
        )}

        {/* Optional advanced context */}
        {showContext && (
          <div className="pt-3 border-t border-line grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
            <label className="flex flex-col gap-1">
              <span className="font-medium text-ink-secondary">Document type</span>
              <select
                value={docType}
                onChange={(e) => setDocType(e.target.value as DocumentKind)}
                className="min-h-[42px] px-2.5 py-2 border border-line-strong rounded-lg bg-surface text-ink text-xs focus:outline-none focus:border-accent"
              >
                <option value="TAX_INVOICE">Tax Invoice</option>
                <option value="CREDIT_NOTE">Credit Note</option>
                <option value="DEBIT_NOTE">Debit Note</option>
              </select>
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-ink-secondary">Payment date (optional)</span>
              <input
                type="date"
                value={paymentDate}
                onChange={(e) => setPaymentDate(e.target.value)}
                className="min-h-[42px] px-2.5 py-2 border border-line-strong rounded-lg bg-surface text-ink text-xs tabular-nums focus:outline-none focus:border-accent"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-medium text-ink-secondary">Your state (if missing)</span>
              <input
                type="text"
                value={recipientState}
                onChange={(e) => setRecipientState(e.target.value)}
                placeholder="e.g. Maharashtra"
                className="min-h-[42px] px-2.5 py-2 border border-line-strong rounded-lg bg-surface text-ink text-xs focus:outline-none focus:border-accent"
              />
            </label>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={triggerJudge}
            disabled={isJudging}
            className="min-h-[44px] inline-flex items-center justify-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-accent hover:bg-accent-hover disabled:opacity-60 disabled:cursor-not-allowed rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer flex-1 sm:flex-initial"
          >
            {isJudging ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Checking...
              </>
            ) : verdict ? (
              'Check again'
            ) : (
              'Check credit eligibility'
            )}
          </button>

          {verdict && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={handleCopyVerdictJson}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary hover:text-ink border border-line rounded-lg hover:bg-surface-muted transition-colors whitespace-nowrap cursor-pointer"
              >
                {copiedVerdict ? <Check className="w-3.5 h-3.5 text-ok" /> : <Copy className="w-3.5 h-3.5" />}
                {copiedVerdict ? 'Copied' : 'Copy'}
              </button>
              <button
                type="button"
                onClick={handleDownloadVerdictJson}
                className="min-h-[44px] inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-ink-secondary hover:text-ink border border-line rounded-lg hover:bg-surface-muted transition-colors whitespace-nowrap cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                JSON
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Progressive disclosure: clauses, confidence, rules & line breakdown CLOSED by default */}
      {verdict && !isJudging && (
        <div className="border-t border-line">
          <button
            type="button"
            onClick={() => setShowDetails((d) => !d)}
            aria-expanded={showDetails}
            className="w-full min-h-[48px] px-4 sm:px-5 py-3 bg-canvas/70 hover:bg-surface-muted transition-colors flex items-center justify-between gap-3 text-left cursor-pointer"
          >
            <span className="text-sm font-medium text-ink">
              Details, clauses &amp; rule checks
              <span className="block sm:inline text-xs font-normal text-ink-muted sm:ml-2">
                {verdict.gate_checks.length} checks · {verdict.line_verdicts.length} items
                {checklist.length > 0 ? ` · Checklist ${checkedCount}/${checklist.length}` : ''}
              </span>
            </span>
            {showDetails ? (
              <ChevronUp className="w-4 h-4 text-ink-secondary shrink-0" />
            ) : (
              <ChevronDown className="w-4 h-4 text-ink-secondary shrink-0" />
            )}
          </button>

          {showDetails && (
            <div className="p-4 sm:p-5 space-y-5 border-t border-line">
              {/* Legal summary & confidence */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 pb-4 border-b border-line text-xs">
                <div className="sm:col-span-2">
                  <p className="font-medium text-ink-muted">Legal clause</p>
                  <p className="text-sm font-semibold text-ink mt-0.5">{verdict.primary_clause}</p>
                  {verdict.business_type_effect && (
                    <p className="text-xs text-ink-secondary mt-1.5 leading-relaxed">
                      {verdict.business_type_effect}
                    </p>
                  )}
                </div>
                <div className="sm:text-right">
                  <p className="font-medium text-ink-muted">Confidence</p>
                  <p className="text-lg font-bold text-ink tabular-nums mt-0.5">
                    {Math.round(verdict.confidence * 100)}%
                  </p>
                  <p className="text-[11px] text-ink-muted mt-0.5">
                    {verdict.decision_source === 'RULE_OVERRIDE'
                      ? 'Rule override'
                      : verdict.decision_source === 'CONFIDENCE_GUARDRAIL'
                      ? 'Below 80% — Ask CA'
                      : 'AI + rule checked'}
                  </p>
                </div>
              </div>

              {verdict.override_reason && (
                <div className="p-3 rounded-lg bg-warn-soft border border-warn-border text-xs text-ink flex items-start gap-2">
                  <AlertTriangle className="w-4 h-4 text-warn shrink-0 mt-0.5" />
                  <span>{verdict.override_reason}</span>
                </div>
              )}

              {/* Deterministic Rule Checks */}
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <h4 className="text-xs font-semibold text-ink">Rule checks</h4>
                  <span className="text-[11px] text-ink-muted">
                    GSTIN status lookup: Demo data
                  </span>
                </div>
                <div className="border border-line rounded-lg divide-y divide-line">
                  {verdict.gate_checks.map((chk) => (
                    <div
                      key={chk.id}
                      className="px-3 py-2.5 flex items-start justify-between gap-3 text-xs"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-ink">{chk.label}</p>
                        <p className="text-ink-muted mt-0.5 leading-snug">{chk.detail}</p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold whitespace-nowrap shrink-0 text-[11px] ${
                          chk.status === 'PASS'
                            ? 'text-ok'
                            : chk.status === 'FAIL'
                            ? 'text-err'
                            : chk.status === 'WARN'
                            ? 'text-warn'
                            : 'text-ink-muted'
                        }`}
                      >
                        {chk.status === 'PASS' && <CheckCircle2 className="w-3.5 h-3.5" />}
                        {chk.status === 'FAIL' && <XCircle className="w-3.5 h-3.5" />}
                        {chk.status === 'WARN' && <AlertTriangle className="w-3.5 h-3.5" />}
                        {chk.status}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Line-level Section 17(5) breakdown */}
              {verdict.line_verdicts.length > 0 && (
                <div>
                  <h4 className="text-xs font-semibold text-ink mb-2">Line-by-line review</h4>
                  <div className="border border-line rounded-lg overflow-x-auto">
                    <table className="w-full text-xs border-collapse min-w-[460px]">
                      <thead>
                        <tr className="bg-canvas border-b border-line text-ink-muted">
                          <th className="py-2 px-3 text-left font-medium">#</th>
                          <th className="py-2 px-3 text-left font-medium">Item</th>
                          <th className="py-2 px-3 text-left font-medium whitespace-nowrap">Claimable</th>
                          <th className="py-2 px-3 text-left font-medium whitespace-nowrap">Clause</th>
                          <th className="py-2 px-3 text-right font-medium whitespace-nowrap">At risk</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-line">
                        {verdict.line_verdicts.map((lv) => (
                          <tr key={lv.line_no}>
                            <td className="py-2.5 px-3 tabular-nums text-ink-muted">
                              {lv.line_no}
                            </td>
                            <td className="py-2.5 px-3">
                              <p className="font-medium text-ink">{lv.description}</p>
                              <p className="text-[11px] text-ink-muted mt-0.5">{lv.reason}</p>
                            </td>
                            <td
                              className={`py-2.5 px-3 font-semibold whitespace-nowrap ${
                                lv.itc_claimable === 'YES'
                                  ? 'text-ok'
                                  : lv.itc_claimable === 'NO'
                                  ? 'text-err'
                                  : 'text-warn'
                              }`}
                            >
                              {itcClaimableDisplayLabel(lv.itc_claimable)}
                            </td>
                            <td className="py-2.5 px-3 text-ink-secondary">{lv.clause}</td>
                            <td className="py-2.5 px-3 text-right font-medium tabular-nums text-ink whitespace-nowrap">
                              {formatInrPlain(lv.tax_at_risk_inr)}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}

              {/* Evidence & Notes */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div>
                  <h4 className="font-semibold text-ink mb-1.5">Evidence</h4>
                  <ul className="space-y-1 text-ink-secondary list-disc pl-4 leading-relaxed">
                    {verdict.evidence.length > 0 ? (
                      verdict.evidence.map((item, i) => <li key={i}>{item}</li>)
                    ) : (
                      <li className="text-ink-muted list-none -ml-4">No additional notes.</li>
                    )}
                  </ul>
                </div>
                <div>
                  <h4 className="font-semibold text-ink mb-1.5">Rule &amp; GST notes</h4>
                  <ul className="space-y-1 text-ink-secondary list-disc pl-4 leading-relaxed">
                    {verdict.cbic_or_rule_notes.length > 0 ? (
                      verdict.cbic_or_rule_notes.map((note, i) => <li key={i}>{note}</li>)
                    ) : (
                      <li className="text-ink-muted list-none -ml-4">No circular notes cited.</li>
                    )}
                  </ul>
                </div>
              </div>

              {/* CA Checklist */}
              {checklist.length > 0 && (
                <div className="pt-3 border-t border-line">
                  <div className="flex items-center justify-between mb-2">
                    <h4 className="text-xs font-semibold text-ink">Questions for your CA</h4>
                    <span className="text-[11px] tabular-nums text-ink-muted">
                      {checkedCount}/{checklist.length} done
                    </span>
                  </div>
                  <div className="space-y-1">
                    {checklist.map((item) => (
                      <label
                        key={item.id}
                        className="min-h-[38px] flex items-start gap-2.5 text-xs text-ink-secondary cursor-pointer py-1.5 hover:text-ink"
                      >
                        <input
                          type="checkbox"
                          checked={item.checked}
                          onChange={() => onToggleChecklistItem(item.id)}
                          className="w-4 h-4 mt-0.5 rounded border-line-strong accent-accent cursor-pointer shrink-0"
                        />
                        <span className={item.checked ? 'line-through text-ink-muted' : ''}>
                          {item.text}
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}

              <p className="text-[11px] text-ink-muted pt-2 border-t border-line">
                {verdict.advisory_disclaimer}
              </p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
