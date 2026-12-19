async function claimPartStock(Part, part, quantity) {
  const filter = {
    _id: part._id,
    owner_id: part.owner_id,
    is_public: { $ne: false },
    status: 'available',
  };

  if (part.qty_unknown || part.qty == null) {
    return Part.findOneAndUpdate(
      { ...filter, $or: [{ qty_unknown: true }, { qty: null }] },
      { $set: { status: 'reserved' } },
      { new: true }
    );
  }

  return Part.findOneAndUpdate(
    { ...filter, qty: { $gte: quantity } },
    { $inc: { qty: -quantity } },
    { new: true }
  );
}

async function releasePartStock(Part, Reservation, partId, quantity) {
  const part = await Part.findById(partId);
  if (!part) return;

  const tracked = !part.qty_unknown && part.qty != null;
  if (tracked && quantity > 0) {
    await Part.updateOne({ _id: partId }, { $inc: { qty: quantity } });
  }

  const current = await Part.findById(partId);
  if (!current || current.status !== 'reserved') return;

  const activeHold = await Reservation.findOne({
    part_id: partId,
    status: 'active',
    ...(tracked ? { request_id: { $ne: null } } : {}),
  }).lean();
  const stockAvailable = tracked
    ? current.qty > 0
    : !activeHold;
  if (!activeHold && stockAvailable) {
    await Part.updateOne(
      { _id: partId, status: 'reserved' },
      { $set: { status: 'available' } }
    );
  }
}

module.exports = { claimPartStock, releasePartStock };
