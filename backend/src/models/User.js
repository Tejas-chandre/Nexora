const mongoose = require('mongoose');

const ORG_TYPES = ['factory', 'dealer', 'repair_shop', 'admin'];
const APPROVAL_STATUSES = ['pending', 'approved', 'rejected'];

const userSchema = new mongoose.Schema(
  {
    // Legacy phone-based accounts (seed data) may lack email; new accounts require it.
    email: { type: String, default: null, unique: true, sparse: true, lowercase: true, trim: true },
    phone: { type: String, default: null },
    password_hash: { type: String, default: null },
    role: { type: String, enum: ['user', 'admin'], default: 'user', index: true },
    org_type: { type: String, enum: ORG_TYPES, default: 'factory' },
    org_name: { type: String, default: '' },
    contact_name: { type: String, default: '' },
    contact_phone: { type: String, default: '' },
    city: { type: String, default: '' },
    area: { type: String, default: '' },
    address: { type: String, default: '' },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    email_verified: { type: Boolean, default: false },
    onboarded: { type: Boolean, default: false },
    approvalStatus: { type: String, enum: APPROVAL_STATUSES, default: 'pending', index: true },
    approvalNote: { type: String, default: '' },
    approved_at: { type: Date, default: null },
    reset_token: { type: String, default: null },
    reset_token_expires: { type: Date, default: null },
    created_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

userSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('User', userSchema);
module.exports.ORG_TYPES = ORG_TYPES;
module.exports.APPROVAL_STATUSES = APPROVAL_STATUSES;
