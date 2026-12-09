import { useState } from 'react';
import { Link, useSearchParams } from 'react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ImageOff, LayoutGrid, Package, Rows3, Search, X } from 'lucide-react';
import { get, qs } from '../lib/api';
import { useSession } from '../lib/session';
import { Badge, Button, Card, Empty, Input, Loading, Mono, PageHeader, Select, StatusBadge, Table, Td, Th, clsx } from '../components/ui';
import { fmtNum, relTime } from '../lib/format';
import { EXP_STATUS, MATCH, STAGE } from '../lib/labels';
import type { Paged, ProductRow } from '../lib/types';

interface Facets {
  brands: Array<{ value: string | null; count: number }>;
  categories: Array<{ value: string; count: number }>;
  stages: Array<{ value: string; count: number }>;
  matchStatuses: Array<{ value: string; count: number }>;
}

const FILTER_KEYS = ['q', 'brand', 'category', 'stage', 'matchStatus', 'gtin', 'missing', 'hasExperience'] as const;

export function Thumb({ p, size = 'md' }: { p: { images: Array<{ url: string | null }> }; size?: 'md' | 'lg' }) {
  const url = p.images.find((i) => i.url)?.url;
  const cls = size === 'lg' ? 'size-full' : 'size-9';
  if (!url) {
    return (
      <div className={clsx(cls, 'grid shrink-0 place-items-center rounded-lg bg-subtle text-faint ring-1 ring-line')} title={p.images.length ? 'Görsel URL alanı API yanıtında yok' : 'Görsel yok'}>
        <ImageOff className="size-3.5" />
      </div>
    );
  }
  return <img src={url} alt="" loading="lazy" className={clsx(cls, 'shrink-0 rounded-lg bg-white object-contain ring-1 ring-line')} />;
}

