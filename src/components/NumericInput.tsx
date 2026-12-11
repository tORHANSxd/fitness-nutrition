"use client";

import { useEffect, useRef, useState } from "react";

interface NumericInputProps {
  value: number | null;
  onCommit: (next: number | null) => void;
  allowEmpty?: boolean;
  min?: number;
  max?: number;
  decimals?: number;
  formatKey?: string;
  placeholder?: string;
  className?: string;
  ariaLabel?: string;
  disabled?: boolean;
}

export function formatNumericValue(value: number | null | undefined, decimals = 1): string {
  if (value == null || !Number.isFinite(value)) return "";
  const factor = Math.pow(10, Math.max(0, decimals));
  const rounded = Math.round(value * factor) / factor;
  return Number.isInteger(rounded) ? String(rounded) : String(rounded);
}

function sanitizeDecimalText(raw: string): string {
  let out = "";
  let seenDot = false;
  for (const ch of raw) {
    if (ch >= "0" && ch <= "9") {
      out += ch;
    } else if (ch === "." && !seenDot) {
      out += ch;
      seenDot = true;
    }
  }
  return out;
}

function clampValue(num: number, min?: number, max?: number): number {
  let next = num;
  if (min != null && Number.isFinite(min)) next = Math.max(min, next);
  if (max != null && Number.isFinite(max)) next = Math.min(max, next);
  return next;
}

export function NumericInput({
  value,
  onCommit,
  allowEmpty = false,
  min,
  max,
  decimals = 1,
  formatKey,
  placeholder,
  className,
  ariaLabel,
  disabled = false,
}: NumericInputProps) {
  const [draft, setDraft] = useState(() => formatNumericValue(value, decimals));
  const isFocusedRef = useRef(false);

  useEffect(() => {
    if (!isFocusedRef.current) {
      setDraft(formatNumericValue(value, decimals));
    }
  }, [decimals, formatKey, value]);

  function handleChange(raw: string) {
    const cleaned = sanitizeDecimalText(raw);
    setDraft(cleaned);

    const trimmed = cleaned.trim();
    if (trimmed === "") {
      if (allowEmpty) {
        onCommit(null);
      }
      return;
    }

    if (trimmed === "." || trimmed.endsWith(".")) {
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) return;

    const belowMin = min != null && Number.isFinite(min) && parsed < min;
    const aboveMax = max != null && Number.isFinite(max) && parsed > max;
    if (!belowMin && !aboveMax) {
      onCommit(parsed);
    }
  }

  function commitOnFinish() {
    isFocusedRef.current = false;
    const trimmed = draft.trim();
    if (trimmed === "" || trimmed === ".") {
      if (allowEmpty) {
        onCommit(null);
        setDraft("");
      } else {
        setDraft(formatNumericValue(value, decimals));
      }
      return;
    }

    const parsed = Number(trimmed);
    if (!Number.isFinite(parsed)) {
      setDraft(formatNumericValue(value, decimals));
      return;
    }

    const clamped = clampValue(parsed, min, max);
    const factor = Math.pow(10, Math.max(0, decimals));
    const rounded = Math.round(clamped * factor) / factor;
    onCommit(rounded);
    setDraft(formatNumericValue(rounded, decimals));
  }

  return (
    <input
      type="text"
      inputMode="decimal"
      value={draft}
      placeholder={placeholder}
      aria-label={ariaLabel}
      disabled={disabled}
      onFocus={() => {
        isFocusedRef.current = true;
      }}
      onChange={(e) => handleChange(e.target.value)}
      onBlur={commitOnFinish}
      onKeyDown={(e) => {
        if (e.key === "Enter") {
          e.currentTarget.blur();
        }
      }}
      className={className}
    />
  );
}
