'use client';
import { Suspense, useCallback, useState, useEffect } from 'react';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import SearchFilterBar from '@/components/SearchFilterBar';
import EmptyState from '@/components/EmptyState';
import HighlightText from '@/components/HighlightText';
import PageTransition from '@/components/PageTransition';
import ScrollToTopButton from '@/components/ScrollToTopButton';
import { useScrollPosition } from '@/hooks/useScrollPosition';
import MoneyAmount from '@/components/MoneyAmount';
import Spinner from '@/components/Spinner';
// i18n — Issue #1207
import { useI18n } from '@/context/I18nContext';

interface Collateral {
  id: string;
  owner: string;
  animal_type: string;
  count: number;
  appraised_value: number;
}

const STATUS_OPTIONS: string[] = [];
const TYPE_OPTIONS = ['cattle', 'goat', 'sheep', 'pig', 'poultry'];
const API = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001';

/** Page sizes offered in the selector. */
const PAGE_SIZE_OPTIONS = [12, 24, 48] as const;
type CollateralPageSize = (typeof PAGE_SIZE_OPTIONS)[number];
const DEFAULT_PAGE_SIZE: CollateralPageSize = 12;

/** Parse a page number from a URL param — returns 1 for anything invalid. */
function parsePage(raw: string | null): number {
  const n = parseInt(raw ?? '1', 10);
  return Number.isInteger(n) && n >= 1 ? n : 1;
}

/** Parse a page size from a URL param — returns default for anything not in options. */
function parsePageSize(raw: string | null): CollateralPageSize {
  const n = parseInt(raw ?? '', 10);
  return (PAGE_SIZE_OPTIONS as readonly number[]).includes(n)
    ? (n as CollateralPageSize)
    : DEFAULT_PAGE_SIZE;
}

