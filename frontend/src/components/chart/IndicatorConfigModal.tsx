import { useEffect, useMemo, useState } from 'react';
import {
  FolderCode,
  Layers,
  Plus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
  X,
} from 'lucide-react';
import type { IndicatorConfig } from '../../types/engine';
import {
  INDICATOR_CATALOG,
  pickIndicatorColor,
  type ActiveIndicatorInstance,
  type CustomIndicatorSpec,
  type IndicatorCategory,
  type IndicatorDefinition,
} from '../../utils/indicatorCatalog';
import { DEFAULT_INDICATOR_CONFIG } from '../../utils/indicators';

interface IndicatorConfigModalProps {
  config: IndicatorConfig;
  onChange: (next: IndicatorConfig) => void;
  extraIndicators?: ActiveIndicatorInstance[];
  onChangeExtraIndicators?: (next: ActiveIndicatorInstance[]) => void;
  onClose: () => void;
}

type ModalTab = 'quick' | 'library' | 'custom';

const CATEGORIES: readonly ('All' | IndicatorCategory)[] = [
  'All',
  'Moving Averages',
  'Trend & Channels',
  'Momentum & Oscillators',
  'Volatility & Directional',
  'Volume & Money Flow',
  'Price & Structure',
];

export function IndicatorConfigModal({
  config,
  onChange,
  extraIndicators = [],
  onChangeExtraIndicators,
  onClose,
}: IndicatorConfigModalProps) {
  const [tab, setTab] = useState<ModalTab>('library');
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState<'All' | IndicatorCategory>('All');
  const [customSpecs, setCustomSpecs] = useState<CustomIndicatorSpec[]>([]);
  const [customLoading, setCustomLoading] = useState(false);
  const [customError, setCustomError] = useState<string | null>(null);
  const [newName, setNewName] = useState('');
  const [newFormula, setNewFormula] = useState('(ema(close, 9) - ema(close, 21)) / close * 100');
  const [newPane, setNewPane] = useState<'price' | 'sub'>('sub');
  const [newColor, setNewColor] = useState('#38bdf8');

  const fetchCustomSpecs = async () => {
    setCustomLoading(true);
    setCustomError(null);
    try {
      const res = await fetch('/local-api/custom-indicators');
      if (res.ok) {
        const data = (await res.json()) as { specs?: CustomIndicatorSpec[] };
        setCustomSpecs(Array.isArray(data.specs) ? data.specs : []);
      }
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : 'Unable to read custom-indicators folder');
    } finally {
      setCustomLoading(false);
    }
  };

  useEffect(() => {
    if (tab === 'custom') {
      void fetchCustomSpecs();
    }
  }, [tab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        onClose();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const filteredCatalog = useMemo(() => {
    const q = query.trim().toLowerCase();
    return INDICATOR_CATALOG.filter((item) => {
      if (category !== 'All' && item.category !== category) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.shortName.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q)
      );
    });
  }, [query, category]);

  const handleAddBuiltIn = (def: IndicatorDefinition) => {
    if (!onChangeExtraIndicators) return;
    const count = extraIndicators.length;
    const instance: ActiveIndicatorInstance = {
      instanceId: `ind_${def.id}_${Date.now()}_${count}`,
      indicatorId: def.id,
      name: def.shortName,
      period: def.defaultPeriod,
      color: count === 0 ? def.defaultColor : pickIndicatorColor(count),
      enabled: true,
    };
    onChangeExtraIndicators([...extraIndicators, instance]);
  };

  const handleAddCustomToChart = (spec: CustomIndicatorSpec) => {
    if (!onChangeExtraIndicators) return;
    const instance: ActiveIndicatorInstance = {
      instanceId: `custom_${spec.id}_${Date.now()}`,
      indicatorId: `CUSTOM:${spec.id}`,
      name: spec.name,
      period: 14,
      color: spec.color || '#38bdf8',
      enabled: true,
      customFormula: spec.formula,
      paneOverride: spec.pane,
    };
    onChangeExtraIndicators([...extraIndicators, instance]);
  };

  const handleSaveCustomFile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newName.trim() || !newFormula.trim()) return;
    setCustomError(null);
    try {
      const res = await fetch('/local-api/custom-indicators', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: newName.trim(),
          formula: newFormula.trim(),
          pane: newPane,
          color: newColor,
        }),
      });
      if (!res.ok) {
        const errData = (await res.json()) as { error?: string };
        throw new Error(errData.error || `HTTP ${res.status}`);
      }
      const saved = (await res.json()) as { spec?: CustomIndicatorSpec };
      setNewName('');
      await fetchCustomSpecs();
      if (saved.spec) {
        handleAddCustomToChart(saved.spec);
      }
    } catch (err) {
      setCustomError(err instanceof Error ? err.message : 'Failed saving custom indicator');
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-3xl rounded-xl border border-[#2a2e39] bg-[#131722] shadow-2xl overflow-hidden flex flex-col max-h-[86vh]">
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b border-[#2a2e39] bg-[#1e222d]">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="w-4 h-4 text-[#2962ff]" />
            <h2 className="text-sm font-semibold text-white">
              Indicators, Strategies &amp; Custom Scripts ({INDICATOR_CATALOG.length}+ Built-In · Unlimited)
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 rounded hover:bg-[#2a2e39] text-[#9598a1] hover:text-white"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tabs */}
        <div className="flex items-center gap-1 px-4 pt-2 border-b border-[#2a2e39] bg-[#0c1018] text-xs">
          <button
            type="button"
            onClick={() => setTab('library')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 border-b-2 font-medium transition ${
              tab === 'library'
                ? 'border-[#2962ff] text-white'
                : 'border-transparent text-[#9598a1] hover:text-white'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-[#2962ff]" />
            {INDICATOR_CATALOG.length}+ Library ({extraIndicators.length} Added)
          </button>
          <button
            type="button"
            onClick={() => setTab('quick')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 border-b-2 font-medium transition ${
              tab === 'quick'
                ? 'border-[#2962ff] text-white'
                : 'border-transparent text-[#9598a1] hover:text-white'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#089981]" />
            Quick Overlays &amp; ICT
          </button>
          <button
            type="button"
            onClick={() => setTab('custom')}
            className={`inline-flex items-center gap-1.5 px-3 py-2 border-b-2 font-medium transition ${
              tab === 'custom'
                ? 'border-[#2962ff] text-white'
                : 'border-transparent text-[#9598a1] hover:text-white'
            }`}
          >
            <FolderCode className="w-3.5 h-3.5 text-amber-400" />
            Custom Folder
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-4 text-xs">
          {tab === 'library' && (
            <div className="grid grid-cols-1 md:grid-cols-12 gap-4">
              {/* Left: Searchable 92+ Catalog */}
              <div className="md:col-span-7 space-y-2.5">
                <div className="relative">
                  <Search className="w-3.5 h-3.5 text-[#787b86] absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder={`Search ${INDICATOR_CATALOG.length} indicators (Bollinger, VWAP, SuperTrend, RSI, KAMA...)`}
                    className="w-full rounded-md bg-[#0c1018] border border-[#2a2e39] pl-8 pr-3 py-1.5 text-xs text-white placeholder:text-[#787b86] focus:outline-none focus:border-[#2962ff]"
                  />
                </div>

                <div className="flex flex-wrap gap-1">
                  {CATEGORIES.map((cat) => (
                    <button
                      key={cat}
                      type="button"
                      onClick={() => setCategory(cat)}
                      className={`px-2 py-0.5 rounded text-[11px] transition ${
                        category === cat
                          ? 'bg-[#2962ff] text-white font-medium'
                          : 'bg-[#1e222d] text-[#9598a1] hover:text-white'
                      }`}
                    >
                      {cat}
                    </button>
                  ))}
                </div>

                <div className="max-h-72 overflow-y-auto divide-y divide-[#1e222d] rounded-lg border border-[#2a2e39] bg-[#0c1018]">
                  {filteredCatalog.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 hover:bg-[#1e222d]/70"
                    >
                      <div className="min-w-0">
                        <div className="font-medium text-slate-100 truncate">
                          {item.name}{' '}
                          <span className="text-[10px] font-mono text-[#787b86]">
                            ({item.shortName})
                          </span>
                        </div>
                        <div className="text-[10px] text-[#787b86]">
                          {item.category} · {item.pane === 'price' ? 'Overlay' : 'Sub-pane'}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleAddBuiltIn(item)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#2962ff]/20 hover:bg-[#2962ff]/35 border border-[#2962ff]/50 text-[11px] font-medium text-blue-200 shrink-0"
                      >
                        <Plus className="w-3 h-3" />
                        Add
                      </button>
                    </div>
                  ))}
                  {filteredCatalog.length === 0 && (
                    <div className="p-6 text-center text-[#787b86]">
                      No indicators match "{query}".
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Unlimited Active Stack */}
              <div className="md:col-span-5 flex flex-col space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-200">
                    Active Chart Indicators ({extraIndicators.length})
                  </span>
                  {extraIndicators.length > 0 && onChangeExtraIndicators && (
                    <button
                      type="button"
                      onClick={() => onChangeExtraIndicators([])}
                      className="text-[11px] text-[#f23645] hover:underline"
                    >
                      Clear Stack
                    </button>
                  )}
                </div>

                <div className="flex-1 max-h-80 overflow-y-auto space-y-1.5 rounded-lg border border-[#2a2e39] bg-[#0c1018] p-2">
                  {extraIndicators.length === 0 ? (
                    <div className="py-10 text-center text-[#787b86] leading-relaxed">
                      Click <strong>+ Add</strong> on any indicator to stack unlimited overlays and oscillators on your chart.
                    </div>
                  ) : (
                    extraIndicators.map((inst) => (
                      <div
                        key={inst.instanceId}
                        className="flex items-center justify-between gap-2 rounded border border-[#2a2e39] bg-[#131722] p-2"
                      >
                        <div className="flex items-center gap-2 min-w-0">
                          <input
                            type="checkbox"
                            checked={inst.enabled}
                            onChange={(e) => {
                              if (!onChangeExtraIndicators) return;
                              onChangeExtraIndicators(
                                extraIndicators.map((x) =>
                                  x.instanceId === inst.instanceId
                                    ? { ...x, enabled: e.target.checked }
                                    : x,
                                ),
                              );
                            }}
                            className="accent-[#2962ff]"
                          />
                          <input
                            type="color"
                            value={inst.color}
                            onChange={(e) => {
                              if (!onChangeExtraIndicators) return;
                              onChangeExtraIndicators(
                                extraIndicators.map((x) =>
                                  x.instanceId === inst.instanceId
                                    ? { ...x, color: e.target.value }
                                    : x,
                                ),
                              );
                            }}
                            className="w-5 h-5 rounded bg-transparent border-0 cursor-pointer"
                            title="Pick color"
                          />
                          <span className="font-medium text-slate-100 truncate">
                            {inst.name}
                          </span>
                        </div>

                        <div className="flex items-center gap-1.5 shrink-0">
                          {!inst.customFormula && (
                            <input
                              type="number"
                              min={1}
                              max={500}
                              value={inst.period}
                              onChange={(e) => {
                                if (!onChangeExtraIndicators) return;
                                const p = Math.max(1, Number(e.target.value) || 1);
                                onChangeExtraIndicators(
                                  extraIndicators.map((x) =>
                                    x.instanceId === inst.instanceId ? { ...x, period: p } : x,
                                  ),
                                );
                              }}
                              title="Period length"
                              className="w-12 rounded border border-[#2a2e39] bg-[#0c1018] px-1.5 py-0.5 font-mono text-right text-slate-100"
                            />
                          )}
                          <button
                            type="button"
                            onClick={() =>
                              onChangeExtraIndicators?.(
                                extraIndicators.filter((x) => x.instanceId !== inst.instanceId),
                              )
                            }
                            className="p-1 text-[#787b86] hover:text-[#f23645]"
                            title="Remove indicator"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>
            </div>
          )}

          {tab === 'quick' && (
            <div className="space-y-2.5 max-w-lg mx-auto">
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
              <div className="rounded-lg border border-[#2a2e39] bg-[#0c1018] p-2.5 space-y-2">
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
                      className="accent-[#2962ff]"
                    />
                    MACD (Sub-pane)
                  </label>
                  <span className="font-mono text-[11px] text-[#787b86]">
                    {config.macd.fast}/{config.macd.slow}/{config.macd.signal}
                  </span>
                </div>
                {config.macd.enabled && (
                  <div className="grid grid-cols-3 gap-2 pt-1">
                    {(['fast', 'slow', 'signal'] as const).map((field) => (
                      <label key={field} className="text-[11px] text-[#787b86]">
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
                          className="mt-0.5 w-full rounded border border-[#2a2e39] bg-[#131722] px-2 py-1 font-mono text-slate-100"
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
              <div className="rounded-lg border border-[#2a2e39] bg-[#0c1018] p-2.5 space-y-2">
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
                    className="accent-[#2962ff]"
                  />
                  Fair Value Gaps (FVG)
                </label>
                {config.fvg.enabled && (
                  <label className="flex items-center gap-2 pl-5 cursor-pointer text-[#9598a1]">
                    <input
                      type="checkbox"
                      checked={config.fvg.showMitigated}
                      onChange={(e) =>
                        onChange({
                          ...config,
                          fvg: { ...config.fvg, showMitigated: e.target.checked },
                        })
                      }
                      className="accent-[#2962ff]"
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
          )}

          {tab === 'custom' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-slate-200">
                    Loaded from <code className="text-amber-300">custom-indicators/</code>
                  </span>
                  <button
                    type="button"
                    onClick={() => void fetchCustomSpecs()}
                    className="text-[11px] text-[#7aa2ff] hover:underline"
                  >
                    {customLoading ? 'Scanning...' : 'Refresh Folder'}
                  </button>
                </div>

                {customError && (
                  <div className="rounded border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-rose-200">
                    {customError}
                  </div>
                )}

                <div className="max-h-72 overflow-y-auto space-y-1.5 rounded-lg border border-[#2a2e39] bg-[#0c1018] p-2">
                  {customSpecs.length === 0 ? (
                    <div className="p-4 text-center text-[#787b86]">
                      No `.json` specs found in <code>custom-indicators/</code>. Create one on the right!
                    </div>
                  ) : (
                    customSpecs.map((spec) => (
                      <div
                        key={spec.id}
                        className="rounded border border-[#2a2e39] bg-[#131722] p-2.5 flex items-start justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="font-semibold text-slate-100">{spec.name}</div>
                          <div className="font-mono text-[10px] text-amber-300/90 truncate">
                            {spec.formula}
                          </div>
                          <div className="text-[10px] text-[#787b86] mt-0.5">
                            {spec.fileName} · {spec.pane === 'price' ? 'Overlay' : 'Sub-pane'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleAddCustomToChart(spec)}
                          className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#2962ff]/20 hover:bg-[#2962ff]/35 border border-[#2962ff]/50 text-[11px] text-blue-200 shrink-0"
                        >
                          <Plus className="w-3 h-3" />
                          Apply
                        </button>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <form
                onSubmit={(e) => void handleSaveCustomFile(e)}
                className="space-y-2.5 rounded-lg border border-[#2a2e39] bg-[#0c1018] p-3"
              >
                <div className="font-semibold text-slate-100">
                  Create New Custom Indicator File
                </div>
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#9598a1]">Indicator Name</span>
                  <input
                    type="text"
                    required
                    value={newName}
                    onChange={(e) => setNewName(e.target.value)}
                    placeholder="e.g. Fast EMA Spread %"
                    className="w-full rounded border border-[#2a2e39] bg-[#131722] px-2.5 py-1.5 text-slate-100"
                  />
                </label>
                <label className="block space-y-1">
                  <span className="text-[11px] text-[#9598a1]">
                    Safe Formula (<code>close, hl2, hlc3, sma(), ema(), rsi(), atr()</code>)
                  </span>
                  <textarea
                    rows={3}
                    required
                    value={newFormula}
                    onChange={(e) => setNewFormula(e.target.value)}
                    className="w-full rounded border border-[#2a2e39] bg-[#131722] px-2.5 py-1.5 font-mono text-slate-100"
                  />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#9598a1]">Pane</span>
                    <select
                      value={newPane}
                      onChange={(e) => setNewPane(e.target.value as 'price' | 'sub')}
                      className="w-full rounded border border-[#2a2e39] bg-[#131722] px-2 py-1 text-slate-100"
                    >
                      <option value="sub">Sub-pane</option>
                      <option value="price">Price Overlay</option>
                    </select>
                  </label>
                  <label className="block space-y-1">
                    <span className="text-[11px] text-[#9598a1]">Color</span>
                    <input
                      type="color"
                      value={newColor}
                      onChange={(e) => setNewColor(e.target.value)}
                      className="w-full h-7 rounded border border-[#2a2e39] bg-[#131722] px-1 cursor-pointer"
                    />
                  </label>
                </div>
                <button
                  type="submit"
                  className="w-full py-1.5 rounded bg-[#089981] hover:bg-[#07846f] text-white font-medium transition"
                >
                  Save to custom-indicators/ &amp; Add to Chart
                </button>
              </form>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex items-center justify-between px-4 py-2.5 border-t border-[#2a2e39] bg-[#1e222d] text-xs">
          <button
            type="button"
            onClick={() => {
              onChange(DEFAULT_INDICATOR_CONFIG);
              onChangeExtraIndicators?.([]);
            }}
            className="flex items-center gap-1.5 text-[#9598a1] hover:text-white"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Reset Defaults
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 rounded-md bg-[#2962ff] hover:bg-[#1e53e5] text-white font-medium"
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
    <label className="flex items-center justify-between rounded-lg border border-[#2a2e39] bg-[#0c1018] p-2.5 cursor-pointer">
      <span className="font-medium text-slate-200">{label}</span>
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onToggle(e.target.checked)}
        className="accent-[#2962ff]"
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
    <div className="flex items-center justify-between gap-3 rounded-lg border border-[#2a2e39] bg-[#0c1018] p-2.5">
      <label className="flex items-center gap-2 cursor-pointer font-medium text-slate-200">
        <input
          type="checkbox"
          checked={checked}
          onChange={(e) => onToggle(e.target.checked)}
          className="accent-[#2962ff]"
        />
        <span
          className="w-2.5 h-2.5 rounded-full shrink-0"
          style={{ backgroundColor: color }}
        />
        {label}
      </label>
      <div className="flex items-center gap-1.5">
        <span className="text-[11px] text-[#787b86]">Length</span>
        <input
          type="number"
          min={1}
          max={500}
          value={period}
          onChange={(e) => onPeriodChange(Math.max(1, Number(e.target.value) || 1))}
          className="w-16 rounded border border-[#2a2e39] bg-[#131722] px-2 py-1 font-mono text-slate-100 text-right"
        />
      </div>
    </div>
  );
}
