import { useMemo } from 'react';
import type { EChartsOption } from 'echarts';
import type { AssetId, TelemetryFrame } from '../types/telemetry';
import { EChartBox } from './EChartBox';

interface VerificationChartsProps {
  history: TelemetryFrame[];
  latest: TelemetryFrame;
  activeAsset: AssetId;
  onSelectAsset: (asset: AssetId) => void;
}

const ASSET_LABELS: Record<AssetId, string> = {
  equity: 'Equity (股指)',
  fx: 'FX (外汇)',
  bond: 'Bond (国债)',
  commodity: 'Commodity (商品)',
};

export function VerificationCharts({
  history,
  latest,
  activeAsset,
  onSelectAsset,
}: VerificationChartsProps) {
  const steps = useMemo(() => history.map((f) => f.step), [history]);

  const priceOption: EChartsOption = useMemo(() => {
    const prices = history.map((f) => f.markets[activeAsset].price);
    const fundamentals = history.map((f) => f.markets[activeAsset].fundamental);
    return {
      animation: false,
      grid: { left: 52, right: 16, top: 28, bottom: 24 },
      tooltip: { trigger: 'axis' },
      legend: { data: ['Price P_t', 'Fundamental F_t'], top: 0, textStyle: { color: '#cbd5e1', fontSize: 11 } },
      xAxis: { type: 'category', data: steps, axisLabel: { color: '#94a3b8', fontSize: 10 } },
      yAxis: {
        type: 'value',
        scale: true,
        splitLine: { lineStyle: { color: '#1e293b' } },
        axisLabel: { color: '#94a3b8', fontSize: 10 },
      },
      series: [
        { name: 'Price P_t', type: 'line', data: prices, showSymbol: false, lineStyle: { width: 1.8, color: '#38bdf8' } },
        {
          name: 'Fundamental F_t',
          type: 'line',
          data: fundamentals,
          showSymbol: false,
          lineStyle: { width: 1.5, type: 'dashed', color: '#f59e0b' },
        },
      ],
    };
  }, [history, steps, activeAsset]);

  const cohortOption: EChartsOption = useMemo(() => {
    const fund = history.map((f) => Number((f.cohorts.fundamentalShare * 100).toFixed(2)));
    const chart = history.map((f) => Number((f.cohorts.chartistShare * 100).toFixed(2)));
    const gov = history.map((f) => Number((f.cohorts.governmentShare * 100).toFixed(2)));
    return {
      animation: false,
      grid: { left: 44, right: 16, top: 28, bottom: 24 },
      tooltip: { trigger: 'axis' },
      legend: {
        data: ['Fundamental %', 'Chartist %', 'Gov/CB %'],
        top: 0,
        textStyle: { color: '#cbd5e1', fontSize: 11 },
      },
      xAxis: { type: 'category', data: steps, axisLabel: { color: '#94a3b8', fontSize: 10 } },
      yAxis: {
        type: 'value',
        min: 0,
        max: 100,
        splitLine: { lineStyle: { color: '#1e293b' } },
        axisLabel: { color: '#94a3b8', fontSize: 10 },
      },
      series: [
        { name: 'Fundamental %', type: 'line', stack: 'share', areaStyle: { opacity: 0.25 }, showSymbol: false, data: fund, lineStyle: { width: 1.3, color: '#22c55e' } },
        { name: 'Chartist %', type: 'line', stack: 'share', areaStyle: { opacity: 0.25 }, showSymbol: false, data: chart, lineStyle: { width: 1.3, color: '#f43f5e' } },
        { name: 'Gov/CB %', type: 'line', stack: 'share', areaStyle: { opacity: 0.25 }, showSymbol: false, data: gov, lineStyle: { width: 1.3, color: '#a855f7' } },
      ],
    };
  }, [history, steps]);

  const macroOption: EChartsOption = useMemo(() => {
    const reserves = history.map((f) => f.macro.fxReserves);
    const stability = history.map((f) => Number((f.macro.bankStability * 100).toFixed(2)));
    const rate = history.map((f) => Number((f.macro.interestRate * 100).toFixed(2)));
    return {
      animation: false,
      grid: { left: 48, right: 44, top: 28, bottom: 24 },
      tooltip: { trigger: 'axis' },
      legend: {
        data: ['FX Reserves', 'Bank Stability %', 'Rate %'],
        top: 0,
        textStyle: { color: '#cbd5e1', fontSize: 11 },
      },
      xAxis: { type: 'category', data: steps, axisLabel: { color: '#94a3b8', fontSize: 10 } },
      yAxis: [
        {
          type: 'value',
          scale: true,
          splitLine: { lineStyle: { color: '#1e293b' } },
          axisLabel: { color: '#94a3b8', fontSize: 10 },
        },
        {
          type: 'value',
          min: 0,
          max: 100,
          splitLine: { show: false },
          axisLabel: { color: '#94a3b8', fontSize: 10 },
        },
      ],
      series: [
        { name: 'FX Reserves', type: 'line', yAxisIndex: 0, showSymbol: false, data: reserves, lineStyle: { width: 1.6, color: '#eab308' } },
        { name: 'Bank Stability %', type: 'line', yAxisIndex: 1, showSymbol: false, data: stability, lineStyle: { width: 1.5, color: '#14b8a6' } },
        { name: 'Rate %', type: 'line', yAxisIndex: 1, showSymbol: false, data: rate, lineStyle: { width: 1.5, color: '#fb7185' } },
      ],
    };
  }, [history, steps]);

  const m = latest.markets[activeAsset];
  const st = latest.stats;

  return (
    <section className="main-col">
      <div className="asset-tabs-bar">
        <div className="tabs">
          {(['equity', 'fx', 'bond', 'commodity'] as AssetId[]).map((a) => (
            <button
              key={a}
              type="button"
              className={activeAsset === a ? 'tab active' : 'tab'}
              onClick={() => onSelectAsset(a)}
            >
              {ASSET_LABELS[a]}
            </button>
          ))}
        </div>

        <div className="quote-strip mono">
          <span>P={m.price}</span>
          <span>F={m.fundamental}</span>
          <span>Spread={m.spread}</span>
          <span>Ret={m.dailyReturn >= 0 ? `+${m.dailyReturn}%` : `${m.dailyReturn}%`}</span>
          <span>Vol={m.volume}</span>
        </div>
      </div>

      <div className="charts-stack">
        <div className="card chart-card">
          <div className="card-header">
            <span>Price vs Fundamental ({activeAsset})</span>
            <span className="muted small mono">
              Misalignment: {(((m.price - m.fundamental) / m.fundamental) * 100).toFixed(2)}%
            </span>
          </div>
          <EChartBox option={priceOption} height={195} />
        </div>

        <div className="charts-two-col">
          <div className="card chart-card">
            <div className="card-header">
              <span>Agent Strategy Shares</span>
              <span className="muted small mono">Bankruptcies: {latest.cohorts.bankruptCount}</span>
            </div>
            <EChartBox option={cohortOption} height={165} />
          </div>

          <div className="card chart-card">
            <div className="card-header">
              <span>Macro & Stability</span>
              <span className="muted small mono">
                GDP {(latest.macro.gdpGrowth * 100).toFixed(2)}% · CPI {(latest.macro.inflation * 100).toFixed(2)}%
              </span>
            </div>
            <EChartBox option={macroOption} height={165} />
          </div>
        </div>
      </div>

      <div className="card stats-strip">
        <div className="stats-grid mono">
          <div>
            <span className="label">N (days)</span>
            <strong>{st.sampleSize}</strong>
          </div>
          <div>
            <span className="label">Var(r%)</span>
            <strong>{st.returnVarPct2}</strong>
          </div>
          <div>
            <span className="label">Excess Kurt</span>
            <strong>{st.excessKurtosis}</strong>
          </div>
          <div>
            <span className="label">Min / Max %</span>
            <strong>
              {st.minReturnPct} / {st.maxReturnPct}
            </strong>
          </div>
          <div>
            <span className="label">ACF(r,1)</span>
            <strong>{st.retAcf1}</strong>
          </div>
          <div>
            <span className="label">ACF(|r|, 1/5/10)</span>
            <strong>
              {st.absRetAcf1} / {st.absRetAcf5} / {st.absRetAcf10}
            </strong>
          </div>
          <div>
            <span className="label">Max DD %</span>
            <strong>{st.maxDrawdownPct}%</strong>
          </div>
        </div>
      </div>
    </section>
  );
}
