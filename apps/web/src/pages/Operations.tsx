import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Bell, Check, GitCompareArrows, ScanSearch, X, ListChecks } from 'lucide-react';
import { ApiError, get, post, qs } from '../lib/api';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { Badge, Button, Callout, Card, CardHeader, Empty, Loading, Mono, PageHeader, Select, Stat, StatusBadge, Table, Tabs, Td, Th, clsx } from '../components/ui';
import { duration, fmtDateTime, fmtNum, relTime } from '../lib/format';
import { MATCH, RUN_STATUS } from '../lib/labels';
import type { Paged, ProductRow, SyncRun } from '../lib/types';

interface AuditRow { id: string; action: string; targetType: string | null; targetId: string | null; meta: Record<string, unknown> | null; createdAt: string; userId: string | null; ip: string | null }

const ACTION_LABEL: Record<string, string> = {
  'auth.register': 'Hesap oluşturuldu', 'auth.login': 'Giriş yapıldı', 'auth.password_changed': 'Şifre değiştirildi',
  'store.created': 'Mağaza eklendi', 'store.credentials_updated': 'API bilgileri güncellendi', 'store.oauth_started': 'Yetkilendirme başlatıldı',
  'store.connected': 'Mağaza bağlandı', 'store.connection_tested': 'Bağlantı test edildi', 'store.sync_requested': 'Senkronizasyon istendi',
  'store.sync_canceled': 'Senkronizasyon iptal edildi', 'store.disconnected': 'Bağlantı kesildi', 'store.deleted': 'Mağaza silindi',
  'store.access_mode_changed': 'Erişim modu değişti', 'store.renamed': 'Mağaza yeniden adlandırıldı',
  'members.invited': 'Kullanıcı davet edildi', 'members.invitation_accepted': 'Davet kabul edildi', 'members.invitation_revoked': 'Davet iptal edildi',
  'members.role_changed': 'Rol değiştirildi', 'members.removed': 'Üye çıkarıldı', 'org.updated': 'Firma bilgileri güncellendi',
  'discovery.requested': 'Ürün keşfi istendi', 'matching.accepted': 'Eşleşme onaylandı', 'matching.rejected': 'Eşleşme reddedildi',
  'experience.created': 'Deneyim oluşturuldu', 'experience.updated': 'Deneyim güncellendi',
};

