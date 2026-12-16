import type {
  AnomalyRecord,
  AssetId,
  AssetSnapshot,
  CohortSnapshot,
  InvariantCheck,
  MacroSnapshot,
  OrderBookLevel,
  OrderRequest,
  PlayerAccountSnapshot,
  PositionSnapshot,
  RunConfig,
  ScenarioMeta,
  ShockRequest,
  SimEventLog,
  SimStats,
  TelemetryFrame,
} from '../types/telemetry';

export const SCENARIOS: ScenarioMeta[] = [
  {
    id: '01_currency_crisis',
    name: '01 Currency Crisis (货币危机)',
    focusAsset: 'fx',
    description: '固定汇率承压、外储持续消耗，测试投机攻击与央行滞后干预的阈值边界。',
    defaultParams: {
      trendStrength: 0.42,
      switchingIntensity: 2.2,
      cbIntervention: 0.35,
      cbLagDays: 1,
      shortCostAnnual: 0.045,
      initialCash: 1_000_000,
    },
  },
  {
    id: '02_stock_bubble',
    name: '02 Stock Bubble (股市泡沫)',
    focusAsset: 'equity',
    description: '高趋势追涨与低研究比例推动估值偏离，测试国家队按偏离入场与撤出冲击。',
    defaultParams: {
      trendStrength: 0.58,
      switchingIntensity: 2.8,
      cbIntervention: 0.25,
      cbLagDays: 2,
      shortCostAnnual: 0.06,
      initialCash: 1_000_000,
    },
  },
  {
    id: '03_banking_crisis',
    name: '03 Banking Crisis (银行危机)',
    focusAsset: 'bond',
    description: '信用收缩、流动性不足与挤兑风险测试做市商深度缩减和负反馈。',
    defaultParams: {
      trendStrength: 0.38,
      switchingIntensity: 2.5,
      cbIntervention: 0.45,
      cbLagDays: 2,
      shortCostAnnual: 0.035,
      initialCash: 1_000_000,
    },
  },
  {
    id: '04_sovereign_debt',
    name: '04 Sovereign Debt (主权债危机)',
    focusAsset: 'bond',
    description: '财政赤字攀升导致国债抛售与融资成本抬升，测试利率-汇率联合传导。',
    defaultParams: {
      trendStrength: 0.4,
      switchingIntensity: 2.0,
      cbIntervention: 0.3,
      cbLagDays: 1,
      shortCostAnnual: 0.03,
      initialCash: 1_000_000,
    },
  },
  {
    id: '05_commodity_shock',
    name: '05 Commodity Shock (大宗冲击)',
    focusAsset: 'commodity',
    description: '短期供给冲击叠加通胀预期传导，测试做空成本不对称与利率机会成本。',
    defaultParams: {
      trendStrength: 0.46,
      switchingIntensity: 2.1,
      cbIntervention: 0.2,
      cbLagDays: 3,
      shortCostAnnual: 0.08,
      initialCash: 1_000_000,
    },
  },
  {
    id: '06_global_crisis',
    name: '06 Global Crisis (全球危机)',
    focusAsset: 'equity',
    description: '高杠杆跨资产联动与流动性踩踏，测试组合保证金强平与传染放大效应。',
    defaultParams: {
      trendStrength: 0.55,
      switchingIntensity: 3.1,
      cbIntervention: 0.4,
      cbLagDays: 2,
      shortCostAnnual: 0.055,
      initialCash: 1_000_000,
    },
  },
];

