import {
  GST_STATE_CODES,
  computeLineGstAtRisk,
  computeReconciliation,
  roundCurrency,
  type ExtractedInvoice,
} from '../types/invoice.ts';
import {
  computeImsCutoff,
  type DecisionSource,
  type DocumentKind,
  type GateCheck,
  type GstinRegistryStatus,
  type ImsAction,
  type ItcClaimable,
  type LineVerdict,
} from '../types/judge.ts';

const GSTIN_CHARS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ';
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

/**
 * Deterministic demo GSTIN registry — strictly labeled as `DEMO_DATA`.
 * All GSTIN keys below have valid mod-36 check digits.
 * Never misrepresents itself as a live GSTN portal lookup.
 */
const DEMO_GSTIN_REGISTRY: Record<
  string,
  { status: GstinRegistryStatus['status']; trade_note: string }
> = {
  '27AAACC9999C1ZA': {
    status: 'CANCELLED',
    trade_note: 'Demo data: Supplier GSTIN marked CANCELLED prior to invoice date.',
  },
  '27AAACD8888D1ZD': {
    status: 'COMPOSITION',
    trade_note: 'Demo data: Registered under Section 10 Composition Scheme (cannot pass ITC).',
  },
  '29AAACS7777S1Z5': {
    status: 'SUSPENDED',
    trade_note: 'Demo data: Supplier GSTIN currently marked SUSPENDED.',
  },
};

export function validateGstinChecksum(gstin: string): boolean {
  const normalized = gstin.trim().toUpperCase();
  if (!GSTIN_REGEX.test(normalized)) return false;

  let sum = 0;
  for (let i = 0; i < 14; i++) {
    const codePoint = GSTIN_CHARS.indexOf(normalized[i]);
    if (codePoint < 0) return false;
    const factor = i % 2 === 0 ? 1 : 2;
    const product = codePoint * factor;
    sum += Math.floor(product / 36) + (product % 36);
  }
  const checkCodePoint = (36 - (sum % 36)) % 36;
  return GSTIN_CHARS[checkCodePoint] === normalized[14];
}

export function lookupGstinStatusStub(gstin: string | null): GstinRegistryStatus | null {
  if (!gstin || !gstin.trim()) return null;
  const normalized = gstin.trim().toUpperCase();
  const stateCode = normalized.slice(0, 2);
  const stateName = GST_STATE_CODES[stateCode] ?? null;

  const stubEntry = DEMO_GSTIN_REGISTRY[normalized];
  if (stubEntry) {
    return {
      gstin: normalized,
      status: stubEntry.status,
      state_code: stateCode,
      state_name: stateName,
      trade_note: stubEntry.trade_note,
      source: 'DEMO_DATA',
    };
  }

  const formatOk = GSTIN_REGEX.test(normalized);
  return {
    gstin: normalized,
    status: 'UNKNOWN',
    state_code: stateCode,
    state_name: stateName,
    trade_note: formatOk
      ? 'Format valid; GSTIN status lookup uses Demo data (live GSTN portal not connected).'
      : 'Invalid 15-character GSTIN pattern.',
    source: 'FORMAT_ONLY',
  };
}

function normalizeStateToken(value: string | null | undefined): string | null {
  if (!value || !value.trim()) return null;
  const raw = value.trim().toLowerCase();
  const codeMatch = raw.match(/\b([0-3][0-9])\b/);
  if (codeMatch && GST_STATE_CODES[codeMatch[1]]) {
    return GST_STATE_CODES[codeMatch[1]].toLowerCase();
  }
  for (const name of Object.values(GST_STATE_CODES)) {
    if (raw.includes(name.toLowerCase())) {
      return name.toLowerCase();
    }
  }
  return raw.replace(/[^a-z\s&]/g, '').trim() || null;
}

export interface GateEvaluationResult {
  checks: GateCheck[];
  supplierGstinStatus: GstinRegistryStatus | null;
  hardRejectReason: string | null;
  hardRejectClause: string | null;
  pendingBlockReasons: string[];
  invoiceGstTotal: number | null;
  cutoffDateIso: string;
  daysTo14th: number;
}

