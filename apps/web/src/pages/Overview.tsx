import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Database, HardDrive, Plug, Server, ShieldCheck, Bot, CircleCheck, CircleAlert } from 'lucide-react';
import { get, qs } from '../lib/api';
import { useSession } from '../lib/session';
import { Badge, Button, Callout, Card, CardHeader, Empty, Loading, PageHeader, ProgressBar, Select, Stat, StatusBadge, Table, Td, Th, clsx } from '../components/ui';
import { fmtNum, relTime, duration } from '../lib/format';
import { RUN_STATUS, STAGE, STORE_STATUS } from '../lib/labels';
import type { SyncRun } from '../lib/types';
import { useState } from 'react';

interface Overview {
  metrics: { totalProducts: number; identified: number; knownBrand: number; matched: number; pendingReview: number; missingData: number; experiencesDraft: number; experiencesPublished: number; views: number; days: number };
  stores: Array<{ id: string; name: string; status: string; environment: string; lastSyncAt: string | null }>;
  recentRuns: SyncRun[];
  topBrands: Array<{ brand: string; count: number }>;
  pipeline: Array<{ stage: string; count: number }>;
  topViewed: Array<{ product: { id: string; name: string } | null; count: number }>;
  topQuestions: Array<{ product: { id: string; name: string } | null; count: number }>;
  health: { database: boolean; redis: boolean; workers: number; sourcesActive: number; sourcesTotal: number; aiConfigured: boolean };
}

const STAGE_ORDER = ['IMPORTED', 'IDENTIFIED', 'MATCH_REVIEW', 'MATCHED', 'NO_MATCH', 'VERIFIED', 'EXPERIENCE_DRAFT', 'PUBLISHED'];

function HealthRow({ icon: I, label, ok, detail }: { icon: typeof Database; label: string; ok: boolean | 'warn'; detail: string }) {
  return (
    <div className="flex items-center gap-3 border-b border-line px-5 py-2.5 last:border-0">
      <I className="size-4 text-muted" />
      <span className="flex-1 text-[13px]">{label}</span>
      <span className="text-[12px] text-muted">{detail}</span>
      {ok === true ? <CircleCheck className="size-4 text-ok" /> : <CircleAlert className={clsx('size-4', ok === 'warn' ? 'text-warn' : 'text-bad')} />}
    </div>
  );
}

