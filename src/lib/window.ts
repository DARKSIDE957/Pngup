import { invoke } from "@tauri-apps/api/core";

export interface HitRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export async function setInteractiveRects(rects: HitRect[]): Promise<void> {
  await invoke("set_interactive_rects", { rects });
}

export async function setPointerActive(active: boolean): Promise<void> {
  await invoke("set_pointer_active", { active });
}
