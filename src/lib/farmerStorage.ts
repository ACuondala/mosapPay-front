import { api } from "@/integrations/api/client";

/**
 * Convert a base64 data URL to a Blob for uploading
 */
function dataUrlToBlob(dataUrl: string): Blob {
  const [header, base64] = dataUrl.split(",");
  const mime = header.match(/:(.*?);/)?.[1] || "image/png";
  const binary = atob(base64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime });
}

/**
 * Upload a base64 image to the backend's farmer-media storage.
 * Returns the storage path (not a public URL since the disk is private).
 */
export async function uploadFarmerMedia(
  farmerCode: string,
  category: "photos" | "biometrics",
  key: string,
  dataUrl: string,
): Promise<string> {
  const ext = dataUrl.startsWith("data:image/png") ? "png" : "jpg";
  const path = `${farmerCode}/${category}/${key}.${ext}`;
  const blob = dataUrlToBlob(dataUrl);

  const formData = new FormData();
  formData.append("path", path);
  formData.append("file", blob, `${key}.${ext}`);

  await api.post<{ path: string }>("/media/upload", formData);

  // Return the storage path; use getFarmerMediaSignedUrl when displaying
  return path;
}

/**
 * Get a signed URL for a farmer media file (1 hour expiry).
 */
export async function getFarmerMediaSignedUrl(path: string): Promise<string | null> {
  if (!path) return null;
  try {
    const { signedUrl } = await api.get<{ signedUrl: string | null }>("/media/signed-url", { path });
    return signedUrl;
  } catch {
    return null;
  }
}

/**
 * Upload all photos and biometrics, returning the path map.
 */
export async function uploadAllFarmerMedia(
  farmerCode: string,
  photos: Record<string, string>,
  biometrics: Record<string, string>,
): Promise<{
  photoUrls: Record<string, string>;
  biometricUrls: Record<string, string>;
}> {
  const photoUrls: Record<string, string> = {};
  const biometricUrls: Record<string, string> = {};

  const uploads: Promise<void>[] = [];

  for (const [key, dataUrl] of Object.entries(photos)) {
    if (!dataUrl) continue;
    uploads.push(
      uploadFarmerMedia(farmerCode, "photos", key, dataUrl).then((path) => {
        photoUrls[key] = path;
      }),
    );
  }

  for (const [key, dataUrl] of Object.entries(biometrics)) {
    if (!dataUrl) continue;
    uploads.push(
      uploadFarmerMedia(farmerCode, "biometrics", key, dataUrl).then((path) => {
        biometricUrls[key] = path;
      }),
    );
  }

  await Promise.all(uploads);
  return { photoUrls, biometricUrls };
}
