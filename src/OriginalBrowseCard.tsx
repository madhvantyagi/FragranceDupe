import { originalById } from './catalog';
import { Bottle, Link } from './components';
import { Icon } from './Icon';
import originalPhotos from './data/original-photos.json';

const indexThumbnails = new Set([
  'aventus', 'baccarat-rouge-540', 'black-opium', 'bleu-de-chanel', 'coco-mademoiselle',
  'delina', 'eros', 'libre', 'lost-cherry', 'naxos', 'santal-33', 'tobacco-vanille',
]);
const catalogPhotos: Record<string, { sourceUrl: string; image: string }> = originalPhotos;

export function OriginalBrowseCard({
  original, to, description, count, priority, className = '',
}: {
  original: { id: string; name: string; house: string; image_url?: string | null };
  to: string;
  description?: string | null;
  count?: number;
  priority?: boolean;
  className?: string;
}) {
  const { id, name, house } = original;
  const image = indexThumbnails.has(id) ? `/images/index/${id}.webp`
    : catalogPhotos[id]?.image || original.image_url || originalById[id]?.image || '';
  const countLabel = count === undefined ? '' : `${count} ${count === 1 ? 'dupe' : 'dupes'}`;
  const listingLabel = count === undefined ? '' : `${count} ${count === 1 ? 'dupe listing' : 'dupe listings'}`;
  const accessibleLabel = [`View dupes for ${house} ${name}`, description, listingLabel].filter(Boolean).join(', ');
  return <Link to={to} className={`index-card ${className}`} aria-label={accessibleLabel}>
    <Bottle src={image} name={`${house} ${name}`} sizes="(max-width: 480px) 45vw, (max-width: 760px) 30vw, 250px" priority={priority} />
    <div className="index-copy"><h3>{name}</h3><span>{house}</span>{description && <p>{description}</p>}</div>
    <span className="index-dupe-action">{countLabel || 'View dupes'}<Icon name="arrow-right-linear" size={18} /></span>
  </Link>;
}
