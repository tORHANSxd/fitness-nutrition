import { Activity } from "lucide-react";

export function BrandMark({ size = 24 }: { size?: number }) {
  return (
    <span className="brand-mark" style={{ width: size, height: size }} aria-hidden="true">
      <Activity size={Math.max(14, Math.round(size * 0.56))} strokeWidth={2.4} />
    </span>
  );
}
