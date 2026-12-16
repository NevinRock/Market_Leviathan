import type { AnomalyRecord, InvariantCheck, SimStats, TelemetryFrame } from '../types/telemetry';

export interface TestbenchObserverAPI {
  version: string;
  getLatestFrame: () => TelemetryFrame | null;
  getHistory: (limit?: number) => TelemetryFrame[];
  getAnomalies: () => Array<{ step: number; invariants: InvariantCheck[]; anomalies: AnomalyRecord[] }>;
  getStats: () => SimStats | null;
  subscribe: (cb: (frame: TelemetryFrame) => void) => () => void;
  exportJsonl: () => string;
}

declare global {
  interface Window {
    __TESTBENCH_OBSERVER__?: TestbenchObserverAPI;
  }
}

const MAX_HISTORY = 2000;

class AiObserverBridge {
  private history: TelemetryFrame[] = [];
  private listeners = new Set<(frame: TelemetryFrame) => void>();

  constructor() {
    this.mountGlobal();
  }

  private mountGlobal(): void {
    if (typeof window === 'undefined') return;
    window.__TESTBENCH_OBSERVER__ = {
      version: '1.0.0',
      getLatestFrame: () => this.getLatestFrame(),
      getHistory: (limit?: number) => this.getHistory(limit),
      getAnomalies: () => this.getAnomalies(),
      getStats: () => this.getStats(),
      subscribe: (cb: (frame: TelemetryFrame) => void) => this.subscribe(cb),
      exportJsonl: () => this.exportJsonl(),
    };
  }

  reset(initialFrame?: TelemetryFrame): void {
    this.history = initialFrame ? [initialFrame] : [];
    if (initialFrame) {
      this.publish(initialFrame, false);
    } else {
      this.syncDomTag(null);
    }
  }

  push(frame: TelemetryFrame): void {
    this.history.push(frame);
    if (this.history.length > MAX_HISTORY) {
      this.history.splice(0, this.history.length - MAX_HISTORY);
    }
    this.publish(frame, true);
  }

  private publish(frame: TelemetryFrame, notify: boolean): void {
    this.syncDomTag(frame);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('testbench:frame', { detail: frame }));
      const failedInvariants = frame.invariants.filter((inv) => !inv.ok);
      if (failedInvariants.length > 0 || frame.anomalies.length > 0) {
        window.dispatchEvent(
          new CustomEvent('testbench:anomaly', {
            detail: {
              step: frame.step,
              invariants: failedInvariants,
              anomalies: frame.anomalies,
            },
          }),
        );
      }
    }
    if (notify) {
      for (const cb of this.listeners) {
        try {
          cb(frame);
        } catch {
          // Listener errors must never break the testbench UI.
        }
      }
    }
  }

  private syncDomTag(frame: TelemetryFrame | null): void {
    if (typeof document === 'undefined') return;
    const el = document.getElementById('ai-latest-frame');
    if (el) {
      el.textContent = frame ? JSON.stringify(frame) : 'null';
    }
  }

  getLatestFrame(): TelemetryFrame | null {
    return this.history.length > 0 ? this.history[this.history.length - 1] : null;
  }

  getHistory(limit?: number): TelemetryFrame[] {
    if (!limit || limit >= this.history.length) return [...this.history];
    return this.history.slice(this.history.length - limit);
  }

  getAnomalies(): Array<{ step: number; invariants: InvariantCheck[]; anomalies: AnomalyRecord[] }> {
    return this.history
      .filter((f) => f.invariants.some((inv) => !inv.ok) || f.anomalies.length > 0)
      .map((f) => ({
        step: f.step,
        invariants: f.invariants.filter((inv) => !inv.ok),
        anomalies: f.anomalies,
      }));
  }

  getStats(): SimStats | null {
    const latest = this.getLatestFrame();
    return latest ? latest.stats : null;
  }

  subscribe(cb: (frame: TelemetryFrame) => void): () => void {
    this.listeners.add(cb);
    return () => {
      this.listeners.delete(cb);
    };
  }

  exportJsonl(): string {
    return this.history.map((frame) => JSON.stringify(frame)).join('\n');
  }
}

export const aiObserver = new AiObserverBridge();
