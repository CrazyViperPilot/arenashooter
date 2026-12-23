// 2D canvas stand-in for logic tests: swallows every drawing call, gradients included.
const gradient = { addColorStop: (): void => undefined };

export const ctxStub = new Proxy({}, {
  get: (_t, k) => {
    if (k === 'measureText') return (s: string) => ({ width: s.length * 12 });
    if (k === 'createLinearGradient' || k === 'createRadialGradient') return () => gradient;
    return () => undefined;
  },
  set: () => true,
}) as CanvasRenderingContext2D;

export const documentStub = { createElement: () => ({ width: 0, height: 0, getContext: () => ctxStub }) };
