export type TaxType = 'CGST_SGST' | 'IGST' | 'MIXED' | 'UNKNOWN';

export interface InvoiceLineItem {
  line_no: number;
  description: string;
  hsn_or_sac: string | null;
  taxable_value_inr: number | null;
  gst_rate_pct: number | null;
  gst_amount_inr: number | null;
}

export interface ExtractedInvoice {
  supplier_name: string | null;
  supplier_gstin: string | null;
  recipient_gstin: string | null;
  invoice_number: string | null;
  invoice_date: string | null;
  place_of_supply_state: string | null;
  tax_type: TaxType;
  subtotal_inr: number | null;
  cgst_inr: number | null;
  sgst_inr: number | null;
  igst_inr: number | null;
  total_inr: number | null;
  image_quality_flags: string[];
  line_items: InvoiceLineItem[];
}

export interface EnrichedLineItem extends InvoiceLineItem {
  gst_at_risk_inr: number | null;
  gst_at_risk_source: 'printed' | 'computed_from_rate' | 'unavailable';
}

export interface EnrichedInvoice extends Omit<ExtractedInvoice, 'line_items'> {
  line_items: EnrichedLineItem[];
  total_gst_at_risk_inr: number | null;
}

export interface ExtractionRecord {
  id: string;
  fileName: string;
  mimeType: string;
  fileSizeBytes: number;
  extractedAt: string;
  thumbnailDataUrl: string | null;
  sampleImageUrl: string | null;
  rawData: ExtractedInvoice;
  reviewedData: ExtractedInvoice;
  hasManualEdits: boolean;
  isRcm?: boolean;
  judgeResult?: import('./judge').JudgeResponse | null;
  caChecklist?: import('./judge').CaChecklistItem[];
}

export interface ReconciliationSummary {
  lineTaxableSum: number | null;
  subtotalVariance: number | null;
  headerTaxSum: number | null;
  computedTotal: number | null;
  totalVariance: number | null;
  lineGstAtRiskSum: number | null;
  allLinesHaveRisk: boolean;
  isArithmeticConsistent: boolean | null;
}

export const GST_STATE_CODES: Record<string, string> = {
  '01': 'Jammu & Kashmir',
  '02': 'Himachal Pradesh',
  '03': 'Punjab',
  '04': 'Chandigarh',
  '05': 'Uttarakhand',
  '06': 'Haryana',
  '07': 'Delhi',
  '08': 'Rajasthan',
  '09': 'Uttar Pradesh',
  '10': 'Bihar',
  '11': 'Sikkim',
  '12': 'Arunachal Pradesh',
  '13': 'Nagaland',
  '14': 'Manipur',
  '15': 'Mizoram',
  '16': 'Tripura',
  '17': 'Meghalaya',
  '18': 'Assam',
  '19': 'West Bengal',
  '20': 'Jharkhand',
  '21': 'Odisha',
  '22': 'Chhattisgarh',
  '23': 'Madhya Pradesh',
  '24': 'Gujarat',
  '26': 'Dadra & Nagar Haveli and Daman & Diu',
  '27': 'Maharashtra',
  '28': 'Andhra Pradesh (Old)',
  '29': 'Karnataka',
  '30': 'Goa',
  '31': 'Lakshadweep',
  '32': 'Kerala',
  '33': 'Tamil Nadu',
  '34': 'Puducherry',
  '35': 'Andaman & Nicobar Islands',
  '36': 'Telangana',
  '37': 'Andhra Pradesh',
  '38': 'Ladakh',
};

const GSTIN_PATTERN = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

