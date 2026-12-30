/** Kinds of picture a profile photo may be. */
export const PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];

/**
 * What a photo is served as. The kind of an uploaded photo has been checked, but a restored or merged backup
 * brings its own, and a "photo" served as a web page could act as whoever opens it.
 */
export const servedPhotoType = (mime: string) => (PHOTO_TYPES.includes(mime) ? mime : "application/octet-stream");
