import { Link } from 'react-router-dom';
import { KitchenPanel } from './KitchenPanel';

export function KitchenPage() {
  return (
    <div className="studios-shelf">
      <header className="studios-shelf-head">
        <p className="eyebrow">Tools / Everyday helper</p>
        <div className="persona-action-row">
          <Link className="text-button" to="/tools">
            ‹ All tools
          </Link>
        </div>
      </header>
      <KitchenPanel />
    </div>
  );
}
