import { useState } from 'react';
import { Shield, X } from 'lucide-react';
import type { RiskStatusSnapshot, UpdateRiskProfilePayload } from '../../services/apiClient';

interface RiskSettingsModalProps {
  status: RiskStatusSnapshot;
  onSaveProfile: (payload: UpdateRiskProfilePayload) => Promise<boolean>;
  onClearCooldown: () => Promise<void>;
  onClose: () => void;
}

const ALL_SESSIONS = ['ASIA', 'LONDON', 'NEW_YORK', 'OFF_HOURS'] as const;

export function RiskSettingsModal({
  status,
  onSaveProfile,
  onClearCooldown,
  onClose,
}: RiskSettingsModalProps) {
  const p = status.profile;
  const [maxRiskPct, setMaxRiskPct] = useState(String(p.maxRiskPerTradePct));
  const [minRr, setMinRr] = useState(String(p.minRiskRewardRatio));
  const [maxDailyLossPct, setMaxDailyLossPct] = useState(String(p.maxDailyLossPct));
  const [maxDrawdownPct, setMaxDrawdownPct] = useState(String(p.maxDrawdownPct));
  const [maxExposurePct, setMaxExposurePct] = useState(String(p.maxExposurePct));
  const [lossLimit, setLossLimit] = useState(String(p.consecutiveLossCooldownLimit));
  const [cooldownMin, setCooldownMin] = useState(String(p.cooldownMinutes));
  const [maxTrades, setMaxTrades] = useState(String(p.maxTradesPerDay));
  const [sessions, setSessions] = useState<string[]>(p.allowedSessions);
  const [saving, setSaving] = useState(false);

  const toggleSession = (session: string) => {
    setSessions((prev) =>
      prev.includes(session) ? prev.filter((s) => s !== session) : [...prev, session],
    );
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (sessions.length === 0) return;
    setSaving(true);
    try {
      const ok = await onSaveProfile({
        maxRiskPerTradePct: Number(maxRiskPct),
        minRiskRewardRatio: Number(minRr),
        maxDailyLossPct: Number(maxDailyLossPct),
        maxDrawdownPct: Number(maxDrawdownPct),
        maxExposurePct: Number(maxExposurePct),
        consecutiveLossCooldownLimit: Number(lossLimit),
        cooldownMinutes: Number(cooldownMin),
        maxTradesPerDay: Number(maxTrades),
        allowedSessions: sessions,
      });
      if (ok) onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
      <div className="w-full max-w-xl rounded-xl border border-[#263044] bg-[#0b0e14] shadow-2xl overflow-hidden">
        <div className="px-4 py-3 border-b border-[#1e2536] flex items-center justify-between bg-[#0f131b]">
          <div className="flex items-center gap-2">
            <Shield className="w-4 h-4 text-sky-400" />
            <h2 className="text-sm font-semibold text-slate-100">
              Backend Risk & Trading Discipline Rules
            </h2>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-white">
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-4 text-xs max-h-[82vh] overflow-y-auto">
          {/* Live Telemetry */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded border border-[#1e2536] bg-[#0f131b] p-2.5 font-mono">
            <div>
              <div className="text-[10px] text-slate-500">Trades Today</div>
              <div className="text-slate-100">
                {status.tradesTodayCount} / {p.maxTradesPerDay}
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">Daily Loss</div>
              <div className={status.dailyLossPct > 0 ? 'text-rose-400' : 'text-emerald-400'}>
                {status.dailyLossPct.toFixed(2)}% / {p.maxDailyLossPct}%
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">Drawdown</div>
              <div className="text-slate-100">
                {status.currentDrawdownPct.toFixed(2)}% / {p.maxDrawdownPct}%
              </div>
            </div>
            <div>
              <div className="text-[10px] text-slate-500">Consec. Losses</div>
              <div className="text-amber-300">
                {status.consecutiveLosses} / {p.consecutiveLossCooldownLimit}
              </div>
            </div>
          </div>

          {status.cooldownActive && (
            <div className="flex items-center justify-between rounded border border-amber-500/40 bg-amber-500/15 px-3 py-2 text-amber-200">
              <span>
                Loss Cooldown Active: {status.cooldownRemainingSeconds}s remaining (UTC Session:{' '}
                {status.currentUtcSession})
              </span>
              <button
                type="button"
                onClick={() => void onClearCooldown()}
                className="px-2 py-0.5 rounded bg-amber-500/25 border border-amber-400/50 text-amber-100"
              >
                Reset Cooldown
              </button>
            </div>
          )}

          <form onSubmit={handleSave} className="space-y-3">
            <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Max Risk / Trade (%)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.1"
                  max="25"
                  required
                  value={maxRiskPct}
                  onChange={(e) => setMaxRiskPct(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Min Risk:Reward</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="20"
                  required
                  value={minRr}
                  onChange={(e) => setMinRr(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Max Daily Loss (%)</span>
                <input
                  type="number"
                  step="0.1"
                  min="0.5"
                  max="50"
                  required
                  value={maxDailyLossPct}
                  onChange={(e) => setMaxDailyLossPct(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Max Drawdown (%)</span>
                <input
                  type="number"
                  step="0.5"
                  min="1"
                  max="80"
                  required
                  value={maxDrawdownPct}
                  onChange={(e) => setMaxDrawdownPct(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Max Exposure (%)</span>
                <input
                  type="number"
                  step="5"
                  min="5"
                  max="500"
                  required
                  value={maxExposurePct}
                  onChange={(e) => setMaxExposurePct(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Max Trades / Day</span>
                <input
                  type="number"
                  min="1"
                  max="200"
                  required
                  value={maxTrades}
                  onChange={(e) => setMaxTrades(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Loss Streak Cooldown</span>
                <input
                  type="number"
                  min="1"
                  max="20"
                  required
                  value={lossLimit}
                  onChange={(e) => setLossLimit(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="text-slate-400">Cooldown Duration (min)</span>
                <input
                  type="number"
                  min="1"
                  max="1440"
                  required
                  value={cooldownMin}
                  onChange={(e) => setCooldownMin(e.target.value)}
                  className="rounded bg-[#141a26] border border-[#263044] px-2.5 py-1.5 font-mono text-slate-100"
                />
              </label>
            </div>

            <div className="space-y-1.5">
              <div className="text-slate-400">
                Allowed UTC Trading Sessions (Current:{' '}
                <strong className="text-sky-300 font-mono">{status.currentUtcSession}</strong>)
              </div>
              <div className="flex flex-wrap gap-2">
                {ALL_SESSIONS.map((sess) => {
                  const active = sessions.includes(sess);
                  return (
                    <button
                      key={sess}
                      type="button"
                      onClick={() => toggleSession(sess)}
                      className={`px-2.5 py-1 rounded border font-mono text-[11px] ${
                        active
                          ? 'bg-sky-500/20 border-sky-400/60 text-sky-200'
                          : 'bg-[#141a26] border-[#263044] text-slate-400'
                      }`}
                    >
                      {sess}
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-[#1e2536]">
              <button
                type="button"
                onClick={onClose}
                className="px-3 py-1.5 rounded border border-[#263044] text-slate-300 hover:text-white"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || sessions.length === 0}
                className="px-4 py-1.5 rounded bg-sky-600 hover:bg-sky-500 text-white font-semibold disabled:opacity-45"
              >
                {saving ? 'Saving...' : 'Save Risk Rules'}
              </button>
            </div>
          </form>
        </div>
      </div>
    </div>
  );
}
