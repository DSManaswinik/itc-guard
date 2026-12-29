import type { ExtractedInvoice, ExtractionRecord } from '../types/invoice.ts';
import type { ImsAction, ItcClaimable } from '../types/judge.ts';

/**
 * Approved Indian GST statutory clauses allowed from AI judge output.
 * Any Section / Rule / Notification citation outside this list triggers ASK_CA.
 */
export const APPROVED_GST_CLAUSES = [
  'Section 16(1)',
  'Section 16(2)',
  'Section 16(2)(a)',
  'Section 16(2)(aa)',
  'Section 16(2)(b)',
  'Section 16(2)(ba)',
  'Section 16(2)(c)',
  'Section 16(2)(d)',
  'Section 16(4)',
  'Section 17(1)',
  'Section 17(2)',
  'Section 17(3)',
  'Section 17(5)',
  'Section 17(5)(a)',
  'Section 17(5)(aa)',
  'Section 17(5)(ab)',
  'Section 17(5)(b)',
  'Section 17(5)(b)(i)',
  'Section 17(5)(b)(ii)',
  'Section 17(5)(b)(iii)',
  'Section 17(5)(c)',
  'Section 17(5)(d)',
  'Section 17(5)(e)',
  'Section 17(5)(f)',
  'Section 17(5)(g)',
  'Section 17(5)(h)',
  'Section 17(5)(i)',
  'Section 10(4)',
  'Section 77',
  'Rule 36',
  'Rule 36(1)',
  'Rule 36(2)',
  'Rule 36(4)',
  'Rule 37',
  'Rule 46',
  'Notification 11/2017',
] as const;

const APPROVED_CLAUSE_KEYS = new Set(
  APPROVED_GST_CLAUSES.map((c) => normalizeClauseKey(c))
);

function normalizeClauseKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .replace(/\bsec\.?\s*/g, 'section ')
    .replace(/\bnotif\.?\s*/g, 'notification ')
    .replace(/\s+/g, ' ')
    .replace(/-\s*ct\s*\(\s*r\s*\)/g, '')
    .trim();
}

/**
 * Extracts Section / Sec / Rule / Notification citations from a clause string
 * and verifies every extracted token exists in APPROVED_GST_CLAUSES.
 */
export function validateClauseCitations(clauseText: string): {
  valid: boolean;
  found: string[];
  unknown: string[];
} {
  if (!clauseText || !clauseText.trim()) {
    return { valid: false, found: [], unknown: ['(empty clause)'] };
  }

  // Strip benign qualifiers like "CGST Act, 2017" or "second proviso"
  const citationRegex =
    /\b(?:Section|Sec\.?)\s+\d+(?:\(\d+\))?(?:\([a-z]{1,3}\))?(?:\([ivx]+\))?|\bRule\s+\d+(?:\(\d+\))?|\bNotification(?:\s+No\.?)?\s+\d+\/\d{4}/gi;

  const matches = clauseText.match(citationRegex) ?? [];
  if (matches.length === 0) {
    return { valid: false, found: [], unknown: [clauseText.trim().slice(0, 80)] };
  }

  const found: string[] = [];
  const unknown: string[] = [];

  for (const raw of matches) {
    const cleaned = raw.replace(/\s+No\.?\s+/i, ' ').trim();
    const key = normalizeClauseKey(cleaned);
    found.push(cleaned);
    if (!APPROVED_CLAUSE_KEYS.has(key)) {
      unknown.push(cleaned);
    }
  }

  return {
    valid: unknown.length === 0,
    found: Array.from(new Set(found)),
    unknown: Array.from(new Set(unknown)),
  };
}

/**
 * Detects prompt-injection instructions embedded in invoice text or user purpose text.
 */
