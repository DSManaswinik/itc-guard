export type ImsAction = 'ACCEPT' | 'REJECT' | 'PENDING';

export type ItcClaimable = 'YES' | 'NO' | 'PARTIAL' | 'ASK_CA';

export type DecisionSource =
  | 'RULE_OVERRIDE'
  | 'AI_JUDGED'
  | 'CONFIDENCE_GUARDRAIL';

export type DocumentKind = 'TAX_INVOICE' | 'CREDIT_NOTE' | 'DEBIT_NOTE';

export const BUSINESS_TYPES = [
  'Restaurant/Catering',
  'IT/Services',
  'Coworking/Space rental',
  'Manufacturer',
  'Trader',
  'Transport',
  'Construction',
  'Other',
] as const;

export type BusinessType = (typeof BUSINESS_TYPES)[number];

export type RestaurantFivePercentOption = 'YES' | 'NO' | 'NOT_SURE';

export type GateCheckStatus = 'PASS' | 'FAIL' | 'WARN' | 'UNKNOWN';

export interface GateCheck {
  id: string;
  label: string;
  status: GateCheckStatus;
  detail: string;
  blocks_accept: boolean;
}

export interface LineVerdict {
  line_no: number;
  description: string;
  itc_claimable: ItcClaimable;
  clause: string;
  confidence: number;
  tax_at_risk_inr: number | null;
  reason: string;
}

export interface GstinRegistryStatus {
  gstin: string;
  status: 'ACTIVE' | 'CANCELLED' | 'SUSPENDED' | 'COMPOSITION' | 'UNKNOWN';
  state_code: string | null;
  state_name: string | null;
  trade_note: string;
  source: 'DEMO_DATA' | 'FORMAT_ONLY';
}

export interface JudgeRequest {
  invoice: import('./invoice').ExtractedInvoice;
  business_type: BusinessType;
  purchase_purpose?: string | null;
  restaurant_charges_5pct_no_itc?: RestaurantFivePercentOption | null;
  recipient_state?: string | null;
  payment_date?: string | null;
  is_rcm?: boolean;
  doc_type?: DocumentKind;
}

export interface JudgeResponse {
  // Separated core outputs
  ims_action: ImsAction;
  itc_claimable: ItcClaimable;
  gstr3b_note: string | null;
  confidence: number;
  tax_at_risk_inr: number | null;
  invoice_gst_inr: number | null;
  primary_clause: string;
  evidence: string[];
  cbic_or_rule_notes: string[];
  ca_questions: string[];
  one_line_summary: string;

  // Business context (optional for backward compatibility with older History records)
  business_type?: BusinessType | null;
  purchase_purpose?: string | null;
  restaurant_charges_5pct_no_itc?: RestaurantFivePercentOption | null;
  business_type_effect?: string | null;
  safety_flags?: string[];

  // Deterministic audit & UI support fields
  decision_source: DecisionSource;
  override_reason: string | null;
  cutoff_date: string;
  days_to_14th: number;
  supplier_gstin_status: GstinRegistryStatus | null;
  gate_checks: GateCheck[];
  line_verdicts: LineVerdict[];
  advisory_disclaimer: string;
  judged_at: string;
}

export interface CaChecklistItem {
  id: string;
  text: string;
  checked: boolean;
}

export interface ImsCutoffInfo {
  cutoffDateIso: string;
  daysRemaining: number;
  label: string;
  urgency: 'normal' | 'soon' | 'critical';
}

/**
 * Computes the next 14th-of-the-month GSTR-2B / IMS deemed-acceptance cutoff date.
 */
export function computeImsCutoff(referenceDate: Date = new Date()): ImsCutoffInfo {
  const year = referenceDate.getFullYear();
  const month = referenceDate.getMonth();
  const day = referenceDate.getDate();

  const targetDate =
    day <= 14 ? new Date(year, month, 14) : new Date(year, month + 1, 14);

  const todayStart = new Date(year, month, day);
  const msPerDay = 24 * 60 * 60 * 1000;
  const daysRemaining = Math.max(
    0,
    Math.round((targetDate.getTime() - todayStart.getTime()) / msPerDay)
  );

  const yyyy = targetDate.getFullYear();
  const mm = String(targetDate.getMonth() + 1).padStart(2, '0');
  const dd = String(targetDate.getDate()).padStart(2, '0');
  const cutoffDateIso = `${yyyy}-${mm}-${dd}`;

  const monthLabel = targetDate.toLocaleString('en-IN', { month: 'short' });
  const label =
    daysRemaining === 0
      ? `Today (14 ${monthLabel})`
      : daysRemaining === 1
      ? `1 day left (14 ${monthLabel})`
      : `${daysRemaining} days left (14 ${monthLabel})`;

  const urgency: ImsCutoffInfo['urgency'] =
    daysRemaining <= 3 ? 'critical' : daysRemaining <= 7 ? 'soon' : 'normal';

  return { cutoffDateIso, daysRemaining, label, urgency };
}

export function imsActionDisplayLabel(action: ImsAction): string {
  switch (action) {
    case 'ACCEPT':
      return 'Accept in IMS';
    case 'REJECT':
      return 'Reject in IMS';
    case 'PENDING':
      return 'Pending in IMS';
  }
}

export function itcClaimableDisplayLabel(claimable: ItcClaimable): string {
  switch (claimable) {
    case 'YES':
      return 'Yes';
    case 'NO':
      return 'No';
    case 'PARTIAL':
      return 'Partial';
    case 'ASK_CA':
      return 'Ask CA';
  }
}

export function isAtRiskJudgeResult(j: JudgeResponse | null | undefined): boolean {
  if (!j) return false;
  return (
    j.itc_claimable !== 'YES' ||
    j.ims_action === 'REJECT' ||
    j.ims_action === 'PENDING'
  );
}