export function runDeterministicGates(params: {
  invoice: ExtractedInvoice;
  recipientState?: string | null;
  paymentDate?: string | null;
  isRcm?: boolean;
  docType?: DocumentKind;
  referenceDate?: Date;
}): GateEvaluationResult {
  const {
    invoice,
    recipientState,
    paymentDate,
    isRcm = false,
    docType = 'TAX_INVOICE',
    referenceDate = new Date(),
  } = params;

  const checks: GateCheck[] = [];
  const pendingBlockReasons: string[] = [];
  let hardRejectReason: string | null = null;
  let hardRejectClause: string | null = null;

  const cutoff = computeImsCutoff(referenceDate);

  // 1. Compute total printed/derived GST on the invoice
  const lineRisks = invoice.line_items
    .map((item) => computeLineGstAtRisk(item).amount)
    .filter((v): v is number => v !== null);
  const lineRiskSum =
    lineRisks.length > 0 ? roundCurrency(lineRisks.reduce((a, b) => a + b, 0)) : null;

  const hasHeaderTaxes =
    invoice.cgst_inr !== null || invoice.sgst_inr !== null || invoice.igst_inr !== null;
  const headerTaxSum = hasHeaderTaxes
    ? roundCurrency(
        (invoice.cgst_inr ?? 0) + (invoice.sgst_inr ?? 0) + (invoice.igst_inr ?? 0)
      )
    : null;

  const invoiceGstTotal =
    headerTaxSum !== null ? headerTaxSum : lineRiskSum !== null ? lineRiskSum : null;

  // 2. Supplier GSTIN format, mod-36 checksum & Demo data status check
  const supplierGstinStatus = lookupGstinStatusStub(invoice.supplier_gstin);
  if (!invoice.supplier_gstin) {
    checks.push({
      id: 'supplier_gstin',
      label: 'Supplier GSTIN',
      status: 'FAIL',
      detail: 'Missing or unreadable supplier GSTIN. Valid tax invoice requires supplier GSTIN under Sec 16(2)(a).',
      blocks_accept: true,
    });
    pendingBlockReasons.push('Supplier GSTIN is missing or unreadable.');
  } else if (!GSTIN_REGEX.test(invoice.supplier_gstin.trim().toUpperCase())) {
    checks.push({
      id: 'supplier_gstin',
      label: 'Supplier GSTIN',
      status: 'FAIL',
      detail: `Printed value "${invoice.supplier_gstin}" fails 15-character GSTIN format.`,
      blocks_accept: true,
    });
    pendingBlockReasons.push('Supplier GSTIN fails 15-character pattern validation.');
  } else if (supplierGstinStatus?.status === 'CANCELLED') {
    const checksumValid = validateGstinChecksum(invoice.supplier_gstin);
    checks.push({
      id: 'supplier_gstin',
      label: 'Supplier GSTIN & Status (Demo data)',
      status: 'FAIL',
      detail: `${supplierGstinStatus.gstin} — CANCELLED (${supplierGstinStatus.trade_note})${checksumValid ? ' Checksum valid.' : ''}`,
      blocks_accept: true,
    });
    hardRejectReason = `Supplier GSTIN ${supplierGstinStatus.gstin} is CANCELLED in Demo data — confirm the clause with your CA.`;
    hardRejectClause =
      'Sec 16(2)(aa) / Rule 36 — Cancelled supplier registration (confirm the clause with your CA)';
  } else if (supplierGstinStatus?.status === 'COMPOSITION') {
    checks.push({
      id: 'supplier_gstin',
      label: 'Composition Dealer Check (Demo data)',
      status: 'FAIL',
      detail: `${supplierGstinStatus.gstin} — COMPOSITION dealer (${supplierGstinStatus.trade_note})`,
      blocks_accept: true,
    });
    hardRejectReason = `Supplier GSTIN ${supplierGstinStatus.gstin} is a Composition Scheme dealer (Demo data); tax cannot be charged or claimed as ITC.`;
    hardRejectClause = 'Sec 10(4) & Sec 17(5)(e) — Composition taxable person';
  } else if (supplierGstinStatus?.status === 'SUSPENDED') {
    checks.push({
      id: 'supplier_gstin',
      label: 'Supplier GSTIN & Status (Demo data)',
      status: 'WARN',
      detail: `${supplierGstinStatus.gstin} — SUSPENDED (${supplierGstinStatus.trade_note})`,
      blocks_accept: true,
    });
    pendingBlockReasons.push(`Supplier GSTIN ${supplierGstinStatus.gstin} is marked SUSPENDED (Demo data).`);
  } else {
    const checksumValid = validateGstinChecksum(invoice.supplier_gstin);
    checks.push({
      id: 'supplier_gstin',
      label: 'Supplier GSTIN Format & Checksum (Demo data)',
      status: checksumValid ? 'PASS' : 'WARN',
      detail: checksumValid
        ? `Format & mod-36 checksum valid (${supplierGstinStatus?.state_name ?? 'India'}). Status lookup uses Demo data.`
        : 'Format valid, but mod-36 checksum did not match — verify OCR digits against original scan (status lookup uses Demo data).',
      blocks_accept: !checksumValid,
    });
    if (!checksumValid) {
      pendingBlockReasons.push('Supplier GSTIN mod-36 checksum mismatch — confirm no OCR misread.');
    }
  }

  // 3. Recipient GSTIN check
  if (!invoice.recipient_gstin) {
    checks.push({
      id: 'recipient_gstin',
      label: 'Recipient GSTIN',
      status: 'WARN',
      detail: 'Recipient GSTIN not printed or cropped out. Confirm invoice is billed to your registered GSTIN.',
      blocks_accept: true,
    });
    pendingBlockReasons.push('Recipient GSTIN is missing or unreadable on the invoice.');
  } else if (!GSTIN_REGEX.test(invoice.recipient_gstin.trim().toUpperCase())) {
    checks.push({
      id: 'recipient_gstin',
      label: 'Recipient GSTIN',
      status: 'FAIL',
      detail: `Printed value "${invoice.recipient_gstin}" fails 15-character GSTIN format.`,
      blocks_accept: true,
    });
    pendingBlockReasons.push('Recipient GSTIN fails 15-character format check.');
  } else {
    const checksumOk = validateGstinChecksum(invoice.recipient_gstin);
    checks.push({
      id: 'recipient_gstin',
      label: 'Recipient GSTIN',
      status: checksumOk ? 'PASS' : 'WARN',
      detail: checksumOk
        ? `Valid 15-char format & checksum (${GST_STATE_CODES[invoice.recipient_gstin.slice(0, 2)] ?? 'India'}).`
        : 'Format valid, mod-36 checksum mismatch — confirm digits on original invoice.',
      blocks_accept: !checksumOk,
    });
    if (!checksumOk) {
      pendingBlockReasons.push('Recipient GSTIN mod-36 checksum mismatch.');
    }
  }

  // 4. CGST/SGST vs IGST & Place of Supply alignment
  const supplierState = supplierGstinStatus?.state_name?.toLowerCase() ?? null;
  const posState = normalizeStateToken(invoice.place_of_supply_state);
  const recStateFromGstin =
    invoice.recipient_gstin && invoice.recipient_gstin.length >= 2
      ? GST_STATE_CODES[invoice.recipient_gstin.slice(0, 2)]?.toLowerCase() ?? null
      : null;
  const effectivePos = posState ?? normalizeStateToken(recipientState) ?? recStateFromGstin;

  if (invoice.tax_type === 'UNKNOWN') {
    checks.push({
      id: 'tax_type_pos',
      label: 'Tax Type vs Place of Supply',
      status: 'UNKNOWN',
      detail: 'Tax type (CGST+SGST vs IGST) could not be determined from printed fields.',
      blocks_accept: true,
    });
    pendingBlockReasons.push('Tax regime (CGST/SGST vs IGST) is unclear.');
  } else if (invoice.tax_type === 'MIXED') {
    checks.push({
      id: 'tax_type_pos',
      label: 'Tax Type vs Place of Supply',
      status: 'WARN',
      detail: 'Both CGST/SGST and IGST appear on this invoice — unusual single-supply split.',
      blocks_accept: true,
    });
    pendingBlockReasons.push('Invoice shows mixed CGST/SGST and IGST charges.');
  } else if (supplierState && effectivePos) {
    const isIntra = supplierState === effectivePos;
    const taxMatches =
      (isIntra && invoice.tax_type === 'CGST_SGST') ||
      (!isIntra && invoice.tax_type === 'IGST');
    if (taxMatches) {
      checks.push({
        id: 'tax_type_pos',
        label: 'Tax Type vs Place of Supply',
        status: 'PASS',
        detail: isIntra
          ? `Intra-state (${supplierState}) matches CGST + SGST.`
          : `Inter-state (${supplierState} -> ${effectivePos}) matches IGST.`,
        blocks_accept: false,
      });
    } else {
      checks.push({
        id: 'tax_type_pos',
        label: 'Tax Type vs Place of Supply',
        status: 'FAIL',
        detail: isIntra
          ? `Supplier and POS are both ${supplierState}, yet invoice charges ${invoice.tax_type}. Check Sec 77 refund/re-issue.`
          : `Supplier is in ${supplierState} and POS is ${effectivePos}, yet invoice charges ${invoice.tax_type} instead of IGST.`,
        blocks_accept: true,
      });
      pendingBlockReasons.push('Mismatch between CGST/SGST vs IGST and Place of Supply state.');
    }
  } else {
    checks.push({
      id: 'tax_type_pos',
      label: 'Tax Type vs Place of Supply',
      status: 'UNKNOWN',
      detail: `Printed tax type is ${invoice.tax_type}, but supplier state or POS state is missing for cross-check.`,
      blocks_accept: false,
    });
  }

  // 5. Line-item & header arithmetic check
  const recon = computeReconciliation(invoice);
  if (recon.isArithmeticConsistent === true) {
    checks.push({
      id: 'math_check',
      label: 'Line-Item & Tax Math',
      status: 'PASS',
      detail: 'Line taxable values, header subtotal, taxes, and grand total tie within ₹1.00.',
      blocks_accept: false,
    });
  } else if (recon.isArithmeticConsistent === false) {
    const parts: string[] = [];
    if (recon.subtotalVariance !== null && Math.abs(recon.subtotalVariance) > 1) {
      parts.push(`line sum vs subtotal variance ₹${recon.subtotalVariance.toFixed(2)}`);
    }
    if (recon.totalVariance !== null && Math.abs(recon.totalVariance) > 1) {
      parts.push(`computed vs printed total variance ₹${recon.totalVariance.toFixed(2)}`);
    }
    checks.push({
      id: 'math_check',
      label: 'Line-Item & Tax Math',
      status: 'FAIL',
      detail: `Arithmetic mismatch: ${parts.join('; ')}.`,
      blocks_accept: true,
    });
    pendingBlockReasons.push(`Invoice math check failed (${parts.join('; ')}).`);
  } else {
    checks.push({
      id: 'math_check',
      label: 'Line-Item & Tax Math',
      status: 'UNKNOWN',
      detail: 'Insufficient printed totals/subtotals to run complete arithmetic reconciliation.',
      blocks_accept: true,
    });
    pendingBlockReasons.push('Missing printed subtotal or total prevents full math verification.');
  }

  // 6. 180-day payment aging check (Sec 16(2) second proviso)
  if (!invoice.invoice_date) {
    checks.push({
      id: 'payment_180',
      label: '180-Day Payment Rule',
      status: 'UNKNOWN',
      detail: 'Invoice date is null — cannot verify 180-day payment deadline under Sec 16(2).',
      blocks_accept: true,
    });
    pendingBlockReasons.push('Invoice date is unreadable; verify 180-day payment limit manually.');
  } else {
    const invDate = new Date(`${invoice.invoice_date}T00:00:00`);
    const compareDate =
      paymentDate && /^\d{4}-\d{2}-\d{2}$/.test(paymentDate)
        ? new Date(`${paymentDate}T00:00:00`)
        : referenceDate;
    const ageDays = Math.floor(
      (compareDate.getTime() - invDate.getTime()) / (24 * 60 * 60 * 1000)
    );

    if (isRcm) {
      checks.push({
        id: 'payment_180',
        label: '180-Day Payment Rule',
        status: 'PASS',
        detail: 'Marked as Reverse Charge (RCM) — 180-day supplier payment reversal proviso does not apply to RCM.',
        blocks_accept: false,
      });
    } else if (Number.isNaN(ageDays)) {
      checks.push({
        id: 'payment_180',
        label: '180-Day Payment Rule',
        status: 'UNKNOWN',
        detail: 'Could not parse invoice date for 180-day calculation.',
        blocks_accept: true,
      });
    } else if (paymentDate && ageDays > 180) {
      checks.push({
        id: 'payment_180',
        label: '180-Day Payment Rule',
        status: 'FAIL',
        detail: `Payment date is ${ageDays} days after invoice date (>180 days). ITC reversal with interest applies until paid.`,
        blocks_accept: true,
      });
      pendingBlockReasons.push(`Payment exceeds 180 days from invoice date (${ageDays} days).`);
    } else if (!paymentDate && ageDays > 180) {
      checks.push({
        id: 'payment_180',
        label: '180-Day Payment Rule',
        status: 'WARN',
        detail: `Invoice is ${ageDays} days old (>180 days) with no payment date entered. Confirm payment proof before claiming.`,
        blocks_accept: true,
      });
      pendingBlockReasons.push(`Invoice is ${ageDays} days old; confirm supplier payment within 180 days.`);
    } else {
      checks.push({
        id: 'payment_180',
        label: '180-Day Payment Rule',
        status: 'PASS',
        detail: paymentDate
          ? `Paid in ${Math.max(0, ageDays)} days (within 180-day limit).`
          : `Invoice age is ${Math.max(0, ageDays)} days (within 180-day window).`,
        blocks_accept: false,
      });
    }
  }

  // 7. Image quality & completeness gate
  if (invoice.image_quality_flags.length > 0) {
    const severe = invoice.image_quality_flags.some((flag) =>
      /crop|missing page|blur|unread|cut off|illegible|handwritten|pen|annotated/i.test(flag)
    );
    checks.push({
      id: 'image_quality',
      label: 'Document Quality Gate',
      status: 'WARN',
      detail: `${invoice.image_quality_flags.length} flag(s): ${invoice.image_quality_flags.join('; ')}`,
      blocks_accept: severe,
    });
    if (severe) {
      pendingBlockReasons.push('Source document has cropping, blur, or handwritten annotation flags.');
    }
  } else {
    checks.push({
      id: 'image_quality',
      label: 'Document Quality Gate',
      status: 'PASS',
      detail: 'Clean, complete, unannotated source document.',
      blocks_accept: false,
    });
  }

  // 8. Document kind & RCM context note
  if (docType !== 'TAX_INVOICE' || isRcm) {
    checks.push({
      id: 'doc_context',
      label: 'Special Document Context',
      status: 'WARN',
      detail: `${docType === 'CREDIT_NOTE' ? 'Credit Note reduces ITC (opposite sign in IMS).' : docType === 'DEBIT_NOTE' ? 'Debit Note adds supplemental tax value.' : ''}${isRcm ? ' Reverse Charge Mechanism (RCM) marked — verify cash-ledger tax payment prior to claiming ITC.' : ''}`.trim(),
      blocks_accept: docType === 'CREDIT_NOTE' || isRcm,
    });
    if (docType === 'CREDIT_NOTE') {
      pendingBlockReasons.push('Credit Note requires linking to original tax invoice before IMS action.');
    }
    if (isRcm) {
      pendingBlockReasons.push('RCM invoice requires self-invoice / tax-payment challan verification.');
    }
  }

  // 9. IMS 14th GSTR-2B cutoff timer
  checks.push({
    id: 'ims_cutoff',
    label: 'IMS 14th Cutoff Window',
    status: cutoff.urgency === 'critical' ? 'WARN' : 'PASS',
    detail: `GSTR-2B generates on ${cutoff.cutoffDateIso} (${cutoff.label}). Unacted invoices left on "No Action" are deemed accepted.`,
    blocks_accept: false,
  });

  return {
    checks,
    supplierGstinStatus,
    hardRejectReason,
    hardRejectClause,
    pendingBlockReasons,
    invoiceGstTotal,
    cutoffDateIso: cutoff.cutoffDateIso,
    daysTo14th: cutoff.daysRemaining,
  };
}

