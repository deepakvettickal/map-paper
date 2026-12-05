import type { Preset } from "../config/preset";

/** One poster in the shared gallery. */
export interface GalleryItem {
  id: string;
  styleName: string;
  author: string;
  comment: string;
  /** When it joined the gallery, ISO 8601. */
  createdAt: string;
  preset: Preset;
  /** Stored thumbnail. Entries from before thumbnails were stored have none and are rendered. */
  thumbUrl?: string;
}

export interface GallerySubmission {
  styleName: string;
  author: string;
  comment: string;
  preset: Preset;
}

const ENDPOINT = "/api/gallery";

/** Gallery posters, newest first. */
export async function fetchGallery(signal?: AbortSignal): Promise<GalleryItem[]> {
  const res = await fetch(ENDPOINT, { signal });
  if (!res.ok) throw new Error(`The gallery could not be loaded (${res.status})`);
  const { items } = (await res.json()) as { items: GalleryItem[] };
  return items;
}

/** Sends the form with the WebP thumbnail the browser has rendered for the grid. */
export async function submitToGallery(sub: GallerySubmission, thumb: Blob, session: string): Promise<GalleryItem> {
  const body = new FormData();
  body.set("meta", JSON.stringify({ ...sub, session }));
  body.set("thumb", thumb, "thumb.webp");
  const res = await fetch(ENDPOINT, { method: "POST", body });
  if (!res.ok) throw new Error((await res.text()) || `Could not add to the gallery (${res.status})`);
  return (await res.json()) as GalleryItem;
}
