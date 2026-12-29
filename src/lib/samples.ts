export interface SampleInvoice {
  id: string;
  label: string;
  demoTag: string;
  caption: string;
  fileName: string;
  mimeType: string;
  imageUrl: string;
}

export const SAMPLE_INVOICES: SampleInvoice[] = [
  {
    id: 'clean-cgst-sgst',
    label: 'DEMO · Clean Scan (Intra-State)',
    demoTag: 'DEMO',
    caption: 'Apex Precision Components · GSTIN 27AABCA1234E1ZB · CGST + SGST',
    fileName: 'apex-precision-apc-0418-demo.jpg',
    mimeType: 'image/jpeg',
    imageUrl: '/src/assets/images/sample_gst_clean_demo_1798441305148.jpg',
  },
  {
    id: 'whatsapp-igst',
    label: 'DEMO · Phone Photo (Annotated)',
    demoTag: 'DEMO',
    caption: 'Shree Balaji Electricals · GSTIN 29BBHCS9012M1ZR · Handwritten note',
    fileName: 'shree-balaji-sbe-882-demo.jpg',
    mimeType: 'image/jpeg',
    imageUrl: '/src/assets/images/sample_gst_whatsapp_demo_1798441309836.jpg',
  },
];

export async function loadImageUrlAsBase64(url: string): Promise<{
  base64Data: string;
  dataUrl: string;
  sizeBytes: number;
  mimeType: string;
}> {
  const res = await fetch(url);
  if (!res.ok) {
    throw new Error(`Could not load sample invoice (${res.status}).`);
  }
  const blob = await res.blob();
  const dataUrl = await blobToDataUrl(blob);
  const commaIdx = dataUrl.indexOf(',');
  const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return {
    base64Data,
    dataUrl,
    sizeBytes: blob.size,
    mimeType: blob.type || 'image/jpeg',
  };
}

export function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file.'));
    reader.readAsDataURL(blob);
  });
}

export async function fileToBase64(file: File): Promise<{
  base64Data: string;
  dataUrl: string;
}> {
  const dataUrl = await blobToDataUrl(file);
  const commaIdx = dataUrl.indexOf(',');
  const base64Data = commaIdx >= 0 ? dataUrl.slice(commaIdx + 1) : dataUrl;
  return { base64Data, dataUrl };
}

export function createThumbnailDataUrl(
  sourceDataUrl: string,
  mimeType: string,
  maxWidth = 320
): Promise<string | null> {
  if (!mimeType.startsWith('image/')) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        const scale = Math.min(1, maxWidth / Math.max(img.width, 1));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(null);
          return;
        }
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', 0.72));
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = sourceDataUrl;
  });
}

export function downloadTextFile(content: string, fileName: string, mimeType: string): void {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
