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
  /** Set on your own posters that are not approved yet; only you see them. */
  pending?: boolean;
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

/**
 * Your own posters waiting for approval, kept in this browser so they stay visible to
 * you after a reload. Each is dropped once it shows up in the approved list.
 */
const MINE = "map-paper:my-gallery";
const MAX_MINE = 20;

export function myPending(): GalleryItem[] {
  try {
    return JSON.parse(localStorage.getItem(MINE) ?? "[]") as GalleryItem[];
  } catch {
    return [];
  }
}

export function rememberMine(item: GalleryItem) {
  const mine = [item, ...myPending().filter((i) => i.id !== item.id)].slice(0, MAX_MINE);
  try {
    localStorage.setItem(MINE, JSON.stringify(mine));
  } catch {
    // Storage full or blocked: the poster is still submitted, it just will not be remembered.
  }
}

/** Forgets your pending posters that are now approved, returning the ones still waiting. */
export function stillPending(approved: GalleryItem[]): GalleryItem[] {
  const live = new Set(approved.map((i) => i.id));
  const waiting = myPending().filter((i) => !live.has(i.id));
  try {
    localStorage.setItem(MINE, JSON.stringify(waiting));
  } catch {
    // Nothing to do; it is only a reminder.
  }
  return waiting;
}
