/**
 * Client-only: render the first pages of a PDF (the patient's "Save as PDF" parchi) to canvases so
 * the follow-up QR can be decoded. pdf.js is loaded with a dynamic import() so it never reaches
 * the server bundle or the first page load.
 */

const MAX_PAGES = 3;
const TARGET_LONG_SIDE = 3000;

function crop(src: HTMLCanvasElement, x: number, y: number, w: number, h: number): HTMLCanvasElement {
  const out = document.createElement("canvas");
  out.width = Math.max(1, Math.round(w));
  out.height = Math.max(1, Math.round(h));
  out.getContext("2d")?.drawImage(src, x, y, w, h, 0, 0, out.width, out.height);
  return out;
}

/**
 * Returns, for each of the first 3 pages (page 1 first): the top-right and bottom-right quarters,
 * the top and bottom halves, then the full page. The follow-up QR is in the header at the top
 * right and the family QR is at the bottom, so the crops are the likeliest hits. Throws if
 * the file is not a readable PDF; callers wrap it in try/catch.
 */
export async function pdfPageCanvases(file: Blob): Promise<HTMLCanvasElement[]> {
  const pdfjs = await import("pdfjs-dist");
  pdfjs.GlobalWorkerOptions.workerSrc = new URL(
    "pdfjs-dist/build/pdf.worker.min.mjs",
    import.meta.url,
  ).toString();

  const data = new Uint8Array(await file.arrayBuffer());
  const task = pdfjs.getDocument({ data });
  const out: HTMLCanvasElement[] = [];
  try {
    const doc = await task.promise;
    const pages = Math.min(doc.numPages, MAX_PAGES);
    for (let n = 1; n <= pages; n++) {
      const page = await doc.getPage(n);
      try {
        const base = page.getViewport({ scale: 1 });
        const scale = TARGET_LONG_SIDE / Math.max(base.width, base.height);
        const viewport = page.getViewport({ scale });
        const canvas = document.createElement("canvas");
        canvas.width = Math.ceil(viewport.width);
        canvas.height = Math.ceil(viewport.height);
        await page.render({ canvas, viewport }).promise;
        const { width: w, height: h } = canvas;
        out.push(
          crop(canvas, w / 2, 0, w / 2, h / 2),
          crop(canvas, w / 2, h / 2, w / 2, h / 2),
          crop(canvas, 0, 0, w, h / 2),
          crop(canvas, 0, h / 2, w, h / 2),
          canvas,
        );
      } finally {
        page.cleanup();
      }
    }
  } finally {
    await task.destroy();
  }
  return out;
}
