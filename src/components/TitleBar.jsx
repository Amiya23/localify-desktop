import {
  IconChevronLeft,
  IconRefresh,
  IconSun,
  IconMoon,
  IconMinimize,
  IconMaximize,
  IconRestore,
  IconWindowClose
} from '../Icons.jsx';

export function TitleBar({ canBack, onBack, canRefresh, onRefresh, theme, onToggleTheme, maximized }) {
  return (
    <div className="titlebar">
      <div style={{ display: 'flex', alignItems: 'center' }}>
        <div className="titlebar-brand">
          <span className="dot" />
          Localify
        </div>
        <div className="titlebar-nav">
          <button className="tb-btn" onClick={onBack} disabled={!canBack} title="Kembali">
            <IconChevronLeft size={16} />
          </button>
          <button
            className="tb-btn"
            onClick={onRefresh}
            disabled={!canRefresh}
            title="Scan ulang library (Ctrl+R)"
          >
            <IconRefresh size={15} />
          </button>
          <button
            className="tb-btn"
            onClick={onToggleTheme}
            title={theme === 'light' ? 'Ganti ke tema gelap' : 'Ganti ke tema terang'}
          >
            {theme === 'light' ? <IconMoon size={15} /> : <IconSun size={15} />}
          </button>
        </div>
      </div>
      <div className="win-controls">
        <button className="win-btn" onClick={() => window.api.minimize()} title="Minimize">
          <IconMinimize />
        </button>
        <button
          className="win-btn"
          onClick={() => window.api.toggleMaximize()}
          title={maximized ? 'Restore' : 'Maximize'}
        >
          {maximized ? <IconRestore /> : <IconMaximize />}
        </button>
        <button className="win-btn close" onClick={() => window.api.close()} title="Tutup">
          <IconWindowClose />
        </button>
      </div>
    </div>
  );
}
