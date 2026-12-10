/** Lado largo máximo antes de guardar (listas descargan todas las fotos). */
export const PHOTO_LONG_SIDE = 320;
export const PHOTO_JPEG_QUALITY = 0.6;
/** Límite del data-URL final (el backend acepta ~200k; nosotros pedimos 40k). */
export const PHOTO_MAX_DATA_URL_CHARS = 40_000;

export function resizeForLongSide(
  width: number,
  height: number,
  longSide: number = PHOTO_LONG_SIDE,
): { width: number; height: number } | null {
  if (width <= 0 || height <= 0) return { width: longSide, height: longSide };
  const longest = Math.max(width, height);
  if (longest <= longSide) return null;
  const scale = longSide / longest;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

export function isPhotoDataUrlTooHeavy(
  dataUrl: string,
  maxChars: number = PHOTO_MAX_DATA_URL_CHARS,
): boolean {
  return dataUrl.length > maxChars;
}

export async function compressImageToDataUrl(
  uri: string,
  width: number,
  height: number,
): Promise<string> {
  const ImageManipulator = await import("expo-image-manipulator");
  const resize = resizeForLongSide(width, height);
  const result = await ImageManipulator.manipulateAsync(
    uri,
    resize ? [{ resize }] : [],
    {
      compress: PHOTO_JPEG_QUALITY,
      format: ImageManipulator.SaveFormat.JPEG,
      base64: true,
    },
  );
  if (!result.base64) {
    throw new Error("No se pudo comprimir la foto.");
  }
  return `data:image/jpeg;base64,${result.base64}`;
}

export type PickPhotoResult =
  | { ok: true; dataUrl: string }
  | { ok: false; reason: "permission" | "cancel" | "too_heavy" | "failed"; message: string };

async function finishPickedAsset(asset: {
  uri?: string;
  width?: number;
  height?: number;
}): Promise<PickPhotoResult> {
  if (!asset?.uri) {
    return { ok: false, reason: "failed", message: "No se pudo leer la imagen." };
  }
  try {
    const dataUrl = await compressImageToDataUrl(
      asset.uri,
      asset.width || PHOTO_LONG_SIDE,
      asset.height || PHOTO_LONG_SIDE,
    );
    if (isPhotoDataUrlTooHeavy(dataUrl)) {
      return {
        ok: false,
        reason: "too_heavy",
        message: "La foto sigue pesando demasiado. Prueba otra más simple.",
      };
    }
    return { ok: true, dataUrl };
  } catch (error) {
    return {
      ok: false,
      reason: "failed",
      message: error instanceof Error ? error.message : "No se pudo preparar la foto.",
    };
  }
}

/** Galería con recorte 1:1, JPEG 0.6 y tope de 40k caracteres en el data-URL. */
export async function pickCompressedSquarePhoto(): Promise<PickPhotoResult> {
  const ImagePicker = await import("expo-image-picker");
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return { ok: false, reason: "permission", message: "Activa el permiso de fotos." };
  }

  const picked = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    base64: false,
  });
  if (picked.canceled) {
    return { ok: false, reason: "cancel", message: "" };
  }
  return finishPickedAsset(picked.assets[0] ?? {});
}

/** Cámara con recorte 1:1 y la misma compresión que la galería. */
export async function takeCompressedSquarePhoto(): Promise<PickPhotoResult> {
  const ImagePicker = await import("expo-image-picker");
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) {
    return { ok: false, reason: "permission", message: "Activa el permiso de cámara." };
  }

  const picked = await ImagePicker.launchCameraAsync({
    mediaTypes: ["images"],
    allowsEditing: true,
    aspect: [1, 1],
    quality: 1,
    base64: false,
  });
  if (picked.canceled) {
    return { ok: false, reason: "cancel", message: "" };
  }
  return finishPickedAsset(picked.assets[0] ?? {});
}
