import { jsPDF } from 'jspdf';
import { domToCanvas } from 'modern-screenshot';

export interface PdfPageSlice {
  offsetYPx: number;
  sliceHeightPx: number;
  renderedWidthMm: number;
  renderedHeightMm: number;
}

const A4_WIDTH_MM = 210;
const A4_HEIGHT_MM = 297;
const PDF_MARGIN_MM = 10;

/**
 * Splits a full-width rendered DOM canvas into A4 portrait page slices
 * preserving aspect ratio across 1 or more pages.
 */
export function calculateA4PageSlices(
  canvasWidthPx: number,
  canvasHeightPx: number,
  marginMm = PDF_MARGIN_MM,
): PdfPageSlice[] {
  if (canvasWidthPx <= 0 || canvasHeightPx <= 0) {
    return [];
  }

  const printableWidthMm = A4_WIDTH_MM - marginMm * 2;
  const printableHeightMm = A4_HEIGHT_MM - marginMm * 2;
  const maxSliceHeightPx = Math.floor((canvasWidthPx * printableHeightMm) / printableWidthMm);

  if (maxSliceHeightPx <= 0) {
    return [];
  }

  const slices: PdfPageSlice[] = [];
  let offsetY = 0;

  while (offsetY < canvasHeightPx) {
    const sliceHeightPx = Math.min(maxSliceHeightPx, canvasHeightPx - offsetY);
    const renderedHeightMm = (sliceHeightPx * printableWidthMm) / canvasWidthPx;
    slices.push({
      offsetYPx: offsetY,
      sliceHeightPx,
      renderedWidthMm: printableWidthMm,
      renderedHeightMm,
    });
    offsetY += sliceHeightPx;
  }

  return slices;
}

export async function exportElementToPdf(element: HTMLElement, fileName: string): Promise<void> {
  if (typeof document !== 'undefined' && document.fonts?.ready) {
    await document.fonts.ready;
  }

  const canvas = await domToCanvas(element, {
    scale: 2,
    backgroundColor: '#ffffff',
  });

  const slices = calculateA4PageSlices(canvas.width, canvas.height, PDF_MARGIN_MM);
  if (slices.length === 0) {
    throw new Error('محتوای قابل تبدیل برای ساخت فایل PDF یافت نشد.');
  }

  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
    compress: true,
  });

  if (slices.length === 1) {
    const imgData = canvas.toDataURL('image/png');
    pdf.addImage(
      imgData,
      'PNG',
      PDF_MARGIN_MM,
      PDF_MARGIN_MM,
      slices[0].renderedWidthMm,
      slices[0].renderedHeightMm,
      undefined,
      'FAST',
    );
  } else {
    const pageCanvas = document.createElement('canvas');
    const ctx = pageCanvas.getContext('2d');
    if (!ctx) {
      throw new Error('امکان ایجاد بوم ترسیم PDF وجود ندارد.');
    }

    slices.forEach((slice, index) => {
      if (index > 0) {
        pdf.addPage();
      }
      pageCanvas.width = canvas.width;
      pageCanvas.height = slice.sliceHeightPx;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
      ctx.drawImage(
        canvas,
        0,
        slice.offsetYPx,
        canvas.width,
        slice.sliceHeightPx,
        0,
        0,
        canvas.width,
        slice.sliceHeightPx,
      );
      const imgData = pageCanvas.toDataURL('image/png');
      pdf.addImage(
        imgData,
        'PNG',
        PDF_MARGIN_MM,
        PDF_MARGIN_MM,
        slice.renderedWidthMm,
        slice.renderedHeightMm,
        undefined,
        'FAST',
      );
    });
  }

  const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '-');
  const finalName = safeName.toLowerCase().endsWith('.pdf') ? safeName : `${safeName}.pdf`;
  pdf.save(finalName);
}
