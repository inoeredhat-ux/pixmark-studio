import { encodeCanvas, encodeToTarget } from './compression/encode';
import { mayHaveAlpha, resolveOutputFormat, sniffFormat } from './conversion/format';
import { drawGeometry, editGeometry, exifToOps, isGeometryIdentity } from './crop/geometry';
import { readExifOrientation } from './exif';
import { applyAdjustments, hasTransparency, isNeutral } from './filters/adjust';
import { drawResampled, isResizeIdentity, planResize, release } from './resize/resize';
import type { AssetMap, Ctx2D, Drawable, EngineCanvas, EngineEnv, Pipeline, ProcessResult, WatermarkLayer } from './types';
import { renderWatermark } from './watermark/render';

export class ProcessingError extends Error {}

function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException('Processing cancelled', 'AbortError');
}

export function activeLayers(layers: WatermarkLayer[] | null | undefined, assets: AssetMap): WatermarkLayer[] {
  return (layers ?? []).filter(
    (l) => l.visible && l.opacity > 0 && (l.type === 'text' ? l.text.trim().length > 0 : assets.has(l.assetId)),
  );
}

/**
 * Run the full pipeline on one image:
 *   validate → decode (EXIF-aware) → crop/rotate/flip → colour adjustments →
 *   resize → watermark → flatten (JPEG) → encode (quality or verified target size)
 *
 * Only one full-resolution working canvas is alive at a time; every
 * intermediate buffer is released as soon as it has been consumed.
 */