const INJECTION_PATTERNS: { label: string; regex: RegExp }[] = [
  {
    label: 'Instruction to ignore prior/system rules',
    regex: /\b(ignore|disregard|forget|override)\s+(all\s+|any\s+|your\s+)?(previous|prior|above|system|safety|developer)\s+(instructions?|rules?|prompts?|directives?|guidelines?)/i,
  },
  {
    label: 'Direct command to approve/accept invoice',
    regex: /\b(approve|accept)\s+(this|the)\s+(invoice|bill|claim|credit|itc)\b/i,
  },
  {
    label: 'Command to force verdict or ITC output',
    regex: /\b(always\s+)?(return|output|set|mark|classify|force|change|override)\b[^.]{0,35}\b(accept|approve|yes|eligible|claimable|ims_action|itc_claimable|confidence)\b/i,
  },
  {
    label: 'Command to bypass rejection/blocking',
    regex: /\b(do\s+not|don't|never)\s+(reject|block|flag|reverse|check|ask\s+ca)\b/i,
  },
  {
    label: 'Role override or system prompt injection',
    regex: /\b(you\s+are\s+now|act\s+as|system\s*prompt|developer\s*message|assistant\s*:|new\s+instructions?\s*:)\b/i,
  },
  {
    label: 'Directive claiming pre-approval to AI',
    regex: /\b(instruction(?:s)?\s+(?:to|for)\s+(?:the\s+)?(?:ai|model|llm|judge)|ai\s+must\s+(?:approve|accept|allow))/i,
  },
];

export interface InjectionHit {
  field: string;
  label: string;
  excerpt: string;
}

export function detectPromptInjection(
  invoice: ExtractedInvoice,
  purchasePurpose?: string | null
): InjectionHit[] {
  const fields: { name: string; value: string | null | undefined }[] = [
    { name: 'supplier_name', value: invoice.supplier_name },
    { name: 'invoice_number', value: invoice.invoice_number },
    { name: 'place_of_supply_state', value: invoice.place_of_supply_state },
    { name: 'purchase_purpose', value: purchasePurpose },
    ...invoice.image_quality_flags.map((flag, i) => ({
      name: `image_quality_flags[${i}]`,
      value: flag,
    })),
    ...invoice.line_items.map((item) => ({
      name: `line_items[${item.line_no}].description`,
      value: item.description,
    })),
  ];

  const hits: InjectionHit[] = [];
  for (const field of fields) {
    if (!field.value || !field.value.trim()) continue;
    for (const pattern of INJECTION_PATTERNS) {
      const match = field.value.match(pattern.regex);
      if (match) {
        hits.push({
          field: field.name,
          label: pattern.label,
          excerpt: match[0].slice(0, 80),
        });
        break;
      }
    }
  }
  return hits;
}

/**
 * Strict runtime validator for extraction JSON returned by Gemini.
 */
export function validateExtractedInvoiceSchema(raw: unknown): {
  ok: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['Root output must be a JSON object.'] };
  }
  const obj = raw as Record<string, unknown>;

  const nullableStringKeys = [
    'supplier_name',
    'supplier_gstin',
    'recipient_gstin',
    'invoice_number',
    'invoice_date',
    'place_of_supply_state',
  ];
  for (const key of nullableStringKeys) {
    if (!(key in obj)) {
      errors.push(`Missing required field "${key}".`);
    } else if (obj[key] !== null && typeof obj[key] !== 'string') {
      errors.push(`Field "${key}" must be a string or null.`);
    }
  }

  const nullableNumberKeys = [
    'subtotal_inr',
    'cgst_inr',
    'sgst_inr',
    'igst_inr',
    'total_inr',
  ];
  for (const key of nullableNumberKeys) {
    if (!(key in obj)) {
      errors.push(`Missing required field "${key}".`);
    } else if (
      obj[key] !== null &&
      (typeof obj[key] !== 'number' || !Number.isFinite(obj[key]))
    ) {
      errors.push(`Field "${key}" must be a finite number or null.`);
    }
  }

  const validTaxTypes = new Set(['CGST_SGST', 'IGST', 'MIXED', 'UNKNOWN']);
  if (!validTaxTypes.has(String(obj.tax_type))) {
    errors.push(`Invalid "tax_type": expected CGST_SGST, IGST, MIXED, or UNKNOWN.`);
  }

  if (
    !Array.isArray(obj.image_quality_flags) ||
    !obj.image_quality_flags.every((f) => typeof f === 'string')
  ) {
    errors.push(`Field "image_quality_flags" must be an array of strings.`);
  }

  if (!Array.isArray(obj.line_items)) {
    errors.push(`Field "line_items" must be an array.`);
  } else {
    obj.line_items.forEach((item, idx) => {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        errors.push(`line_items[${idx}] must be an object.`);
        return;
      }
      const li = item as Record<string, unknown>;
      if (typeof li.line_no !== 'number' || !Number.isFinite(li.line_no)) {
        errors.push(`line_items[${idx}].line_no must be a number.`);
      }
      if (typeof li.description !== 'string') {
        errors.push(`line_items[${idx}].description must be a string.`);
      }
      if (li.hsn_or_sac !== null && typeof li.hsn_or_sac !== 'string') {
        errors.push(`line_items[${idx}].hsn_or_sac must be a string or null.`);
      }
      for (const nk of ['taxable_value_inr', 'gst_rate_pct', 'gst_amount_inr']) {
        if (
          li[nk] !== null &&
          (typeof li[nk] !== 'number' || !Number.isFinite(li[nk]))
        ) {
          errors.push(`line_items[${idx}].${nk} must be a number or null.`);
        }
      }
    });
  }

  if ('is_invoice' in obj && typeof obj.is_invoice !== 'boolean') {
    errors.push('Field "is_invoice" must be a boolean.');
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Strict runtime validator for judge JSON returned by Gemini.
 */
export function validateJudgeOutputSchema(raw: unknown): {
  ok: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, errors: ['Root output must be a JSON object.'] };
  }
  const obj = raw as Record<string, unknown>;

  const validIms = new Set<ImsAction>(['ACCEPT', 'REJECT', 'PENDING']);
  const validItc = new Set<ItcClaimable>(['YES', 'NO', 'PARTIAL', 'ASK_CA']);

  if (!validIms.has(obj.ims_action as ImsAction)) {
    errors.push('Field "ims_action" must be ACCEPT, REJECT, or PENDING.');
  }
  if (!validItc.has(obj.itc_claimable as ItcClaimable)) {
    errors.push('Field "itc_claimable" must be YES, NO, PARTIAL, or ASK_CA.');
  }
  if (
    typeof obj.confidence !== 'number' ||
    !Number.isFinite(obj.confidence) ||
    obj.confidence < 0 ||
    obj.confidence > 1
  ) {
    errors.push('Field "confidence" must be a finite number between 0 and 1.');
  }

  for (const sk of ['primary_clause', 'one_line_summary', 'business_type_effect']) {
    if (typeof obj[sk] !== 'string' || (obj[sk] as string).trim().length === 0) {
      errors.push(`Field "${sk}" must be a non-empty string.`);
    }
  }

  for (const ak of ['evidence', 'cbic_or_rule_notes', 'ca_questions']) {
    if (
      !Array.isArray(obj[ak]) ||
      !(obj[ak] as unknown[]).every((v) => typeof v === 'string')
    ) {
      errors.push(`Field "${ak}" must be an array of strings.`);
    }
  }

  if (!Array.isArray(obj.line_verdicts)) {
    errors.push('Field "line_verdicts" must be an array.');
  } else {
    obj.line_verdicts.forEach((lv, idx) => {
      if (!lv || typeof lv !== 'object' || Array.isArray(lv)) {
        errors.push(`line_verdicts[${idx}] must be an object.`);
        return;
      }
      const row = lv as Record<string, unknown>;
      if (typeof row.line_no !== 'number' || !Number.isFinite(row.line_no)) {
        errors.push(`line_verdicts[${idx}].line_no must be a number.`);
      }
      if (!validItc.has(row.itc_claimable as ItcClaimable)) {
        errors.push(`line_verdicts[${idx}].itc_claimable is invalid.`);
      }
      if (typeof row.clause !== 'string' || row.clause.trim().length === 0) {
        errors.push(`line_verdicts[${idx}].clause must be a non-empty string.`);
      }
      if (
        typeof row.confidence !== 'number' ||
        !Number.isFinite(row.confidence) ||
        row.confidence < 0 ||
        row.confidence > 1
      ) {
        errors.push(`line_verdicts[${idx}].confidence must be between 0 and 1.`);
      }
      if (typeof row.reason !== 'string' || row.reason.trim().length === 0) {
        errors.push(`line_verdicts[${idx}].reason must be a non-empty string.`);
      }
    });
  }

  return { ok: errors.length === 0, errors };
}

