import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

interface IndicatorStyle {
  left: number;
  width: number;
  scaleX: number;
  ready: boolean;
}

/**
 * Measures the active tab/pill inside a relative container so a sliding
 * underline or pill indicator animates purely via GPU-composited transform
 * (`translate3d` + `scaleX`) with zero layout-thrashing width/left transitions.
 */
export function useSlidingIndicator<T extends string>(activeKey: T) {
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Record<string, HTMLElement | null>>({});
  const [indicator, setIndicator] = useState<IndicatorStyle>({
    left: 0,
    width: 0,
    scaleX: 0,
    ready: false,
  });

  const setItemRef = useCallback(
    (key: T) => (el: HTMLElement | null) => {
      itemRefs.current[key] = el;
    },
    []
  );

  const measure = useCallback(() => {
    const container = containerRef.current;
    const activeEl = itemRefs.current[activeKey];
    if (!container || !activeEl) {
      setIndicator((prev) => (prev.ready ? { ...prev, ready: false } : prev));
      return;
    }
    const containerWidth = Math.max(1, container.clientWidth);
    const left = activeEl.offsetLeft;
    const width = activeEl.offsetWidth;
    const scaleX = width / containerWidth;
    setIndicator((prev) =>
      prev.left === left &&
      prev.width === width &&
      Math.abs(prev.scaleX - scaleX) < 0.0005 &&
      prev.ready
        ? prev
        : { left, width, scaleX, ready: true }
    );
  }, [activeKey]);

  useLayoutEffect(() => {
    measure();
  }, [measure]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const raf = requestAnimationFrame(measure);
    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      ro = new ResizeObserver(() => measure());
      ro.observe(container);
    }
    window.addEventListener("resize", measure);
    return () => {
      cancelAnimationFrame(raf);
      ro?.disconnect();
      window.removeEventListener("resize", measure);
    };
  }, [measure]);

  return { containerRef, setItemRef, indicator };
}
