const t = require('node:test'), a = require('node:assert'), M = require('./m9_takeoff.js');
t.test('same weight is unchanged', () => a.deepStrictEqual(M.scaleSpeeds({v1:140,vr:142,v2:148},70000,70000),{v1:140,vr:142,v2:148}));
t.test('heavier raises by sqrt', () => a.deepStrictEqual(M.scaleSpeeds({v1:140,vr:142,v2:148},64000,80266),{v1:157,vr:159,v2:166}));
t.test('v1 never above vr', () => { const s = M.scaleSpeeds({v1:150,vr:149,v2:155},60000,85000); a.ok(s.v1 <= s.vr); });
t.test('retry weights', () => { a.deepStrictEqual(M.retryWeights(80266).slice(0,3),[76266,72266,68266]); a.ok(M.retryWeights(80266).every(w => w > 50000)); a.deepStrictEqual(M.retryWeights(54000),[]); });
t.test('refusal codes', () => { a.ok(M.isRefusal(25)); a.ok(M.isRefusal(26)); a.ok(!M.isRefusal(27)); a.ok(!M.isRefusal(0)); });
