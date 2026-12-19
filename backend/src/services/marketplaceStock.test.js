const test = require('node:test');
const assert = require('node:assert/strict');
const { claimPartStock, releasePartStock } = require('./marketplaceStock');

test('tracked stock is claimed atomically only when enough is available', async () => {
  let query;
  let update;
  const Part = {
    findOneAndUpdate: async (filter, change) => {
      query = filter;
      update = change;
      return { qty: 2 };
    },
  };
  const part = { _id: 'p1', owner_id: 'seller1', qty: 5, qty_unknown: false };

  const claimed = await claimPartStock(Part, part, 3);

  assert.deepEqual(claimed, { qty: 2 });
  assert.equal(query.status, 'available');
  assert.deepEqual(query.qty, { $gte: 3 });
  assert.deepEqual(update, { $inc: { qty: -3 } });
});

test('unknown stock is locked with an atomic available-to-reserved transition', async () => {
  let query;
  let update;
  const Part = {
    findOneAndUpdate: async (filter, change) => {
      query = filter;
      update = change;
      return { status: 'reserved' };
    },
  };

  await claimPartStock(Part, { _id: 'p2', owner_id: 'seller1', qty_unknown: true }, 1);

  assert.equal(query.status, 'available');
  assert.deepEqual(query.$or, [{ qty_unknown: true }, { qty: null }]);
  assert.deepEqual(update, { $set: { status: 'reserved' } });
});

test('insufficient tracked stock cannot be claimed', async () => {
  const Part = { findOneAndUpdate: async () => null };
  const result = await claimPartStock(
    Part,
    { _id: 'p4', owner_id: 'seller1', qty: 1, qty_unknown: false },
    2
  );
  assert.equal(result, null);
});

test('stock release restores tracked quantity and reopens depleted listings', async () => {
  const updates = [];
  const Part = {
    findById: async () => ({ qty_unknown: false, qty: 2, status: 'reserved' }),
    updateOne: async (filter, update) => updates.push({ filter, update }),
  };
  const Reservation = {
    findOne: () => ({ lean: async () => null }),
  };

  await releasePartStock(Part, Reservation, 'p3', 2);

  assert.deepEqual(updates, [
    { filter: { _id: 'p3' }, update: { $inc: { qty: 2 } } },
    {
      filter: { _id: 'p3', status: 'reserved' },
      update: { $set: { status: 'available' } },
    },
  ]);
});

test('stock release does not reopen a part held by an active request reservation', async () => {
  const updates = [];
  let reads = 0;
  const Part = {
    findById: async () => {
      reads += 1;
      return { qty_unknown: false, qty: reads === 1 ? 0 : 1, status: 'reserved' };
    },
    updateOne: async (filter, update) => updates.push({ filter, update }),
  };
  const Reservation = {
    findOne: () => ({ lean: async () => ({ _id: 'request-reservation' }) }),
  };

  await releasePartStock(Part, Reservation, 'p5', 1);

  assert.equal(updates.length, 1);
  assert.deepEqual(updates[0], { filter: { _id: 'p5' }, update: { $inc: { qty: 1 } } });
});
