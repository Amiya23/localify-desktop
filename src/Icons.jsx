import React from 'react';

const S = ({ children, size = 20, ...rest }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill="none"
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...rest}
  >
    {children}
  </svg>
);

export const IconHome = (p) => (
  <S {...p}>
    <path d="M3 10.5 12 3l9 7.5" />
    <path d="M5 9.6V20a1 1 0 0 0 1 1h4v-6h4v6h4a1 1 0 0 0 1-1V9.6" />
  </S>
);

export const IconSearch = (p) => (
  <S {...p}>
    <circle cx="11" cy="11" r="7" />
    <path d="m20 20-3.5-3.5" />
  </S>
);

export const IconLibrary = (p) => (
  <S {...p}>
    <path d="M4 4v16" />
    <path d="M9 4v16" />
    <path d="m13.5 5.2 5.2 14.2" />
  </S>
);

export const IconPlay = ({ size = 20, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" {...p}>
    <path d="M8 5.14v13.72a1 1 0 0 0 1.53.85l10.6-6.86a1 1 0 0 0 0-1.7L9.53 4.29A1 1 0 0 0 8 5.14Z" />
  </svg>
);

export const IconPause = ({ size = 20, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" {...p}>
    <rect x="6.5" y="4.5" width="4" height="15" rx="1.2" />
    <rect x="13.5" y="4.5" width="4" height="15" rx="1.2" />
  </svg>
);

export const IconPrev = ({ size = 20, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" {...p}>
    <path d="M18.5 5.3v13.4a1 1 0 0 1-1.55.83L8 13.3v5.2a1 1 0 0 1-2 0V5.5a1 1 0 0 1 2 0v5.2l8.95-6.23a1 1 0 0 1 1.55.83Z" />
  </svg>
);

export const IconNext = ({ size = 20, ...p }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="currentColor" {...p}>
    <path d="M5.5 5.3v13.4a1 1 0 0 0 1.55.83L16 13.3v5.2a1 1 0 0 0 2 0V5.5a1 1 0 0 0-2 0v5.2L7.05 4.47A1 1 0 0 0 5.5 5.3Z" />
  </svg>
);

export const IconShuffle = (p) => (
  <S {...p}>
    <path d="M16 3h5v5" />
    <path d="M4 20 21 3" />
    <path d="M21 16v5h-5" />
    <path d="M15 15l6 6" />
    <path d="M4 4l5 5" />
  </S>
);

export const IconRepeat = (p) => (
  <S {...p}>
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
  </S>
);

export const IconRepeatOne = (p) => (
  <S {...p}>
    <path d="m17 2 4 4-4 4" />
    <path d="M3 11V9a4 4 0 0 1 4-4h14" />
    <path d="m7 22-4-4 4-4" />
    <path d="M21 13v2a4 4 0 0 1-4 4H3" />
    <path d="M11 15v-4l-1.5 1" strokeWidth="1.7" />
  </S>
);

export const IconHeart = ({ filled = false, size = 20, ...p }) => (
  <svg
    width={size}
    height={size}
    viewBox="0 0 24 24"
    fill={filled ? 'currentColor' : 'none'}
    stroke="currentColor"
    strokeWidth="1.9"
    strokeLinecap="round"
    strokeLinejoin="round"
    {...p}
  >
    <path d="M20.3 5.6a5 5 0 0 0-7.1 0L12 6.8l-1.2-1.2a5 5 0 1 0-7.1 7.1L12 21l8.3-8.3a5 5 0 0 0 0-7.1Z" />
  </svg>
);

export const IconVolume = (p) => (
  <S {...p}>
    <path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
    <path d="M18.5 5.5a9 9 0 0 1 0 13" />
  </S>
);

export const IconVolumeLow = (p) => (
  <S {...p}>
    <path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" />
    <path d="M15.5 8.5a5 5 0 0 1 0 7" />
  </S>
);

export const IconVolumeMute = (p) => (
  <S {...p}>
    <path d="M11 5 6.5 9H3v6h3.5L11 19V5Z" />
    <path d="m16 9 5 6" />
    <path d="m21 9-5 6" />
  </S>
);

export const IconQueue = (p) => (
  <S {...p}>
    <path d="M3 6h13" />
    <path d="M3 12h13" />
    <path d="M3 18h9" />
    <path d="M19 10v8" />
    <circle cx="17" cy="18" r="2" />
  </S>
);

export const IconMore = (p) => (
  <S {...p}>
    <circle cx="5" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="12" cy="12" r="1.4" fill="currentColor" stroke="none" />
    <circle cx="19" cy="12" r="1.4" fill="currentColor" stroke="none" />
  </S>
);

export const IconFolder = (p) => (
  <S {...p}>
    <path d="M3 7.5A1.5 1.5 0 0 1 4.5 6h4.2l2 2.5h8.8A1.5 1.5 0 0 1 21 10v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 18V7.5Z" />
  </S>
);

export const IconRefresh = (p) => (
  <S {...p}>
    <path d="M21 12a9 9 0 1 1-3.2-6.9" />
    <path d="M21 4v5h-5" />
  </S>
);

export const IconMusic = (p) => (
  <S {...p}>
    <path d="M9 18V6l10-2v12" />
    <circle cx="6.5" cy="18" r="2.5" />
    <circle cx="16.5" cy="16" r="2.5" />
  </S>
);

export const IconClose = (p) => (
  <S {...p}>
    <path d="m6 6 12 12" />
    <path d="m18 6-12 12" />
  </S>
);

export const IconClock = (p) => (
  <S {...p}>
    <circle cx="12" cy="12" r="9" />
    <path d="M12 7v5l3.5 2" />
  </S>
);

export const IconChevronLeft = (p) => (
  <S {...p}>
    <path d="m15 5-7 7 7 7" />
  </S>
);

export const IconChevronRight = (p) => (
  <S {...p}>
    <path d="m9 5 7 7-7 7" />
  </S>
);

export const IconDisc = (p) => (
  <S {...p}>
    <circle cx="12" cy="12" r="9" />
    <circle cx="12" cy="12" r="2.6" />
  </S>
);

export const IconMic = (p) => (
  <S {...p}>
    <rect x="9" y="2.5" width="6" height="11" rx="3" />
    <path d="M5.5 11a6.5 6.5 0 0 0 13 0" />
    <path d="M12 17.5V21" />
  </S>
);

/* Lirik: balon teks dengan dua baris, dipakai tombol "Lirik" di player bawah. */
export const IconLyrics = (p) => (
  <S {...p}>
    <path d="M3.5 4.5h17v11h-9.5l-4 3.2v-3.2h-3.5z" />
    <path d="M7 9h10" />
    <path d="M7 12h6" />
  </S>
);

export const IconMinimize = (p) => (
  <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" {...p}>
    <path d="M2.5 6h7" />
  </svg>
);

export const IconMaximize = (p) => (
  <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" {...p}>
    <rect x="2.5" y="2.5" width="7" height="7" rx="0.6" />
  </svg>
);

export const IconRestore = (p) => (
  <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" {...p}>
    <rect x="2" y="3.5" width="6" height="6" rx="0.6" />
    <path d="M4 3.5V2.5h5.5V8H8.5" />
  </svg>
);

export const IconWindowClose = (p) => (
  <svg width="11" height="11" viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="1.3" {...p}>
    <path d="m2.5 2.5 7 7" />
    <path d="m9.5 2.5-7 7" />
  </svg>
);

export const IconSun = (p) => (
  <S {...p}>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2v2M12 20v2M2 12h2M20 12h2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M19.1 4.9l-1.4 1.4M6.3 17.7l-1.4 1.4" />
  </S>
);

export const IconMoon = (p) => (
  <S {...p}>
    <path d="M21 12.8A8.5 8.5 0 1 1 11.2 3a6.6 6.6 0 0 0 9.8 9.8Z" />
  </S>
);
