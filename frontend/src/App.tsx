import { useCallback, useEffect, useRef, useState } from 'react';
import { ControlBar } from './components/ControlBar';
import { OperatorPanel } from './components/OperatorPanel';
import { RawInspector } from './components/RawInspector';
import { VerificationCharts } from './components/VerificationCharts';
import { aiObserver } from './services/aiObserver';
import { SCENARIOS } from './services/mockEngine';
import { HttpSseTransport, MockTransport, type SimulationTransport, type TransportMode } from './services/transport';
import type { AssetId, OrderRequest, RunConfig, ShockRequest, TelemetryFrame } from './types/telemetry';

const INITIAL_CONFIG: RunConfig = {
  scenario: SCENARIOS[0].id,
  seed: 42,
  params: { ...SCENARIOS[0].defaultParams },
};

export function App() {
  const [config, setConfig] = useState<RunConfig>(INITIAL_CONFIG);
  const [mode, setMode] = useState<TransportMode>('mock');
  const [activeAsset, setActiveAsset] = useState<AssetId>(SCENARIOS[0].focusAsset);
  const [history, setHistory] = useState<TelemetryFrame[]>([]);
  const [autoRunning, setAutoRunning] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);

  const transportRef = useRef<SimulationTransport>(new MockTransport(INITIAL_CONFIG));

  const initRun = useCallback(async (nextConfig: RunConfig, targetMode: TransportMode) => {
    setAutoRunning(false);
    setApiError(null);
    const nextTransport =
      targetMode === 'mock' ? new MockTransport(nextConfig) : new HttpSseTransport('/api');
    transportRef.current = nextTransport;

    try {
      const initialFrame = await nextTransport.createRun(nextConfig);
      const meta = SCENARIOS.find((s) => s.id === nextConfig.scenario) ?? SCENARIOS[0];
      setConfig(nextConfig);
      setActiveAsset(meta.focusAsset);
      nextTransport.setFocusAsset(meta.focusAsset);
      setHistory([initialFrame]);
      aiObserver.reset(initialFrame);
    } catch (err) {
      setApiError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void initRun(INITIAL_CONFIG, 'mock');
  }, [initRun]);

  const appendFrame = useCallback((frame: TelemetryFrame) => {
    setHistory((prev) => {
      const next = [...prev, frame];
      return next.length > 1500 ? next.slice(next.length - 1500) : next;
    });
    aiObserver.push(frame);
  }, []);

  const handleStep = useCallback(
    async (n: number) => {
      setApiError(null);
      try {
        const frame = await transportRef.current.step(n);
        appendFrame(frame);
      } catch (err) {
        setAutoRunning(false);
        setApiError(err instanceof Error ? err.message : String(err));
      }
    },
    [appendFrame],
  );

  const handleOrder = useCallback(
    async (order: OrderRequest) => {
      setApiError(null);
      try {
        const frame = await transportRef.current.submitOrder(order);
        appendFrame(frame);
      } catch (err) {
        setApiError(err instanceof Error ? err.message : String(err));
      }
    },
    [appendFrame],
  );

  const handleShock = useCallback(
    async (shock: ShockRequest) => {
      setApiError(null);
      try {
        const frame = await transportRef.current.injectShock(shock);
        appendFrame(frame);
      } catch (err) {
        setApiError(err instanceof Error ? err.message : String(err));
      }
    },
    [appendFrame],
  );

  const handleSelectAsset = useCallback((asset: AssetId) => {
    setActiveAsset(asset);
    transportRef.current.setFocusAsset(asset);
  }, []);

  const handleChangeMode = useCallback(
    (nextMode: TransportMode) => {
      setMode(nextMode);
      void initRun(config, nextMode);
    },
    [config, initRun],
  );

  useEffect(() => {
    if (!autoRunning) return;
    const timer = window.setInterval(() => {
      void handleStep(1);
    }, 220);
    return () => window.clearInterval(timer);
  }, [autoRunning, handleStep]);

  const latest = history.at(-1);

  if (!latest) {
    return (
      <div className="loading-shell">
        <p>Initializing Capital Wars Testbench...</p>
        {apiError && <div className="error-banner">{apiError}</div>}
      </div>
    );
  }

  return (
    <div className="app-shell">
      <ControlBar
        config={config}
        step={latest.step}
        autoRunning={autoRunning}
        mode={mode}
        invariants={latest.invariants}
        anomalyCount={aiObserver.getAnomalies().length}
        apiError={apiError}
        onChangeMode={handleChangeMode}
        onResetRun={(nextCfg) => void initRun(nextCfg, mode)}
        onStep={(n) => void handleStep(n)}
        onToggleAuto={() => setAutoRunning((v) => !v)}
      />

      <main className="workspace-grid">
        <OperatorPanel
          activeAsset={activeAsset}
          player={latest.player}
          currentPrice={latest.markets[activeAsset].price}
          onSubmitOrder={(o) => void handleOrder(o)}
          onInjectShock={(s) => void handleShock(s)}
        />

        <div className="right-stack">
          <VerificationCharts
            history={history}
            latest={latest}
            activeAsset={activeAsset}
            onSelectAsset={handleSelectAsset}
          />

          <RawInspector latest={latest} activeAsset={activeAsset} />
        </div>
      </main>
    </div>
  );
}

export default App;
