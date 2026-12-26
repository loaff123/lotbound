"""Exhaust small lots by bit patterns and audit fixed plans by ordered draws."""
from collections import Counter
from copy import deepcopy
from fractions import Fraction
import json
from math import comb, perm
from pathlib import Path
from random import Random
import subprocess

ROOT = Path(__file__).resolve().parent
SEED = 237461
SIZES = range(2, 11)
LARGER = [(17, 15), (37, 12), (211, 8)]
FIELDS = ("n", "m", "l", "u", "c")
KINDS = ("best", "single", "equal")


def require(ok, reason):
    if not ok:
        raise AssertionError(reason)


def plans(N):
    for n in range(1, N+1):
        for c in range(n):
            yield n, 0, c+1, c, c
        for m in range(1, N-n+1):
            for l in range(n+1):
                for u in range(l, n+1):
                    for c in range(u, l+m):
                        yield n, m, l, u, c


def literal(N, plan):
    """Every bit mask is one possible arrangement in inspection order."""
    n, m, l, u, c = plan
    rows = [[0, 0, 0] for _ in range(N+1)]
    for mask in range(1 << N):
        row = rows[mask.bit_count()]
        x = (mask & ((1 << n)-1)).bit_count()
        if x < l:
            row[0] += 1
        elif x <= u:
            row[1] += 1
            y = ((mask >> n) & ((1 << m)-1)).bit_count()
            row[0] += int(x+y <= c)
            row[2] += m
        row[2] += n
    return [tuple(Fraction(v, comb(N, D)) for v in row)
            for D, row in enumerate(rows)]


def weighted(N, plan, counts):
    """Count ordered binary prefixes by total defects, including unused draws."""
    n, m, l, u, c = plan
    t = n+m
    accepted = [0]*(t+1)
    extended = [0]*(t+1)
    for x in range(n+1):
        for y in range(m+1):
            k = x+y
            ways = comb(n, x)*comb(m, y)
            if x < l or (l <= x <= u and k <= c):
                accepted[k] += ways
            if l <= x <= u:
                extended[k] += ways

    total = perm(N, t)
    for D in counts:
        lo = max(0, t-(N-D))
        hi = min(t, D)
        # One particular bit string with k defects can be filled by
        # (D)_k (N-D)_(t-k) ordered samples of distinct labelled units.
        ways = perm(D, lo)*perm(N-D, t-lo)
        keep = more = 0
        for k in range(lo, hi+1):
            keep += accepted[k]*ways
            more += extended[k]*ways
            if k < hi:
                ways = ways*(D-k)//(N-D-t+k+1)
        again = Fraction(more, total)
        yield Fraction(keep, total), again, n+m*again


def ratio(q):
    return f"{q.numerator}/{q.denominator}"


def policy(plan):
    return dict(zip(FIELDS, plan, strict=True))


def build():
    curves, expected, tables = [], [], {}
    stats = Counter()

    def append(N, plan, counts, points):
        require(len(counts) == len(points), "missing composition")
        curves.append(dict(N=N, plan=policy(plan), counts=counts))
        expected.append([list(map(ratio, row)) for row in points])
        for a, b in zip(points, points[1:]):
            require(a[0] >= b[0], "acceptance should not increase")

    for N in SIZES:
        counts = list(range(N+1))
        tables[N] = []
        for plan in plans(N):
            points = literal(N, plan)
            require(points == list(weighted(N, plan, counts)), "reference disagreement")
            append(N, plan, counts, points)
            stats["small_plans"] += 1
            stats["small_rows"] += len(counts)
            stats["masks"] += 1 << N
            peak = max(row[2] for row in points)
            at = next(i for i, row in enumerate(points) if row[2] == peak)
            tables[N].append((plan, [p[0] for p in points], peak, at))

    # Outside the bit-mask range, enumerate every policy and composition
    # using the same ordered pattern weights just checked against literal draws.
    for N, cap in LARGER:
        tables[N] = []
        for plan in plans(cap):
            points = list(weighted(N, plan, range(N+1)))
            peak = max(row[2] for row in points)
            at = next(i for i, row in enumerate(points) if row[2] == peak)
            tables[N].append((plan, [p[0] for p in points], peak, at))
            stats["larger_plans"] += 1
            stats["larger_reference_rows"] += N+1

    # 2019 consolidation, 76/211/EEC Annex II 2.2.1. The count check only.
    for N, plan in [(100, (30, 30, 2, 2, 4)), (501, (50, 50, 3, 4, 6)),
                    (3201, (80, 80, 4, 6, 8))]:
        counts = list(range(N+1))
        append(N, plan, counts, list(weighted(N, plan, counts)))
        stats["published_rows"] += len(counts)
    return tables, curves, expected, stats


