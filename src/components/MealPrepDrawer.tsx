"use client";

import { X } from "lucide-react";
import { MealPrepCalculator } from "@/components/MealPrepCalculator";

export function MealPrepDrawer({ open, onClose }: { open: boolean; onClose: () => void }) {
  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-end bg-black/50 backdrop-blur-xs sm:items-stretch" role="dialog" aria-modal="true" aria-label="自炊备餐均分器">
      <div className="w-full max-h-[85dvh] overflow-y-auto rounded-t-2xl border-t border-line bg-surface p-5 shadow-2xl sm:h-full sm:max-h-none sm:w-[420px] sm:rounded-none sm:rounded-l-2xl sm:border-l sm:border-t-0">
        <div className="mb-4 flex items-center justify-between">
          <span className="font-mono text-[11px] uppercase tracking-wider text-muted">Batch Prep Tool</span>
          <button
            type="button"
            onClick={onClose}
            aria-label="关闭备餐均分器"
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-line bg-panel text-ink hover:bg-raised"
          >
            <X size={16} />
          </button>
        </div>
        <MealPrepCalculator compact />
      </div>
    </div>
  );
}
