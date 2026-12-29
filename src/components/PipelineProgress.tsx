import { CheckCircle2, Circle, Loader2 } from 'lucide-react';

export type PipelineStage = 'extracting' | 'rules' | 'judging' | null;

const STEPS: { id: Exclude<PipelineStage, null>; label: string }[] = [
  { id: 'extracting', label: 'Reading invoice' },
  { id: 'rules', label: 'Checking GST rules' },
  { id: 'judging', label: 'Judging eligibility' },
];

interface PipelineProgressProps {
  stage: Exclude<PipelineStage, null>;
  presetTitle?: string | null;
}

export function PipelineProgress({ stage, presetTitle }: PipelineProgressProps) {
  const activeIdx = STEPS.findIndex((s) => s.id === stage);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-busy="true"
      className="border border-line-strong bg-accent-soft rounded-xl px-4 py-3.5 mb-5"
    >
      {presetTitle && (
        <p className="text-xs font-medium text-ink-secondary mb-2.5">
          Checking DEMO bill: <span className="font-semibold text-ink">{presetTitle}</span>
        </p>
      )}
      <div className="flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-2 sm:gap-x-4">
        {STEPS.map((step, idx) => {
          const isDone = idx < activeIdx;
          const isActive = idx === activeIdx;

          return (
            <div key={step.id} className="flex items-center gap-2">
              {isDone ? (
                <CheckCircle2 className="w-4 h-4 text-ink shrink-0" />
              ) : isActive ? (
                <Loader2 className="w-4 h-4 text-ink animate-spin shrink-0" />
              ) : (
                <Circle className="w-4 h-4 text-line-strong shrink-0" />
              )}
              <span
                className={`text-sm whitespace-nowrap ${
                  isDone
                    ? 'text-ink font-medium'
                    : isActive
                    ? 'text-ink font-semibold'
                    : 'text-ink-muted'
                }`}
              >
                {step.label}
              </span>
              {idx < STEPS.length - 1 && (
                <span className="text-line-strong text-xs ml-1 hidden sm:inline" aria-hidden="true">
                  →
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
