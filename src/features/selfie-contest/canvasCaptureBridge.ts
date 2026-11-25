type ShopCanvasCapturer = () => string | null;

let activeCapturer: ShopCanvasCapturer | null = null;

export function registerShopCanvasCapturer(
  capturer: ShopCanvasCapturer | null,
): void {
  activeCapturer = capturer;
}

export function captureShop3DSnapshot(): string | null {
  if (!activeCapturer) return null;
  try {
    return activeCapturer();
  } catch {
    return null;
  }
}
