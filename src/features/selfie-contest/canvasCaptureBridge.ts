type ShopCanvasCapturer = () => string | null;

let activeCapturer: ShopCanvasCapturer | null = null;
let activeCanvasEl: HTMLCanvasElement | null = null;

export function registerShopCanvasCapturer(
  capturer: ShopCanvasCapturer | null,
): void {
  activeCapturer = capturer;
}

export function registerShopCanvasElement(
  canvas: HTMLCanvasElement | null,
): void {
  activeCanvasEl = canvas;
}

export function getShopCanvasElement(): HTMLCanvasElement | null {
  return activeCanvasEl;
}

export function captureShop3DSnapshot(): string | null {
  if (!activeCapturer) return null;
  try {
    return activeCapturer();
  } catch {
    return null;
  }
}
