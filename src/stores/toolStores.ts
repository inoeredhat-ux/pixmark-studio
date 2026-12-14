import { create } from 'zustand';
import { defaultOutput, defaultResize } from '../image-engine/defaults';
import type { OutputOptions, ResizeOps } from '../image-engine/types';

export interface ToolSettings {
  resize: ResizeOps;
  output: OutputOptions;
}

interface ToolState extends ToolSettings {
  setResize(patch: Partial<ResizeOps>): void;
  setOutput(patch: Partial<OutputOptions>): void;
  replace(s: Partial<ToolSettings>): void;
}

function createToolStore(initial: ToolSettings) {
  return create<ToolState>((set, get) => ({
    ...initial,
    setResize: (patch) => set({ resize: { ...get().resize, ...patch } }),
    setOutput: (patch) => set({ output: { ...get().output, ...patch } }),
    replace: (s) => set({ resize: s.resize ? { ...s.resize } : get().resize, output: s.output ? { ...s.output } : get().output }),
  }));
}

export const useResizeTool = createToolStore({
  resize: { ...defaultResize(), mode: 'pixels', width: 1920, height: 0 },
  output: { ...defaultOutput(), format: 'original', quality: 90, passthroughIfUnchanged: true },
});

export const useCompressTool = createToolStore({
  resize: defaultResize(),
  // Same format as each input by default: compressing must not silently turn a
  // PNG into a JPG (losing transparency and often growing flat graphics).
  output: { ...defaultOutput(), format: 'original', quality: 75, passthroughIfUnchanged: false, keepSmaller: true },
});

export const useConvertTool = createToolStore({
  resize: defaultResize(),
  output: { ...defaultOutput(), format: 'webp', quality: 90, passthroughIfUnchanged: true },
});
