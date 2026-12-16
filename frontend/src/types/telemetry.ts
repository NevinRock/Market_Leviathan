export type ScenarioId =
  | '01_currency_crisis'
  | '02_stock_bubble'
  | '03_banking_crisis'
  | '04_sovereign_debt'
  | '05_commodity_shock'
  | '06_global_crisis';

export type AssetId = 'equity' | 'fx' | 'bond' | 'commodity';

export type OrderSide = 'buy' | 'sell';
export type OrderType = 'market' | 'limit';

export interface ScenarioMeta {
  id: ScenarioId;
  name: string;
  focusAsset: AssetId;
  description: string;
  defaultParams: SimParams;
}

export interface SimParams {
  trendStrength: number;      // chartist c / g
  switchingIntensity: number; // beta / s1
  cbIntervention: number;     // central bank intervention strength
  cbLagDays: number;          // policy execution lag (days)
  shortCostAnnual: number;    // borrowing cost for shorts
  initialCash: number;
}

export interface OrderRequest {
  asset: AssetId;
  side: OrderSide;
  orderType: OrderType;
  qty: number;
  limitPrice?: number;
  leverage: number;
}

export interface ShockRequest {
  kind: 'fundamental_shock' | 'cb_intervention' | 'liquidity_crunch' | 'rate_hike';
  asset?: AssetId;
  magnitude: number; // e.g., -0.05 for -5%, or +0.01 for +100bps
}

export interface OrderBookLevel {
  price: number;
  size: number;
}

export interface AssetSnapshot {
  asset: AssetId;
  price: number;
  fundamental: number;
  spread: number;
  volume: number;
  bidDepth: number;
  askDepth: number;
  bids: OrderBookLevel[];
  asks: OrderBookLevel[];
  dailyReturn: number;
  cbAction: number; // signed intervention volume/impulse this step
}

export interface PositionSnapshot {
  asset: AssetId;
  qty: number;          // positive = long, negative = short
  avgEntry: number;
  markPrice: number;
  unrealizedPnl: number;
  marginUsed: number;
  leverage: number;
}

export interface PlayerAccountSnapshot {
  cash: number;
  nav: number;
  initialNav: number;
  realizedPnl: number;
  unrealizedPnl: number;
  borrowCostPaid: number;
  marginUsed: number;
  marginRatio: number; // equity / marginUsed (or 1.0 when flat)
  leverage: number;
  liquidated: boolean;
  positions: PositionSnapshot[];
}

export interface CohortSnapshot {
  fundamentalShare: number;
  chartistShare: number;
  governmentShare: number;
  retailSentiment: number; // [-1, 1]
  bankruptCount: number;
}

export interface MacroSnapshot {
  gdpGrowth: number;
  inflation: number;
  interestRate: number;
  unemployment: number;
  govDebtToGdp: number;
  fiscalBalance: number;
  fxReserves: number;
  bankStability: number;   // [0, 1]
  investorConfidence: number; // [0, 1]
}

export interface SimEventLog {
  step: number;
  category: 'policy' | 'market' | 'order' | 'shock' | 'risk';
  message: string;
}

export interface InvariantCheck {
  name: 'accounting_balance' | 'lob_crossed_check' | 'numerical_valid' | 'margin_consistency';
  ok: boolean;
  detail: string;
}

export interface AnomalyRecord {
  step: number;
  severity: 'warn' | 'error';
  code: string;
  message: string;
}

export interface SimStats {
  asset: AssetId;
  sampleSize: number;
  returnVarPct2: number;  // variance of % daily returns (paper convention: e.g. 0.35)
  excessKurtosis: number; // kurtosis - 3
  minReturnPct: number;
  maxReturnPct: number;
  retAcf1: number;
  absRetAcf1: number;
  absRetAcf5: number;
  absRetAcf10: number;
  maxDrawdownPct: number;
}

export interface TelemetryFrame {
  runId: string;
  scenario: ScenarioId;
  seed: number;
  step: number;
  timestampSim: string;
  actionTaken: {
    type: 'init' | 'step' | 'batch_step' | 'order' | 'shock';
    orders: OrderRequest[];
    shocks: ShockRequest[];
  };
  markets: Record<AssetId, AssetSnapshot>;
  player: PlayerAccountSnapshot;
  cohorts: CohortSnapshot;
  macro: MacroSnapshot;
  stats: SimStats;
  invariants: InvariantCheck[];
  anomalies: AnomalyRecord[];
  events: SimEventLog[];
}

export interface RunConfig {
  scenario: ScenarioId;
  seed: number;
  params: SimParams;
}
