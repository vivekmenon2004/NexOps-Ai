import { ApiRequestError, parseErrorMessage } from "@/lib/auth-api";
import { getPublicApiBaseUrl } from "@/lib/config";

/** Downloads a protected file with the access token and saves it under `filename`. */
export async function downloadFile(
  token: string,
  path: string,
  filename: string
): Promise<void> {
  let response: Response;
  let blob: Blob;
  try {
    response = await fetch(`${getPublicApiBaseUrl()}${path}`, {
      method: "GET",
      headers: { Authorization: `Bearer ${token}` },
      cache: "no-store",
    });
    if (!response.ok) {
      throw new ApiRequestError(
        await parseErrorMessage(response),
        response.status
      );
    }
    blob = await response.blob();
  } catch (error) {
    if (error instanceof ApiRequestError) throw error;
    throw new ApiRequestError(
      "Unable to reach the NexOps AI backend service to download the file.",
      0
    );
  }

  const objectUrl = window.URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(objectUrl);
}