// Deterministic Mulberry32 PRNG (mirrors ABIDES per-run deterministic seeding philosophy)
function createRng(seed: number): () => number {
  let state = (seed >>> 0) || 1;
  return () => {
    state += 0x6d2b79f5;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function sampleNormal(rng: () => number): number {
  const u1 = Math.max(1e-12, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round(v: number, digits = 4): number {
  const f = 10 ** digits;
  return Math.round(v * f) / f;
}

function calcAcf(series: number[], lag: number): number {
  if (series.length <= lag + 2) return 0;
  const mean = series.reduce((a, b) => a + b, 0) / series.length;
  let num = 0;
  let den = 0;
  for (let i = 0; i < series.length; i++) {
    const d = series[i] - mean;
    den += d * d;
    if (i >= lag) {
      num += d * (series[i - lag] - mean);
    }
  }
  return den > 1e-12 ? num / den : 0;
}

function buildOrderBook(
  mid: number,
  spread: number,
  baseDepth: number,
  rng: () => number,
): { bids: OrderBookLevel[]; asks: OrderBookLevel[]; bidDepth: number; askDepth: number } {
  const bids: OrderBookLevel[] = [];
  const asks: OrderBookLevel[] = [];
  const tick = Math.max(mid * 0.0005, 0.0001);
  let bidDepth = 0;
  let askDepth = 0;
  for (let lvl = 0; lvl < 5; lvl++) {
    const bSize = Math.max(5, Math.round(baseDepth * (0.7 + 0.6 * rng()) * (1 + lvl * 0.25)));
    const aSize = Math.max(5, Math.round(baseDepth * (0.7 + 0.6 * rng()) * (1 + lvl * 0.25)));
    bids.push({ price: round(mid - spread / 2 - lvl * tick, 4), size: bSize });
    asks.push({ price: round(mid + spread / 2 + lvl * tick, 4), size: aSize });
    bidDepth += bSize;
    askDepth += aSize;
  }
  return { bids, asks, bidDepth, askDepth };
}

interface InternalMarketState {
  price: number;
  prevPrice: number;
  fundamental: number;
  baseSpreadRatio: number;
  dailyVolBase: number;
  priceHistory: number[];
  returnPctHistory: number[];
  cbHistory: number[];
  playerImpulse: number;
}

export class MockSimulationEngine {
  private runId = '';
  private config!: RunConfig;
  private rng!: () => number;
  private stepCount = 0;
  private markets!: Record<AssetId, InternalMarketState>;
  private macro!: MacroSnapshot;
  private cohorts!: CohortSnapshot;
  private cash = 0;
  private realizedPnl = 0;
  private borrowCostPaid = 0;
  private initialCash = 1_000_000;
  private positions = new Map<AssetId, { qty: number; avgEntry: number; leverage: number }>();
  private navPeak = 1_000_000;
  private maxDrawdownPct = 0;
  private events: SimEventLog[] = [];
  private activeFocusAsset: AssetId = 'equity';

  constructor(config: RunConfig) {
    this.reset(config);
  }

  setFocusAsset(asset: AssetId): void {
    this.activeFocusAsset = asset;
  }

  reset(config: RunConfig): TelemetryFrame {
    this.config = {
      scenario: config.scenario,
      seed: config.seed,
      params: { ...config.params },
    };
    this.runId = `mock_${config.scenario}_s${config.seed}`;
    this.rng = createRng(config.seed);
    this.stepCount = 0;
    this.initialCash = config.params.initialCash;
    this.cash = config.params.initialCash;
    this.realizedPnl = 0;
    this.borrowCostPaid = 0;
    this.positions.clear();
    this.navPeak = this.initialCash;
    this.maxDrawdownPct = 0;
    this.events = [];

    const meta = SCENARIOS.find((s) => s.id === config.scenario) ?? SCENARIOS[0];
    this.activeFocusAsset = meta.focusAsset;

    const fxInit = config.scenario === '01_currency_crisis' ? 7.22 : 7.0;
    const fxFund = config.scenario === '01_currency_crisis' ? 7.45 : 7.0;
    const eqInit = config.scenario === '02_stock_bubble' ? 4650 : 4000;
    const eqFund = 4000;
    const bondInit = config.scenario === '04_sovereign_debt' ? 91.5 : 100;
    const bondFund = config.scenario === '04_sovereign_debt' ? 90.0 : 100;
    const comInit = config.scenario === '05_commodity_shock' ? 98 : 75;
    const comFund = config.scenario === '05_commodity_shock' ? 95 : 75;

    this.markets = {
      equity: {
        price: eqInit,
        prevPrice: eqInit,
        fundamental: eqFund,
        baseSpreadRatio: 0.0008,
        dailyVolBase: 0.009,
        priceHistory: [eqInit],
        returnPctHistory: [],
        cbHistory: [0],
        playerImpulse: 0,
      },
      fx: {
        price: fxInit,
        prevPrice: fxInit,
        fundamental: fxFund,
        baseSpreadRatio: 0.0004,
        dailyVolBase: 0.0045,
        priceHistory: [fxInit],
        returnPctHistory: [],
        cbHistory: [0],
        playerImpulse: 0,
      },
      bond: {
        price: bondInit,
        prevPrice: bondInit,
        fundamental: bondFund,
        baseSpreadRatio: 0.0005,
        dailyVolBase: 0.0035,
        priceHistory: [bondInit],
        returnPctHistory: [],
        cbHistory: [0],
        playerImpulse: 0,
      },
      commodity: {
        price: comInit,
        prevPrice: comInit,
        fundamental: comFund,
        baseSpreadRatio: 0.001,
        dailyVolBase: 0.011,
        priceHistory: [comInit],
        returnPctHistory: [],
        cbHistory: [0],
        playerImpulse: 0,
      },
    };

    this.macro = {
      gdpGrowth: config.scenario === '01_currency_crisis' ? 0.018 : 0.032,
      inflation: config.scenario === '05_commodity_shock' ? 0.052 : 0.024,
      interestRate: config.scenario === '04_sovereign_debt' ? 0.055 : 0.035,
      unemployment: 0.048,
      govDebtToGdp: config.scenario === '04_sovereign_debt' ? 1.24 : 0.78,
      fiscalBalance: config.scenario === '04_sovereign_debt' ? -0.068 : -0.031,
      fxReserves: config.scenario === '01_currency_crisis' ? 1850 : 3200,
      bankStability: config.scenario === '03_banking_crisis' ? 0.56 : 0.88,
      investorConfidence: config.scenario === '02_stock_bubble' ? 0.82 : 0.65,
    };

    this.cohorts = {
      fundamentalShare: 0.58,
      chartistShare: 0.38,
      governmentShare: 0.04,
      retailSentiment: config.scenario === '02_stock_bubble' ? 0.55 : 0.05,
      bankruptCount: 0,
    };

    this.events.push({
      step: 0,
      category: 'market',
      message: `Initialized scenario ${meta.name} (seed=${config.seed})`,
    });

    return this.buildFrame({ type: 'init', orders: [], shocks: [] }, []);
  }

  submitOrder(order: OrderRequest): TelemetryFrame {
    const m = this.markets[order.asset];
    const spread = m.price * m.baseSpreadRatio * (1 + (1 - this.macro.bankStability) * 2);
    const impactFactor = clamp((order.qty * m.price) / (this.initialCash * 25), 0, 0.03);
    const signedQty = order.side === 'buy' ? order.qty : -order.qty;
    const execPrice =
      order.orderType === 'limit' && order.limitPrice
        ? order.limitPrice
        : m.price * (1 + (signedQty > 0 ? 1 : -1) * (spread / (2 * m.price) + impactFactor));

    const existing = this.positions.get(order.asset);
    if (!existing) {
      const marginReq = Math.abs(signedQty * execPrice) / Math.max(1, order.leverage);
      if (marginReq <= this.cash) {
        this.cash -= marginReq;
        this.positions.set(order.asset, {
          qty: signedQty,
          avgEntry: execPrice,
          leverage: order.leverage,
        });
        m.playerImpulse += (signedQty > 0 ? 1 : -1) * impactFactor * 0.8;
        this.events.push({
          step: this.stepCount,
          category: 'order',
          message: `Filled ${order.side.toUpperCase()} ${order.qty} ${order.asset} @ ${round(execPrice, 4)} (${order.leverage}x)`,
        });
      } else {
        this.events.push({
          step: this.stepCount,
          category: 'risk',
          message: `Order rejected: insufficient cash (${round(this.cash, 2)} < ${round(marginReq, 2)})`,
        });
      }
    } else {
      const nextQty = existing.qty + signedQty;
      if (Math.sign(existing.qty) === Math.sign(signedQty)) {
        const addedMargin = Math.abs(signedQty * execPrice) / Math.max(1, order.leverage);
        if (addedMargin <= this.cash) {
          this.cash -= addedMargin;
          const totalNotional = Math.abs(existing.qty) * existing.avgEntry + Math.abs(signedQty) * execPrice;
          existing.avgEntry = totalNotional / Math.abs(nextQty);
          existing.qty = nextQty;
          existing.leverage = order.leverage;
          m.playerImpulse += (signedQty > 0 ? 1 : -1) * impactFactor * 0.8;
          this.events.push({
            step: this.stepCount,
            category: 'order',
            message: `Increased ${order.asset} position to ${nextQty} @ avg ${round(existing.avgEntry, 4)}`,
          });
        } else {
          this.events.push({
            step: this.stepCount,
            category: 'risk',
            message: `Add-on order rejected: insufficient margin cash`,
          });
        }
      } else {
        // Closing or reversing
        const closedQty = Math.min(Math.abs(existing.qty), Math.abs(signedQty));
        const pnl = Math.sign(existing.qty) * (execPrice - existing.avgEntry) * closedQty;
        const releasedMargin = (closedQty * existing.avgEntry) / Math.max(1, existing.leverage);
        this.cash += releasedMargin + pnl;
        this.realizedPnl += pnl;

        if (Math.abs(nextQty) < 1e-9) {
          this.positions.delete(order.asset);
        } else if (Math.sign(nextQty) === Math.sign(existing.qty)) {
          existing.qty = nextQty;
        } else {
          const openMargin = Math.abs(nextQty * execPrice) / Math.max(1, order.leverage);
          this.cash -= openMargin;
          this.positions.set(order.asset, {
            qty: nextQty,
            avgEntry: execPrice,
            leverage: order.leverage,
          });
        }
        m.playerImpulse += (signedQty > 0 ? 1 : -1) * impactFactor * 0.8;
        this.events.push({
          step: this.stepCount,
          category: 'order',
          message: `Closed ${closedQty} ${order.asset} @ ${round(execPrice, 4)}, realized PnL ${round(pnl, 2)}`,
        });
      }
    }

    return this.buildFrame({ type: 'order', orders: [order], shocks: [] }, []);
  }

  injectShock(shock: ShockRequest): TelemetryFrame {
    const targetAsset = shock.asset ?? this.activeFocusAsset;
    const m = this.markets[targetAsset];
    if (shock.kind === 'fundamental_shock') {
      m.fundamental = Math.max(0.01, m.fundamental * (1 + shock.magnitude));
      this.events.push({
        step: this.stepCount,
        category: 'shock',
        message: `Injected fundamental shock ${(shock.magnitude * 100).toFixed(1)}% on ${targetAsset}`,
      });
    } else if (shock.kind === 'cb_intervention') {
      const sign = targetAsset === 'fx' ? -1 : 1;
      m.playerImpulse += sign * Math.abs(shock.magnitude);
      this.macro.fxReserves = Math.max(0, this.macro.fxReserves - Math.abs(shock.magnitude) * 1800);
      this.events.push({
        step: this.stepCount,
        category: 'policy',
        message: `Manual CB intervention on ${targetAsset} (reserves=${round(this.macro.fxReserves, 1)})`,
      });
    } else if (shock.kind === 'liquidity_crunch') {
      this.macro.bankStability = clamp(this.macro.bankStability - Math.abs(shock.magnitude), 0.05, 1);
      this.macro.investorConfidence = clamp(this.macro.investorConfidence - Math.abs(shock.magnitude) * 0.8, 0.05, 1);
      this.events.push({
        step: this.stepCount,
        category: 'shock',
        message: `Injected liquidity/bank run shock (-${(Math.abs(shock.magnitude) * 100).toFixed(1)}% stability)`,
      });
    } else if (shock.kind === 'rate_hike') {
      this.macro.interestRate = clamp(this.macro.interestRate + shock.magnitude, 0, 0.25);
      this.events.push({
        step: this.stepCount,
        category: 'policy',
        message: `Policy rate adjusted to ${(this.macro.interestRate * 100).toFixed(2)}%`,
      });
    }
    return this.buildFrame({ type: 'shock', orders: [], shocks: [shock] }, []);
  }

  step(steps = 1): TelemetryFrame {
    const anomalies: AnomalyRecord[] = [];
    for (let s = 0; s < steps; s++) {
      this.stepCount += 1;
      this.advanceOneDay(anomalies);
    }
    return this.buildFrame(
      { type: steps > 1 ? 'batch_step' : 'step', orders: [], shocks: [] },
      anomalies,
    );
  }

  private advanceOneDay(anomalies: AnomalyRecord[]): void {
    const { trendStrength, switchingIntensity, cbIntervention, cbLagDays, shortCostAnnual } = this.config.params;

    // 1. Update macro gently with feedback from markets
    const fxMisalignment = Math.log(this.markets.fx.price / this.markets.fx.fundamental);
    this.macro.inflation = clamp(
      this.macro.inflation + 0.0004 * fxMisalignment - 0.001 * (this.macro.interestRate - 0.03) + 0.0003 * sampleNormal(this.rng),
      -0.02,
      0.25,
    );
    this.macro.gdpGrowth = clamp(
      this.macro.gdpGrowth - 0.002 * Math.max(0, this.macro.interestRate - 0.04) + 0.0004 * sampleNormal(this.rng),
      -0.12,
      0.1,
    );

    // 2. Step each asset using P09/P01-inspired heterogeneous beliefs + lagged CB intervention
    let avgMisalignmentSq = 0;
    const assetIds: AssetId[] = ['equity', 'fx', 'bond', 'commodity'];
    for (const asset of assetIds) {
      const m = this.markets[asset];
      const fShock = 0.0015 * sampleNormal(this.rng);
      m.fundamental = Math.max(0.01, m.fundamental * Math.exp(fShock));

      const logPrice = Math.log(m.price);
      const logPrev = Math.log(m.prevPrice);
      const logFund = Math.log(m.fundamental);
      const gap = logFund - logPrice;
      avgMisalignmentSq += gap * gap;

      // Strategy switching probability (closer to P09)
      const piChart = 1 / (1 + 0.05 + switchingIntensity * 400 * gap * gap);
      const trend = logPrice - logPrev;
      const fundDemand = 0.14 * gap;
      const chartDemand = trendStrength * trend + m.dailyVolBase * 0.45 * sampleNormal(this.rng);

      // Lagged CB intervention (observes delayed deviation)
      const lagIdx = Math.max(0, m.priceHistory.length - 1 - Math.max(0, Math.round(cbLagDays)));
      const laggedPrice = m.priceHistory[lagIdx] ?? m.price;
      const laggedGap = Math.log(m.fundamental / laggedPrice);
      let cbImpulse = 0;
      if (cbIntervention > 0 && (asset === 'fx' || asset === 'equity')) {
        const reserveFactor = asset === 'fx' ? clamp(this.macro.fxReserves / 1200, 0, 1) : 1;
        cbImpulse = cbIntervention * 0.08 * laggedGap * reserveFactor;
        if (asset === 'fx' && Math.abs(cbImpulse) > 0.0001) {
          this.macro.fxReserves = Math.max(0, this.macro.fxReserves - Math.abs(cbImpulse) * 240);
        }
      }

      const noise = m.dailyVolBase * 0.65 * sampleNormal(this.rng);
      const dLogP = piChart * chartDemand + (1 - piChart) * fundDemand + cbImpulse + m.playerImpulse + noise;
      m.playerImpulse = 0;
      m.prevPrice = m.price;
      m.price = Math.max(0.01, m.price * Math.exp(clamp(dLogP, -0.18, 0.18)));

      const retPct = ((m.price - m.prevPrice) / m.prevPrice) * 100;
      m.priceHistory.push(m.price);
      m.returnPctHistory.push(retPct);
      m.cbHistory.push(cbImpulse);
    }

    // Update cohort shares
    const normGap = Math.sqrt(avgMisalignmentSq / 4);
    const chartShare = clamp(1 / (1 + 0.2 + switchingIntensity * 120 * normGap * normGap), 0.08, 0.85);
    const govShare = clamp(cbIntervention * normGap * 1.4, 0, 0.25);
    const fundShare = Math.max(0.05, 1 - chartShare - govShare);
    this.cohorts = {
      fundamentalShare: round(fundShare, 4),
      chartistShare: round(chartShare, 4),
      governmentShare: round(govShare, 4),
      retailSentiment: round(clamp(this.cohorts.retailSentiment * 0.92 + 4 * (this.markets.equity.returnPctHistory.at(-1) ?? 0) * 0.01, -1, 1), 4),
      bankruptCount: this.cohorts.bankruptCount + (this.macro.bankStability < 0.3 && this.rng() < 0.05 ? 1 : 0),
    };

    // Reserve depletion alert
    if (this.config.scenario === '01_currency_crisis' && this.macro.fxReserves < 200) {
      anomalies.push({
        step: this.stepCount,
        severity: 'warn',
        code: 'FX_RESERVES_LOW',
        message: `FX reserves critically low (${round(this.macro.fxReserves, 1)})`,
      });
    }

    // 3. Player borrow cost & forced liquidation check
    let dailyBorrow = 0;
    let marginUsed = 0;
    let unrealized = 0;
    for (const [asset, pos] of this.positions.entries()) {
      const px = this.markets[asset].price;
      const notional = Math.abs(pos.qty) * px;
      if (pos.qty < 0) {
        dailyBorrow += (notional * shortCostAnnual) / 252;
      }
      // Financing cost on leveraged portion
      if (pos.leverage > 1) {
        dailyBorrow += (notional * (1 - 1 / pos.leverage) * this.macro.interestRate) / 252;
      }
      marginUsed += Math.abs(pos.qty * pos.avgEntry) / Math.max(1, pos.leverage);
      unrealized += pos.qty * (px - pos.avgEntry);
    }
    if (dailyBorrow > 0) {
      this.cash -= dailyBorrow;
      this.borrowCostPaid += dailyBorrow;
    }

    const nav = this.cash + marginUsed + unrealized;
    if (nav > this.navPeak) this.navPeak = nav;
    const dd = this.navPeak > 0 ? ((this.navPeak - nav) / this.navPeak) * 100 : 0;
    if (dd > this.maxDrawdownPct) this.maxDrawdownPct = dd;

    if (marginUsed > 0 && nav / marginUsed < 0.25) {
      // Forced liquidation
      for (const [asset, pos] of this.positions.entries()) {
        const px = this.markets[asset].price;
        const pnl = pos.qty * (px - pos.avgEntry);
        const relMargin = Math.abs(pos.qty * pos.avgEntry) / Math.max(1, pos.leverage);
        this.cash += relMargin + pnl;
        this.realizedPnl += pnl;
      }
      this.positions.clear();
      this.events.push({
        step: this.stepCount,
        category: 'risk',
        message: `FORCED LIQUIDATION triggered at step ${this.stepCount}: margin ratio fell below 25%`,
      });
      anomalies.push({
        step: this.stepCount,
        severity: 'warn',
        code: 'FORCED_LIQUIDATION',
        message: `Player portfolio forcibly liquidated at Day ${this.stepCount}`,
      });
    }
  }

  private buildFrame(
    actionTaken: TelemetryFrame['actionTaken'],
    anomalies: AnomalyRecord[],
  ): TelemetryFrame {
    const marketsOut = {} as Record<AssetId, AssetSnapshot>;
    let lobOk = true;
    let numericOk = true;

    for (const asset of ['equity', 'fx', 'bond', 'commodity'] as AssetId[]) {
      const m = this.markets[asset];
      const spread = round(m.price * m.baseSpreadRatio * (1 + (1 - this.macro.bankStability) * 2), 4);
      const depthScale = Math.max(10, Math.round(120 * this.macro.bankStability));
      const ob = buildOrderBook(m.price, spread, depthScale, this.rng);
      if (ob.bids[0].price >= ob.asks[0].price) lobOk = false;
      if (!Number.isFinite(m.price) || !Number.isFinite(m.fundamental) || m.price <= 0) numericOk = false;

      marketsOut[asset] = {
        asset,
        price: round(m.price, 4),
        fundamental: round(m.fundamental, 4),
        spread,
        volume: Math.round(8000 + 18000 * this.cohorts.chartistShare * (0.6 + this.rng())),
        bidDepth: ob.bidDepth,
        askDepth: ob.askDepth,
        bids: ob.bids,
        asks: ob.asks,
        dailyReturn: round(m.returnPctHistory.at(-1) ?? 0, 4),
        cbAction: round(m.cbHistory.at(-1) ?? 0, 6),
      };
    }

    const posOut: PositionSnapshot[] = [];
    let marginUsed = 0;
    let unrealizedPnl = 0;
    let totalNotional = 0;
    for (const [asset, pos] of this.positions.entries()) {
      const mark = this.markets[asset].price;
      const uPnl = pos.qty * (mark - pos.avgEntry);
      const mUsed = Math.abs(pos.qty * pos.avgEntry) / Math.max(1, pos.leverage);
      marginUsed += mUsed;
      unrealizedPnl += uPnl;
      totalNotional += Math.abs(pos.qty) * mark;
      posOut.push({
        asset,
        qty: round(pos.qty, 4),
        avgEntry: round(pos.avgEntry, 4),
        markPrice: round(mark, 4),
        unrealizedPnl: round(uPnl, 2),
        marginUsed: round(mUsed, 2),
        leverage: pos.leverage,
      });
    }

    const nav = this.cash + marginUsed + unrealizedPnl;
    const expectedNav = this.initialCash + this.realizedPnl + unrealizedPnl - this.borrowCostPaid;
    const accountingDelta = Math.abs(nav - expectedNav);
    const accountingOk = accountingDelta < 1e-2;
    if (!Number.isFinite(nav) || !Number.isFinite(this.cash)) numericOk = false;

    const player: PlayerAccountSnapshot = {
      cash: round(this.cash, 2),
      nav: round(nav, 2),
      initialNav: this.initialCash,
      realizedPnl: round(this.realizedPnl, 2),
      unrealizedPnl: round(unrealizedPnl, 2),
      borrowCostPaid: round(this.borrowCostPaid, 2),
      marginUsed: round(marginUsed, 2),
      marginRatio: marginUsed > 0 ? round(nav / marginUsed, 4) : 1,
      leverage: nav > 0 ? round(totalNotional / nav, 3) : 0,
      liquidated: nav <= 0,
      positions: posOut,
    };

    const focusRet = this.markets[this.activeFocusAsset].returnPctHistory;
    const stats = this.computeStats(this.activeFocusAsset, focusRet);

    const invariants: InvariantCheck[] = [
      {
        name: 'accounting_balance',
        ok: accountingOk,
        detail: `NAV - (Init + Realized + Unrealized - Borrow) = ${accountingDelta.toFixed(4)}`,
      },
      {
        name: 'lob_crossed_check',
        ok: lobOk,
        detail: lobOk ? 'best_bid < best_ask across all 4 assets' : 'Crossed book detected',
      },
      {
        name: 'numerical_valid',
        ok: numericOk,
        detail: numericOk ? 'No NaN/Inf/<=0 prices' : 'Invalid numerical value detected',
      },
      {
        name: 'margin_consistency',
        ok: marginUsed === 0 || player.marginRatio >= 0.25,
        detail: marginUsed === 0 ? 'Flat book' : `margin_ratio=${player.marginRatio}`,
      },
    ];

    return {
      runId: this.runId,
      scenario: this.config.scenario,
      seed: this.config.seed,
      step: this.stepCount,
      timestampSim: `Day ${this.stepCount}`,
      actionTaken,
      markets: marketsOut,
      player,
      cohorts: this.cohorts,
      macro: {
        gdpGrowth: round(this.macro.gdpGrowth, 4),
        inflation: round(this.macro.inflation, 4),
        interestRate: round(this.macro.interestRate, 4),
        unemployment: round(this.macro.unemployment, 4),
        govDebtToGdp: round(this.macro.govDebtToGdp, 4),
        fiscalBalance: round(this.macro.fiscalBalance, 4),
        fxReserves: round(this.macro.fxReserves, 1),
        bankStability: round(this.macro.bankStability, 4),
        investorConfidence: round(this.macro.investorConfidence, 4),
      },
      stats,
      invariants,
      anomalies,
      events: this.events.slice(-40),
    };
  }

  private computeStats(asset: AssetId, rets: number[]): SimStats {
    const n = rets.length;
    if (n < 3) {
      return {
        asset,
        sampleSize: n,
        returnVarPct2: 0,
        excessKurtosis: 0,
        minReturnPct: n > 0 ? round(Math.min(...rets), 3) : 0,
        maxReturnPct: n > 0 ? round(Math.max(...rets), 3) : 0,
        retAcf1: 0,
        absRetAcf1: 0,
        absRetAcf5: 0,
        absRetAcf10: 0,
        maxDrawdownPct: round(this.maxDrawdownPct, 2),
      };
    }
    const mean = rets.reduce((a, b) => a + b, 0) / n;
    let m2 = 0;
    let m4 = 0;
    for (const r of rets) {
      const d = r - mean;
      m2 += d * d;
      m4 += d ** 4;
    }
    const variance = m2 / n;
    const kurt = variance > 1e-12 ? m4 / n / (variance * variance) - 3 : 0;
    const absRets = rets.map((r) => Math.abs(r));

    return {
      asset,
      sampleSize: n,
      returnVarPct2: round(variance, 4),
      excessKurtosis: round(kurt, 3),
      minReturnPct: round(Math.min(...rets), 3),
      maxReturnPct: round(Math.max(...rets), 3),
      retAcf1: round(calcAcf(rets, 1), 3),
      absRetAcf1: round(calcAcf(absRets, 1), 3),
      absRetAcf5: round(calcAcf(absRets, 5), 3),
      absRetAcf10: round(calcAcf(absRets, 10), 3),
      maxDrawdownPct: round(this.maxDrawdownPct, 2),
    };
  }
}
