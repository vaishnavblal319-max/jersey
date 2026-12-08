import { renderJerseySvg } from './jerseySvg.js';

function triggerDownload(blobOrUrl, filename) {
  const link = document.createElement('a');
  link.href = blobOrUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
}

export function downloadSvg(kitConfig, side = 'front') {
  const svgString = renderJerseySvg(kitConfig, {
    side,
    uid: `export-${side}`,
    interactive: false,
  });
  const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const slug = (kitConfig.writings.clubName || 'jersey').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  triggerDownload(url, `${slug}-${kitConfig.role}-${side}.svg`);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function downloadPng(kitConfig, side = 'front', width = 920, height = 1040) {
  const svgString = renderJerseySvg(kitConfig, {
    side,
    uid: `png-${side}`,
    interactive: false,
  });
  const svgBlob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(svgBlob);

  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Failed to rasterize SVG jersey.'));
      image.src = url;
    });

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    ctx.drawImage(img, 0, 0, width, height);

    const pngUrl = canvas.toDataURL('image/png');
    const slug = (kitConfig.writings.clubName || 'jersey').toLowerCase().replace(/[^a-z0-9]+/g, '-');
    triggerDownload(pngUrl, `${slug}-${kitConfig.role}-${side}.png`);
  } finally {
    URL.revokeObjectURL(url);
  }
}

export function downloadJson(data, filename = 'kit-techpack.json') {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  triggerDownload(url, filename);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function readImageFileAsDataUrl(file) {
  return new Promise((resolve, reject) => {
    if (!file) {
      reject(new Error('No file selected.'));
      return;
    }
    const allowed = ['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml'];
    if (!allowed.includes(file.type)) {
      reject(new Error('Please upload a PNG, JPG, WebP, or SVG image.'));
      return;
    }
    if (file.size > 400 * 1024) {
      reject(new Error('Image must be under 400 KB.'));
      return;
    }
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read image file.'));
    reader.readAsDataURL(file);
  });
}
