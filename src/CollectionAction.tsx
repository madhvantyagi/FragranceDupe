import { collectionKey } from './collection-storage';
import { Link } from './components';
import { useBench } from './context';
import { Icon } from './Icon';
import type { CollectionFragrance } from './types';

export function CollectionAction({ fragrance, className = 'button outline' }: {
  fragrance: CollectionFragrance; className?: string;
}) {
  const bench = useBench();
  if (!bench) return null;
  const existing = bench.state.collection?.find(entry => collectionKey(entry) === collectionKey(fragrance));
  if (existing) {
    const owned = existing.shelf === 'owned';
    return <Link to={owned ? '/profile?collection=owned' : '/profile'} className={className}
      aria-label={`View ${fragrance.name} in your ${owned ? 'collection' : 'wishlist'}`}>
      <Icon name="check-circle-linear" size={17} />{owned ? 'In collection' : 'In wishlist'}
    </Link>;
  }
  return <button type="button" className={className} disabled={bench.status !== 'ready'} onClick={() => bench.setCollection(fragrance, 'wishlist')}
    aria-label={`Add ${fragrance.name} to wishlist`}>
    <Icon name="add-circle-linear" size={17} />Add to wishlist
  </button>;
}
