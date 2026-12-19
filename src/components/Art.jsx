import { IconMusic } from '../Icons.jsx';

/** Gambar cover dengan ikon cadangan. `src` adalah URL lm:// dari main. */
export function Art({ src, className = '', fallbackSize = 40, fallback }) {
  return (
    <div className={className}>
      {src ? (
        <img src={src} alt="" draggable={false} loading="lazy" />
      ) : (
        fallback || <IconMusic size={fallbackSize} />
      )}
    </div>
  );
}
