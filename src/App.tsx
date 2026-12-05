import { lazy, Suspense, useCallback, useEffect, useRef, useState } from 'react';
import { BenchContext } from './context';
import { originalById } from './catalog';
import { useAuth } from './AuthGate';
import { useAccountBench } from './useAccountBench';
import { Link } from './components';
import { Icon } from './Icon';
import { ExplorePage, ProductPage, BrandPage, MyBenchPage, MethodPage, NotFoundPage } from './pages';
import { CatalogTotals, DiscoveryHomePage, DataBenchesPage } from './Discovery';
import { OriginalStudioPage, ComparisonStudioPage } from './Workbench';
import ReviewDialog from './ReviewDialog';
import SearchDialog from './SearchDialog';
import { VerifiedOriginalPage } from './VerifiedCatalog';
import PageErrorBoundary from './PageErrorBoundary';
import type { Product } from './types';

const NoteSearch = lazy(() => import('./NoteSearch'));
const LayerClones = lazy(() => import('./LayerClones'));
const CatalogBrands = lazy(() => import('./CatalogBrands'));
const Profile = lazy(() => import('./Profile'));
const SuggestDupe = lazy(() => import('./SuggestDupe'));
function currentPath() {
  const { pathname, hash, search } = window.location;
  if (pathname === '/auth/callback') return '/profile';
  const route = hash.startsWith('#/') ? hash.slice(1) : pathname + search;
  return route.replace(/^\/catalog\/?(?=\?|$)/, '/fragrances');
}