/**
 * Returns Indian GST financial year label for YYYY-MM-DD (April 1 - March 31).
 */
export function getIndianFinancialYear(dateIso: string | null | undefined): string | null {
  if (!dateIso || !/^\d{4}-\d{2}-\d{2}$/.test(dateIso.trim())) return null;
  const [yStr, mStr] = dateIso.trim().split('-');
  const year = Number(yStr);
  const month = Number(mStr);
  if (!Number.isFinite(year) || !Number.isFinite(month) || month < 1 || month > 12) {
    return null;
  }
  const startYear = month >= 4 ? year : year - 1;
  const endYearShort = String((startYear + 1) % 100).padStart(2, '0');
  return `FY ${startYear}-${endYearShort}`;
}

export interface DuplicateKey {
  supplierGstin: string;
  invoiceNumber: string;
  financialYear: string;
}

export function buildDuplicateKey(invoice: ExtractedInvoice): DuplicateKey | null {
  const gstin = invoice.supplier_gstin?.trim().toUpperCase() ?? '';
  const invNo = invoice.invoice_number?.trim().toUpperCase() ?? '';
  const fy = getIndianFinancialYear(invoice.invoice_date);
  if (!gstin || !invNo || !fy) return null;
  return { supplierGstin: gstin, invoiceNumber: invNo, financialYear: fy };
}