def cases():
    rng = Random(SEED)
    for N in SIZES:
        for G in range(N):
            for B in range(G+1, N+1):
                for a, b, cap in [(0, 0, N), (500, 1000, N),
                                  (rng.randrange(1, 5000), rng.randrange(1, 5000), rng.randrange(1, N+1)),
                                  (2500, 2500, max(1, N-1))]:
                    yield dict(N=N, G=G, B=B, alpha=a, beta=b, cap=cap)

    for N, cap in LARGER:
        for _ in range(32):
            G, B = sorted(rng.sample(range(N+1), 2))
            yield dict(N=N, G=G, B=B, alpha=rng.randrange(5000),
                       beta=rng.randrange(5000), cap=cap)


def exhaustive(spec, tables, stats):
    winners = {k: None for k in KINDS}
    keys = {}
    for plan, points, peak, at in tables[spec["N"]]:
        n, m, l, u, c = plan
        if n+m > spec["cap"]:
            continue
        stats["candidates"] += 1
        a = 1-points[spec["G"]]
        b = points[spec["B"]]
        if a*10000 > spec["alpha"] or b*10000 > spec["beta"]:
            continue
        key = (peak, n+m, n, l, u, c)
        for kind in KINDS:
            if (kind == "single" and m) or (kind == "equal" and n != m):
                continue
            if kind not in keys or key < keys[kind]:
                keys[kind] = key
                winners[kind] = dict(plan=policy(plan), producer=ratio(a),
                                     consumer=ratio(b), peak=ratio(peak), at=at)
    for kind in KINDS:
        stats[kind+"_feasible"] += int(winners[kind] is not None)
    best = winners["best"]
    if best:
        stats["double_optimum"] += int(best["plan"]["m"] > 0)
        for field, limit in [("producer", "alpha"), ("consumer", "beta")]:
            if spec[limit] and Fraction(best[field])*10000 == spec[limit]:
                stats["positive_boundary_hits"] += 1
    return winners


def check_solution(got, expected):
    for kind, want in expected.items():
        require(kind in got, f"missing {kind}")
        out = got[kind]
        if want is None:
            require(out is None, f"spurious {kind}")
            continue
        require(type(out) is dict, f"missing feasible {kind}")
        for field, value in want.items():
            have = out.get(field)
            require(type(have) is type(value) and have == value,
                    f"{kind}.{field} expected {value}, received {have}")
        require(all(type(x) is int for x in out["plan"].values()), "plan integers")


def check_point(got, expected):
    require(got == expected, f"expected {expected}, received {got}")


def controls(solutions):
    correct = next(s for s in solutions if all(s.values()) and s["best"]["plan"]["m"])
    check_solution(correct, correct)
    edits = [
        lambda s: s.update(best=s["single"]),
        lambda s: s.update(equal=None),
        lambda s: s.pop("single"),
        lambda s: s["single"].update(at=1),
        lambda s: s["best"].update(producer="2/1"),
        lambda s: s["best"].update(consumer="1/0"),
        lambda s: s["best"].update(peak="0/1"),
        lambda s: s["best"]["plan"].update(m=0),
    ]
    for edit in edits:
        bad = deepcopy(correct)
        edit(bad)
        try:
            check_solution(bad, correct)
        except AssertionError:
            continue
        raise AssertionError("accepted damaged plan report")
    for j in range(3):
        expected = ["1/2", "1/3", "4/3"]
        bad = expected.copy()
        bad[j] = "0/1"
        try:
            check_point(bad, expected)
        except AssertionError:
            continue
        raise AssertionError("accepted damaged curve")
    return len(edits)+3


def main():
    tables, curves, expected, stats = build()
    specs = list(cases())
    require(len({tuple(s.values()) for s in specs}) == len(specs), "duplicate spec")
    answers = [exhaustive(s, tables, stats) for s in specs]
    rejected = controls(answers)
    process = subprocess.run(["node", "bridge.mjs"], cwd=ROOT,
                             input=json.dumps(dict(specs=specs, curves=curves)),
                             text=True, capture_output=True, timeout=120)
    require(process.returncode == 0, process.stderr[-1200:])
    got = json.loads(process.stdout)
    for spec, result, wanted in zip(specs, got["solutions"], answers, strict=True):
        try:
            check_solution(result, wanted)
        except AssertionError as err:
            raise AssertionError(f"{spec} {err}") from err
    for curve, rows, reference in zip(curves, got["points"], expected, strict=True):
        for D, row, target in zip(curve["counts"], rows, reference, strict=True):
            try:
                check_point(row, target)
            except AssertionError as err:
                raise AssertionError(f"{curve['N']} {curve['plan']} D={D} {err}") from err
    print(json.dumps(dict(seed=SEED, specifications=len(specs), counts=stats,
                          rejected_controls=rejected), indent=2, sort_keys=True))


if __name__ == "__main__":
    main()
