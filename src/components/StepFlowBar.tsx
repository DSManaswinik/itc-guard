import { CheckCircle2, ChevronRight } from 'lucide-react';

export type FlowStep = 'upload' | 'check' | 'verdict';

interface StepFlowBarProps {
  currentStep: FlowStep;
}

const STEPS: { id: FlowStep; num: number; label: string }[] = [
  { id: 'upload', num: 1, label: 'Upload' },
  { id: 'check', num: 2, label: 'Check' },
  { id: 'verdict', num: 3, label: 'Verdict' },
];

export function StepFlowBar({ currentStep }: StepFlowBarProps) {
  const activeIdx = STEPS.findIndex((s) => s.id === currentStep);

  return (
    <div className="bg-surface border-b border-line">
      <nav
        aria-label="Review progress"
        className="max-w-[1440px] mx-auto px-3 sm:px-6 py-2.5 flex items-center justify-center sm:justify-start gap-1.5 sm:gap-3"
      >
        {STEPS.map((step, idx) => {
          const isDone = idx < activeIdx;
          const isActive = idx === activeIdx;

          return (
            <div key={step.id} className="flex items-center gap-1.5 sm:gap-3">
              <div
                aria-current={isActive ? 'step' : undefined}
                className={`flex items-center gap-1.5 sm:gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap ${
                  isActive
                    ? 'bg-accent text-white'
                    : isDone
                    ? 'text-ink bg-surface-muted'
                    : 'text-ink-muted'
                }`}
              >
                {isDone ? (
                  <CheckCircle2 className="w-4 h-4 text-ink shrink-0" />
                ) : (
                  <span
                    className={`w-5 h-5 rounded-full text-[11px] font-bold flex items-center justify-center shrink-0 tabular-nums ${
                      isActive
                        ? 'bg-white/20 text-white'
                        : 'bg-surface-muted text-ink-muted'
                    }`}
                  >
                    {step.num}
                  </span>
                )}
                <span>{step.label}</span>
              </div>

              {idx < STEPS.length - 1 && (
                <ChevronRight
                  className="w-4 h-4 text-line-strong shrink-0"
                  aria-hidden="true"
                />
              )}
            </div>
          );
        })}
      </nav>
    </div>
  );
}
