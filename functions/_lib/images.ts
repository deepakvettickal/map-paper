/** Where the browser fetches a stored gallery image, by its R2 key. */
export const IMAGE_ROUTE = "/api/gallery-image/";

/** Only keys this site writes are served: gallery/<uuid>/thumb.webp. */
export const IMAGE_KEY = /^gallery\/[0-9a-f-]{36}\/thumb\.webp$/;

export const imageUrl = (key: string) => IMAGE_ROUTE + key;
