import { useState } from 'react';
import { aiObserver } from '../services/aiObserver';
import type { AssetId, TelemetryFrame } from '../types/telemetry';

interface RawInspectorProps {
  latest: TelemetryFrame;
  activeAsset: AssetId;
}

type InspectorTab = 'lob' | 'macro' | 'invariants' | 'events' | 'ai_telemetry';

export function RawInspector({ latest, activeAsset }: RawInspectorProps) {
  const [tab, setTab] = useState<InspectorTab>('ai_telemetry');
  const [copied, setCopied] = useState(false);

  const book = latest.markets[activeAsset];
  const anomalies = aiObserver.getAnomalies();

  const handleCopyJsonl = async () => {
    try {
      await navigator.clipboard.writeText(aiObserver.exportJsonl());
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      // Clipboard may be blocked in headless contexts; ignore silently.
    }
  };

  return (
    <section className="card inspector-section">
      <div className="inspector-header">
        <div className="tabs">
          <button type="button" className={tab === 'ai_telemetry' ? 'tab active' : 'tab'} onClick={() => setTab('ai_telemetry')}>
            AI Telemetry & Hook
          </button>
          <button type="button" className={tab === 'invariants' ? 'tab active' : 'tab'} onClick={() => setTab('invariants')}>
            Invariants ({latest.invariants.filter((i) => i.ok).length}/{latest.invariants.length})
          </button>
          <button type="button" className={tab === 'lob' ? 'tab active' : 'tab'} onClick={() => setTab('lob')}>
            L2 Book ({activeAsset})
          </button>
          <button type="button" className={tab === 'macro' ? 'tab active' : 'tab'} onClick={() => setTab('macro')}>
            Macro Raw
          </button>
          <button type="button" className={tab === 'events' ? 'tab active' : 'tab'} onClick={() => setTab('events')}>
            Event Log ({latest.events.length})
          </button>
        </div>

        <button type="button" onClick={handleCopyJsonl}>
          {copied ? 'Copied JSONL' : 'Export JSONL Trace'}
        </button>
      </div>

      <div className="inspector-body">
        {tab === 'ai_telemetry' && (
          <div className="ai-panel">
            <div className="ai-endpoints mono">
              <div>
                <strong>Browser Hook:</strong>{' '}
                <code>window.__TESTBENCH_OBSERVER__.getLatestFrame()</code> ·{' '}
                <code>subscribe(cb)</code> · <code>getAnomalies()</code> ·{' '}
                <code>Event: testbench:frame</code>
              </div>
              <div>
                <strong>Backend Stream Contract:</strong>{' '}
                <code>GET /api/runs/{latest.runId}/stream (SSE)</code> ·{' '}
                <code>GET /api/runs/{latest.runId}/telemetry</code> ·{' '}
                <span>Recorded anomalies: {anomalies.length}</span>
              </div>
            </div>
            <pre className="json-dump mono">{JSON.stringify(latest, null, 2)}</pre>
          </div>
        )}

        {tab === 'invariants' && (
          <table className="compact-table mono">
            <thead>
              <tr>
                <th>Invariant</th>
                <th>Status</th>
                <th>Detail</th>
              </tr>
            </thead>
            <tbody>
              {latest.invariants.map((inv) => (
                <tr key={inv.name}>
                  <td>{inv.name}</td>
                  <td className={inv.ok ? 'pos-text' : 'neg-text'}>{inv.ok ? 'PASS' : 'FAIL'}</td>
                  <td>{inv.detail}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}

        {tab === 'lob' && (
          <div className="lob-grid mono">
            <table>
              <thead>
                <tr>
                  <th>Bid Size</th>
                  <th>Bid Price</th>
                </tr>
              </thead>
              <tbody>
                {book.bids.map((lvl, idx) => (
                  <tr key={idx}>
                    <td>{lvl.size}</td>
                    <td className="pos-text">{lvl.price}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <table>
              <thead>
                <tr>
                  <th>Ask Price</th>
                  <th>Ask Size</th>
                </tr>
              </thead>
              <tbody>
                {book.asks.map((lvl, idx) => (
                  <tr key={idx}>
                    <td className="neg-text">{lvl.price}</td>
                    <td>{lvl.size}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'macro' && (
          <table className="compact-table mono">
            <thead>
              <tr>
                <th>Indicator</th>
                <th>Value</th>
                <th>Indicator</th>
                <th>Value</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>GDP Growth</td>
                <td>{(latest.macro.gdpGrowth * 100).toFixed(2)}%</td>
                <td>Inflation</td>
                <td>{(latest.macro.inflation * 100).toFixed(2)}%</td>
              </tr>
              <tr>
                <td>Interest Rate</td>
                <td>{(latest.macro.interestRate * 100).toFixed(2)}%</td>
                <td>Unemployment</td>
                <td>{(latest.macro.unemployment * 100).toFixed(2)}%</td>
              </tr>
              <tr>
                <td>Gov Debt / GDP</td>
                <td>{(latest.macro.govDebtToGdp * 100).toFixed(1)}%</td>
                <td>Fiscal Balance</td>
                <td>{(latest.macro.fiscalBalance * 100).toFixed(2)}%</td>
              </tr>
              <tr>
                <td>FX Reserves</td>
                <td>{latest.macro.fxReserves}</td>
                <td>Bank Stability</td>
                <td>{(latest.macro.bankStability * 100).toFixed(1)}%</td>
              </tr>
              <tr>
                <td>Investor Confidence</td>
                <td>{(latest.macro.investorConfidence * 100).toFixed(1)}%</td>
                <td>Retail Sentiment</td>
                <td>{latest.cohorts.retailSentiment}</td>
              </tr>
            </tbody>
          </table>
        )}

        {tab === 'events' && (
          <ul className="event-log mono">
            {[...latest.events].reverse().map((ev, i) => (
              <li key={`${ev.step}-${i}`}>
                <span className="muted">[Day {ev.step}]</span>{' '}
                <span className="badge-sm">{ev.category}</span> {ev.message}
              </li>
            ))}
          </ul>
        )}
      </div>
    </section>
  );
}
