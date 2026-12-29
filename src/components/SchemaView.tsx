import { useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { STRICT_EXTRACTION_SCHEMA_DOC } from '../types/invoice';

interface SchemaViewProps {
  onNotify: (message: string) => void;
}

export function SchemaView({ onNotify }: SchemaViewProps) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(STRICT_EXTRACTION_SCHEMA_DOC);
      setCopied(true);
      onNotify('Copied extraction schema to clipboard.');
      setTimeout(() => setCopied(false), 1800);
    } catch {
      onNotify('Clipboard copy failed.');
    }
  };

  return (
    <div className="max-w-4xl space-y-6">
      <div>
        <h1 className="text-xl font-semibold text-ink tracking-tight">
          Extraction Schema & Rules
        </h1>
        <p className="text-sm text-ink-secondary mt-1.5 leading-relaxed max-w-2xl">
          ITC Guard extracts structured header and line-item data from Indian GST invoices for
          advisory Invoice Management System (IMS) review.
        </p>
      </div>

      {/* Rules grid */}
      <div className="bg-surface border border-line rounded-xl divide-y divide-line">
        {[
          {
            title: '01. Zero fabrication',
            body: 'GSTINs, invoice dates, HSN/SAC codes, and tax amounts are never guessed or filled in. If a field is unreadable, cropped, or absent on the source document, it is returned as null.',
          },
          {
            title: '02. Exact printed currency',
            body: 'Printed INR values are preserved verbatim. Per-line gst_at_risk_inr is calculated only when the line-level tax amount is printed or both taxable value and GST rate percentage are visibly present; otherwise it remains null.',
          },
          {
            title: '03. Source quality flagging',
            body: 'WhatsApp or smartphone photographs with blur, tilt, low contrast, shadows, creases, cropping, missing pages, or handwritten pen annotations are recorded explicitly inside image_quality_flags.',
          },
          {
            title: '04. Advisory boundary',
            body: 'This extraction module performs transcription and arithmetic cross-checking only. It does not determine Input Tax Credit (ITC) eligibility or recommend an IMS action.',
          },
        ].map((rule) => (
          <div key={rule.title} className="p-5 grid grid-cols-1 md:grid-cols-12 gap-2 md:gap-6">
            <h2 className="md:col-span-4 text-sm font-semibold text-ink">{rule.title}</h2>
            <p className="md:col-span-8 text-xs text-ink-secondary leading-relaxed">{rule.body}</p>
          </div>
        ))}
      </div>

      {/* Schema contract */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3 border-b border-line bg-canvas/60">
          <h2 className="text-xs font-semibold text-ink">Output JSON Schema</h2>
          <button
            type="button"
            onClick={handleCopy}
            className="inline-flex items-center gap-1.5 px-2.5 py-1 text-xs font-medium text-ink-secondary hover:text-ink border border-line bg-surface rounded-md hover:bg-surface-muted transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? <Check className="w-3.5 h-3.5 text-ok" /> : <Copy className="w-3.5 h-3.5" />}
            {copied ? 'Copied' : 'Copy Schema'}
          </button>
        </div>
        <pre className="p-5 font-mono text-xs text-ink overflow-x-auto leading-[1.65] tabular-nums">
          <code>{STRICT_EXTRACTION_SCHEMA_DOC}</code>
        </pre>
      </div>

      {/* Judge Contract */}
      <div className="bg-surface border border-line rounded-xl overflow-hidden">
        <div className="px-5 py-3 border-b border-line bg-canvas/60">
          <h2 className="text-xs font-semibold text-ink">
            IMS Eligibility Judge Contract (`POST /api/judge`)
          </h2>
        </div>
        <div className="p-5 space-y-3 text-xs text-ink-secondary leading-relaxed">
          <p>
            Separates <strong className="text-ink">ims_action</strong> (<span className="font-mono">ACCEPT | REJECT | PENDING</span>)
            from <strong className="text-ink">itc_claimable</strong> (<span className="font-mono">YES | NO | PARTIAL | ASK_CA</span>).
            A genuine supplier invoice blocked under Section 17(5) returns{' '}
            <span className="font-mono">ACCEPT</span> + <span className="font-mono">NO</span> with
            the note &ldquo;Reverse this credit in GSTR-3B&rdquo;. Cancelled or composition GSTINs
            trigger a hard <span className="font-mono">REJECT</span> +{' '}
            <span className="font-mono">NO</span> override; failed checks or confidence below{' '}
            <span className="font-mono">0.80</span> return <span className="font-mono">PENDING</span>{' '}
            + <span className="font-mono">ASK_CA</span>.
          </p>
          <pre className="p-4 bg-canvas border border-line rounded-lg font-mono text-xs text-ink overflow-x-auto leading-[1.6]">
            <code>{`{
  "ims_action": "ACCEPT" | "REJECT" | "PENDING",
  "itc_claimable": "YES" | "NO" | "PARTIAL" | "ASK_CA",
  "gstr3b_note": string | null,
  "confidence": number,
  "tax_at_risk_inr": number | null,
  "invoice_gst_inr": number | null,
  "primary_clause": string,
  "evidence": string[],
  "cbic_or_rule_notes": string[],
  "ca_questions": string[],
  "one_line_summary": string
}`}</code>
          </pre>
          <p className="text-[11px] text-ink-muted">
            GSTIN status lookup uses <strong className="text-ink">Demo data</strong> (not a live
            GSTN portal lookup). Checksum-valid DEMO GSTINs:{' '}
            <span className="font-mono">27AAACC9999C1ZA</span> (Cancelled),{' '}
            <span className="font-mono">27AAACD8888D1ZD</span> (Composition),{' '}
            <span className="font-mono">29AAACS7777S1Z5</span> (Suspended).
          </p>
        </div>
      </div>
    </div>
  );
}
