/**
 * Smart Client-Side File & Image Optimizer
 * Handles high-resolution photos (5MB, 10MB, 20MB+) seamlessly by downscaling
 * to optimal Gemini multimodal resolution (max 2048px) and compressing to high-quality JPEG.
 * This prevents browser payload limits, reduces network latency, and ensures Gemini responds instantly.
 */

export interface OptimizedAttachment {
  name: string;
  mimeType: string;
  data: string; // base64 without data: prefix
  previewUrl?: string;
  size: number;
}

const MAX_FILE_SIZE = 35 * 1024 * 1024; // 35MB max raw file limit
const MAX_DIMENSION = 2048; // Optimal Gemini vision resolution
const JPEG_QUALITY = 0.88;

/**
 * Normalizes common MIME types to ensure Gemini compatibility
 */
export function normalizeMimeType(mime: string, filename: string): string {
  const lowerMime = (mime || '').toLowerCase().trim();
  const ext = (filename.split('.').pop() || '').toLowerCase();

  if (lowerMime === 'image/jpg' || lowerMime === 'image/pjpeg' || ext === 'jpg' || ext === 'jpeg') {
    return 'image/jpeg';
  }
  if (lowerMime === 'image/png' || ext === 'png') {
    return 'image/png';
  }
  if (lowerMime === 'image/webp' || ext === 'webp') {
    return 'image/webp';
  }
  if (lowerMime === 'application/pdf' || ext === 'pdf') {
    return 'application/pdf';
  }
  return lowerMime || 'application/octet-stream';
}

/**
 * Reads and optimizes an image file using an offscreen canvas
 */
async function optimizeImage(file: File): Promise<OptimizedAttachment> {
  return new Promise((resolve, reject) => {
    // SVGs and animated GIFs should not be flattened to JPEG
    const isSvg = file.type === 'image/svg+xml' || file.name.endsWith('.svg');
    const isGif = file.type === 'image/gif' || file.name.endsWith('.gif');

    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      const dataUrl = reader.result as string;

      // For SVG and GIF, keep original vector/frames
      if (isSvg || isGif) {
        const base64 = dataUrl.split(',')[1] || '';
        resolve({
          name: file.name,
          mimeType: normalizeMimeType(file.type, file.name),
          data: base64,
          previewUrl: dataUrl,
          size: file.size,
        });
        return;
      }

      // For Photos (JPEG, PNG, WebP, etc.), optimize resolution & file size
      const img = new Image();
      img.onerror = () => {
        // Fallback to raw base64 if image decoding fails
        const base64 = dataUrl.split(',')[1] || '';
        resolve({
          name: file.name,
          mimeType: normalizeMimeType(file.type, file.name),
          data: base64,
          previewUrl: dataUrl,
          size: file.size,
        });
      };

      img.onload = () => {
        try {
          let { width, height } = img;

          // Scale down if dimensions exceed 2048px
          if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
            if (width > height) {
              height = Math.round((height * MAX_DIMENSION) / width);
              width = MAX_DIMENSION;
            } else {
              width = Math.round((width * MAX_DIMENSION) / height);
              height = MAX_DIMENSION;
            }
          }

          // If image is already smaller than 1.2MB and dimensions are reasonable, preserve as-is
          if (file.size < 1.2 * 1024 * 1024 && width === img.width && height === img.height && file.type) {
            const base64 = dataUrl.split(',')[1] || '';
            resolve({
              name: file.name,
              mimeType: normalizeMimeType(file.type, file.name),
              data: base64,
              previewUrl: dataUrl,
              size: file.size,
            });
            return;
          }

          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d');

          if (!ctx) {
            const base64 = dataUrl.split(',')[1] || '';
            resolve({
              name: file.name,
              mimeType: normalizeMimeType(file.type, file.name),
              data: base64,
              previewUrl: dataUrl,
              size: file.size,
            });
            return;
          }

          // High quality image smoothing
          ctx.imageSmoothingEnabled = true;
          ctx.imageSmoothingQuality = 'high';
          ctx.drawImage(img, 0, 0, width, height);

          // Convert to JPEG for optimal size & compatibility with Gemini vision
          const outputMime = 'image/jpeg';
          const compressedDataUrl = canvas.toDataURL(outputMime, JPEG_QUALITY);
          const base64 = compressedDataUrl.split(',')[1] || '';
          const estimatedSize = Math.round((base64.length * 3) / 4);

          resolve({
            name: file.name,
            mimeType: outputMime,
            data: base64,
            previewUrl: compressedDataUrl,
            size: estimatedSize,
          });
        } catch {
          // If canvas taint or memory error, fallback to raw
          const base64 = dataUrl.split(',')[1] || '';
          resolve({
            name: file.name,
            mimeType: normalizeMimeType(file.type, file.name),
            data: base64,
            previewUrl: dataUrl,
            size: file.size,
          });
        }
      };

      img.src = dataUrl;
    };

    reader.readAsDataURL(file);
  });
}

/**
 * Main attachment processor
 */
export async function processSelectedFile(file: File): Promise<OptimizedAttachment> {
  if (file.size > MAX_FILE_SIZE) {
    throw new Error(`File size (${(file.size / (1024 * 1024)).toFixed(1)}MB) exceeds maximum limit of 35MB.`);
  }

  const isImage = file.type.startsWith('image/') || /\.(jpg|jpeg|png|webp|bmp|gif|svg)$/i.test(file.name);

  if (isImage) {
    return optimizeImage(file);
  }

  // Non-image files (PDF, code, text, CSV, markdown)
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('Failed to read file'));
    reader.onload = () => {
      const dataUrl = reader.result as string;
      const base64 = dataUrl.split(',')[1] || '';
      resolve({
        name: file.name,
        mimeType: normalizeMimeType(file.type, file.name),
        data: base64,
        size: file.size,
      });
    };
    reader.readAsDataURL(file);
  });
}
