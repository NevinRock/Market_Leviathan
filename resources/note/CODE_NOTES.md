# 仿真平台与代码

`resources/code` 里三个开源仓库，以及对应的三篇平台论文。

**结论从哪来**：全部来自读源码和论文。**我没有运行过这些仓库**：运行 PAMS 测试的请求被拦下了，之后就只读不跑。所以速度、能不能在你的 Python 3.14 上跑起来，都没有验证。克隆之后没有改动过任何文件。

## 1. 总表

| 仓库 | 版本 | 许可证 | 判断 |
|---|---|---|---|
| [abides](../code/abides)（[GitHub](https://github.com/abides-sim/abides)） | c4bf157，2020-11-19 | BSD-3-Clause，注明出处即可用 | 借三处写法，不当底座 |
| [pams](../code/pams)（[GitHub](https://github.com/masanorihirano/pams)） | 6cd5381，2026-10-01，v0.3.0 | EPL-1.0，复制或修改它的文件，那些文件要继续用 EPL 公开 | 借配置和事件的设计思路，不复制代码 |
| [jax-lob](../code/jax-lob)（[GitHub](https://github.com/KangOxford/jax-lob)） | d1f5966，2023-10-22 | **没有许可证**，只能看，不能抄 | 基本用不上 |

**三个都没有**：保证金、借贷、做空限制、强平、闭合账本、宏观、银行、政府。这些正是本项目的核心，所以建议自己写引擎。

## 2. ABIDES：值得借的三处

### 2.1 “真值看不见，只能带噪声观察”

正好对应“真实状态、已公开信息、agent 预期”三层分离。

- 真值由 [SparseMeanRevertingOracle.py](../code/abides/util/oracle/SparseMeanRevertingOracle.py) 掌握，是均值回复过程加随机大冲击；agent 只能通过 `observePrice` 拿到带噪声的观测。
- agent 在 [ValueAgent.py:123-163](../code/abides/agent/ValueAgent.py#L123) 用贝叶斯方式更新估计。先按时间推进，再和新观测加权平均：

$$r'=\left(1-(1-\kappa)^{\delta}\right)\bar r+(1-\kappa)^{\delta}r,\qquad \sigma'=(1-\kappa)^{2\delta}\sigma+\frac{1-(1-\kappa)^{2\delta}}{1-(1-\kappa)^2}\sigma_s$$

$$r\leftarrow\frac{\sigma_n}{\sigma_n+\sigma'}r'+\frac{\sigma'}{\sigma_n+\sigma'}\,obs$$

> **第 161 行有错，不要照抄。** 它写的是 `sigma_t = sigma_n*sigma_t/(sigma_n+sigma_t)`，用了旧的 `sigma_t`，而不是推进后的 `sigma_tprime`。初值是 0，于是永远是 0，agent 的“不确定程度”从不累积。正确的是
> $$\sigma\leftarrow\frac{\sigma_n\sigma'}{\sigma_n+\sigma'}$$

### 2.2 会管库存的做市商

[AdaptiveMarketMakerAgent.py](../code/abides/agent/market_makers/AdaptiveMarketMakerAgent.py)：

- 每档挂单量 = 最近成交量 × 固定比例（第 213 行）。
- 库存越多，卖单越大、买单越小：卖出比例 = $1/(1+e^{-\beta\cdot\text{持仓}})$（第 219 行）。
- 价差用指数加权平均跟踪（第 197 行）。

**不足**：只调挂单量，不移动报价中心；高波动时不主动减少流动性。需求要求后者，要自己加。

### 2.3 一套现成的统计检验

[realism/metrics](../code/abides/realism/metrics)：峰度、自相关、波动聚集、聚合后趋于正态、收益与波动的相关性、成交量与波动的相关性。原本针对分钟数据，要改成日频。

### 2.4 为什么不拿它当底座

- 纳秒级消息驱动，对“一步一天”太细。
- 下单默认 `ignore_risk=True`（[TradingAgent.py:295](../code/abides/agent/TradingAgent.py#L295)、第 332 行），不检查资金。
- 依赖锁在 numpy 1.16.3 和 pandas 0.25.1，很可能装不进你现在的 Python 3.14（按版本推断，没有试过）。

## 3. PAMS：值得借的设计

- **JSON 描述一场模拟**：分时段（session），每段设定步数、能否下单、能否成交，并挂接事件。剧本系统可以照这个思路做。
- **事件钩子**：在下单前后、撤单前后、成交后、每步前后、每段前后插入逻辑（[events/base.py:168-281](../code/pams/pams/events/base.py#L168)）。
- **基本面可替换**：传入自己的 `fundamental_class`（[simulator.py:26](../code/pams/pams/simulator.py#L26)），或在运行中调用 `change_fundamental_price`。

**不要照搬的地方**

| 问题 | 位置 |
|---|---|
| 结算只做加减，不检查现金和持仓，等于允许无限透支和裸卖空 | [simulator.py:243-265](../code/pams/pams/simulator.py#L243) |
| 下单检查只管身份和市场权限 | [runners/sequential.py:479](../code/pams/pams/runners/sequential.py#L479) 起 |
| 熔断和涨跌停的参考价是**模拟第 0 步的价格**，不是昨收价；跑几百天会完全失真 | [trading_halt_rule.py:130](../code/pams/pams/events/trading_halt_rule.py#L130)、[price_limit_rule.py:98](../code/pams/pams/events/price_limit_rule.py#L98) |
| 市价单绕过涨跌停 | [price_limit_rule.py:101-102](../code/pams/pams/events/price_limit_rule.py#L101) |
| 内置 agent 每次固定下 1 手，做市商不看库存 | [fcn_agent.py:191](../code/pams/pams/agents/fcn_agent.py#L191)、[market_maker_agent.py:85](../code/pams/pams/agents/market_maker_agent.py#L85) |
| 出场顺序共用一个随机源，抽取次数取决于有没有订单，所以“同种子、去掉玩家”的对照会漂移 | [runners/sequential.py:576](../code/pams/pams/runners/sequential.py#L576)、第 655、690、696 行 |

## 4. JAX-LOB

只有订单簿，没有资金和 agent；需要 GPU 和 LOBSTER 商业数据；路径写死；没有许可证。

没有克隆的相关仓库：[AlphaTrade](https://github.com/KangOxford/AlphaTrade)（同作者，245.9 MB，无许可证）、[JaxMARL-HFT](https://github.com/vmohl/JaxMARL-HFT)（Apache-2.0，后续项目）、abides-jpmc-public（ABIDES 重构版，已归档）、plhamJ（PAMS 的 Java 前身，无许可证）。

## 5. 三篇平台论文

### P04 ABIDES 2019 — 仿真平台

[打开 PDF](<../papers/1904.12066v1.pdf>)

**观点**：离散事件、纳秒级、消息驱动的市场仿真。对我们有用的是它的随机数设计：主种子只用来给每个 agent 生成独立的随机源，这样改动一个 agent，不会打乱其他 agent 抽到的随机数，才能做“有它没它”的对照实验。

**用法**：采用这个思路，并做得更细（按 agent 加日期分流，见计划的“随机数与可重放”）。时间粒度对日频游戏来说太细，不采用。

### P08 PAMS 2023 — 订单簿里的 agent 怎么报价

[打开 PDF](<../papers/2309.10729v1.pdf>)

**公式**［核对，第 4 页］

$$F^i_t=\frac{1}{\tau^{*i}}\ln\frac{p^*_t}{p_t},\qquad C^i_t=\frac{1}{\tau^i}\sum_{j=1}^{\tau^i}\ln\frac{p_{t-j}}{p_{t-j-1}},\qquad N^i_t\sim\mathcal N(0,\sigma)$$

$$\hat r^i_t=\frac{w^i_FF^i_t+w^i_CC^i_t+w^i_NN^i_t}{w^i_F+w^i_C+w^i_N},\qquad \hat p^i_t=p_te^{\hat r^i_t\tau^i}$$

- $\hat p>p$：挂买单，价格 $\min\{\hat p(1-k^i),p^{bid}\}$
- $\hat p<p$：挂卖单，价格 $\max\{\hat p(1+k^i),p^{ask}\}$

论文参数：$p^*=300$，$w_F,w_N\sim Ex(1)$，$w_C\sim Ex(0)$，$\sigma=0.001$，$\tau^*\in[50,100]$，$\tau\in[100,200]$，$k\in[0,0.1]$。

**用法**：把“对收益的预期”变成“一张限价单”的最简单办法。订单大小它固定为 1，我们要按资金和风险来定。

### P07 JAX-LOB 2023 — GPU 订单簿

[打开 PDF](<../papers/2308.13289v1.pdf>)

在 GPU 上同时跑几千个订单簿，给强化学习训练用。我们是日频、规则驱动，用不上。
