const multer = require('multer');
const { cloudinary, cloudinaryConfigured } = require('../config/cloudinary');

const IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp', 'image/gif'];

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 5 * 1024 * 1024, files: 1 },
  fileFilter: (req, file, cb) => {
    if (!IMAGE_TYPES.includes(file.mimetype)) {
      const err = new Error('Photo must be a JPG, PNG, WEBP or GIF image.');
      err.status = 400;
      return cb(err);
    }
    cb(null, true);
  },
});

function photoUpload(req, res, next) {
  upload.single('photo')(req, res, (err) => {
    if (err) {
      if (err.code === 'LIMIT_FILE_SIZE') {
        err.message = 'Photo is too large. Maximum size is 5MB.';
      }
      err.status = err.status || 400;
      return next(err);
    }
    next();
  });
}

function uploadPhoto(file, folder = 'nexora') {
  if (!file) return Promise.resolve(null);

  if (!cloudinaryConfigured) {
    return Promise.reject(new Error('Cloudinary environment variables are not configured.'));
  }

  return new Promise((resolve, reject) => {
    const stream = cloudinary.uploader.upload_stream(
      { folder, resource_type: 'image' },
      (error, result) => {
        if (error) return reject(error);
        resolve(result.secure_url);
      }
    );
    stream.end(file.buffer);
  });
}

module.exports = { photoUpload, uploadPhoto };