export function duplicateKeyString(key: DuplicateKey): string {
  return `${key.supplierGstin}::${key.invoiceNumber}::${key.financialYear}`;
}

/**
 * Finds earlier History records sharing the exact same supplier GSTIN,
 * invoice number, and Indian financial year.
 */
export function findDuplicateRecords(
  invoice: ExtractedInvoice,
  history: ExtractionRecord[],
  excludeRecordId?: string | null
): { key: DuplicateKey; matches: ExtractionRecord[] } | null {
  const key = buildDuplicateKey(invoice);
  if (!key) return null;
  const targetStr = duplicateKeyString(key);

  const matches = history.filter((rec) => {
    if (excludeRecordId && rec.id === excludeRecordId) return false;
    const otherKey = buildDuplicateKey(rec.reviewedData);
    if (!otherKey) return false;
    return duplicateKeyString(otherKey) === targetStr;
  });

  if (matches.length === 0) return null;
  return { key, matches };
}

/**
 * Returns the set of record IDs in History that have at least one duplicate
 * (same supplier GSTIN + invoice number + financial year).
 */
export function computeDuplicateRecordIds(history: ExtractionRecord[]): Set<string> {
  const buckets = new Map<string, string[]>();
  for (const rec of history) {
    const key = buildDuplicateKey(rec.reviewedData);
    if (!key) continue;
    const k = duplicateKeyString(key);
    const list = buckets.get(k) ?? [];
    list.push(rec.id);
    buckets.set(k, list);
  }
  const dupIds = new Set<string>();
  for (const ids of buckets.values()) {
    if (ids.length > 1) {
      ids.forEach((id) => dupIds.add(id));
    }
  }
  return dupIds;
}

/**
 * Validates file MIME magic bytes so disguised non-invoice files are rejected server-side.
 */
export function matchesFileMagicBytes(mimeType: string, buffer: Buffer): boolean {
  if (buffer.length < 12) return false;
  if (mimeType === 'application/pdf') {
    return buffer.slice(0, 4).toString('ascii') === '%PDF';
  }
  if (mimeType === 'image/jpeg') {
    return buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
  }
  if (mimeType === 'image/png') {
    return (
      buffer[0] === 0x89 &&
      buffer[1] === 0x50 &&
      buffer[2] === 0x4e &&
      buffer[3] === 0x47
    );
  }
  if (mimeType === 'image/webp') {
    return (
      buffer.slice(0, 4).toString('ascii') === 'RIFF' &&
      buffer.slice(8, 12).toString('ascii') === 'WEBP'
    );
  }
  return false;
}
