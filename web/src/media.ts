const ALLOWED_PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const MAX_PHOTO_BYTES = 8 * 1024 * 1024;
const MIN_SIDE = 200;
const CROP_SIZE = 640;

export interface PreparedPhoto {
  blob: Blob;
  filename: string;
  previewUrl: string;
  width: number;
  height: number;
  cropped: boolean;
}

function loadImage(file: File): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const image = new Image();
    image.onload = () => {
      URL.revokeObjectURL(url);
      resolve(image);
    };
    image.onerror = () => {
      URL.revokeObjectURL(url);
      reject(new Error('That file could not be read as an image.'));
    };
    image.src = url;
  });
}

/**
 * Validate an uploaded portrait and optionally center-crop it to a square.
 * A square, face-centred crop gives the lip-sync pipeline a predictable canvas.
 */
export async function preparePhoto(file: File, cropSquare = true): Promise<PreparedPhoto> {
  const type = file.type || 'application/octet-stream';
  if (!ALLOWED_PHOTO_TYPES.includes(type)) {
    throw new Error('Photo must be a JPEG, PNG or WebP image.');
  }
  if (file.size > MAX_PHOTO_BYTES) {
    throw new Error('Photo is larger than 8 MB. Choose a smaller image.');
  }
  const image = await loadImage(file);
  const width = image.naturalWidth;
  const height = image.naturalHeight;
  if (Math.min(width, height) < MIN_SIDE) {
    throw new Error(`Photo is too small (${width}×${height}). Use at least ${MIN_SIDE}×${MIN_SIDE} pixels.`);
  }
  if (!cropSquare) {
    return {
      blob: file,
      filename: file.name || 'photo.jpg',
      previewUrl: URL.createObjectURL(file),
      width,
      height,
      cropped: false,
    };
  }
  const side = Math.min(width, height);
  const sourceX = Math.round((width - side) / 2);
  const sourceY = Math.round((height - side) / 2);
  const canvas = document.createElement('canvas');
  canvas.width = CROP_SIZE;
  canvas.height = CROP_SIZE;
  const context = canvas.getContext('2d');
  if (!context) throw new Error('Your browser could not crop this image.');
  context.drawImage(image, sourceX, sourceY, side, side, 0, 0, CROP_SIZE, CROP_SIZE);
  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => (result ? resolve(result) : reject(new Error('Could not prepare the photo.'))),
      'image/jpeg',
      0.9,
    );
  });
  return {
    blob,
    filename: 'photo.jpg',
    previewUrl: URL.createObjectURL(blob),
    width: CROP_SIZE,
    height: CROP_SIZE,
    cropped: true,
  };
}
