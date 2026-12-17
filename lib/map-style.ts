import type { StyleSpecification } from 'maplibre-gl';

export type MapTheme = 'light' | 'dark';
export type MapSurface = 'public' | 'admin';

export const lightMapStyleUrl = 'https://tiles.openfreemap.org/styles/liberty';

type Rgba = { r: number; g: number; b: number; a: number };
type Hsl = { h: number; s: number; l: number; a: number };
type Json = Record<string, unknown>;

let baseStyle: Promise<StyleSpecification> | null = null;
let darkStyle: StyleSpecification | null = null;

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function parseHexColor(hex: string): Rgba | null {
  if (![3, 4, 6, 8].includes(hex.length)) return null;
  const full = hex.length <= 4 ? [...hex].map(char => char + char).join('') : hex;
  const channel = (index: number) => parseInt(full.slice(index, index + 2), 16);
  const alpha = full.length === 8 ? channel(6) / 255 : 1;
  return { r: channel(0), g: channel(2), b: channel(4), a: alpha };
}

function parseColor(value: string): Rgba | null {
  const input = value.trim();
  if (input.startsWith('#')) return parseHexColor(input.slice(1));
  const fn = /^(rgba?|hsla?)\(([^)]+)\)$/i.exec(input);
  if (!fn) return null;
  const parts = fn[2].split(',').map(part => part.trim());
  if (parts.length < 3 || parts.length > 4) return null;
  const alpha = parts[3] === undefined
    ? 1
    : parts[3].endsWith('%') ? parseFloat(parts[3]) / 100 : parseFloat(parts[3]);
  if (fn[1].toLowerCase().startsWith('rgb')) {
    const [r, g, b] = parts.slice(0, 3).map(part => parseFloat(part));
    if (![r, g, b, alpha].every(Number.isFinite)) return null;
    return { r, g, b, a: clamp(alpha, 0, 1) };
  }
  const hue = parseFloat(parts[0]);
  const saturation = parseFloat(parts[1]);
  const lightness = parseFloat(parts[2]);
  if (![hue, saturation, lightness, alpha].every(Number.isFinite)) return null;
  return hslToRgb({
    h: ((hue % 360) + 360) % 360,
    s: clamp(saturation, 0, 100) / 100,
    l: clamp(lightness, 0, 100) / 100,
    a: clamp(alpha, 0, 1),
  });
}

function hslToRgb({ h, s, l, a }: Hsl): Rgba {
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs((h / 60) % 2 - 1));
  const m = l - c / 2;
  const [r1, g1, b1] = h < 60 ? [c, x, 0]
    : h < 120 ? [x, c, 0]
      : h < 180 ? [0, c, x]
        : h < 240 ? [0, x, c]
          : h < 300 ? [x, 0, c]
            : [c, 0, x];
  return {
    r: Math.round((r1 + m) * 255),
    g: Math.round((g1 + m) * 255),
    b: Math.round((b1 + m) * 255),
    a,
  };
}

function rgbToHsl({ r, g, b, a }: Rgba): Hsl {
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const delta = max - min;
  const l = (max + min) / 2;
  if (delta === 0) return { h: 0, s: 0, l, a };
  const s = delta / (1 - Math.abs(2 * l - 1));
  const h = max === red
    ? 60 * (((green - blue) / delta) % 6)
    : max === green ? 60 * ((blue - red) / delta + 2) : 60 * ((red - green) / delta + 4);
  return { h: (h + 360) % 360, s, l, a };
}

function formatColor({ r, g, b, a }: Rgba) {
  const alpha = Math.round(a * 1000) / 1000;
  return alpha >= 1
    ? `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`
    : `rgba(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)}, ${alpha})`;
}

function darkenColor(value: string, property: string) {
  // Only strings that look like colors; other strings (expressions, keywords) stay as is.
  if (!value.startsWith('#') && !/^(rgba?|hsla?)\(/i.test(value)) return value;
  const rgb = parseColor(value);
  if (!rgb) return value;
  const hsl = rgbToHsl(rgb);
  if (property === 'text-color') {
    hsl.l = clamp(Math.max(0.72, 1 - hsl.l), 0, 0.94);
    hsl.s = Math.min(hsl.s, 0.85);
  } else if (property === 'text-halo-color') {
    hsl.l = clamp(Math.min(0.1, 1 - hsl.l), 0.02, 0.12);
    hsl.s *= 0.4;
  } else {
    // Turn light map backgrounds into dark ones while keeping hue and relative contrast.
    hsl.l = clamp(0.045 + (1 - hsl.l) * 0.42, 0, 1);
    hsl.s *= 0.55;
  }
  return formatColor(hslToRgb(hsl));
}

function transformPaintValue(value: unknown, property: string): unknown {
  if (typeof value === 'string') return darkenColor(value, property);
  if (Array.isArray(value)) return value.map(item => transformPaintValue(item, property));
  return value;
}

function darkenStyle(base: StyleSpecification): StyleSpecification {
  const style = structuredClone(base) as unknown as Json;
  if (!Array.isArray(style.layers)) return base;
  for (const item of style.layers as unknown[]) {
    if (!item || typeof item !== 'object') continue;
    const layer = item as Json;
    const paint = layer.paint;
    if (paint && typeof paint === 'object') {
      const nextPaint: Json = {};
      for (const [property, value] of Object.entries(paint as Json)) {
        nextPaint[property] = transformPaintValue(value, property);
      }
      if (layer.type === 'raster') {
        // The relief shading is a light bitmap; fade it in dark mode so it does not wash the map out.
        nextPaint['raster-opacity'] = 0.07;
      }
      if (typeof nextPaint['fill-pattern'] === 'string') {
        // Pattern sprites (pedestrian areas, wetlands) stay light; soften them on the dark map.
        nextPaint['fill-opacity'] = 0.18;
      }
      layer.paint = nextPaint;
    }
  }
  return style as unknown as StyleSpecification;
}

async function loadBaseStyle() {
  if (!baseStyle) {
    baseStyle = fetch(lightMapStyleUrl)
      .then(response => {
        if (!response.ok) throw new Error(`Map style HTTP ${response.status}`);
        return response.json() as Promise<StyleSpecification>;
      })
      .catch(error => {
        baseStyle = null;
        throw error;
      });
  }
  return baseStyle;
}

export async function mapStyleFor(theme: MapTheme): Promise<StyleSpecification | string> {
  try {
    const base = await loadBaseStyle();
    if (theme === 'light') return base;
    darkStyle ??= darkenStyle(base);
    return darkStyle;
  } catch {
    // If the style file cannot be read, MapLibre can still try the remote URL directly.
    return lightMapStyleUrl;
  }
}

export function cloneMapStyle(style: StyleSpecification | string) {
  return typeof style === 'string' ? style : structuredClone(style);
}

export function readMapTheme(surface: MapSurface): MapTheme {
  const dataset = document.documentElement.dataset;
  const value = surface === 'admin' ? dataset.adminTheme : dataset.theme;
  if (value === 'dark' || value === 'light') return value;
  return surface === 'admin' ? 'dark' : 'light';
}

export function observeMapTheme(surface: MapSurface, onChange: (theme: MapTheme) => void) {
  const attr = surface === 'admin' ? 'data-admin-theme' : 'data-theme';
  let last = readMapTheme(surface);
  const observer = new MutationObserver(() => {
    const next = readMapTheme(surface);
    if (next === last) return;
    last = next;
    onChange(next);
  });
  observer.observe(document.documentElement, { attributes: true, attributeFilter: [attr] });
  return () => observer.disconnect();
}