export async function processImage(
  env: EngineEnv,
  input: Blob,
  pipeline: Pipeline,
  assets: AssetMap = new Map(),
  signal?: AbortSignal,
): Promise<ProcessResult> {
  const head = new Uint8Array(await input.slice(0, 256 * 1024).arrayBuffer());
  const inputFormat = sniffFormat(head);
  if (!inputFormat) throw new ProcessingError('Unsupported or corrupted image file.');
  checkAbort(signal);

  const output = pipeline.output;
  const outFmt = resolveOutputFormat(output.format, inputFormat);
  const layers = activeLayers(pipeline.watermark, assets);
  const edit = pipeline.edit ?? null;
  const geomIdentity = !edit || isGeometryIdentity(edit);
  const adjNeutral = !edit || isNeutral(edit.adjust);
  const warnings: string[] = [];

  let decoded;
  try {
    decoded = await env.decode(input);
  } catch {
    throw new ProcessingError('The image could not be decoded. It may be corrupted or in an unsupported format.');
  }

  const temps: (EngineCanvas | null)[] = [];
  try {
    checkAbort(signal);
    let source: Drawable = decoded.image;

    // Browsers apply EXIF orientation while decoding. Other environments
    // (e.g. Node tests) get it applied here, before any other transform.
    if (!env.appliesExifOrientation && inputFormat === 'jpeg') {
      const orientation = readExifOrientation(head);
      if (orientation !== 1) {
        const ops = { ...exifToOps(orientation), angle: 0, crop: null };
        const g = editGeometry(source.width, source.height, ops);
        const c = env.createCanvas(g.outW, g.outH);
        drawGeometry(c.getContext('2d') as Ctx2D, source, ops);
        temps.push(c);
        source = c;
      }
    }

    const geom = edit && !geomIdentity ? editGeometry(source.width, source.height, edit) : null;
    const stageW = geom ? geom.outW : source.width;
    const stageH = geom ? geom.outH : source.height;
    const plan = planResize(stageW, stageH, pipeline.resize);
    const resizeIdentity = isResizeIdentity(plan, stageW, stageH);
    const contentUnchanged = geomIdentity && adjNeutral && layers.length === 0 && resizeIdentity;

    if (
      contentUnchanged &&
      output.passthroughIfUnchanged &&
      outFmt === inputFormat &&
      output.targetSizeKB == null
    ) {
      return {
        blob: input,
        width: stageW,
        height: stageH,
        format: outFmt,
        inputFormat,
        originalSize: input.size,
        outputSize: input.size,
        hadAlpha: false,
        warnings: ['No changes needed: original file kept without recompression.'],
        passthrough: true,
        targetMet: null,
        qualityUsed: 100,
      };
    }

    // Stage 1: geometry + colour adjustments (only when requested)
    let stage: Drawable = source;
    if (edit && (!geomIdentity || !adjNeutral)) {
      const c = env.createCanvas(stageW, stageH);
      const ctx = c.getContext('2d') as Ctx2D;
      drawGeometry(ctx, source, edit);
      if (!adjNeutral) {
        const img = ctx.getImageData(0, 0, stageW, stageH);
        applyAdjustments(img.data, stageW, stageH, edit.adjust);
        ctx.putImageData(img, 0, 0);
      }
      temps.push(c);
      stage = c;
      decoded.close();
    }
    checkAbort(signal);

    // Stage 2: resize into the single working canvas
    const work = env.createCanvas(plan.width, plan.height);
    temps.push(work);
    const wctx = work.getContext('2d') as Ctx2D;
    if (plan.fill) {
      wctx.fillStyle = plan.fill;
      wctx.fillRect(0, 0, plan.width, plan.height);
    }
    if (resizeIdentity) wctx.drawImage(stage as CanvasImageSource, 0, 0);
    else drawResampled(wctx, stage, plan.src, plan.dst, env.createCanvas);
    // Earlier stages are no longer needed.
    for (const t of temps) if (t !== work) release(t);
    decoded.close();
    checkAbort(signal);

    let hadAlpha = false;
    if (mayHaveAlpha(inputFormat) && !plan.fill) {
      hadAlpha = hasTransparency(wctx.getImageData(0, 0, plan.width, plan.height).data);
    }

    // Stage 3: watermark
    if (layers.length) {
      renderWatermark(wctx, plan.width, plan.height, layers, assets, { createCanvas: env.createCanvas });
    }

    // Stage 4: flatten transparency for JPEG
    if (outFmt === 'jpeg') {
      wctx.save();
      wctx.globalCompositeOperation = 'destination-over';
      wctx.fillStyle = output.background || '#ffffff';
      wctx.fillRect(0, 0, plan.width, plan.height);
      wctx.restore();
      if (hadAlpha) warnings.push(`Transparency was flattened onto ${output.background || '#ffffff'} because JPG does not support it.`);
    } else if (hadAlpha) {
      warnings.push('Transparency preserved.');
    }
    checkAbort(signal);

    // Stage 5: encode
    let encoded;
    let targetMet: boolean | null = null;
    if (output.targetSizeKB != null && output.targetSizeKB > 0) {
      const r = await encodeToTarget(env, work, outFmt, output.targetSizeKB * 1024, output.quality);
      encoded = r;
      targetMet = r.met;
      if (!r.met) warnings.push(`Target size of ${output.targetSizeKB} KB could not be reached; smallest verified result used.`);
    } else {
      encoded = await encodeCanvas(env, work, outFmt, output.quality);
    }
    if (encoded.format !== outFmt) {
      warnings.push(`This browser cannot encode ${outFmt.toUpperCase()}; saved as ${encoded.format.toUpperCase()} instead.`);
    }

    if (output.keepSmaller && contentUnchanged && encoded.format === inputFormat && encoded.blob.size >= input.size) {
      return {
        blob: input,
        width: plan.width,
        height: plan.height,
        format: encoded.format,
        inputFormat,
        originalSize: input.size,
        outputSize: input.size,
        hadAlpha,
        warnings: [...warnings, 'The original file was already smaller; it was kept unchanged.'],
        passthrough: true,
        targetMet: targetMet === null ? null : input.size <= (output.targetSizeKB ?? 0) * 1024,
        qualityUsed: 100,
      };
    }

    return {
      blob: encoded.blob,
      width: plan.width,
      height: plan.height,
      format: encoded.format,
      inputFormat,
      originalSize: input.size,
      outputSize: encoded.blob.size,
      hadAlpha,
      warnings,
      passthrough: false,
      targetMet,
      qualityUsed: encoded.quality,
    };
  } finally {
    temps.forEach(release);
    decoded.close();
  }
}
