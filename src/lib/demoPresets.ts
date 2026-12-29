import type { BusinessType } from '../types/judge';
import cleanSampleImageUrl from '../assets/images/sample_gst_clean_demo_1798441305148.jpg';

export interface DemoPreset {
  id: 'diwali-lunch' | 'cropped-renovation' | 'cancelled-gstin' | 'clean-raw-material';
  title: string;
  outcomeHint: string;
  outcomeTone: 'reject' | 'pending' | 'accept';
  caption: string;
  fileName: string;
  mimeType: string;
  defaultBusinessType: BusinessType;
  sampleImageUrl: string | null;
  renderSpec?: PresetInvoiceSpec;
}

interface PresetInvoiceSpec {
  supplierName: string;
  supplierAddress: string;
  supplierGstin: string;
  recipientName: string;
  recipientGstin: string;
  invoiceNumber: string;
  invoiceDate: string;
  placeOfSupply: string;
  taxType: 'CGST_SGST';
  lineItem: {
    lineNo: number;
    description: string;
    hsnOrSac: string;
    taxableValue: string;
    gstRate: string;
    gstAmount: string;
  };
  subtotal: string;
  cgst: string;
  sgst: string;
  total: string;
  totalWords: string;
  footerNote?: string;
  croppedAndBlurred?: boolean;
}

export const DEMO_PRESETS: DemoPreset[] = [
  {
    id: 'diwali-lunch',
    title: 'Diwali Team Lunch',
    outcomeHint: 'Sec 17(5)(b) · ITC Blocked',
    outcomeTone: 'reject',
    caption: 'Spice Garden Caterers · ₹18,400 + 18% GST · DEMO',
    fileName: 'spice-garden-diwali-lunch-demo.png',
    mimeType: 'image/png',
    defaultBusinessType: 'Manufacturer',
    sampleImageUrl: null,
    renderSpec: {
      supplierName: 'SPICE GARDEN CATERERS',
      supplierAddress: 'Shop 14, Linking Road, Bandra West, Mumbai - 400050, Maharashtra',
      supplierGstin: '27AABCS1429B1ZU',
      recipientName: 'Kaveri Manufacturing Pvt Ltd',
      recipientGstin: '27AADCK5678F1Z9',
      invoiceNumber: 'SG-DEMO-409',
      invoiceDate: '2026-12-10',
      placeOfSupply: 'Maharashtra (27)',
      taxType: 'CGST_SGST',
      lineItem: {
        lineNo: 1,
        description: 'Team lunch - Diwali celebration buffet',
        hsnOrSac: '9963',
        taxableValue: '18,400.00',
        gstRate: '18%',
        gstAmount: '3,312.00',
      },
      subtotal: '18,400.00',
      cgst: '1,656.00',
      sgst: '1,656.00',
      total: '21,712.00',
      totalWords: 'INR Twenty-One Thousand Seven Hundred Twelve Only',
      footerNote: 'DEMO invoice generated for advisory review testing. Computer generated invoice.',
    },
  },
  {
    id: 'cropped-renovation',
    title: 'Cropped Renovation Bill',
    outcomeHint: 'PENDING_CA · Blur Guardrail',
    outcomeTone: 'pending',
    caption: 'Metro Interiors · Blurred & cropped · DEMO',
    fileName: 'metro-interiors-renovation-cropped-demo.png',
    mimeType: 'image/png',
    defaultBusinessType: 'Manufacturer',
    sampleImageUrl: null,
    renderSpec: {
      supplierName: 'METRO INTERIORS',
      supplierAddress: 'Unit 7, MIDC Industrial Estate, Andheri East, Mumbai - 400093',
      supplierGstin: '27AAACM1234E1Z0',
      recipientName: 'Kaveri Manufacturing Pvt Ltd',
      recipientGstin: '27AADCK5678F1Z9',
      invoiceNumber: 'MI-DEMO-77',
      invoiceDate: '2026-12-12',
      placeOfSupply: 'Maharashtra (27)',
      taxType: 'CGST_SGST',
      lineItem: {
        lineNo: 1,
        description: 'Office renovation works - partition and civil finishing',
        hsnOrSac: '9954',
        taxableValue: '80,000.00',
        gstRate: '18%',
        gstAmount: '14,400.00',
      },
      subtotal: '80,000.00',
      cgst: '7,200.00',
      sgst: '7,200.00',
      total: '94,400.00',
      totalWords: 'INR Ninety-Four Thousand Four Hundred Only',
      footerNote: 'Page 1 of 2 — Itemized BOQ & civil work annexure continued on Page 2 (MISSING)',
      croppedAndBlurred: true,
    },
  },
  {
    id: 'cancelled-gstin',
    title: 'Cancelled GSTIN',
    outcomeHint: 'REJECT · Rule Override',
    outcomeTone: 'reject',
    caption: '27AAACC9999C1ZA · Cancelled supplier · DEMO',
    fileName: 'apex-cancelled-traders-demo.png',
    mimeType: 'image/png',
    defaultBusinessType: 'Manufacturer',
    sampleImageUrl: null,
    renderSpec: {
      supplierName: 'APEX CANCELLED TRADERS',
      supplierAddress: 'Plot 22, Bhosari Industrial Area, Pune - 411026, Maharashtra',
      supplierGstin: '27AAACC9999C1ZA',
      recipientName: 'Kaveri Manufacturing Pvt Ltd',
      recipientGstin: '27AADCK5678F1Z9',
      invoiceNumber: 'AC-DEMO-12',
      invoiceDate: '2026-12-15',
      placeOfSupply: 'Maharashtra (27)',
      taxType: 'CGST_SGST',
      lineItem: {
        lineNo: 1,
        description: 'Industrial steel bolts and nuts',
        hsnOrSac: '7318',
        taxableValue: '50,000.00',
        gstRate: '18%',
        gstAmount: '9,000.00',
      },
      subtotal: '50,000.00',
      cgst: '4,500.00',
      sgst: '4,500.00',
      total: '59,000.00',
      totalWords: 'INR Fifty-Nine Thousand Only',
      footerNote: 'DEMO invoice with cancelled registry GSTIN (Demo data).',
    },
  },
  {
    id: 'clean-raw-material',
    title: 'Clean Raw Material',
    outcomeHint: 'Checksum-Valid ACCEPT',
    outcomeTone: 'accept',
    caption: 'Apex Precision · 27AABCA1234E1ZB · DEMO',
    fileName: 'apex-precision-apc-0418-demo.jpg',
    mimeType: 'image/jpeg',
    defaultBusinessType: 'Manufacturer',
    sampleImageUrl: cleanSampleImageUrl,
  },
];