export function CatalogPage() {
  const { storeId, stores } = useSession();
  const [params, setParams] = useSearchParams();
  const [view, setView] = useState<'table' | 'cards'>(() => (localStorage.getItem('px.catalog.view') as 'table') ?? 'table');
  const [search, setSearch] = useState(params.get('q') ?? '');
  const page = Number(params.get('page') ?? 1);
  const filters = Object.fromEntries(FILTER_KEYS.map((k) => [k, params.get(k) ?? undefined]));

  const facets = useQuery({ queryKey: ['facets', storeId], queryFn: () => get<Facets>(`/products/facets${qs({ storeId })}`) });
  const list = useQuery({
    queryKey: ['products', storeId, params.toString()],
    queryFn: () => get<Paged<ProductRow>>(`/products${qs({ ...filters, storeId, page, pageSize: view === 'cards' ? 24 : 25 })}`),
    placeholderData: keepPreviousData,
  });

  const setFilter = (k: string, v: string | undefined) => {
    const p = new URLSearchParams(params);
    if (v) p.set(k, v);
    else p.delete(k);
    p.delete('page');
    setParams(p);
  };
  const active = FILTER_KEYS.filter((k) => params.get(k));
  const total = list.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / (list.data?.pageSize ?? 25)));

  if (!stores.length) {
    return (
      <>
        <PageHeader title="Ürün Kataloğu" />
        <Card><Empty icon={<Package className="size-5" />} title="Katalog boş" action={<Link to="/integrations/ideasoft"><Button variant="primary">Mağaza bağla</Button></Link>}>Ürünler yalnızca bağlı mağazanın API'sinden içeri aktarılır.</Empty></Card>
      </>
    );
  }

  return (
    <>
      <PageHeader
        title="Ürün Kataloğu"
        description="Mağazadan çekilen ürünler. Marka ve model bilgisi mağaza verisinden çıkarılmıştır; global kaynakla eşleşmeden doğrulanmış sayılmaz."
        actions={
          <div className="flex rounded-lg border border-line-strong bg-surface p-0.5">
            {(['table', 'cards'] as const).map((v) => (
              <button key={v} onClick={() => { setView(v); localStorage.setItem('px.catalog.view', v); }} className={clsx('rounded-md p-1.5', view === v ? 'bg-subtle text-ink' : 'text-muted')} aria-label={v === 'table' ? 'Tablo' : 'Kart'}>
                {v === 'table' ? <Rows3 className="size-4" /> : <LayoutGrid className="size-4" />}
              </button>
            ))}
          </div>
        }
      />

      <Card pad={false}>
        <div className="flex flex-wrap items-center gap-2 border-b border-line px-4 py-3">
          <form className="relative min-w-[220px] flex-1" onSubmit={(e) => { e.preventDefault(); setFilter('q', search.trim() || undefined); }}>
            <Search className="absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-faint" />
            <Input className="h-8.5 pl-8" placeholder="Ad, SKU, barkod, model…" value={search} onChange={(e) => setSearch(e.target.value)} />
          </form>
          <Select value={filters.brand ?? ''} onChange={(e) => setFilter('brand', e.target.value || undefined)} aria-label="Marka">
            <option value="">Tüm markalar</option>
            {facets.data?.brands.map((b) => <option key={b.value ?? '__none'} value={b.value ?? '__none'}>{b.value ?? 'Marka tespit edilemedi'} ({b.count})</option>)}
          </Select>
          <Select value={filters.category ?? ''} onChange={(e) => setFilter('category', e.target.value || undefined)} aria-label="Kategori" className="max-w-[200px]">
            <option value="">Tüm kategoriler</option>
            {facets.data?.categories.map((c) => <option key={c.value} value={c.value}>{c.value} ({c.count})</option>)}
          </Select>
          <Select value={filters.matchStatus ?? ''} onChange={(e) => setFilter('matchStatus', e.target.value || undefined)} aria-label="Eşleştirme">
            <option value="">Eşleştirme: tümü</option>
            {Object.entries(MATCH).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={filters.stage ?? ''} onChange={(e) => setFilter('stage', e.target.value || undefined)} aria-label="Aşama">
            <option value="">Aşama: tümü</option>
            {Object.entries(STAGE).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
          </Select>
          <Select value={filters.gtin ?? ''} onChange={(e) => setFilter('gtin', e.target.value || undefined)} aria-label="Barkod">
            <option value="">Barkod: tümü</option>
            <option value="valid">Geçerli GTIN</option>
            <option value="invalid">Geçersiz / mağaza içi</option>
            <option value="missing">Barkod yok</option>
          </Select>
          <Select value={filters.missing ?? ''} onChange={(e) => setFilter('missing', e.target.value || undefined)} aria-label="Eksik veri">
            <option value="">Eksik veri: —</option>
            <option value="brand">Marka yok</option>
            <option value="model">Model yok</option>
            <option value="description">Açıklama yok</option>
            <option value="images">Görsel yok</option>
          </Select>
          <Select value={filters.hasExperience ?? ''} onChange={(e) => setFilter('hasExperience', e.target.value || undefined)} aria-label="Deneyim">
            <option value="">Deneyim: tümü</option>
            <option value="yes">Deneyimi var</option>
            <option value="no">Deneyimi yok</option>
          </Select>
          <span title="3D/AR filtreleri, lisanslı 3D varlığı olan ürünler oluştuğunda etkinleşir." className="cursor-not-allowed rounded-lg border border-dashed border-line-strong px-2.5 py-1.5 text-[12px] text-faint">3D · AR</span>
        </div>
        {active.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5 border-b border-line px-4 py-2">
            {active.map((k) => (
              <button key={k} onClick={() => setFilter(k, undefined)} className="flex items-center gap-1 rounded-md bg-subtle px-2 py-0.5 text-[12px] text-ink-2 hover:bg-line">
                {params.get(k) === '__none' ? 'Marka yok' : params.get(k)} <X className="size-3" />
              </button>
            ))}
            <button className="text-[12px] text-accent hover:underline" onClick={() => { setSearch(''); setParams({}); }}>Temizle</button>
          </div>
        )}

        {list.isLoading ? <Loading /> : !list.data?.items.length ? (
          <Empty icon={<Package className="size-5" />} title={active.length ? 'Filtreye uyan ürün yok' : 'Henüz ürün yok'}>
            {active.length ? 'Filtreleri değiştirmeyi deneyin.' : 'Mağaza senkronizasyonu tamamlandığında ürünler burada görünür.'}
          </Empty>
        ) : view === 'table' ? (
          <Table>
            <thead>
              <tr><Th>Ürün</Th><Th>Marka</Th><Th>Model</Th><Th>SKU</Th><Th>Barkod</Th><Th>Kategori</Th><Th>Eşleştirme</Th><Th>Aşama</Th><Th>Deneyim</Th><Th>Güncelleme</Th></tr>
            </thead>
            <tbody className={clsx(list.isFetching && 'opacity-60')}>
              {list.data.items.map((p) => (
                <tr key={p.id} className="group hover:bg-[#fafbfc]">
                  <Td className="min-w-[260px] max-w-[360px]">
                    <Link to={`/catalog/${p.id}`} className="flex items-center gap-3">
                      <Thumb p={p} />
                      <span className="min-w-0">
                        <span className="line-clamp-2 font-medium text-ink hover:text-accent">{p.name}</span>
                        <span className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-muted">
                          #{p.externalId}{p.parentExternalId && <> · varyant</>}{p.missingAtSourceAt && <Badge tone="warn">Mağazada yok</Badge>}
                        </span>
                      </span>
                    </Link>
                  </Td>
                  <Td>{p.detectedBrand ?? <span className="text-faint">—</span>}</Td>
                  <Td><Mono>{p.detectedModel ?? '—'}</Mono></Td>
                  <Td><Mono>{p.sku ?? '—'}</Mono></Td>
                  <Td>
                    {p.barcode ? (
                      <span className="flex items-center gap-1.5"><Mono>{p.barcode}</Mono>{p.gtinValid === false && <Badge tone="warn">geçersiz</Badge>}</span>
                    ) : <span className="text-faint">—</span>}
                  </Td>
                  <Td className="max-w-[160px] truncate text-muted">{p.categoryPath.at(-1) ?? '—'}</Td>
                  <Td><StatusBadge map={MATCH} value={p.matchStatus} /></Td>
                  <Td><StatusBadge map={STAGE} value={p.pipelineStage} /></Td>
                  <Td>{p.experience ? <StatusBadge map={EXP_STATUS} value={p.experience.status} /> : <span className="text-faint">—</span>}</Td>
                  <Td className="whitespace-nowrap text-muted">{relTime(p.externalUpdatedAt ?? p.updatedAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
            {list.data.items.map((p) => (
              <Link key={p.id} to={`/catalog/${p.id}`} className="group rounded-xl border border-line bg-surface p-3 transition hover:border-line-strong hover:shadow-card">
                <div className="aspect-[4/3] overflow-hidden rounded-lg"><Thumb p={p} size="lg" /></div>
                <div className="mt-3 line-clamp-2 min-h-[2.6em] text-[13px] font-medium group-hover:text-accent">{p.name}</div>
                <div className="mt-1 text-[12px] text-muted">{p.detectedBrand ?? 'Marka yok'} · <span className="font-mono">{p.detectedModel ?? '—'}</span></div>
                <div className="mt-2.5 flex flex-wrap gap-1.5"><StatusBadge map={MATCH} value={p.matchStatus} /></div>
              </Link>
            ))}
          </div>
        )}

        {total > 0 && (
          <div className="flex items-center justify-between border-t border-line px-4 py-2.5 text-[12.5px] text-muted">
            <span className="tnum">{fmtNum(total)} ürün · sayfa {page}/{pages}</span>
            <div className="flex gap-1">
              <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => { const p = new URLSearchParams(params); p.set('page', String(page - 1)); setParams(p); }} icon={<ChevronLeft className="size-3.5" />}>Önceki</Button>
              <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => { const p = new URLSearchParams(params); p.set('page', String(page + 1)); setParams(p); }}>Sonraki <ChevronRight className="size-3.5" /></Button>
            </div>
          </div>
        )}
      </Card>
    </>
  );
}