export function computeAtRiskAmount(params: {
  imsAction: ImsAction;
  itcClaimable: ItcClaimable;
  invoiceGstTotal: number | null;
  lineVerdicts: LineVerdict[];
}): number | null {
  const { imsAction, itcClaimable, invoiceGstTotal, lineVerdicts } = params;
  if (imsAction === 'ACCEPT' && itcClaimable === 'YES') {
    return 0;
  }
  if (itcClaimable === 'PARTIAL' && lineVerdicts.length > 0) {
    const blockedLines = lineVerdicts
      .filter((lv) => lv.itc_claimable !== 'YES' && lv.tax_at_risk_inr !== null)
      .map((lv) => lv.tax_at_risk_inr as number);
    if (blockedLines.length > 0) {
      return roundCurrency(blockedLines.reduce((a, b) => a + b, 0));
    }
  }
  return invoiceGstTotal;
}

export function applyDeterministicOverrides(params: {
  gate: GateEvaluationResult;
  aiImsAction: ImsAction;
  aiItcClaimable: ItcClaimable;
  aiConfidence: number;
  aiPrimaryClause: string;
  aiSummary: string;
  lineVerdicts: LineVerdict[];
}): {
  imsAction: ImsAction;
  itcClaimable: ItcClaimable;
  gstr3bNote: string | null;
  confidence: number;
  primaryClause: string;
  oneLineSummary: string;
  decisionSource: DecisionSource;
  overrideReason: string | null;
} {
  const {
    gate,
    aiImsAction,
    aiItcClaimable,
    aiConfidence,
    aiPrimaryClause,
    aiSummary,
  } = params;
  const clampedConf = Math.max(
    0,
    Math.min(1, Number.isFinite(aiConfidence) ? aiConfidence : 0)
  );

  // 1. Hard deterministic rejection (cancelled / composition supplier GSTIN) -> REJECT + NO
  if (gate.hardRejectReason) {
    return {
      imsAction: 'REJECT',
      itcClaimable: 'NO',
      gstr3bNote: null,
      confidence: Math.max(clampedConf, 0.96),
      primaryClause: gate.hardRejectClause ?? aiPrimaryClause,
      oneLineSummary: `Rule override — Reject in IMS / ITC No: ${gate.hardRejectReason}`,
      decisionSource: 'RULE_OVERRIDE',
      overrideReason: gate.hardRejectReason,
    };
  }

  // 2. Confidence threshold guardrail (< 0.80 -> PENDING + ASK_CA)
  if (clampedConf < 0.8) {
    return {
      imsAction: 'PENDING',
      itcClaimable: 'ASK_CA',
      gstr3bNote: null,
      confidence: clampedConf,
      primaryClause: aiPrimaryClause || 'Pending CA review — below confidence threshold',
      oneLineSummary: `Pending in IMS / Ask CA (confidence ${clampedConf.toFixed(2)} is below 0.80 threshold).`,
      decisionSource: 'CONFIDENCE_GUARDRAIL',
      overrideReason: `AI confidence (${clampedConf.toFixed(2)}) is below the 0.80 threshold.`,
    };
  }

  // 3. Deterministic gate failures prevent claiming ITC cleanly (force PENDING + ASK_CA)
  if (gate.pendingBlockReasons.length > 0) {
    const firstReason = gate.pendingBlockReasons[0];
    return {
      imsAction: 'PENDING',
      itcClaimable: 'ASK_CA',
      gstr3bNote: null,
      confidence: Math.min(clampedConf, 0.78),
      primaryClause: aiPrimaryClause || 'Sec 16(2) / Rule 36 — Verification required',
      oneLineSummary: `Rule override — Pending in IMS / Ask CA: ${firstReason}`,
      decisionSource: 'RULE_OVERRIDE',
      overrideReason: gate.pendingBlockReasons.join(' '),
    };
  }

  // 4. Genuine invoice passing all deterministic checks, blocked under Sec 17(5) -> ACCEPT + NO ("reverse this credit in GSTR-3B")
  if (aiItcClaimable === 'NO') {
    return {
      imsAction: 'ACCEPT',
      itcClaimable: 'NO',
      gstr3bNote: 'Reverse this credit in GSTR-3B',
      confidence: clampedConf,
      primaryClause: aiPrimaryClause,
      oneLineSummary: aiSummary,
      decisionSource: 'AI_JUDGED',
      overrideReason: null,
    };
  }

  // 5. Genuine invoice with mixed eligible & blocked lines -> ACCEPT + PARTIAL
  if (aiItcClaimable === 'PARTIAL') {
    return {
      imsAction: 'ACCEPT',
      itcClaimable: 'PARTIAL',
      gstr3bNote: 'Reverse the blocked portion of this credit in GSTR-3B',
      confidence: clampedConf,
      primaryClause: aiPrimaryClause,
      oneLineSummary: aiSummary,
      decisionSource: 'AI_JUDGED',
      overrideReason: null,
    };
  }

  // 6. Clean invoice with AI returning ACCEPT + YES (and all deterministic gates passed!)
  if (aiItcClaimable === 'YES') {
    return {
      imsAction: aiImsAction === 'REJECT' ? 'REJECT' : 'ACCEPT',
      itcClaimable: aiImsAction === 'REJECT' ? 'NO' : 'YES',
      gstr3bNote: null,
      confidence: clampedConf,
      primaryClause: aiPrimaryClause,
      oneLineSummary: aiSummary,
      decisionSource: 'AI_JUDGED',
      overrideReason: null,
    };
  }

  return {
    imsAction: 'PENDING',
    itcClaimable: 'ASK_CA',
    gstr3bNote: null,
    confidence: clampedConf,
    primaryClause: aiPrimaryClause,
    oneLineSummary: aiSummary,
    decisionSource: 'AI_JUDGED',
    overrideReason: null,
  };
}
