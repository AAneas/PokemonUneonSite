let canvas: HTMLCanvasElement | null = null;

/**
 * Tells whether the four corners of a loaded image are all opaque: artwork on a see-through background
 * leaves at least one corner empty, so this spots a copy that lost its transparency.
 * Answers false when the pixels cannot be read (image not loaded, or served without CORS headers).
 */
export function hasOpaqueCorners(image: HTMLImageElement): boolean {
  const { naturalWidth: width, naturalHeight: height } = image;
  if (!width || !height) return false;
  try {
    canvas ??= image.ownerDocument.createElement("canvas");
    // Resizing the canvas also clears what the previous image left on it.
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d", { willReadFrequently: true });
    if (!context) return false;
    context.drawImage(image, 0, 0);
    const { data } = context.getImageData(0, 0, width, height);
    const corners = [[0, 0], [width - 1, 0], [0, height - 1], [width - 1, height - 1]];
    return corners.every(([x, y]) => data[(y * width + x) * 4 + 3] === 255);
  } catch {
    return false;
  }
}