/**
 * Renders a crisp, pixel-accurate DEMO Indian GST tax invoice PNG on canvas so
 * checksum-valid GSTINs are never altered before hitting real POST /api/extract.
 */
export async function renderPresetInvoicePng(spec: PresetInvoiceSpec): Promise<{
  base64Data: string;
  dataUrl: string;
  sizeBytes: number;
  mimeType: string;
}> {
  const width = 960;
  const height = spec.croppedAndBlurred ? 780 : 1080;

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize canvas to render demo invoice.');
  }

  // Background (desk shadow + tilted photo effect for cropped/blurred sample)
  if (spec.croppedAndBlurred) {
    ctx.fillStyle = '#333842';
    ctx.fillRect(0, 0, width, height);
    ctx.save();
    ctx.translate(width / 2, height / 2 + 28);
    ctx.rotate(-0.028);
    ctx.translate(-width / 2, -height / 2);
    ctx.filter = 'blur(0.75px) contrast(0.95)';
    drawPaperInvoice(ctx, spec, 42, 24, width - 84, 920);
    ctx.restore();

    // Subtle uneven camera shadow / vignette across right & bottom edges
    const grad = ctx.createLinearGradient(0, height * 0.55, 0, height);
    grad.addColorStop(0, 'rgba(15, 23, 42, 0)');
    grad.addColorStop(1, 'rgba(15, 23, 42, 0.28)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, width, height);

    // Handwritten margin marker noting cropped photo
    ctx.save();
    ctx.font = 'italic 600 18px Georgia, serif';
    ctx.fillStyle = 'rgba(180, 50, 35, 0.85)';
    ctx.rotate(-0.04);
    ctx.fillText('WhatsApp photo — page 2 missing, cropped bottom!', 64, 742);
    ctx.restore();
  } else {
    ctx.fillStyle = '#F4F5F7';
    ctx.fillRect(0, 0, width, height);
    drawPaperInvoice(ctx, spec, 48, 40, width - 96, height - 80);
  }

  const dataUrl = canvas.toDataURL('image/png');
  const commaIdx = dataUrl.indexOf(',');
  const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  const sizeBytes = Math.round((base64Data.length * 3) / 4);

  return {
    base64Data,
    dataUrl,
    sizeBytes,
    mimeType: 'image/png',
  };
}

