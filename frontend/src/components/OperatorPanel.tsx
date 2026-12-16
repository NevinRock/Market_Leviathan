import { useState } from 'react';
import type {
  AssetId,
  OrderRequest,
  OrderSide,
  OrderType,
  PlayerAccountSnapshot,
  ShockRequest,
} from '../types/telemetry';

interface OperatorPanelProps {
  activeAsset: AssetId;
  player: PlayerAccountSnapshot;
  currentPrice: number;
  onSubmitOrder: (order: OrderRequest) => void;
  onInjectShock: (shock: ShockRequest) => void;
}

export function OperatorPanel({
  activeAsset,
  player,
  currentPrice,
  onSubmitOrder,
  onInjectShock,
}: OperatorPanelProps) {
  const [orderAsset, setOrderAsset] = useState<AssetId>(activeAsset);
  const [side, setSide] = useState<OrderSide>('buy');
  const [orderType, setOrderType] = useState<OrderType>('market');
  const [qty, setQty] = useState('50');
  const [limitPrice, setLimitPrice] = useState('');
  const [leverage, setLeverage] = useState('2');
  const [shockPct, setShockPct] = useState('-5');

  const handleOrder = (e: React.FormEvent) => {
    e.preventDefault();
    const parsedQty = Number(qty);
    const parsedLev = Math.max(1, Number(leverage) || 1);
    if (!Number.isFinite(parsedQty) || parsedQty <= 0) return;

    onSubmitOrder({
      asset: orderAsset,
      side,
      orderType,
      qty: parsedQty,
      limitPrice: orderType === 'limit' && Number(limitPrice) > 0 ? Number(limitPrice) : undefined,
      leverage: parsedLev,
    });
  };

  return (
    <aside className="panel operator-col">
      <section className="card">
        <h3>Order Injection (下单测试)</h3>
        <form className="form-grid" onSubmit={handleOrder}>
          <label>
            <span>Asset</span>
            <select value={orderAsset} onChange={(e) => setOrderAsset(e.target.value as AssetId)}>
              <option value="equity">Equity (股指)</option>
              <option value="fx">FX (外汇)</option>
              <option value="bond">Bond (国债)</option>
              <option value="commodity">Commodity (大宗)</option>
            </select>
          </label>

          <label>
            <span>Side</span>
            <select value={side} onChange={(e) => setSide(e.target.value as OrderSide)}>
              <option value="buy">BUY / Long</option>
              <option value="sell">SELL / Short</option>
            </select>
          </label>

          <label>
            <span>Type</span>
            <select value={orderType} onChange={(e) => setOrderType(e.target.value as OrderType)}>
              <option value="market">Market</option>
              <option value="limit">Limit</option>
            </select>
          </label>

          <label>
            <span>Qty</span>
            <input type="number" min="1" step="1" value={qty} onChange={(e) => setQty(e.target.value)} />
          </label>

          <label>
            <span>Leverage</span>
            <input
              type="number"
              min="1"
              max="20"
              step="0.5"
              value={leverage}
              onChange={(e) => setLeverage(e.target.value)}
            />
          </label>

          {orderType === 'limit' && (
            <label>
              <span>Limit Px</span>
              <input
                type="number"
                step="0.01"
                placeholder={String(currentPrice)}
                value={limitPrice}
                onChange={(e) => setLimitPrice(e.target.value)}
              />
            </label>
          )}

          <button type="submit" className={`full-width ${side === 'buy' ? 'btn-buy' : 'btn-sell'}`}>
            Submit {side.toUpperCase()} Order
          </button>
        </form>
      </section>

      <section className="card">
        <h3>Shock / Policy Trigger (算法干扰)</h3>
        <div className="shock-row">
          <label>
            <span>ΔF %</span>
            <input
              type="number"
              step="1"
              className="w-16"
              value={shockPct}
              onChange={(e) => setShockPct(e.target.value)}
            />
          </label>
          <button
            type="button"
            onClick={() =>
              onInjectShock({
                kind: 'fundamental_shock',
                asset: activeAsset,
                magnitude: (Number(shockPct) || -5) / 100,
              })
            }
          >
            Fundamental Shock
          </button>
        </div>
        <div className="btn-stack">
          <button
            type="button"
            onClick={() =>
              onInjectShock({ kind: 'cb_intervention', asset: activeAsset, magnitude: 0.04 })
            }
          >
            Trigger CB Intervention ({activeAsset})
          </button>
          <button
            type="button"
            onClick={() => onInjectShock({ kind: 'rate_hike', magnitude: 0.005 })}
          >
            Rate Hike (+50 bps)
          </button>
          <button
            type="button"
            onClick={() => onInjectShock({ kind: 'liquidity_crunch', magnitude: 0.2 })}
          >
            Liquidity / Bank Shock (-20%)
          </button>
        </div>
      </section>

      <section className="card">
        <h3>Test Account (账本状态)</h3>
        <dl className="kv-list mono">
          <div>
            <dt>NAV</dt>
            <dd>{player.nav.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Cash</dt>
            <dd>{player.cash.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Margin Used</dt>
            <dd>{player.marginUsed.toLocaleString()}</dd>
          </div>
          <div>
            <dt>Margin Ratio</dt>
            <dd className={player.marginRatio < 0.4 ? 'warn-text' : ''}>
              {(player.marginRatio * 100).toFixed(1)}%
            </dd>
          </div>
          <div>
            <dt>Realized / Unrealized</dt>
            <dd>
              {player.realizedPnl.toFixed(1)} / {player.unrealizedPnl.toFixed(1)}
            </dd>
          </div>
          <div>
            <dt>Borrow Cost</dt>
            <dd>{player.borrowCostPaid.toFixed(2)}</dd>
          </div>
        </dl>

        <h4>Positions ({player.positions.length})</h4>
        {player.positions.length === 0 ? (
          <p className="muted small">No open positions.</p>
        ) : (
          <table className="compact-table mono">
            <thead>
              <tr>
                <th>Asset</th>
                <th>Qty</th>
                <th>Entry</th>
                <th>uPnL</th>
              </tr>
            </thead>
            <tbody>
              {player.positions.map((pos) => (
                <tr key={pos.asset}>
                  <td>{pos.asset}</td>
                  <td>{pos.qty}</td>
                  <td>{pos.avgEntry}</td>
                  <td className={pos.unrealizedPnl >= 0 ? 'pos-text' : 'neg-text'}>
                    {pos.unrealizedPnl.toFixed(1)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
    </aside>
  );
}
