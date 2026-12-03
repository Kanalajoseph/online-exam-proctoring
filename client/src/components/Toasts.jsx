import Icon from './Icon.jsx';

export default function Toasts({ items, onDismiss }) {
  return (
    <div className="toasts">
      {items.map((t) => (
        <div key={t.id} className={`toast ${t.tone || ''}`}>
          <Icon name={t.icon || 'info'} size={18} />
          <div><strong>{t.title}</strong>{t.text && <div className="toast-text">{t.text}</div>}</div>
          <button className="icon-btn" onClick={() => onDismiss(t.id)} aria-label="Dismiss"><Icon name="x" size={14} /></button>
        </div>
      ))}
    </div>
  );
}
