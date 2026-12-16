import { useState } from 'react';
import { SCENARIOS } from '../services/mockEngine';
import type { TransportMode } from '../services/transport';
import type { InvariantCheck, RunConfig, ScenarioId, SimParams } from '../types/telemetry';

interface ControlBarProps {
  config: RunConfig;
  step: number;
  autoRunning: boolean;
  mode: TransportMode;
  invariants: InvariantCheck[];
  anomalyCount: number;
  apiError: string | null;
  onChangeMode: (mode: TransportMode) => void;
  onResetRun: (nextConfig: RunConfig) => void;
  onStep: (n: number) => void;
  onToggleAuto: () => void;
}

export function ControlBar({
  config,
  step,
  autoRunning,
  mode,
  invariants,
  anomalyCount,
  apiError,
  onChangeMode,
  onResetRun,
  onStep,
  onToggleAuto,
}: ControlBarProps) {
  const [showParams, setShowParams] = useState(false);
  const [seedInput, setSeedInput] = useState(String(config.seed));
  const [draftParams, setDraftParams] = useState<SimParams>(config.params);

  const allInvariantsOk = invariants.every((i) => i.ok);

  const handleScenarioChange = (scenarioId: ScenarioId) => {
    const meta = SCENARIOS.find((s) => s.id === scenarioId) ?? SCENARIOS[0];
    setDraftParams(meta.defaultParams);
    onResetRun({
      scenario: scenarioId,
      seed: Number(seedInput) || 42,
      params: meta.defaultParams,
    });
  };

  const handleApplyReset = () => {
    const parsedSeed = Number(seedInput) || 42;
    onResetRun({
      scenario: config.scenario,
      seed: parsedSeed,
      params: draftParams,
    });
  };

  const updateParam = (key: keyof SimParams, raw: string) => {
    const val = Number(raw);
    if (Number.isFinite(val)) {
      setDraftParams((prev) => ({ ...prev, [key]: val }));
    }
  };

  return (
    <header className="topbar">
      <div className="topbar-row">
        <div className="brand">
          <strong>CAPITAL WARS</strong>
          <span className="muted">Algorithm Testbench</span>
          <span className="badge mono">Day {step}</span>
        </div>

        <div className="controls-group">
          <label className="inline-field">
            <span>Scenario</span>
            <select
              value={config.scenario}
              onChange={(e) => handleScenarioChange(e.target.value as ScenarioId)}
            >
              {SCENARIOS.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
            </select>
          </label>

          <label className="inline-field">
            <span>Seed</span>
            <input
              type="number"
              className="w-20 mono"
              value={seedInput}
              onChange={(e) => setSeedInput(e.target.value)}
            />
          </label>

          <button type="button" onClick={() => setShowParams((v) => !v)}>
            {showParams ? 'Hide Params' : 'Params'}
          </button>
          <button type="button" onClick={handleApplyReset}>
            Reset
          </button>
        </div>

        <div className="controls-group">
          <button type="button" className="primary" onClick={() => onStep(1)} disabled={autoRunning}>
            Step +1
          </button>
          <button type="button" onClick={() => onStep(50)} disabled={autoRunning}>
            Run 50
          </button>
          <button type="button" onClick={() => onStep(200)} disabled={autoRunning}>
            Run 200
          </button>
          <button type="button" onClick={() => onStep(600)} disabled={autoRunning}>
            Run 600
          </button>
          <button type="button" onClick={onToggleAuto}>
            {autoRunning ? 'Pause' : 'Auto'}
          </button>
        </div>

        <div className="controls-group">
          <label className="inline-field">
            <span>Source</span>
            <select
              value={mode}
              onChange={(e) => onChangeMode(e.target.value as TransportMode)}
            >
              <option value="mock">Mock Engine</option>
              <option value="api">Live API (/api)</option>
            </select>
          </label>

          <span
            className={`status-pill ${allInvariantsOk && anomalyCount === 0 ? 'ok' : 'fail'}`}
            title={invariants.map((i) => `${i.name}: ${i.ok ? 'OK' : 'FAIL'} (${i.detail})`).join('\n')}
          >
            AI Watch: {allInvariantsOk ? 'INVARIANTS PASS' : 'INVARIANT FAIL'}
            {anomalyCount > 0 ? ` · ${anomalyCount} alerts` : ''}
          </span>
        </div>
      </div>

      {apiError && <div className="error-banner">{apiError}</div>}

      {showParams && (
        <div className="params-drawer">
          <label>
            <span>Trend (c/g)</span>
            <input
              type="number"
              step="0.02"
              value={draftParams.trendStrength}
              onChange={(e) => updateParam('trendStrength', e.target.value)}
            />
          </label>
          <label>
            <span>Switch (β/s1)</span>
            <input
              type="number"
              step="0.1"
              value={draftParams.switchingIntensity}
              onChange={(e) => updateParam('switchingIntensity', e.target.value)}
            />
          </label>
          <label>
            <span>CB Strength</span>
            <input
              type="number"
              step="0.05"
              value={draftParams.cbIntervention}
              onChange={(e) => updateParam('cbIntervention', e.target.value)}
            />
          </label>
          <label>
            <span>CB Lag (days)</span>
            <input
              type="number"
              step="1"
              min="0"
              value={draftParams.cbLagDays}
              onChange={(e) => updateParam('cbLagDays', e.target.value)}
            />
          </label>
          <label>
            <span>Short Cost/yr</span>
            <input
              type="number"
              step="0.005"
              value={draftParams.shortCostAnnual}
              onChange={(e) => updateParam('shortCostAnnual', e.target.value)}
            />
          </label>
          <label>
            <span>Initial Cash</span>
            <input
              type="number"
              step="100000"
              value={draftParams.initialCash}
              onChange={(e) => updateParam('initialCash', e.target.value)}
            />
          </label>
          <button type="button" className="primary" onClick={handleApplyReset}>
            Apply & Reset
          </button>
        </div>
      )}
    </header>
  );
}