export function OverviewPage() {
  const { me, storeId, stores } = useSession();
  const [days, setDays] = useState(30);
  const q = useQuery({ queryKey: ['overview', storeId, days], queryFn: () => get<Overview>(`/dashboard/overview${qs({ storeId, days })}`), refetchInterval: 20_000 });
  const first = me?.user.name.split(' ')[0];

  if (q.isLoading) return <Loading />;
  if (q.isError || !q.data) return <Callout tone="bad">Dashboard verisi alınamadı.</Callout>;
  const d = q.data;
  const m = d.metrics;
  const noStores = !stores.length;
  const pipelineMax = Math.max(1, ...d.pipeline.map((p) => p.count));

  return (
    <>
      <PageHeader
        eyebrow={me?.activeOrganization?.name}
        title={`Hoş geldiniz${first ? `, ${first}` : ''}`}
        description="Bağlı mağazalarınızın ürün tanıma, doğrulama ve deneyim durumunun özeti. Tüm sayılar canlı veritabanından hesaplanır."
        actions={
          <Select value={days} onChange={(e) => setDays(Number(e.target.value))} aria-label="Tarih aralığı">
            <option value={7}>Son 7 gün</option>
            <option value={30}>Son 30 gün</option>
            <option value={90}>Son 90 gün</option>
          </Select>
        }
      />

      {noStores && (
        <div className="mb-6">
          <Callout
            tone="info"
            title="Başlamak için mağazanızı bağlayın"
            action={<Link to="/integrations/ideasoft"><Button variant="primary" icon={<Plug className="size-3.5" />}>IdeaSoft mağazası bağla</Button></Link>}
          >
            Ürünler yalnızca gerçek mağaza API'sinden içeri aktarılır. API bilgileri girilip yetkilendirme tamamlanana kadar panelde ürün görünmez.
          </Callout>
        </div>
      )}

      <Card pad={false} className="mb-6">
        <div className="grid grid-cols-2 divide-line md:grid-cols-4 xl:grid-cols-7 xl:divide-x [&>*]:px-5 [&>*]:py-4">
          <Stat label="Senkronize ürün" value={fmtNum(m.totalProducts)} />
          <Stat label="Markası tespit edilen" value={fmtNum(m.knownBrand)} hint={m.totalProducts ? `%${Math.round((m.knownBrand / m.totalProducts) * 100)}` : undefined} />
          <Stat label="Global eşleşen" value={fmtNum(m.matched)} hint={d.health.sourcesActive ? undefined : 'Etkin kaynak yok'} />
          <Stat label="Hazırlanan deneyim" value={fmtNum(m.experiencesDraft)} />
          <Stat label="Yayındaki deneyim" value={fmtNum(m.experiencesPublished)} />
          <Stat label="Eksik verili ürün" value={fmtNum(m.missingData)} tone={m.missingData ? 'warn' : undefined} />
          <Stat label={`Görüntülenme (${m.days} gün)`} value={fmtNum(m.views)} hint={m.experiencesPublished ? undefined : 'Yayında deneyim yok'} />
        </div>
      </Card>

      <div className="grid gap-6 xl:grid-cols-3">
        <Card pad={false} className="xl:col-span-2">
          <CardHeader title="Son senkronizasyonlar" description="IdeaSoft katalog aktarımları" actions={<Link to="/activity" className="text-[12.5px] font-medium text-accent hover:underline">Tümü</Link>} />
          {d.recentRuns.length ? (
            <Table>
              <thead><tr><Th>Mağaza</Th><Th>Durum</Th><Th className="text-right">Yeni</Th><Th className="text-right">Güncellenen</Th><Th className="text-right">Hata</Th><Th>Süre</Th><Th>Zaman</Th></tr></thead>
              <tbody>
                {d.recentRuns.map((r) => (
                  <tr key={r.id} className="group">
                    <Td><span className="font-medium">{r.store?.name}</span> <span className="text-[11.5px] text-muted">{r.store?.environment === 'LIVE' ? 'Canlı' : 'Test'}</span></Td>
                    <Td><StatusBadge map={RUN_STATUS} value={r.status} /></Td>
                    <Td className="tnum text-right">{fmtNum(r.created)}</Td>
                    <Td className="tnum text-right">{fmtNum(r.updated)}</Td>
                    <Td className={clsx('tnum text-right', r.failed && 'text-bad')}>{fmtNum(r.failed)}</Td>
                    <Td className="tnum text-muted">{duration(r.startedAt, r.finishedAt)}</Td>
                    <Td className="text-muted">{relTime(r.queuedAt)}</Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : (
            <Empty title="Henüz senkronizasyon yok">Mağaza bağlandıktan sonra ilk katalog aktarımı burada görünür.</Empty>
          )}
        </Card>

        <Card pad={false}>
          <CardHeader title="Sistem sağlığı" />
          <HealthRow icon={Database} label="Veritabanı" ok={d.health.database} detail={d.health.database ? 'Çalışıyor' : 'Erişilemiyor'} />
          <HealthRow icon={HardDrive} label="Kuyruk (Redis)" ok={d.health.redis} detail={d.health.redis ? 'Çalışıyor' : 'Erişilemiyor'} />
          <HealthRow icon={Server} label="Arka plan işçisi" ok={d.health.workers > 0} detail={d.health.workers > 0 ? `${d.health.workers} aktif` : 'Çalışmıyor'} />
          <HealthRow icon={ShieldCheck} label="Veri kaynakları" ok={d.health.sourcesActive > 0 ? true : 'warn'} detail={`${d.health.sourcesActive}/${d.health.sourcesTotal} etkin`} />
          <HealthRow icon={Bot} label="AI servisi" ok={d.health.aiConfigured ? true : 'warn'} detail={d.health.aiConfigured ? 'Yapılandırıldı' : 'Yapılandırılmadı'} />
          {d.stores.map((s) => (
            <HealthRow key={s.id} icon={Plug} label={s.name} ok={s.status === 'CONNECTED' ? true : s.status === 'ERROR' ? false : 'warn'} detail={STORE_STATUS[s.status]?.label ?? s.status} />
          ))}
        </Card>

        <Card pad={false}>
          <CardHeader title="Ürün işlem hattı" description="Ürünlerin bulunduğu aşama" actions={<Link to="/catalog" className="text-[12.5px] font-medium text-accent hover:underline">Katalog</Link>} />
          <div className="space-y-3 px-5 py-4">
            {m.totalProducts ? STAGE_ORDER.map((s) => {
              const c = d.pipeline.find((p) => p.stage === s)?.count ?? 0;
              return (
                <Link key={s} to={`/catalog?stage=${s}`} className="block">
                  <div className="mb-1 flex justify-between text-[12.5px]"><span className="text-ink-2">{STAGE[s]?.label}</span><span className="tnum font-medium">{fmtNum(c)}</span></div>
                  <ProgressBar value={c} max={pipelineMax} tone={STAGE[s]?.tone === 'ok' ? 'ok' : STAGE[s]?.tone === 'warn' ? 'warn' : 'accent'} />
                </Link>
              );
            }) : <div className="py-6 text-center text-[13px] text-muted">Ürün yok.</div>}
          </div>
        </Card>

        <Card pad={false}>
          <CardHeader title="Doğrulama bekleyenler" />
          <div className="px-5 py-4">
            <div className="tnum text-[28px] font-semibold">{fmtNum(m.pendingReview)}</div>
            <p className="mt-1 text-[12.5px] leading-relaxed text-muted">Birden fazla global aday bulunan ve kullanıcı onayı bekleyen ürün. Sistem bu durumda otomatik seçim yapmaz.</p>
            <Link to="/matching"><Button size="sm" className="mt-3" icon={<ArrowRight className="size-3.5" />}>Eşleştirme kuyruğu</Button></Link>
          </div>
        </Card>

        <Card pad={false}>
          <CardHeader title="Mağazadaki markalar" description="Mağaza verisinden tespit edilen" />
          <div className="px-5 py-3">
            {d.topBrands.length ? d.topBrands.map((b) => (
              <Link key={b.brand} to={`/catalog?brand=${encodeURIComponent(b.brand)}`} className="flex items-center justify-between border-b border-line py-2 text-[13px] last:border-0 hover:text-accent">
                <span>{b.brand}</span><span className="tnum text-muted">{fmtNum(b.count)}</span>
              </Link>
            )) : <div className="py-6 text-center text-[13px] text-muted">Henüz veri yok.</div>}
          </div>
        </Card>

        <Card pad={false}>
          <CardHeader title="En çok görüntülenen deneyimler" />
          <RankList rows={d.topViewed} empty="Yayında deneyim olmadığı için görüntülenme verisi yok." />
        </Card>
        <Card pad={false}>
          <CardHeader title="En çok soru sorulan ürünler" />
          <RankList rows={d.topQuestions} empty="Henüz AI danışmana soru sorulmadı." />
        </Card>
        <Card pad={false}>
          <CardHeader title="Modül kullanımı" />
          <div className="px-5 py-4 text-[13px] leading-relaxed text-muted">
            Modül etkileşimleri, mağaza ürün sayfasına JavaScript SDK eklendikten ve deneyimler yayınlandıktan sonra ölçülür.
            <div className="mt-3"><Badge tone="neutral" dot>Ölçüm henüz başlamadı</Badge></div>
          </div>
        </Card>
      </div>
    </>
  );
}

function RankList({ rows, empty }: { rows: Array<{ product: { id: string; name: string } | null; count: number }>; empty: string }) {
  if (!rows.length) return <div className="px-5 py-8 text-center text-[13px] text-muted">{empty}</div>;
  return (
    <div className="px-5 py-3">
      {rows.map((r, i) => (
        <div key={i} className="flex items-center justify-between border-b border-line py-2 text-[13px] last:border-0">
          <span className="truncate">{r.product?.name ?? '—'}</span><span className="tnum text-muted">{fmtNum(r.count)}</span>
        </div>
      ))}
    </div>
  );
}
