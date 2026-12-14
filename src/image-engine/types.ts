/**
 * Shared types for the PixMark image engine.
 *
 * Every length used by watermark layers is expressed in *relative* units so the
 * same configuration produces the same visual result on a 800px preview proxy,
 * on a 6000px original, and on every image of a mixed batch:
 *
 *   u  = min(imageWidth, imageHeight) / 100   ("1% of the shorter side")
 *   em = the text layer's font size in pixels
 */

export type ImageFormat = 'jpeg' | 'png' | 'webp';
export type OutputFormat = ImageFormat | 'original';
export type InputFormat = ImageFormat | 'gif' | 'bmp' | 'avif';

export type Anchor = 'tl' | 'tc' | 'tr' | 'cl' | 'cc' | 'cr' | 'bl' | 'bc' | 'br';

export interface Point {
  x: number;
  y: number;
}

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface LayerPosition {
  anchor: Anchor;
  /** Normalized (0..1) center position set by dragging. Overrides `anchor` when present. */
  custom: Point | null;
  /** Horizontal margin from the image edge, in u. */
  marginX: number;
  /** Vertical margin from the image edge, in u. */
  marginY: number;
}

export type TilePattern = 'diagonal' | 'grid' | 'horizontal' | 'vertical';

export interface TileSettings {
  enabled: boolean;
  pattern: TilePattern;
  /** Gap between repeated items, in u. */
  gapX: number;
  gapY: number;
  /** Pattern angle in degrees (used by the diagonal pattern). */
  angle: number;
  /** Density multiplier (0.25..4). Higher = tighter packing. */
  density: number;
}

interface LayerBase {
  id: string;
  name: string;
  visible: boolean;
  /** 0..100 */
  opacity: number;
  /** Degrees, clockwise. */
  rotation: number;
  position: LayerPosition;
  tile: TileSettings;
}

export interface TextLayer extends LayerBase {
  type: 'text';
  text: string;
  /** CSS font-family stack. */
  fontFamily: string;
  /** Font size in u. */
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  color: string;
  /** In em. */
  letterSpacing: number;
  /** Multiplier of the font size. */
  lineHeight: number;
  align: 'left' | 'center' | 'right';
  outline: { enabled: boolean; color: string; /** em */ width: number };
  shadow: {
    enabled: boolean;
    color: string;
    /** em */ blur: number;
    /** em */ offsetX: number;
    /** em */ offsetY: number;
  };
  background: {
    enabled: boolean;
    color: string;
    /** 0..100 */ opacity: number;
    /** em */ padding: number;
    /** em */ radius: number;
  };
}

export interface LogoLayer extends LayerBase {
  type: 'logo';
  assetId: string;
  /** Logo width in u (height follows the logo's aspect ratio). */
  size: number;
  /** Recolour every visible pixel of the logo (keeps its shape and transparency). */
  tint?: { enabled: boolean; color: string };
  /** Drop shadow; blur and offsets are fractions of the drawn logo height. */
  shadow?: { enabled: boolean; color: string; blur: number; offsetX: number; offsetY: number };
}

export type WatermarkLayer = TextLayer | LogoLayer;

export type FilterId = 'none' | 'vivid' | 'warm' | 'cool' | 'sepia' | 'vintage' | 'fade' | 'noir';

export interface Adjustments {
  /** -100..100 */ brightness: number;
  /** -100..100 */ contrast: number;
  /** -100..100 */ saturation: number;
  /** 0..100 */ sharpness: number;
  grayscale: boolean;
  filter: FilterId;
  /** 0..100 */ filterStrength: number;
}

export interface EditOps {
  rotate90: 0 | 90 | 180 | 270;
  flipH: boolean;
  flipV: boolean;
  /** Free rotation in degrees (-45..45). The image is zoomed to fill the frame. */
  angle: number;
  /** Normalized crop rect relative to the rotated/flipped frame, or null for none. */
  crop: Rect | null;
  adjust: Adjustments;
}

export type ResizeMode = 'none' | 'pixels' | 'percent' | 'preset';
export type ResizeFit = 'contain' | 'cover' | 'pad' | 'stretch';

export interface ResizeOps {
  mode: ResizeMode;
  /** Target width in px (0 = auto when keepAspect). */
  width: number;
  /** Target height in px (0 = auto when keepAspect). */
  height: number;
  percent: number;
  keepAspect: boolean;
  /** Used by preset mode. */
  fit: ResizeFit;
  /** Fill colour for the `pad` fit. */
  background: string;
  allowUpscale: boolean;
}

export interface OutputOptions {
  format: OutputFormat;
  /** 1..100 */
  quality: number;
  /** Desired maximum output size in KB, or null. */
  targetSizeKB: number | null;
  /** Colour used when flattening transparency into JPEG. */
  background: string;
  /** If re-encoding produced a bigger file in the same format, keep the original. */
  keepSmaller: boolean;
  /** Skip re-encoding entirely when the pipeline would not change the image. */
  passthroughIfUnchanged: boolean;
}

export interface Pipeline {
  edit?: EditOps | null;
  resize?: ResizeOps | null;
  watermark?: WatermarkLayer[] | null;
  output: OutputOptions;
}

export interface ProcessResult {
  blob: Blob;
  width: number;
  height: number;
  format: ImageFormat;
  inputFormat: InputFormat;
  originalSize: number;
  outputSize: number;
  /** True when the source had transparent pixels. */
  hadAlpha: boolean;
  warnings: string[];
  /** The original bytes were returned unchanged (no recompression). */
  passthrough: boolean;
  /** Whether a requested target size was met (null if no target). Verified after encoding. */
  targetMet: boolean | null;
  qualityUsed: number;
}

/** Anything with dimensions that can be passed to drawImage(). */
export interface Drawable {
  width: number;
  height: number;
}

/** A 2D canvas (HTMLCanvasElement, OffscreenCanvas or a Node test canvas). */
export interface EngineCanvas extends Drawable {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  getContext(id: '2d', options?: any): any;
}

export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export interface DecodedImage {
  image: Drawable;
  width: number;
  height: number;
  close(): void;
}

/**
 * Platform adapter. The engine never touches DOM globals directly so the exact
 * same code runs in a Web Worker (OffscreenCanvas), on the main thread
 * (HTMLCanvasElement fallback) and in Node tests (@napi-rs/canvas).
 */
export interface EngineEnv {
  createCanvas(width: number, height: number): EngineCanvas;
  decode(data: Blob): Promise<DecodedImage>;
  encode(canvas: EngineCanvas, mime: string, quality?: number): Promise<Blob>;
  /** True if decode() already applies EXIF orientation (browsers do). */
  appliesExifOrientation: boolean;
}

/** Logo / image assets used by watermark layers, already decoded. */
export type AssetMap = Map<string, Drawable>;