export function ActivityPage() {
  const { can } = useSession();
  const [tab, setTab] = useState<'runs' | 'audit'>('runs');
  const runs = useQuery({ queryKey: ['all-runs'], queryFn: () => get<SyncRun[]>('/sync-runs'), refetchInterval: 10_000 });
  const audit = useQuery({ queryKey: ['audit'], queryFn: () => get<AuditRow[]>('/org/audit-log?limit=100'), enabled: can(['OWNER', 'ADMIN']) });
  return (
    <>
      <PageHeader title="Aktivite Merkezi" description="Arka plan işleri ve firma içindeki tüm önemli işlemlerin kaydı." />
      <Tabs value={tab} onChange={setTab} items={[{ value: 'runs', label: 'Arka plan işleri' }, ...(can(['OWNER', 'ADMIN']) ? [{ value: 'audit' as const, label: 'Denetim kaydı' }] : [])]} />
      <Card pad={false} className="mt-6">
        {tab === 'runs' ? (
          runs.isLoading ? <Loading /> : runs.data?.length ? (
            <Table>
              <thead><tr><Th>İş</Th><Th>Mağaza</Th><Th>Durum</Th><Th className="text-right">Yeni</Th><Th className="text-right">Güncel.</Th><Th className="text-right">Hata</Th><Th>Süre</Th><Th>Zaman</Th></tr></thead>
              <tbody>
                {runs.data.map((r) => (
                  <tr key={r.id} className="group">
                    <Td>Katalog senkronizasyonu</Td>
                    <Td>{r.store?.name}</Td>
                    <Td><StatusBadge map={RUN_STATUS} value={r.status} /> {r.errorCode && <Mono>{r.errorCode}</Mono>}</Td>
                    <Td className="tnum text-right">{fmtNum(r.created)}</Td>
                    <Td className="tnum text-right">{fmtNum(r.updated)}</Td>
                    <Td className="tnum text-right">{fmtNum(r.failed)}</Td>
                    <Td className="tnum text-muted">{duration(r.startedAt, r.finishedAt)}</Td>
                    <Td className="text-muted">{fmtDateTime(r.queuedAt)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <Empty title="Henüz iş yok" />
        ) : audit.isLoading ? <Loading /> : (
          <Table>
            <thead><tr><Th>İşlem</Th><Th>Hedef</Th><Th>IP</Th><Th>Zaman</Th></tr></thead>
            <tbody>
              {audit.data?.map((a) => (
                <tr key={a.id} className="group">
                  <Td className="font-medium">{ACTION_LABEL[a.action] ?? a.action}</Td>
                  <Td className="text-muted">{a.targetType ? `${a.targetType} · ` : ''}<Mono>{a.targetId?.slice(0, 10) ?? '—'}</Mono></Td>
                  <Td><Mono>{a.ip ?? '—'}</Mono></Td>
                  <Td className="text-muted">{fmtDateTime(a.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

interface Notif { id: string; level: string; title: string; body: string; link: string | null; readAt: string | null; createdAt: string }

export function NotificationsPage() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ['notifications'], queryFn: () => get<{ items: Notif[]; unread: number }>('/org/notifications') });
  return (
    <>
      <PageHeader
        title="Bildirimler"
        actions={!!q.data?.unread && <Button onClick={async () => { await post('/org/notifications/read-all'); qc.invalidateQueries({ queryKey: ['notifications'] }); }}>Tümünü okundu işaretle</Button>}
      />
      <Card pad={false}>
        {q.isLoading ? <Loading /> : q.data?.items.length ? q.data.items.map((n) => (
          <div key={n.id} className="flex gap-3 border-b border-line px-5 py-3.5 last:border-0">
            <span className={clsx('mt-1.5 size-2 shrink-0 rounded-full', n.level === 'ERROR' ? 'bg-bad' : n.level === 'WARNING' ? 'bg-warn' : n.level === 'SUCCESS' ? 'bg-ok' : 'bg-accent')} />
            <div className="min-w-0 flex-1">
              <div className="flex justify-between gap-3"><span className={clsx('text-[13.5px]', !n.readAt && 'font-semibold')}>{n.title}</span><span className="shrink-0 text-[12px] text-muted">{relTime(n.createdAt)}</span></div>
              <p className="mt-0.5 text-[13px] text-muted">{n.body}</p>
              {n.link && <Link to={n.link} className="mt-1 inline-block text-[12.5px] text-accent hover:underline">Görüntüle</Link>}
            </div>
          </div>
        )) : <Empty icon={<Bell className="size-5" />} title="Bildirim yok">Senkronizasyon sonuçları ve hatalar burada görünür.</Empty>}
      </Card>
    </>
  );
}

interface Source { key: string; name: string; accessStatus: string }

export function DiscoveryPage() {
  const { storeId, can } = useSession();
  const toast = useToast();
  const qc = useQueryClient();
  const sources = useQuery({ queryKey: ['sources'], queryFn: () => get<Source[]>('/sources') });
  const identified = useQuery({ queryKey: ['products', 'identified', storeId], queryFn: () => get<Paged<ProductRow>>(`/products${qs({ storeId, stage: 'IDENTIFIED', pageSize: 50 })}`) });
  const facets = useQuery({ queryKey: ['facets', storeId], queryFn: () => get<{ matchStatuses: Array<{ value: string; count: number }>; brands: Array<{ value: string | null; count: number }> }>(`/products/facets${qs({ storeId })}`) });
  const [selected, setSelected] = useState<string[]>([]);
  const active = sources.data?.filter((s) => s.accessStatus === 'ACTIVE') ?? [];
  const run = useMutation({
    mutationFn: (ids: string[]) => post<{ queued: number; sourcesActive: number }>('/products/discover', { ids }),
    onSuccess: (r) => { toast('ok', `${r.queued} ürün işleme alındı.`); setSelected([]); setTimeout(() => qc.invalidateQueries(), 800); },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const items = identified.data?.items ?? [];
  const count = (v: string) => facets.data?.matchStatuses.find((m) => m.value === v)?.count ?? 0;

  return (
    <>
      <PageHeader title="Ürün Keşif Motoru" description="Kimliği tespit edilen ürünleri, erişim izni bulunan üretici ve lisanslı veri kaynaklarında arar. Her kaynak ayrı bir adapter ile bağlanır." />
      {!active.length && (
        <div className="mb-6">
          <Callout tone="warn" title="Etkin veri kaynağı yok" action={<Link to="/data/sources"><Button size="sm">Kaynak Yönetimi</Button></Link>}>
            Şu anda erişim izni yapılandırılmış hiçbir kaynak yok. Keşif yalnızca mağaza verisinden kimlik analizi yapar; global eşleşme veya teknik bilgi üretmez.
          </Callout>
        </div>
      )}
      <Card pad={false} className="mb-6">
        <div className="grid grid-cols-2 md:grid-cols-5 md:divide-x divide-line [&>*]:px-5 [&>*]:py-4">
          <Stat label="Etkin kaynak" value={`${active.length}/${sources.data?.length ?? 0}`} />
          <Stat label="Eşleştirmeye hazır" value={fmtNum(identified.data?.total)} />
          <Stat label="Aday bulunan" value={fmtNum(count('CANDIDATES_FOUND'))} />
          <Stat label="Eşleşen" value={fmtNum(count('MATCHED'))} />
          <Stat label="Kaynak bekleyen" value={fmtNum(count('NO_SOURCE_AVAILABLE'))} />
        </div>
      </Card>
      <Card pad={false}>
        <CardHeader
          title="Kimliği tespit edilen ürünler"
          description="Marka + model veya geçerli GTIN içeren ürünler"
          actions={can(['OWNER', 'ADMIN', 'EDITOR']) && (
            <Button variant="primary" size="sm" disabled={!selected.length} loading={run.isPending} onClick={() => run.mutate(selected)} icon={<ScanSearch className="size-3.5" />}>
              Seçilenleri ara ({selected.length})
            </Button>
          )}
        />
        {identified.isLoading ? <Loading /> : items.length ? (
          <Table>
            <thead><tr>
              <Th className="w-10"><input type="checkbox" aria-label="Tümünü seç" checked={selected.length === items.length} onChange={(e) => setSelected(e.target.checked ? items.map((i) => i.id) : [])} /></Th>
              <Th>Ürün</Th><Th>Marka</Th><Th>Model</Th><Th>Barkod</Th><Th>Eşleştirme</Th></tr></thead>
            <tbody>
              {items.map((p) => (
                <tr key={p.id} className="group">
                  <Td><input type="checkbox" aria-label="Seç" checked={selected.includes(p.id)} onChange={(e) => setSelected(e.target.checked ? [...selected, p.id] : selected.filter((x) => x !== p.id))} /></Td>
                  <Td className="max-w-[360px]"><Link to={`/catalog/${p.id}`} className="line-clamp-1 font-medium hover:text-accent">{p.name}</Link></Td>
                  <Td>{p.detectedBrand}</Td>
                  <Td><Mono>{p.detectedModel ?? '—'}</Mono></Td>
                  <Td><Mono>{p.barcode ?? '—'}</Mono>{p.gtinValid && <Badge tone="ok" className="ml-1.5">GTIN</Badge>}</Td>
                  <Td><StatusBadge map={MATCH} value={p.matchStatus} /></Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <Empty icon={<ScanSearch className="size-5" />} title="Hazır ürün yok">Senkronizasyondan sonra marka ve modeli tespit edilen ürünler burada listelenir.</Empty>}
      </Card>
    </>
  );
}

interface QueueItem {
  id: string; name: string; detectedBrand: string | null; detectedModel: string | null; barcode: string | null;
  matchCandidates: Array<{ id: string; title: string; sourceKey: string; brand: string | null; model: string | null; gtin: string | null; region: string | null; score: number }>;
}

export function MatchingPage() {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useSession();
  const q = useQuery({ queryKey: ['matching'], queryFn: () => get<QueueItem[]>('/matching/queue') });
  const decide = useMutation({
    mutationFn: ({ id, action }: { id: string; action: 'accept' | 'reject' }) => post(`/candidates/${id}/${action}`),
    onSuccess: () => { toast('ok', 'Karar kaydedildi.'); qc.invalidateQueries({ queryKey: ['matching'] }); },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  return (
    <>
      <PageHeader title="Ürün Eşleştirme" description="Birden fazla global aday bulunan ürünler. Aynı modelin farklı ülke, paket ve sipariş numarası varyantlarını kontrol ederek doğru kaydı seçin." />
      {q.isLoading ? <Loading /> : !q.data?.length ? (
        <Card><Empty icon={<GitCompareArrows className="size-5" />} title="Onay bekleyen eşleşme yok">Keşif motoru birden fazla aday bulduğunda ürünler burada listelenir.</Empty></Card>
      ) : (
        <div className="space-y-4">
          {q.data.map((p) => (
            <Card pad={false} key={p.id}>
              <CardHeader title={<Link to={`/catalog/${p.id}`} className="hover:text-accent">{p.name}</Link>} description={`${p.detectedBrand ?? '—'} · ${p.detectedModel ?? '—'} · ${p.barcode ?? 'barkod yok'}`} />
              {p.matchCandidates.map((c) => (
                <div key={c.id} className="flex flex-wrap items-center gap-3 border-b border-line px-5 py-3 last:border-0">
                  <div className="min-w-0 flex-1">
                    <div className="text-[13px] font-medium">{c.title}</div>
                    <div className="text-[12px] text-muted">{c.sourceKey} · {c.brand} · <span className="font-mono">{c.model}</span> · {c.gtin ?? 'GTIN yok'} · {c.region ?? 'bölge belirtilmemiş'}</div>
                  </div>
                  <span className="tnum text-[13px] font-semibold">{Math.round(c.score * 100)}</span>
                  {can(['OWNER', 'ADMIN', 'EDITOR']) && (
                    <div className="flex gap-1">
                      <Button size="sm" variant="primary" icon={<Check className="size-3.5" />} onClick={() => decide.mutate({ id: c.id, action: 'accept' })}>Onayla</Button>
                      <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => decide.mutate({ id: c.id, action: 'reject' })}>Reddet</Button>
                    </div>
                  )}
                </div>
              ))}
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

export function BulkPage() {
  const { storeId, can } = useSession();
  const toast = useToast();
  const facets = useQuery({ queryKey: ['facets', storeId], queryFn: () => get<{ brands: Array<{ value: string | null; count: number }> }>(`/products/facets${qs({ storeId })}`) });
  const [brand, setBrand] = useState('');
  const [busy, setBusy] = useState(false);
  async function runForBrand() {
    setBusy(true);
    try {
      let page = 1;
      let total = 0;
      for (;;) {
        const r = await get<Paged<ProductRow>>(`/products${qs({ storeId, brand, stage: 'IDENTIFIED', page, pageSize: 100 })}`);
        if (!r.items.length) break;
        await post('/products/discover', { ids: r.items.map((i) => i.id) });
        total += r.items.length;
        if (page * 100 >= r.total) break;
        page++;
      }
      toast('ok', total ? `${total} ürün keşif kuyruğuna alındı.` : 'Bu markada kimliği tespit edilmiş ürün yok.');
    } catch (e) {
      toast('bad', (e as ApiError).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <>
      <PageHeader title="Toplu İşlemler" description="Büyük kataloglarda işlemleri marka veya filtre bazında arka plan görevi olarak çalıştırın." />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card pad={false}>
          <CardHeader title="Marka bazında global keşif" description="Seçilen markadaki kimliği tespit edilmiş ürünleri keşif kuyruğuna alır." />
          <div className="flex flex-wrap items-end gap-3 px-5 py-4">
            <Select value={brand} onChange={(e) => setBrand(e.target.value)} className="min-w-[220px]">
              <option value="">Marka seçin</option>
              {facets.data?.brands.filter((b) => b.value).map((b) => <option key={b.value} value={b.value!}>{b.value} ({b.count})</option>)}
            </Select>
            <Button variant="primary" disabled={!brand || !can(['OWNER', 'ADMIN', 'EDITOR'])} loading={busy} onClick={runForBrand} icon={<ListChecks className="size-3.5" />}>Kuyruğa al</Button>
          </div>
        </Card>
        <Card pad={false}>
          <CardHeader title="Mağazaya toplu yazma" />
          <div className="px-5 py-4 text-[13px] leading-relaxed text-muted">
            Mağazadaki ürünleri toplu güncelleme işlemleri bu sürümde <b>bilinçli olarak yoktur</b>. IdeaSoft bağlantısı salt okunur çalışır; yazma işlemleri ayrıca yetkilendirilip firma sahibi tarafından onaylandığında eklenecektir.
          </div>
        </Card>
      </div>
    </>
  );
}
