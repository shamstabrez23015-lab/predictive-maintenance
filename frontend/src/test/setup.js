import "@testing-library/jest-dom/vitest";

// Stub ResizeObserver for Recharts ResponsiveContainer under jsdom.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}

if (typeof window !== "undefined" && !window.ResizeObserver) {
  window.ResizeObserver = ResizeObserverStub;
}
