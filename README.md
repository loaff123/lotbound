# LotBound

[Open the inspection planner · 在线体验](https://loaff123.github.io/lotbound/)

A 500-unit delivery needs 37 inspections under the smallest feasible single draw. A two-stage plan brings the highest **expected** workload down to **31.39** inspections. Keep room for **40** on an individual delivery.

LotBound finds that trade-off for a finite lot sampled without replacement. Give it two quality levels, two risk limits and a hard cap on inspections. It searches single and double sampling plans and finds the one with the lowest peak average workload over **every possible number of defective units**. All comparisons use exact integers.

## Try a decision

The default is an illustrative internal inspection contract. Reject a lot with five defective units at most 5% of the time. Accept one with 50 defective units at most 10% of the time. Inspect at most 60 items. The optimal plan within the [specified family](ACCEPTANCE.md) is as follows.

| Defectives among the first 26 | Action |
|---|---|
| 0 | Accept |
| 1 | Inspect 14 more from the remainder. Accept only if all 14 pass. |
| 2 or more | Reject |

In the calculator, mark tiles with a click or the arrow keys and Space. Enter the second count to see the final decision. Move the lot slider to 19, where this plan needs the most work on average. Toggle **Acceptance** for the probability of accepting each lot. **Full range** includes all 500 units on the horizontal axis. The chart connects discrete points for readability.

Switch to the 501-unit example to see a real rule change in the [historical European prepackage count test](DATA.md). With 25 hypothetical defective packages, the mean under that rule jumps from 38.04 to 68.61 inspections. The model covers just the count check. Optimised alternatives are for internal planning. They cannot replace prescribed tests or establish compliance.

## Run offline

With Node.js 24.22.3 in this directory, run the worked example and the published comparison in one command.

```sh
node cli.mjs demo
```

[Expected JSON](evidence/demo.json) includes the optimal, single, equal-stage and published plans. Generate four files in a **new directory**, verify them against a trusted input and try the two outcomes after a second draw.

```sh
node cli.mjs run examples/incoming.csv my-audit
node cli.mjs check examples/incoming.csv my-audit
node cli.mjs inspect examples/incoming.csv 1 0
node cli.mjs inspect examples/incoming.csv 1 1
node --test verify.mjs
```

The first inspection command returns `"action":"accept"`. The second returns `"action":"reject"`. With only `1` as the first count the action is `continue` with 14 additional units. No external runtime packages are required.

For an offline browser copy, run `python3 release.py --site public/lotbound` then `python3 -m http.server 8765 --bind 127.0.0.1 --directory public`. Open [the calculator](http://127.0.0.1:8765/lotbound/). The browser needs JavaScript, BigInt and module workers. It processes imported files locally.

## Your contract

```csv
N,G,B,alpha,beta,cap
500,5,50,500,1000,60
```

* Use the exact header and one row of unsigned integers in UTF-8 up to 512 bytes. Omit leading zeros, spaces, quotes and grouping separators. N is the lot size from 2 to 10000. G and B are **counts** with 0 ≤ G < B ≤ N. Cap is 1 to min(N,160) across both draws.
* Enter risk limits as **percentages** in the browser and **basis points** in CSV. For example, 5% becomes 500. Both risks can range from 0 to 4999 basis points. Alpha limits rejection at G and beta limits acceptance at B. Monotonicity extends the guarantees to all better and worse lots respectively.
* Keep `spec.csv`, `audit.json`, `profiles.csv` and `worksheet.txt` together. The audit holds reduced fractions and a first peak witness. Profile probabilities use 12 decimal places and mean counts use nine. Check exact values before interpreting rounded zeros. The worksheet describes the optimum or records infeasibility. The command `check` compares all four files byte for byte. A check against the downloaded spec alone cannot detect a coordinated change of spec and outputs.
* [A case where no single plan fits](examples/narrow.csv) and [a cap that blocks all plans](examples/limited.csv) are included. Infeasibility applies to this plan family only. Change assumptions only with agreement from the parties who set the limits.

Use a uniform random order, a fixed lot, reliable binary inspection and full draws. The calculator does not select physical units, infer the actual defect rate, allow early stopping within a draw or model misclassification, clustered draws, time per test or rework. Actual operating savings depend on the lots encountered and the cost of reopening a batch.

[Technical report and reproduction](REPORT.md) · [Acceptance tests](ACCEPTANCE.md) · [Source and attribution](DATA.md)

**Rights.** No separate software licence is granted. Rule values were adapted from © European Union, Directive 76/211/EEC, Annex II §2.2.1, consolidated 26 July 2019, under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). See DATA.md for the source and changes. No external code, assets or fonts are bundled.

---

## 简体中文

500 件来料，满足风险要求的最小单次方案需要抽 37 件。改用二次抽检，最坏平均抽检量可降至 **31.39 件**，但一批最多要抽 **40 件**。LotBound 同时给出这两个数，便于排班和预留能力。

默认模拟条件为整批有 5 件不合格时误拒概率不超过 5%，有 50 件不合格时误收概率不超过 10%，每批最多抽 60 件。先抽 26 件。全部合格时接收，发现至少 2 件不合格时拒收，恰好 1 件时从剩余货物再抽 14 件，追加部分全合格才接收。

* 在网页右上角切换中文。点击方块或用方向键与空格切换状态。滑动整批不合格件数，观察抽检量与接收概率。最坏平均抽检量出现在整批有 19 件不合格时。切换到 501 件案例，查看历史欧盟计数规则在批量分界处的变化。
* 使用 Node.js 24.22.3 执行 `node cli.mjs demo`，可复现默认方案及公开规则对照。上方命令可生成工作单、复核四份文件、试算首检和复检结果。用 `node --test verify.mjs` 运行核心测试。
* 输入为上方两行 CSV。N 为批量，范围 2 至 10000。G 和 B 是不合格件数，满足 0 ≤ G < B ≤ N。cap 是两次合计抽检上限，最多 160 件且不超过批量。网页风险用百分比，CSV 用基点，500 表示 5%。alpha 为误拒上限，beta 为误收上限，均为 0 至 4999 基点。
* 仅适用于固定批次、等概率不放回抽样、每件作合格或不合格判断且每次抽足规定件数的情形。没有计入误检、返工和再次开批的成本。工作量是模型期望值。公开规则仅演示指定版本的缺陷计数检查，不含均值等其他要求，不能据此认定合规。
* 查阅[技术报告](REPORT.md)、[复现实验](evidence/)与[公开规则来源和许可](DATA.md)。软件未另行授予许可。
