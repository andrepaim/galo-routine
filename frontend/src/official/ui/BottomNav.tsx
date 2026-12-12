import { childTabs, type ChildTab } from './childModel';
import { Icon } from './Icon';
import './navigation.css';

interface BottomNavProps {
  current: ChildTab;
  /** `labels.todayTitle` names the Hoje link when the family view sets it. */
  todayLabel?: string;
  inert?: boolean;
  onNavigate: (tab: ChildTab) => void;
}

export function BottomNav({ current, todayLabel, inert, onNavigate }: BottomNavProps) {
  return (
    <nav className="gs-nav" aria-label="Navegação principal" inert={inert}>
      {childTabs.map(({ path, label, description, icon }, index) => (
        <a key={path} href={`#${path}`} aria-current={current === path ? 'page' : undefined}
          aria-label={index === 0 ? todayLabel || description : description}
          onClick={event => { event.preventDefault(); onNavigate(path); }}>
          <span className="gs-nav-pill"><Icon name={icon} size={24} /></span>
          <span>{label}</span>
        </a>
      ))}
    </nav>
  );
}