function drawPaperInvoice(
  ctx: CanvasRenderingContext2D,
  spec: PresetInvoiceSpec,
  x: number,
  y: number,
  w: number,
  h: number
) {
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(x, y, w, h);
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 2;
  ctx.strokeRect(x, y, w, h);

  const pad = 38;
  const left = x + pad;
  const right = x + w - pad;
  const innerW = right - left;

  // Header band
  let cy = y + 48;
  ctx.fillStyle = '#0E1E36';
  ctx.font = 'bold 14px system-ui, -apple-system, sans-serif';
  ctx.fillText('TAX INVOICE', left, cy);

  // Subtle DEMO stamp
  ctx.save();
  ctx.strokeStyle = '#B45309';
  ctx.lineWidth = 1.5;
  ctx.strokeRect(right - 84, cy - 16, 84, 24);
  ctx.fillStyle = '#B45309';
  ctx.font = 'bold 12px monospace';
  ctx.textAlign = 'center';
  ctx.fillText('DEMO', right - 42, cy);
  ctx.restore();

  cy += 36;
  ctx.fillStyle = '#0E1E36';
  ctx.font = 'bold 28px system-ui, -apple-system, sans-serif';
  ctx.fillText(spec.supplierName, left, cy);

  cy += 24;
  ctx.fillStyle = '#475569';
  ctx.font = '14px system-ui, -apple-system, sans-serif';
  ctx.fillText(spec.supplierAddress, left, cy);

  cy += 26;
  ctx.fillStyle = '#0E1E36';
  ctx.font = 'bold 15px monospace';
  ctx.fillText(`Supplier GSTIN: ${spec.supplierGstin}`, left, cy);

  // Divider
  cy += 22;
  ctx.strokeStyle = '#CBD5E1';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(left, cy);
  ctx.lineTo(right, cy);
  ctx.stroke();

  // Two-column metadata block
  cy += 30;
  const midX = left + innerW * 0.54;

  ctx.fillStyle = '#64748B';
  ctx.font = 'bold 11px system-ui, -apple-system, sans-serif';
  ctx.fillText('BILL TO (RECIPIENT)', left, cy);
  ctx.fillText('INVOICE DETAILS', midX, cy);

  cy += 22;
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 16px system-ui, -apple-system, sans-serif';
  ctx.fillText(spec.recipientName, left, cy);
  ctx.font = '14px monospace';
  ctx.fillText(`Invoice No:  ${spec.invoiceNumber}`, midX, cy);

  cy += 24;
  ctx.fillStyle = '#0F172A';
  ctx.font = 'bold 14px monospace';
  ctx.fillText(`GSTIN: ${spec.recipientGstin}`, left, cy);
  ctx.font = '14px monospace';
  ctx.fillText(`Date:        ${spec.invoiceDate}`, midX, cy);

  cy += 24;
  ctx.fillStyle = '#475569';
  ctx.font = '14px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Place of Supply: ${spec.placeOfSupply}`, left, cy);
  ctx.fillText(`Tax Regime: CGST + SGST`, midX, cy);

  // Line items table
  cy += 38;
  const colX = {
    no: left + 10,
    desc: left + 52,
    hsn: left + 390,
    taxable: left + 510,
    rate: left + 615,
    taxAmt: right - 12,
  };

  ctx.fillStyle = '#0E1E36';
  ctx.fillRect(left, cy, innerW, 38);
  ctx.fillStyle = '#FFFFFF';
  ctx.font = 'bold 12px system-ui, -apple-system, sans-serif';
  ctx.fillText('#', colX.no, cy + 23);
  ctx.fillText('Description of Goods / Services', colX.desc, cy + 23);
  ctx.fillText('HSN / SAC', colX.hsn, cy + 23);
  ctx.textAlign = 'right';
  ctx.fillText('Taxable (INR)', colX.taxable + 65, cy + 23);
  ctx.fillText('GST %', colX.rate + 20, cy + 23);
  ctx.fillText('Tax Amt (INR)', colX.taxAmt, cy + 23);
  ctx.textAlign = 'left';

  // Item row
  cy += 38;
  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(left, cy, innerW, 68);
  ctx.strokeStyle = '#CBD5E1';
  ctx.strokeRect(left, cy, innerW, 68);

  ctx.fillStyle = '#0F172A';
  ctx.font = '14px monospace';
  ctx.fillText(String(spec.lineItem.lineNo), colX.no, cy + 36);

  ctx.font = 'bold 15px system-ui, -apple-system, sans-serif';
  wrapText(ctx, spec.lineItem.description, colX.desc, cy + 30, 320, 20);

  ctx.font = '14px monospace';
  ctx.fillText(spec.lineItem.hsnOrSac, colX.hsn, cy + 36);

  ctx.textAlign = 'right';
  ctx.fillText(spec.lineItem.taxableValue, colX.taxable + 65, cy + 36);
  ctx.fillText(spec.lineItem.gstRate, colX.rate + 20, cy + 36);
  ctx.fillText(spec.lineItem.gstAmount, colX.taxAmt, cy + 36);
  ctx.textAlign = 'left';

  // Totals block
  cy += 108;
  const labelX = right - 260;
  const valX = right - 12;

  const drawTotalRow = (label: string, val: string, bold = false) => {
    ctx.fillStyle = bold ? '#0E1E36' : '#334155';
    ctx.font = bold ? 'bold 17px system-ui, sans-serif' : '14px system-ui, sans-serif';
    ctx.fillText(label, labelX, cy);
    ctx.font = bold ? 'bold 17px monospace' : '14px monospace';
    ctx.textAlign = 'right';
    ctx.fillText(`INR ${val}`, valX, cy);
    ctx.textAlign = 'left';
    cy += bold ? 30 : 26;
  };

  drawTotalRow('Taxable Subtotal', spec.subtotal);
  drawTotalRow('CGST @ 9%', spec.cgst);
  drawTotalRow('SGST @ 9%', spec.sgst);

  cy -= 8;
  ctx.strokeStyle = '#0E1E36';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(labelX, cy);
  ctx.lineTo(right, cy);
  ctx.stroke();
  cy += 26;

  drawTotalRow('Invoice Total', spec.total, true);

  // Amount in words
  cy += 16;
  ctx.fillStyle = '#475569';
  ctx.font = '13px system-ui, -apple-system, sans-serif';
  ctx.fillText(`Amount in words: ${spec.totalWords}`, left, cy);

  // Bank & signature band
  cy += 64;
  ctx.strokeStyle = '#E2E8F0';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(left, cy);
  ctx.lineTo(right, cy);
  ctx.stroke();

  cy += 28;
  ctx.fillStyle = '#64748B';
  ctx.font = '12px system-ui, -apple-system, sans-serif';
  if (spec.footerNote) {
    ctx.fillText(spec.footerNote, left, cy);
  }
  ctx.textAlign = 'right';
  ctx.fillStyle = '#334155';
  ctx.font = 'bold 12px system-ui, sans-serif';
  ctx.fillText(`For ${spec.supplierName}`, right, cy + 40);
  ctx.font = '12px system-ui, sans-serif';
  ctx.fillStyle = '#64748B';
  ctx.fillText('Authorized Signatory', right, cy + 60);
  ctx.textAlign = 'left';
}

function wrapText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
  lineHeight: number
) {
  const words = text.split(' ');
  let line = '';
  let cy = y;
  for (let i = 0; i < words.length; i++) {
    const testLine = line ? `${line} ${words[i]}` : words[i];
    if (ctx.measureText(testLine).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = words[i];
      cy += lineHeight;
    } else {
      line = testLine;
    }
  }
  if (line) {
    ctx.fillText(line, x, cy);
  }
}
