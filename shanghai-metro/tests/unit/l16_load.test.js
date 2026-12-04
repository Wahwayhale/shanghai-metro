/* 16A02 legacy passenger load policy: physical occupancy stays independent of rendered avatars. */
const assert = require('assert/strict');
const { l16LegacyPassengerLoadCounts } = require('../../parts/65_train_load.js');

let pass = 0, fail = 0;
const failed = [];
function check(name, fn) {
  try { fn(); pass++; }
  catch (error) { fail++; failed.push({ name, error: error.message }); }
}
function total(rows) { return rows.reduce((sum, row) => sum + row.total, 0); }

const offPeak = l16LegacyPassengerLoadCounts({ seatRate: 0.25, standRate: 0.16 });
check('off-peak retains deterministic AC16 six-car census', () => {
  assert.deepEqual(offPeak.map(row => row.total), [10, 14, 15, 11, 12, 14]);
  assert.equal(total(offPeak), 76);
});
check('daytime legacy load count remains 151', () => {
  assert.equal(total(l16LegacyPassengerLoadCounts({ seatRate: 0.50, standRate: 0.42 })), 151);
});
check('peak legacy load count remains 266', () => {
  assert.equal(total(l16LegacyPassengerLoadCounts({ seatRate: 0.85, standRate: 0.88 })), 266);
});
check('off-peak surge legacy load count remains 169', () => {
  assert.equal(total(l16LegacyPassengerLoadCounts({ seatRate: 0.43, standRate: 1 })), 169);
});
check('peak surge legacy load count remains 293', () => {
  assert.equal(total(l16LegacyPassengerLoadCounts({ seatRate: 0.92, standRate: 1 })), 293);
});
check('all car load rows expose nonnegative seated and standing counts', () => {
  assert.ok(offPeak.every(row => Number.isInteger(row.seated) && row.seated >= 0
    && Number.isInteger(row.standing) && row.standing >= 0 && row.total === row.seated + row.standing));
});
check('load counts are deterministic and do not mutate the profile', () => {
  const profile = { seatRate: 0.25, standRate: 0.16 };
  const copy = Object.assign({}, profile);
  assert.deepEqual(l16LegacyPassengerLoadCounts(profile), l16LegacyPassengerLoadCounts(copy));
  assert.deepEqual(profile, copy);
});
check('invalid rates and car counts are rejected', () => {
  assert.throws(() => l16LegacyPassengerLoadCounts({ seatRate: 1.1, standRate: 0.2 }), TypeError);
  assert.throws(() => l16LegacyPassengerLoadCounts({ seatRate: 0.2, standRate: 0.2 }, 0), RangeError);
});

console.log(JSON.stringify({ passed: fail === 0, pass, fail, failed }));
if (fail) process.exitCode = 1;
