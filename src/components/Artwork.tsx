import { useState } from 'react';
import { fileUrl } from '../lib/ipc';

interface Props {
  path?: string | null;
  className?: string;
  alt?: string;
}

/** Album art, or a drawn record sleeve when there is none. */
export function Artwork({ path, className = '', alt = '' }: Props) {
  const [failed, setFailed] = useState<string | null>(null);
  if (path && failed !== path) {
    return (
      <img src={fileUrl(path)} alt={alt} draggable={false} onError={() => setFailed(path)} className={`aspect-square shrink-0 object-cover ${className}`} />
    );
  }
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label={alt || 'No album art'} className={`aspect-square shrink-0 ${className}`}>
      <rect width="100" height="100" fill="#2a2633" />
      <circle cx="72" cy="50" r="38" fill="#17141d" />
      <circle cx="72" cy="50" r="30" fill="none" stroke="#2a2633" strokeWidth="1" />
      <circle cx="72" cy="50" r="23" fill="none" stroke="#2a2633" strokeWidth="1" />
      <circle cx="72" cy="50" r="13" fill="var(--accent, #f4b85c)" />
      <circle cx="72" cy="50" r="2.5" fill="#17141d" />
      <rect width="58" height="100" fill="#332e3f" />
      <path d="M12 40h28M12 50h36M12 60h20" stroke="#5a5369" strokeWidth="5" strokeLinecap="round" />
    </svg>
  );
}
