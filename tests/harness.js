// Mini banc de tests exécuté dans le navigateur (voir tools/run-tests.sh).

const tests = [];
export const test = (name, fn) => tests.push({ name, fn });

export function eq(actual, expected, msg = '') {
  const a = JSON.stringify(actual), e = JSON.stringify(expected);
  if (a !== e) throw new Error(`${msg} attendu ${e}, obtenu ${a}`);
}
export function ok(cond, msg = 'condition fausse') {
  if (!cond) throw new Error(msg);
}
export function near(actual, expected, eps = 1e-6, msg = '') {
  if (Math.abs(actual - expected) > eps) throw new Error(`${msg} attendu ≈${expected}, obtenu ${actual}`);
}

export async function run(out) {
  let pass = 0;
  const fails = [];
  for (const t of tests) {
    try {
      await t.fn();
      pass++;
    } catch (e) {
      fails.push(`${t.name} : ${e?.message ?? e}`);
    }
  }
  out.textContent = [`RESULT ${fails.length ? 'FAIL' : 'OK'} ${pass}/${tests.length}`, ...fails.map((f) => 'FAIL ' + f)].join('\n');
}
