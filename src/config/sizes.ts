import type { SizePreset } from "./types";

/**
 * Export formats: an aspect ratio, picked first, then a resolution within it. Each size
 * keeps its original id, so saved configs and `?size=` links still open on the same size.
 */
export const FORMATS = [
  { id: "print", label: "Print, A-series portrait", ratio: "1:√2" },
  { id: "square", label: "Print, square", ratio: "1:1" },
  { id: "phone", label: "Phone wallpaper", ratio: "9:19.5" },
  { id: "16x9", label: "Desktop 16:9", ratio: "16:9" },
  { id: "21x9", label: "Ultrawide 21:9", ratio: "21:9" },
  { id: "32x9", label: "Super ultrawide 32:9", ratio: "32:9" },
  { id: "16x10", label: "Laptop 16:10", ratio: "16:10" },
  { id: "3x2", label: "Laptop 3:2", ratio: "3:2" },
  { id: "macbook", label: "MacBook", ratio: "varies by model" },
] as const;

export const SIZES: SizePreset[] = [
  { id: "a4", format: "print", label: "A4", width: 210, height: 297, unit: "mm" },
  { id: "a3", format: "print", label: "A3", width: 297, height: 420, unit: "mm" },
  { id: "square", format: "square", label: "30 cm", width: 300, height: 300, unit: "mm" },
  { id: "phone", format: "phone", label: "iPhone Pro Max", width: 1290, height: 2796, unit: "px" },
  { id: "desktop-720p", format: "16x9", label: "720p", width: 1280, height: 720, unit: "px" },
  { id: "desktop-1080p", format: "16x9", label: "1080p", width: 1920, height: 1080, unit: "px" },
  { id: "desktop-2k", format: "16x9", label: "2K", width: 2560, height: 1440, unit: "px" },
  { id: "desktop", format: "16x9", label: "4K", width: 3840, height: 2160, unit: "px" },
  { id: "desktop-5k", format: "16x9", label: "5K", width: 5120, height: 2880, unit: "px" },
  { id: "desktop-6k", format: "16x9", label: "6K", width: 6144, height: 3456, unit: "px" },
  { id: "desktop-8k", format: "16x9", label: "8K", width: 7680, height: 4320, unit: "px" },
  { id: "uw-1080", format: "21x9", label: "UWFHD", width: 2560, height: 1080, unit: "px" },
  { id: "uw-1440", format: "21x9", label: "34\" monitors", width: 3440, height: 1440, unit: "px" },
  { id: "uw-5k2k", format: "21x9", label: "5K2K", width: 5120, height: 2160, unit: "px" },
  { id: "suw-1080", format: "32x9", label: "DFHD", width: 3840, height: 1080, unit: "px" },
  { id: "suw-1440", format: "32x9", label: "49\" monitors", width: 5120, height: 1440, unit: "px" },
  { id: "suw-2160", format: "32x9", label: "Dual 4K", width: 7680, height: 2160, unit: "px" },
  { id: "l16-1200", format: "16x10", label: "WUXGA", width: 1920, height: 1200, unit: "px" },
  { id: "l16-1600", format: "16x10", label: "MacBook Air", width: 2560, height: 1600, unit: "px" },
  { id: "l16-2400", format: "16x10", label: "WQUXGA", width: 3840, height: 2400, unit: "px" },
  { id: "l32-1440", format: "3x2", label: "2K", width: 2160, height: 1440, unit: "px" },
  { id: "l32-1920", format: "3x2", label: "Surface Laptop", width: 2880, height: 1920, unit: "px" },
  { id: "l32-2000", format: "3x2", label: "Surface Pro", width: 3000, height: 2000, unit: "px" },
  { id: "surface-go", format: "3x2", label: "Surface Go", width: 1920, height: 1280, unit: "px" },
  { id: "macbook-air-13", format: "macbook", label: "Air 13″", width: 2560, height: 1664, unit: "px" },
  { id: "macbook-air-15", format: "macbook", label: "Air 15″", width: 2880, height: 1864, unit: "px" },
  { id: "macbook-pro-14", format: "macbook", label: "Pro 14″", width: 3024, height: 1964, unit: "px" },
  { id: "macbook-pro-16", format: "macbook", label: "Pro 16″", width: 3456, height: 2234, unit: "px" },
];

export const formatOf = (size: SizePreset) => FORMATS.find((f) => f.id === size.format)!;

/** Size selected when the app opens. */
export const DEFAULT_SIZE_ID = "desktop";

/** Output pixel dimensions for a size preset at the given DPI (px presets ignore DPI). */
export function pixelSize(size: SizePreset, dpi: number) {
  if (size.unit === "px") return { width: size.width, height: size.height };
  const f = dpi / 25.4;
  return { width: Math.round(size.width * f), height: Math.round(size.height * f) };
}
