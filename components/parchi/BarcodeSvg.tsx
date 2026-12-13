"use client";

import JsBarcode from "jsbarcode";
import { useEffect, useRef } from "react";

export interface BarcodeSvgProps {
  value: string;
  /** Bar height in px. */
  height?: number;
  className?: string;
  ariaLabel?: string;
}

/** Code 128 barcode rendered into an inline SVG (crisp at any print DPI). Caption is the caller's. */
export function BarcodeSvg({ value, height = 36, className, ariaLabel }: BarcodeSvgProps) {
  const ref = useRef<SVGSVGElement>(null);

  useEffect(() => {
    if (!ref.current || !value) return;
    try {
      JsBarcode(ref.current, value, {
        format: "CODE128",
        displayValue: false,
        height,
        margin: 0,
        width: 1.4,
      });
    } catch {
      ref.current.replaceChildren();
    }
  }, [value, height]);

  return (
    <svg ref={ref} className={className} role="img" aria-label={ariaLabel ?? `Barcode ${value}`} />
  );
}
