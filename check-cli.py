"""Process-level checks for exports, replay, failure modes and inspection."""
import csv
import json
from pathlib import Path
import subprocess
from tempfile import TemporaryDirectory

ROOT = Path(__file__).resolve().parent
TRUSTED = ROOT / 'examples/incoming.csv'
BLOCKED = ROOT / 'examples/limited.csv'
NAMES = {'audit.json', 'spec.csv', 'profiles.csv', 'worksheet.txt'}


def require(ok, message):
    if not ok:
        raise AssertionError(message)


def run(*args, error=None):
    p = subprocess.run(['node', ROOT / 'cli.mjs', *args],
                       capture_output=True, text=True, timeout=10)
    if error is None:
        require(p.returncode == 0 and p.stderr == '', p.stderr)
        return json.loads(p.stdout)
    require(p.returncode == 2 and p.stdout == '' and p.stderr.strip()
            and error in p.stderr, (args, p.returncode, p.stdout, p.stderr))


def capture(folder):
    require({file.name for file in folder.iterdir()} == NAMES, 'Export set changed')
    return {name: (folder / name).read_bytes() for name in NAMES}


def replay(root):
    out = root / 'demo'
    original = run('demo', out)
    expected = capture(out)
    other = root / 'from-input'
    require(run('run', TRUSTED, other) == original, 'Demo differs from the CSV case')
    require(capture(other) == expected, 'Output depends on invocation')
    require(TRUSTED.read_bytes() == expected['spec.csv'], 'Wrong specification')
    with (out / 'profiles.csv').open(newline='', encoding='utf8') as f:
        rows = list(csv.DictReader(f))
    require(len(rows) == 4 * 501, 'Truncated curve table')
    peak = next(r for r in rows if r['plan'] == 'best' and r['D'] == '19')
    require(peak['mean_units'] == '31.393725789', peak)
    worksheet = expected['worksheet.txt'].decode()
    for line in ('Draw 26 units', 'draw 14 more', 'x + y <= 1', 'Maximum units 40'):
        require(line in worksheet, line)
    checked = run('check', TRUSTED, out)
    require(checked == {**original, 'verified': True}, 'Wrong verification output')

    # Preserve syntactically valid files while changing the meaning of each.
    edits = {
        'spec.csv': (b',60', b',61'),
        'audit.json': (b'"N": 500', b'"N": 501'),
        'profiles.csv': (b'31.393725', b'30.393725'),
        'worksheet.txt': (b'Draw 26', b'Draw 25'),
    }
    for name, (old, new) in edits.items():
        file = out / name
        damaged = expected[name].replace(old, new, 1)
        require(damaged != expected[name], name)
        file.write_bytes(damaged)
        run('check', TRUSTED, out, error='Mismatch ' + name)
        require(file.read_bytes() == damaged, 'Check overwrote ' + name)
        file.write_bytes(expected[name])

    # A consistent package for a different specification must also fail.
    run('check', ROOT / 'examples/edge.csv', out, error='Mismatch spec.csv')
    run('run', TRUSTED, out, error='EEXIST')
    run('demo', out, error='EEXIST')
    run('demo', out / 'spec.csv', error='EEXIST')
    require(capture(out) == expected, 'Existing output changed')
    run('check', TRUSTED, out)
    return json.loads(expected['audit.json'])['plans']['best']['plan']


def inspect(plan):
    require(plan == dict(n=26, m=14, l=1, u=1, c=1), plan)
    for counts, action in [(('0',), 'accept'), (('1',), 'continue'),
                           (('2',), 'reject'), (('1', '0'), 'accept'),
                           (('1', '1'), 'reject')]:
        got = run('inspect', TRUSTED, *counts)
        expect = dict(plan=plan, action=action, additional=14 if action == 'continue' else 0)
        require(got == expect, (counts, got))
    for counts in [(), ('01',), ('-1',), ('0', '1'), ('27',), ('1', '15'),
                   ('1', '1', '1')]:
        run('inspect', TRUSTED, *counts, error='')
    require(run('run', BLOCKED)['plans']['best'] is None, 'Expected infeasible')
    run('inspect', BLOCKED, '0', error='Infeasible')


def malformed(root):
    reject = root / 'never-created'
    broken = root / 'invalid.csv'
    raw = TRUSTED.read_bytes()
    for data, msg in [
        (b'\xff', 'utf-8'), (b' ' * 513, 'size'), (b'', 'CSV'),
        (raw + raw, 'CSV'), (raw.replace(b',5,', b',5.0,'), 'whole'),
        (raw.replace(b',50,', b',5,'), 'B'), (raw.replace(b',60', b',161'), 'cap'),
    ]:
        broken.write_bytes(data)
        run('run', broken, reject, error=msg)
        require(not reject.exists(), 'Rejected CSV produced output')
    run('run', root, reject, error='file type')
    run('check', TRUSTED, error='check')
    run('run', TRUSTED, reject, 'extra', error='run')
    require(not reject.exists(), 'Malformed command produced output')


if __name__ == '__main__':
    with TemporaryDirectory() as folder:
        tmp = Path(folder)
        inspect(replay(tmp))
        malformed(tmp)
    print('PASS CLI parity, four altered exports, trusted input, no overwrite, decisions and refusal')