function CollateralListContent() {
  const searchParams = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const { t } = useI18n();

  const q = (searchParams.get('q') ?? '').toLowerCase();
  const types = searchParams.getAll('type');
  const hasActiveFilters = Boolean(q || types.length > 0);

  // Pagination params from URL
  const pageSize = parsePageSize(searchParams.get('pageSize'));
  const rawPage = parsePage(searchParams.get('page'));

  // All collateral items (fetched once; client-side pagination applied)
  const [allItems, setAllItems] = useState<Collateral[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchAll = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Fetch a large first page; fall back to plain array APIs
      const url = new URL(`${API}/api/collateral`);
      url.searchParams.set('limit', '1000');
      types.forEach((type) => url.searchParams.append('type', type));
      if (q) url.searchParams.set('q', q);

      const res = await fetch(url.toString());
      if (!res.ok) throw new Error(`Server error: ${res.status}`);
      const data = await res.json();
      setAllItems(Array.isArray(data) ? data : (data.items ?? []));
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'Failed to load collateral');
    } finally {
      setLoading(false);
    }
  }, [q, types.join(',')]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    fetchAll();
  }, [fetchAll]);

  // Client-side filter
  const filtered = allItems.filter((col) => {
    const matchesQuery =
      !q ||
      col.id.toLowerCase().includes(q) ||
      col.owner.toLowerCase().includes(q) ||
      col.animal_type.toLowerCase().includes(q);
    const matchesType = types.length === 0 || types.includes(col.animal_type);
    return matchesQuery && matchesType;
  });

  const totalPages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const currentPage = Math.min(Math.max(1, rawPage), totalPages);

  // Paginated slice
  const start = (currentPage - 1) * pageSize;
  const pageItems = filtered.slice(start, start + pageSize);

  // Hide pagination when all items fit on one page
  const showPagination = filtered.length > pageSize;

  /** Push updated page/pageSize to the URL. */
  const navigate = useCallback(
    (updates: Record<string, string>) => {
      const params = new URLSearchParams(searchParams.toString());
      for (const [k, v] of Object.entries(updates)) {
        params.set(k, v);
      }
      router.push(`${pathname}?${params.toString()}`);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    [router, pathname, searchParams],
  );

  const setPage = (p: number) => navigate({ page: String(p) });

  const handlePageSizeChange = (newSize: CollateralPageSize) =>
    navigate({ pageSize: String(newSize), page: '1' });

  // Page-number tokens: always show first, last, current ± 1, ellipses for gaps
  function pageTokens(): Array<number | 'ellipsis-start' | 'ellipsis-end'> {
    if (totalPages <= 7) {
      return Array.from({ length: totalPages }, (_, i) => i + 1);
    }
    const tokens: Array<number | 'ellipsis-start' | 'ellipsis-end'> = [1];
    const start = Math.max(2, currentPage - 1);
    const end = Math.min(totalPages - 1, currentPage + 1);
    if (start > 2) tokens.push('ellipsis-start');
    for (let p = start; p <= end; p++) tokens.push(p);
    if (end < totalPages - 1) tokens.push('ellipsis-end');
    tokens.push(totalPages);
    return tokens;
  }

  if (loading) {
    return (
      <div className="space-y-4">
        <SearchFilterBar
          statusOptions={STATUS_OPTIONS}
          typeOptions={TYPE_OPTIONS}
          searchPlaceholder={t('collateral.searchPlaceholder', 'Search by ID, owner, or animal type…')}
        />
        <ul
          className="space-y-3"
          aria-busy="true"
          aria-label={t('collateral.loading', 'Loading collateral')}
        >
          {[...Array(6)].map((_, i) => (
            <li
              key={i}
              className="bg-white dark:bg-brown-900 rounded-xl p-4 shadow-sm border border-brown/10 flex justify-between items-center gap-3"
              aria-hidden="true"
            >
              <div className="space-y-2 min-w-0">
                <div className="skeleton-shimmer rounded h-4 w-28 sm:w-36" />
                <div className="skeleton-shimmer rounded h-3 w-32 sm:w-44" />
              </div>
              <div className="text-right space-y-2">
                <div className="skeleton-shimmer rounded h-4 w-20" />
                <div className="skeleton-shimmer rounded h-3 w-24 sm:w-28" />
              </div>
            </li>
          ))}
        </ul>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-4">
        <SearchFilterBar
          statusOptions={STATUS_OPTIONS}
          typeOptions={TYPE_OPTIONS}
          searchPlaceholder={t('collateral.searchPlaceholder', 'Search by ID, owner, or animal type…')}
        />
        <p role="alert" className="text-error-dark text-sm">
          {t('collateral.loadError', 'Could not load collateral. Please try again.')}
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <SearchFilterBar
        statusOptions={STATUS_OPTIONS}
        typeOptions={TYPE_OPTIONS}
        searchPlaceholder={t('collateral.searchPlaceholder', 'Search by ID, owner, or animal type…')}
      />

      {filtered.length === 0 ? (
        <EmptyState
          illustration="collateral"
          title={
            hasActiveFilters
              ? t('collateral.noResults', 'No collateral matches your filters.')
              : t('collateral.emptyTitle', 'No Collateral Registered')
          }
          description={
            hasActiveFilters
              ? t('collateral.noResultsHint', 'Try adjusting your search or filters to see more collateral.')
              : t(
                  'collateral.emptyDescription',
                  'Register your livestock as collateral to unlock loans. Start by adding your first animal.',
                )
          }
          ctaLabel={hasActiveFilters ? undefined : t('collateral.registerCta', 'Register Collateral')}
          onCta={hasActiveFilters ? undefined : () => router.push('/collateral/new')}
          isFiltered={hasActiveFilters}
          onClearFilters={hasActiveFilters ? () => router.push(pathname) : undefined}
        />
      ) : (
        <>
          {/* Result count for screen readers */}
          <p className="sr-only" role="status" aria-live="polite">
            {t(
              'collateral.pageAnnouncement',
              `Page ${currentPage} of ${totalPages}, showing ${pageItems.length} of ${filtered.length} collateral items`,
            )}
          </p>

          <ul className="space-y-2" aria-label="Collateral list" aria-live="polite">
            {pageItems.map((col) => (
              <li
                key={col.id}
                className="bg-white dark:bg-brown-900 rounded-xl p-4 shadow-sm border border-brown/10 flex flex-col gap-2 sm:flex-row sm:justify-between sm:items-center"
              >
                <div className="min-w-0">
                  <p className="font-semibold text-brown text-sm capitalize">
                    <HighlightText text={col.animal_type} query={q} /> — {col.count}{' '}
                    {t('common.head', 'head')}
                  </p>
                  <p className="text-xs text-brown/60 truncate">
                    <HighlightText text={col.owner} query={q} />
                  </p>
                </div>
                <div className="sm:text-right shrink-0">
                  <p className="text-sm font-medium text-brown dark:text-cream-50">
                    <MoneyAmount value={col.appraised_value} fromStroops interactive={false} />
                  </p>
                  <p className="text-xs text-brown/50">
                    {t('collateral.id', 'ID')}: <HighlightText text={col.id} query={q} />
                  </p>
                </div>
              </li>
            ))}
          </ul>

          {/* Pagination controls — hidden when all items fit on one page */}
          {showPagination && (
            <nav
              aria-label="Pagination"
              className="flex flex-wrap items-center justify-between gap-3 mt-6"
            >
              {/* Page size selector */}
              <div className="flex items-center gap-2 text-sm text-brown/70">
                <label htmlFor="collateral-page-size" className="sr-only">
                  {t('pagination.itemsPerPage', 'Items per page')}
                </label>
                <span aria-hidden="true">{t('pagination.show', 'Show')}</span>
                <select
                  id="collateral-page-size"
                  value={pageSize}
                  onChange={(e) => handlePageSizeChange(Number(e.target.value) as CollateralPageSize)}
                  className="border border-brown/30 rounded-md px-2 py-1 text-sm bg-white dark:bg-brown-800 dark:border-brown-600 dark:text-cream-50 focus:outline-none focus:ring-2 focus:ring-brown-500"
                >
                  {PAGE_SIZE_OPTIONS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </select>
                <span aria-hidden="true">{t('pagination.perPage', 'per page')}</span>
              </div>

              {/* Previous / numbered pages / Next */}
              <div className="flex flex-wrap items-center gap-1">
                <button
                  type="button"
                  onClick={() => setPage(currentPage - 1)}
                  disabled={currentPage <= 1}
                  aria-label={t('pagination.previous', 'Previous page')}
                  className="px-3 py-1 rounded-md border border-brown/20 text-sm text-brown/70 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-brown/5 dark:border-brown-600 dark:text-cream-50 dark:hover:bg-brown-700 focus:outline-none focus:ring-2 focus:ring-brown-500 transition-colors"
                >
                  ← {t('pagination.prev', 'Prev')}
                </button>

                <ul className="flex items-center gap-1" aria-label="Page numbers">
                  {pageTokens().map((token) =>
                    typeof token === 'number' ? (
                      <li key={token}>
                        <button
                          type="button"
                          onClick={() => setPage(token)}
                          aria-label={`${t('pagination.page', 'Page')} ${token}`}
                          aria-current={token === currentPage ? 'page' : undefined}
                          className={[
                            'min-w-[2rem] px-2 py-1 rounded-md border text-sm transition-colors focus:outline-none focus:ring-2 focus:ring-brown-500',
                            token === currentPage
                              ? 'bg-brown border-brown text-white dark:bg-cream-50 dark:text-brown-900'
                              : 'border-brown/20 text-brown/70 hover:bg-brown/5 dark:border-brown-600 dark:text-cream-50 dark:hover:bg-brown-700',
                          ].join(' ')}
                        >
                          {token}
                        </button>
                      </li>
                    ) : (
                      <li key={token} aria-hidden="true" className="px-1 text-sm text-brown/40">
                        …
                      </li>
                    ),
                  )}
                </ul>

                <span className="text-sm text-brown/60 dark:text-cream-200 px-1">
                  {t('pagination.pageOf', `Page ${currentPage} of ${totalPages}`)}
                </span>

                <button
                  type="button"
                  onClick={() => setPage(currentPage + 1)}
                  disabled={currentPage >= totalPages}
                  aria-label={t('pagination.next', 'Next page')}
                  className="px-3 py-1 rounded-md border border-brown/20 text-sm text-brown/70 disabled:opacity-40 disabled:cursor-not-allowed hover:bg-brown/5 dark:border-brown-600 dark:text-cream-50 dark:hover:bg-brown-700 focus:outline-none focus:ring-2 focus:ring-brown-500 transition-colors"
                >
                  {t('pagination.next', 'Next')} →
                </button>
              </div>
            </nav>
          )}
        </>
      )}
    </div>
  );
}

export default function CollateralListClient() {
  useScrollPosition();
  const { t } = useI18n();

  return (
    <PageTransition>
      <main className="max-w-3xl mx-auto px-4 py-10">
        <h1 className="text-3xl font-bold text-brown mb-6">
          {t('collateral.title', 'Collateral')}
        </h1>
        <Suspense
          fallback={
            <ul className="space-y-3 mt-4" aria-busy="true" aria-label="Loading collateral">
              {[...Array(6)].map((_, i) => (
                <li
                  key={i}
                  className="bg-white dark:bg-brown-900 rounded-xl p-4 shadow-sm border border-brown/10 flex justify-between items-center"
                  aria-hidden="true"
                >
                  <div className="space-y-2">
                    <div className="skeleton-shimmer rounded h-4 w-36" />
                    <div className="skeleton-shimmer rounded h-3 w-44" />
                  </div>
                  <div className="text-right space-y-2">
                    <div className="skeleton-shimmer rounded h-4 w-20" />
                    <div className="skeleton-shimmer rounded h-3 w-28" />
                  </div>
                </li>
              ))}
            </ul>
          }
        >
          <CollateralListContent />
        </Suspense>
      </main>
      <ScrollToTopButton />
    </PageTransition>
  );
}
