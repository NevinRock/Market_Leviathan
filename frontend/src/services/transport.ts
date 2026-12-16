import type { AssetId, OrderRequest, RunConfig, ShockRequest, TelemetryFrame } from '../types/telemetry';
import { MockSimulationEngine } from './mockEngine';

export type TransportMode = 'mock' | 'api';

export interface SimulationTransport {
  mode: TransportMode;
  createRun: (config: RunConfig) => Promise<TelemetryFrame>;
  step: (steps: number) => Promise<TelemetryFrame>;
  submitOrder: (order: OrderRequest) => Promise<TelemetryFrame>;
  injectShock: (shock: ShockRequest) => Promise<TelemetryFrame>;
  setFocusAsset: (asset: AssetId) => void;
  subscribeStream?: (runId: string, onFrame: (frame: TelemetryFrame) => void) => () => void;
}

export class MockTransport implements SimulationTransport {
  mode: TransportMode = 'mock';
  private engine: MockSimulationEngine;

  constructor(initialConfig: RunConfig) {
    this.engine = new MockSimulationEngine(initialConfig);
  }

  async createRun(config: RunConfig): Promise<TelemetryFrame> {
    return this.engine.reset(config);
  }

  async step(steps: number): Promise<TelemetryFrame> {
    return this.engine.step(steps);
  }

  async submitOrder(order: OrderRequest): Promise<TelemetryFrame> {
    return this.engine.submitOrder(order);
  }

  async injectShock(shock: ShockRequest): Promise<TelemetryFrame> {
    return this.engine.injectShock(shock);
  }

  setFocusAsset(asset: AssetId): void {
    this.engine.setFocusAsset(asset);
  }
}

export class HttpSseTransport implements SimulationTransport {
  mode: TransportMode = 'api';
  private runId = '';
  private baseUrl: string;

  constructor(baseUrl = '/api') {
    this.baseUrl = baseUrl;
  }

  private async postJson<T>(path: string, body: unknown): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const text = await res.text();
      throw new Error(`API ${path} failed (${res.status}): ${text}`);
    }
    return (await res.json()) as T;
  }

  async createRun(config: RunConfig): Promise<TelemetryFrame> {
    const frame = await this.postJson<TelemetryFrame>('/runs', config);
    this.runId = frame.runId;
    return frame;
  }

  async step(steps: number): Promise<TelemetryFrame> {
    return this.postJson<TelemetryFrame>(`/runs/${this.runId}/step`, { steps });
  }

  async submitOrder(order: OrderRequest): Promise<TelemetryFrame> {
    return this.postJson<TelemetryFrame>(`/runs/${this.runId}/orders`, order);
  }

  async injectShock(shock: ShockRequest): Promise<TelemetryFrame> {
    return this.postJson<TelemetryFrame>(`/runs/${this.runId}/shock`, shock);
  }

  setFocusAsset(_asset: AssetId): void {
    // Live backend returns stats for all or configured focus; frontend can also inspect directly.
  }

  subscribeStream(runId: string, onFrame: (frame: TelemetryFrame) => void): () => void {
    const es = new EventSource(`${this.baseUrl}/runs/${runId}/stream`);
    es.onmessage = (ev) => {
      try {
        const frame = JSON.parse(ev.data) as TelemetryFrame;
        onFrame(frame);
      } catch {
        // Ignore malformed heartbeat frames
      }
    };
    return () => es.close();
  }
}
