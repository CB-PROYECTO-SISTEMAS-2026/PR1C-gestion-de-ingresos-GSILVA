import type { FaceDetector } from '@mediapipe/tasks-vision';

/**
 * Control de calidad de la fotografía, 100 % en el navegador con MediaPipe (modelo BlazeFace local).
 * NO es reconocimiento facial: no identifica a la persona, no compara rostros y no guarda ni envía
 * vectores biométricos. Solo comprueba que haya un rostro principal, visible, de tamaño suficiente y
 * con luz razonable. La verificación de identidad en el evento sigue siendo humana.
 */
export type FaceCheck = { status: 'idle' | 'checking' | 'ok' | 'invalid' | 'unavailable'; message: string };
export const FACE_REJECTED = 'No se detectó claramente un rostro. Sube una fotografía frontal de tu cara.';
const MAX_BYTES = 5 * 1024 * 1024;

let detector: Promise<FaceDetector> | null = null;
function loadDetector() {
  detector ??= (async () => {
    const { FaceDetector, FilesetResolver } = await import('@mediapipe/tasks-vision');
    const fileset = await FilesetResolver.forVisionTasks('/face/wasm');
    return FaceDetector.createFromOptions(fileset, { baseOptions: { modelAssetPath: '/face/blaze_face_short_range.tflite', delegate: 'CPU' }, runningMode: 'IMAGE', minDetectionConfidence: 0.55 });
  })().catch(error => { detector = null; throw error; });
  return detector;
}

/** Brillo medio (0–255) de una versión reducida de la imagen: detecta fotos casi negras o quemadas. */
function brightness(image: ImageBitmap) {
  const canvas = document.createElement('canvas');
  canvas.width = 48; canvas.height = 48;
  const context = canvas.getContext('2d');
  if (!context) return 128;
  context.drawImage(image, 0, 0, 48, 48);
  const { data } = context.getImageData(0, 0, 48, 48);
  let total = 0;
  for (let i = 0; i < data.length; i += 4) total += 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2];
  return total / (data.length / 4);
}

export async function analyzeFace(file: File): Promise<FaceCheck> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) return { status: 'invalid', message: 'La foto debe ser JPEG, PNG o WEBP.' };
  if (file.size > MAX_BYTES) return { status: 'invalid', message: 'La foto supera 5 MB.' };
  let image: ImageBitmap;
  try { image = await createImageBitmap(file); }
  catch { return { status: 'unavailable', message: 'No se pudo analizar la imagen en este navegador. Asegúrate de que sea una foto frontal y nítida de tu cara.' }; }
  if (Math.min(image.width, image.height) < 240) return { status: 'invalid', message: 'La fotografía es muy pequeña (mínimo 240 × 240 px). Usa una foto más nítida.' };
  const light = brightness(image);
  if (light < 35) return { status: 'invalid', message: 'La fotografía está demasiado oscura. Tómala con buena luz frente a tu cara.' };
  if (light > 240) return { status: 'invalid', message: 'La fotografía está sobreexpuesta. Evita el contraluz y el flash directo.' };
  let faces;
  try { faces = (await loadDetector()).detect(image).detections; }
  catch { return { status: 'unavailable', message: 'La verificación automática no está disponible ahora. El personal verificará tu foto manualmente; usa una foto frontal y reciente.' }; }
  const boxes = faces.map(face => ({ score: face.categories[0]?.score ?? 0, area: (face.boundingBox?.width ?? 0) * (face.boundingBox?.height ?? 0) })).filter(face => face.score >= 0.55).sort((a, b) => b.area - a.area);
  if (!boxes.length) return { status: 'invalid', message: FACE_REJECTED };
  if (boxes.length > 1 && boxes[1].area > boxes[0].area * 0.35) return { status: 'invalid', message: 'Se detectó más de un rostro. La foto debe mostrar solo tu cara.' };
  if (boxes[0].area / (image.width * image.height) < 0.035) return { status: 'invalid', message: 'Tu rostro se ve muy pequeño. Acércate a la cámara y sube una foto frontal.' };
  return { status: 'ok', message: 'Rostro detectado correctamente. Solo se verificó la calidad de la foto.' };
}