export default function App() {
  const { user } = useAuth();
  const [path, setPath] = useState(currentPath);
  const [ratingProduct, setRatingProduct] = useState<Product | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [toast, setToast] = useState('');
  const mainRef = useRef<HTMLElement>(null);
  const notify = useCallback((message: string) => setToast(message), []);
  const bench = useAccountBench(user.id, notify);
  const { state } = bench;
  useEffect(() => { if (toast) { const timer = setTimeout(() => setToast(''), 4200); return () => clearTimeout(timer); } }, [toast]);
  useEffect(() => {
    const change = () => { setPath(currentPath()); setMenuOpen(false); setSearchOpen(false); };
    const keyboard = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key === 'k') { e.preventDefault(); setSearchOpen(s => !s); } };
    window.addEventListener('hashchange', change); window.addEventListener('keydown', keyboard);
    return () => { window.removeEventListener('hashchange', change); window.removeEventListener('keydown', keyboard); };
  }, []);
  useEffect(() => {
    window.scrollTo(0, 0);
    mainRef.current?.focus({ preventScroll: true });
  }, [path]);
  const [pathname, search] = path.split('?');
  const segments = pathname.split('/').filter(Boolean);
  const collectionShelf = new URLSearchParams(search).get('collection');
  let page;
  if (pathname === '/') page = <DiscoveryHomePage />;
  else if (segments[0] === 'fragrances') page = <ExplorePage key={path} />;
  else if (segments[0] === 'notes') page = <NoteSearch key={path} credits={segments[1] === 'credits'} />;
  else if (segments[0] === 'layer-clones') page = <LayerClones />;
  else if (segments[0] === 'profile') page = <Profile key={path} initialShelf={collectionShelf === 'owned' ? 'owned' : 'wishlist'} />;
  else if ((segments[0] === 'catalog' || segments[0] === 'fragrance') && segments[1]) {
    const id = segments[1];
    page = <VerifiedOriginalPage key={path} id={id}
      fallback={originalById[id] ? <OriginalStudioPage id={id} /> : undefined} />;
  }
  else if (segments[0] === 'product' && segments[1]) page = <ProductPage key={segments[1]} id={segments[1]} />;
  else if (segments[0] === 'compare') page = <ComparisonStudioPage />;
  else if (segments[0] === 'brands') page = <CatalogBrands key={pathname} encodedName={segments[1]} />;
  else if (segments[0] === 'brand' && segments[1]) page = <BrandPage key={segments[1]} id={segments[1]} />;
  else if (segments[0] === 'my-bench') page = <MyBenchPage />;
  else if (segments[0] === 'benches') page = <DataBenchesPage />;
  else if (segments[0] === 'suggest-a-dupe') page = <SuggestDupe />;
  else if (segments[0] === 'method') page = <MethodPage />;
  else page = <NotFoundPage />;
  const active = segments[0] || 'home';
  const collectionPage = active === 'profile' && (collectionShelf === 'owned' || collectionShelf === 'wishlist');
  const footer = <footer className="site-footer compact-footer"><span>© 2026 DupeFragrance</span><Link to="/method">How ratings and sources work<Icon name="arrow-right-up-linear" size={14} /></Link></footer>;
  return <BenchContext.Provider value={{ ...bench, rate: product => { if (bench.checkReady()) setRatingProduct(product); }, notify }}>
    <a className="skip-link" href="#main-content" onClick={e => { e.preventDefault(); mainRef.current?.focus(); }}>Skip to content</a>
    <header className="site-header"><div className="header-inner"><Link to="/" className="wordmark" aria-label="DupeFragrance home"><img src="/wordmark.svg?v=2" alt="DupeFragrance" width="698" height="60" /></Link>
      <nav className={`main-nav ${menuOpen ? 'mobile-open' : ''}`} aria-label="Main navigation" onClick={e => { if ((e.target as HTMLElement).closest('a')) setMenuOpen(false); }}>
        <Link to="/fragrances" className={['home', 'fragrances', 'fragrance', 'product', 'catalog'].includes(active) ? 'active' : ''}>Find dupes</Link>
        <Link to="/notes" className={active === 'notes' ? 'active' : ''} aria-current={active === 'notes' ? 'page' : undefined}>Notes</Link>
        <Link to="/layer-clones" className={active === 'layer-clones' ? 'active' : ''} aria-current={active === 'layer-clones' ? 'page' : undefined}>Layer Colognes</Link>
        <Link to="/benches" className={active === 'benches' ? 'active' : ''}>Rankings</Link>
        <Link to="/brands" className={active.startsWith('brand') ? 'active' : ''}>Brands</Link>
        <Link to="/suggest-a-dupe" className={active === 'suggest-a-dupe' ? 'active' : ''} aria-current={active === 'suggest-a-dupe' ? 'page' : undefined}>Suggest a Dupe</Link>
        <Link to="/my-bench" className="mobile-saved-link" aria-current={active === 'my-bench' ? 'page' : undefined}>Saved dupes and reviews</Link>
      </nav>
      <div className="header-actions">
        <button className="header-search icon-button" onClick={() => setSearchOpen(true)} aria-label="Search fragrances"><Icon name="magnifer-linear" size={21} /><kbd>{navigator.platform.startsWith('Mac') ? '⌘ K' : 'Ctrl K'}</kbd></button>
        <Link to="/compare" className="header-compare" aria-current={active === 'compare' ? 'page' : undefined} aria-label={`Compare dupes, ${state.compare.length} selected`}>
          <span className="header-compare-verb">Compare</span><span className="header-compare-noun">dupes</span>
          <Icon name="widget-2-linear" size={17} className="header-compare-icon" /><span className="header-compare-count">{state.compare.length}</span>
        </Link>
        <Link to="/my-bench" className={`my-bench-link ${active === 'my-bench' ? 'active' : ''}`} aria-current={active === 'my-bench' ? 'page' : undefined} aria-label={`Saved fragrances and reviews, ${state.saved.length} saved`}>
          <Icon name="bookmark-linear" size={20} /><span className="saved-label">Saved</span>{state.saved.length > 0 && <span className="saved-count">{state.saved.length}</span>}
        </Link>
        <Link to="/profile?collection=wishlist" className="header-collection" aria-current={collectionPage ? 'page' : undefined}
          aria-label="Fragrance collection" title="Fragrance collection"><Icon name="heart-linear" size={22} /></Link>
        <Link to="/profile" className="header-account" aria-current={active === 'profile' && !collectionPage ? 'page' : undefined} aria-label="Account" title="Account">
          <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true"><circle cx="12" cy="8" r="3.5" /><path d="M4.5 21v-2a5 5 0 0 1 5-5h5a5 5 0 0 1 5 5v2" /></svg><span>Account</span>
        </Link>
        <button className="mobile-menu icon-button" onClick={() => setMenuOpen(!menuOpen)} aria-label="Toggle navigation" aria-expanded={menuOpen}><Icon name={menuOpen ? 'close-circle-linear' : 'hamburger-menu-linear'} size={24} /></button>
      </div>
    </div></header>
    {bench.status === 'error' && <div className="storage-warning" role="alert">Your saved fragrances, ratings, and preferences couldn’t be loaded. <button type="button" onClick={bench.reload}>Try again</button></div>}
    {bench.comparisonError && <div className="storage-warning" role="alert">Your comparison list couldn’t be restored or saved in this browser.<button onClick={bench.dismissComparisonError} aria-label="Dismiss storage notice"><Icon name="close-circle-linear" size={17} /></button></div>}
    <main id="main-content" ref={mainRef} tabIndex={-1}>
      <PageErrorBoundary key={pathname}>
        <Suspense fallback={<p className="container verified-status" role="status">Loading…</p>}>{page}</Suspense>
      </PageErrorBoundary>
    </main>
    {pathname === '/' ? <div className="home-footer houses-band"><CatalogTotals />{footer}</div> : footer}

    {toast && <div className="toast" role="status"><Icon name="check-circle-linear" size={18} />{toast}</div>}
    {ratingProduct && <ReviewDialog key={ratingProduct.id} product={ratingProduct} close={() => setRatingProduct(null)} />}
    {searchOpen && <SearchDialog close={() => setSearchOpen(false)} />}
  </BenchContext.Provider>;
}
