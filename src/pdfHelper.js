import * as pdfjsLib from 'pdfjs-dist';
import pdfWorker from 'pdfjs-dist/build/pdf.worker.mjs?url';

pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorker;

export async function extractTextFromPDF(file) {
  const buffer = await file.arrayBuffer();
  const pdf = await pdfjsLib.getDocument({ data: buffer }).promise;
  let lines = [];

  for (let i = 1; i <= pdf.numPages; i++) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    let currentLine = '';
    let lastY = null;
    let lastEndX = null;

    for (const item of content.items) {
      const str = item.str;
      if (!str) continue;
      const x = item.transform[4];
      const y = Math.round(item.transform[5]);
      const width = item.width || 0;
      const gap = lastEndX !== null ? x - lastEndX : 0;

      if (lastY !== null && (Math.abs(y - lastY) > 4 || gap > 35)) {
        if (currentLine.trim()) lines.push(currentLine.trim());
        currentLine = str;
      } else {
        const needsSpace = currentLine && !currentLine.endsWith(' ') && !str.startsWith(' ') && gap > 1.5;
        currentLine += (needsSpace ? ' ' : '') + str;
      }
      lastY = y;
      lastEndX = x + width;
    }
    if (currentLine.trim()) lines.push(currentLine.trim());
  }

  return lines
    .join('\n')
    .replace(/\b([a-z]{2,}(?:ff|ffi|ffl|f|fi|fl))\s+([a-z]{1,})\b/gi, '$1$2')
    .replace(/\b(f|fi|fl)\s+(or|rom|irst|ind|ile|ield|ill|ix|ull|orm|act|ail|acilitates|eature)\b/gi, '$1$2');
}