export function checkGstinFormat(gstin: string | null): {
  status: 'missing' | 'valid_format' | 'invalid_format';
  stateName: string | null;
  note: string;
} {
  if (!gstin || !gstin.trim()) {
    return { status: 'missing', stateName: null, note: 'Not visible on document' };
  }
  const normalized = gstin.trim().toUpperCase();
  if (!GSTIN_PATTERN.test(normalized)) {
    return {
      status: 'invalid_format',
      stateName: null,
      note: 'Does not match 15-char GSTIN pattern',
    };
  }
  const stateCode = normalized.slice(0, 2);
  const stateName = GST_STATE_CODES[stateCode] ?? null;
  return {
    status: 'valid_format',
    stateName,
    note: stateName ? `Format OK · ${stateName} (${stateCode})` : `Format OK · State code ${stateCode}`,
  };
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function computeLineGstAtRisk(item: InvoiceLineItem): {
  amount: number | null;
  source: 'printed' | 'computed_from_rate' | 'unavailable';
} {
  if (typeof item.gst_amount_inr === 'number' && Number.isFinite(item.gst_amount_inr)) {
    return { amount: roundCurrency(item.gst_amount_inr), source: 'printed' };
  }
  if (
    typeof item.taxable_value_inr === 'number' &&
    Number.isFinite(item.taxable_value_inr) &&
    typeof item.gst_rate_pct === 'number' &&
    Number.isFinite(item.gst_rate_pct)
  ) {
    return {
      amount: roundCurrency((item.taxable_value_inr * item.gst_rate_pct) / 100),
      source: 'computed_from_rate',
    };
  }
  return { amount: null, source: 'unavailable' };
}

export function buildEnrichedInvoice(inv: ExtractedInvoice): EnrichedInvoice {
  const enrichedItems: EnrichedLineItem[] = inv.line_items.map((item) => {
    const risk = computeLineGstAtRisk(item);
    return {
      ...item,
      gst_at_risk_inr: risk.amount,
      gst_at_risk_source: risk.source,
    };
  });

  const knownRisks = enrichedItems
    .map((i) => i.gst_at_risk_inr)
    .filter((v): v is number => typeof v === 'number');

  const totalGstAtRisk =
    knownRisks.length > 0 ? roundCurrency(knownRisks.reduce((a, b) => a + b, 0)) : null;

  return {
    ...inv,
    line_items: enrichedItems,
    total_gst_at_risk_inr: totalGstAtRisk,
  };
}

export function computeReconciliation(inv: ExtractedInvoice): ReconciliationSummary {
  const taxableValues = inv.line_items
    .map((i) => i.taxable_value_inr)
    .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));

  const lineTaxableSum =
    taxableValues.length > 0 && taxableValues.length === inv.line_items.length
      ? roundCurrency(taxableValues.reduce((a, b) => a + b, 0))
      : null;

  const subtotalVariance =
    lineTaxableSum !== null && inv.subtotal_inr !== null
      ? roundCurrency(lineTaxableSum - inv.subtotal_inr)
      : null;

  const hasAnyTax = inv.cgst_inr !== null || inv.sgst_inr !== null || inv.igst_inr !== null;
  const headerTaxSum = hasAnyTax
    ? roundCurrency((inv.cgst_inr ?? 0) + (inv.sgst_inr ?? 0) + (inv.igst_inr ?? 0))
    : null;

  const computedTotal =
    inv.subtotal_inr !== null && headerTaxSum !== null
      ? roundCurrency(inv.subtotal_inr + headerTaxSum)
      : null;

  const totalVariance =
    computedTotal !== null && inv.total_inr !== null
      ? roundCurrency(computedTotal - inv.total_inr)
      : null;

  const lineRisks = inv.line_items.map((i) => computeLineGstAtRisk(i).amount);
  const validRisks = lineRisks.filter((v): v is number => v !== null);
  const lineGstAtRiskSum =
    validRisks.length > 0 ? roundCurrency(validRisks.reduce((a, b) => a + b, 0)) : null;
  const allLinesHaveRisk = inv.line_items.length > 0 && validRisks.length === inv.line_items.length;

  let isArithmeticConsistent: boolean | null = null;
  if (totalVariance !== null || subtotalVariance !== null) {
    const totalOk = totalVariance === null || Math.abs(totalVariance) <= 1;
    const subOk = subtotalVariance === null || Math.abs(subtotalVariance) <= 1;
    isArithmeticConsistent = totalOk && subOk;
  }

  return {
    lineTaxableSum,
    subtotalVariance,
    headerTaxSum,
    computedTotal,
    totalVariance,
    lineGstAtRiskSum,
    allLinesHaveRisk,
    isArithmeticConsistent,
  };
}

