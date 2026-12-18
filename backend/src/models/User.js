const mongoose = require('mongoose');

const ORG_TYPES = ['factory', 'dealer', 'repair_shop', 'admin'];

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
    unit_number: { type: String, default: '' },
    locality: { type: String, default: '' },
    district: { type: String, default: '' },
    state: { type: String, default: '' },
    pincode: { type: String, default: '' },
    country: { type: String, default: 'India' },
    lat: { type: Number, default: null },
    lng: { type: Number, default: null },
    maps_url: { type: String, default: '' },
    email_verified: { type: Boolean, default: false },
    onboarded: { type: Boolean, default: false },
    suspended: { type: Boolean, default: false },
    reset_token: { type: String, default: null },
    reset_token_expires: { type: Date, default: null },
    created_by: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
    created_at: { type: Date, default: Date.now },
  },
  { timestamps: false, toJSON: { virtuals: true }, toObject: { virtuals: true } }
);

userSchema.virtual('id').get(function () {
  return String(this._id);
});

module.exports = mongoose.model('User', userSchema);
module.exports.ORG_TYPES = ORG_TYPES;
