import { useEffect, useRef, useState } from 'react';
import { ImagePlus, X } from 'lucide-react';

/**
 * Photo picker with preview. Controlled: {file, onChange}.
 * Preview URL is revoked on change/unmount to avoid memory leaks.
 */
export default function PhotoInput({ file, onChange, label = 'Photo (optional, max 5 MB)' }) {
  const ref = useRef(null);
  const [preview, setPreview] = useState(null);

  useEffect(() => {
    if (!file) {
      setPreview(null);
      return;
    }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  return (
    <div className="field">
      <label>{label}</label>
      {preview ? (
        <div style={{ position: 'relative', display: 'inline-block', maxWidth: 280 }}>
          <img
            src={preview}
            alt="Selected photo preview"
            style={{ width: '100%', borderRadius: 'var(--r-md)', border: '1px solid var(--line-strong)' }}
          />
          <button
            type="button"
            className="btn small secondary"
            style={{ position: 'absolute', top: 8, right: 8 }}
            onClick={() => onChange(null)}
            aria-label="Remove photo"
          >
            <X size={14} /> Remove
          </button>
        </div>
      ) : (
        <button
          type="button"
          className="btn secondary block"
          onClick={() => ref.current?.click()}
          style={{ minHeight: 96, borderStyle: 'dashed' }}
        >
          <ImagePlus size={20} />
          Tap to add a photo
        </button>
      )}
      <input
        ref={ref}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        style={{ display: 'none' }}
        onChange={(e) => onChange(e.target.files?.[0] || null)}
      />
    </div>
  );
}