export function formatInr(amount: number | null, showSymbol = false): string {
  if (amount === null || !Number.isFinite(amount)) return 'null';
  const formatted = new Intl.NumberFormat('en-IN', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
  return showSymbol ? `₹${formatted}` : formatted;
}

export function formatFileSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

export function taxTypeLabel(taxType: TaxType): string {
  switch (taxType) {
    case 'CGST_SGST':
      return 'CGST + SGST';
    case 'IGST':
      return 'IGST';
    case 'MIXED':
      return 'Mixed';
    case 'UNKNOWN':
    default:
      return 'Unknown';
  }
}

export function csvCell(value: string | number | null | undefined): string {
  if (value === null || value === undefined) return '';
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildInvoiceCsv(records: { fileName: string; data: ExtractedInvoice }[]): string {
  const headers = [
    'file_name',
    'supplier_name',
    'supplier_gstin',
    'recipient_gstin',
    'invoice_number',
    'invoice_date',
    'place_of_supply_state',
    'tax_type',
    'subtotal_inr',
    'cgst_inr',
    'sgst_inr',
    'igst_inr',
    'total_inr',
    'image_quality_flags',
    'line_no',
    'description',
    'hsn_or_sac',
    'taxable_value_inr',
    'gst_rate_pct',
    'gst_amount_inr',
    'gst_at_risk_inr',
    'gst_at_risk_source',
  ];

  const rows: string[] = [headers.join(',')];

  for (const rec of records) {
    const d = rec.data;
    const flags = d.image_quality_flags.join('; ');
    if (d.line_items.length === 0) {
      rows.push(
        [
          rec.fileName,
          d.supplier_name,
          d.supplier_gstin,
          d.recipient_gstin,
          d.invoice_number,
          d.invoice_date,
          d.place_of_supply_state,
          d.tax_type,
          d.subtotal_inr,
          d.cgst_inr,
          d.sgst_inr,
          d.igst_inr,
          d.total_inr,
          flags,
          '',
          '',
          '',
          '',
          '',
          '',
          '',
          '',
        ]
          .map(csvCell)
          .join(',')
      );
    } else {
      for (const item of d.line_items) {
        const risk = computeLineGstAtRisk(item);
        rows.push(
          [
            rec.fileName,
            d.supplier_name,
            d.supplier_gstin,
            d.recipient_gstin,
            d.invoice_number,
            d.invoice_date,
            d.place_of_supply_state,
            d.tax_type,
            d.subtotal_inr,
            d.cgst_inr,
            d.sgst_inr,
            d.igst_inr,
            d.total_inr,
            flags,
            item.line_no,
            item.description,
            item.hsn_or_sac,
            item.taxable_value_inr,
            item.gst_rate_pct,
            item.gst_amount_inr,
            risk.amount,
            risk.source,
          ]
            .map(csvCell)
            .join(',')
        );
      }
    }
  }

  return rows.join('\n');
}

export const STRICT_EXTRACTION_SCHEMA_DOC = `{
  "supplier_name": string | null,
  "supplier_gstin": string | null,
  "recipient_gstin": string | null,
  "invoice_number": string | null,
  "invoice_date": "YYYY-MM-DD" | null,
  "place_of_supply_state": string | null,
  "tax_type": "CGST_SGST" | "IGST" | "MIXED" | "UNKNOWN",
  "subtotal_inr": number | null,
  "cgst_inr": number | null,
  "sgst_inr": number | null,
  "igst_inr": number | null,
  "total_inr": number | null,
  "image_quality_flags": string[],
  "line_items": [
    {
      "line_no": number,
      "description": string,
      "hsn_or_sac": string | null,
      "taxable_value_inr": number | null,
      "gst_rate_pct": number | null,
      "gst_amount_inr": number | null
    }
  ]
}`;
