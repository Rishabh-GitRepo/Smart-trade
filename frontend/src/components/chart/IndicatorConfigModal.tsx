import { RotateCcw, SlidersHorizontal, X } from 'lucide-react';
import type { IndicatorConfig } from '../../types/engine';
import { DEFAULT_INDICATOR_CONFIG } from '../../utils/indicators';

interface IndicatorConfigModalProps {
  config: IndicatorConfig;
  onChange: (next: IndicatorConfig) => void;
  onClose: () => void;
}

export function IndicatorConfigModal({
  config,
  onChange,
  onClose,
}: IndicatorConfigModalProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
      <div className="w-full max-w-md rounded-xl border border-[#263044] bg-[#0f131b] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#1e2536] bg-[#131823]">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Indicators &amp; ICT Overlays
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#1e2536] text-slate-400 hover:text-slate-100"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3 text-xs max-h-[75vh] overflow-y-auto">
          <ToggleRow
            label="Volume Histogram"
            checked={config.volume}
            onToggle={(checked) => onChange({ ...config, volume: checked })}
          />

          <PeriodRow
            label="EMA Fast"
            color={config.emaFast.color}
            checked={config.emaFast.enabled}
            period={config.emaFast.period}
            onToggle={(enabled) =>
              onChange({ ...config, emaFast: { ...config.emaFast, enabled } })
            }
            onPeriodChange={(period) =>
              onChange({ ...config, emaFast: { ...config.emaFast, period } })
            }
          />

          <PeriodRow
            label="EMA Slow"
            color={config.emaSlow.color}
            checked={config.emaSlow.enabled}
            period={config.emaSlow.period}
            onToggle={(enabled) =>
              onChange({ ...config, emaSlow: { ...config.emaSlow, enabled } })
            }
            onPeriodChange={(period) =>
              onChange({ ...config, emaSlow: { ...config.emaSlow, period } })
            }
          />

          <PeriodRow
            label="SMA"
            color={config.sma.color}
            checked={config.sma.enabled}
            period={config.sma.period}
            onToggle={(enabled) =>
              onChange({ ...config, sma: { ...config.sma, enabled } })
            }
            onPeriodChange={(period) =>
              onChange({ ...config, sma: { ...config.sma, period } })
            }
          />

          <PeriodRow
            label="RSI (Sub-pane)"
            color={config.rsi.color}
            checked={config.rsi.enabled}
            period={config.rsi.period}
            onToggle={(enabled) =>
              onChange({ ...config, rsi: { ...config.rsi, enabled } })
            }
            onPeriodChange={(period) =>
              onChange({ ...config, rsi: { ...config.rsi, period } })
            }
          />

          <div className="rounded-lg border border-[#1e2536] bg-[#0b0e14] p-2.5 space-y-2">
            <div className="flex items-center justify-between">
              <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-200">
                <input
                  type="checkbox"
                  checked={config.macd.enabled}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      macd: { ...config.macd, enabled: e.target.checked },
                    })
                  }
                  className="accent-sky-500"
                />
                MACD (Sub-pane)
              </label>
              <span className="font-mono text-[11px] text-slate-400">
                {config.macd.fast}/{config.macd.slow}/{config.macd.signal}
              </span>
            </div>
            {config.macd.enabled && (
              <div className="grid grid-cols-3 gap-2 pt-1">
                {(['fast', 'slow', 'signal'] as const).map((field) => (
                  <label key={field} className="text-[11px] text-slate-400">
                    {field}
                    <input
                      type="number"
                      min={1}
                      max={200}
                      value={config.macd[field]}
                      onChange={(e) =>
                        onChange({
                          ...config,
                          macd: {
                            ...config.macd,
                            [field]: Math.max(1, Number(e.target.value) || 1),
                          },
                        })
                      }
                      className="mt-0.5 w-full rounded border border-[#263044] bg-[#0f131b] px-2 py-1 font-mono text-slate-100"
                    />
                  </label>
                ))}
              </div>
            )}
          </div>

          <PeriodRow
            label="ATR (Sub-pane)"
            color={config.atr.color}
            checked={config.atr.enabled}
            period={config.atr.period}
            onToggle={(enabled) =>
              onChange({ ...config, atr: { ...config.atr, enabled } })
            }
            onPeriodChange={(period) =>
              onChange({ ...config, atr: { ...config.atr, period } })
            }
          />

          <div className="rounded-lg border border-[#1e2536] bg-[#0b0e14] p-2.5 space-y-2">
            <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-200">
              <input
                type="checkbox"
                checked={config.fvg.enabled}
                onChange={(e) =>
                  onChange({
                    ...config,
                    fvg: { ...config.fvg, enabled: e.target.checked },
                  })
                }
                className="accent-sky-500"
              />
              Fair Value Gaps (FVG)
            </label>
            {config.fvg.enabled && (
              <label className="flex items-center gap-2 pl-5 cursor-pointer text-slate-400">
                <input
                  type="checkbox"
                  checked={config.fvg.showMitigated}
                  onChange={(e) =>
                    onChange({
                      ...config,
                      fvg: { ...config.fvg, showMitigated: e.target.checked },
                    })
                  }
                  className="accent-sky-500"
                />
                Show mitigated (filled) FVGs
              </label>
            )}
          </div>

          <ToggleRow
            label="Trading Sessions & Killzones (UTC)"
            checked={config.killzones.enabled}
            onToggle={(enabled) =>
              onChange({ ...config, killzones: { enabled } })
            }
          />
        </div>

        <div className="flex items-center justify-between px-4 py-3 border-t border-[#1e2536] bg-[#131823] text-xs">
          <button
            type="button"
            onClick={() => onChange(DEFAULT_INDICATOR_CONFIG)}
            className="flex items-center gap-1.5 text-slate-400 hover:text-slate-100"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-sky-600 hover:bg-sky-500 text-white font-medium"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

function ToggleRow({
  label,
  checked,
  onToggle,
}: {
  label: string;
  checked: boolean;
  onToggle: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center justify-between rounded-lg border border-[#1e2536] bg-[#0b0e14] p-2.5 cursor-pointer">
      <span className="font-medium text-slate-200">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onToggle(e.target.checked)}
        className="accent-sky-500"
      />
    </label>
  );
}

function PeriodRow({
  label,
  color,
  checked,
  period,
  onToggle,
  onPeriodChange,
}: {
  label: string;
  color: string;
  checked: boolean;
  period: number;
  onToggle: (checked: boolean) => void;
  onPeriodChange: (period: number) => void;
}) {
  return (
    <div className="flex items-center justify-between gap-3 rounded-lg border border-[#1e2536] bg-[#0b0e14] p-2.5">
      <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-200">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onToggle(e.target.checked)}
          className="accent-sky-500"
        />
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ backgroundColor: color }}
        />
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-slate-500">Length</span>
        <input
          type="number"
          min={1}
          max={500}
          value={period}
          onChange={(e) => onPeriodChange(Math.max(1, Number(e.target.value) || 1))}
          className="w-16 rounded border border-[#263044] bg-[#0f131b] px-2 py-1 font-mono text-slate-100 text-right"
        />
      </div>
    </div>
  );
}
