import { AlertTriangle, CheckCircle2, ChevronRight, XCircle } from 'lucide-react';
import { DEMO_PRESETS, type DemoPreset } from '../lib/demoPresets';

interface QuickDemoPresetsProps {
  disabled: boolean;
  onSelectPreset: (preset: DemoPreset) => void;
}

export function QuickDemoPresets({ disabled, onSelectPreset }: QuickDemoPresetsProps) {
  return (
    <section
      aria-label="Try a DEMO bill"
      className="mb-5 bg-surface border border-line rounded-xl p-4 sm:p-5"
    >
      <div className="flex flex-wrap items-baseline justify-between gap-2 mb-3.5">
        <div>
          <h2 className="text-sm font-semibold text-ink">Try a DEMO bill</h2>
          <p className="text-xs text-ink-muted mt-0.5">
            Tap any sample invoice to see the full check in action.
          </p>
        </div>
        <span className="text-[11px] font-medium text-ink-muted">DEMO data · Runs live check</span>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        {DEMO_PRESETS.map((preset) => {
          const isAccept = preset.outcomeTone === 'accept';
          const isPending = preset.outcomeTone === 'pending';

          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              onClick={() => onSelectPreset(preset)}
              className="group min-h-[76px] text-left p-3.5 rounded-xl border border-line bg-canvas/70 hover:bg-surface hover:border-accent disabled:opacity-60 disabled:cursor-not-allowed transition-colors cursor-pointer flex flex-col justify-between gap-2.5"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="text-sm font-semibold text-ink leading-snug">
                  {preset.title}
                </span>
                <ChevronRight className="w-4 h-4 text-ink-muted group-hover:text-ink shrink-0 mt-0.5" />
              </div>

              <div className="flex items-center gap-1.5 text-xs font-medium min-w-0">
                {isAccept ? (
                  <>
                    <CheckCircle2 className="w-3.5 h-3.5 text-ok shrink-0" />
                    <span className="text-ok truncate">Claimable · DEMO</span>
                  </>
                ) : isPending ? (
                  <>
                    <AlertTriangle className="w-3.5 h-3.5 text-warn shrink-0" />
                    <span className="text-warn truncate">Ask CA · DEMO</span>
                  </>
                ) : (
                  <>
                    <XCircle className="w-3.5 h-3.5 text-err shrink-0" />
                    <span className="text-err truncate">
                      {preset.id === 'cancelled-gstin' ? 'Cancelled · DEMO' : 'Blocked · DEMO'}
                    </span>
                  </>
                )}
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
