import { useId } from "react";

export function BrandMark({ size = 24 }: { size?: number }) {
  const gradId = useId();

  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <svg width={size} height={size} viewBox="0 0 64 64" fill="none" xmlns="http://www.w3.org/2000/svg">
        <defs>
          <linearGradient id={gradId} x1="8" y1="6" x2="56" y2="58" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#131D33" />
            <stop offset="100%" stopColor="#0B1120" />
          </linearGradient>
        </defs>
        <rect x="2" y="2" width="60" height="60" rx="15" fill={`url(#${gradId})`} stroke="#26334D" strokeWidth="2" />
        <path d="M 15.9 18.5 A 21 21 0 0 1 48.1 18.5" stroke="#22D3EE" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M 51.7 24.8 A 21 21 0 0 1 35.6 52.7" stroke="#F59E0B" strokeWidth="4.5" strokeLinecap="round" />
        <path d="M 28.4 52.7 A 21 21 0 0 1 12.3 24.8" stroke="#34D399" strokeWidth="4.5" strokeLinecap="round" />
        <path
          d="M 25 40.5 V 23.5 L 39 40.5 V 23.5"
          stroke="#F8FAFC"
          strokeWidth="4.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>
    </span>
  );
}
