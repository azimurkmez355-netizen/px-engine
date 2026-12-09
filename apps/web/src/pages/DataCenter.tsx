import { Link } from 'react-router';
import { useQuery } from '@tanstack/react-query';
import { Database, FileWarning, History, Library, ShieldCheck } from 'lucide-react';
import { get, qs } from '../lib/api';
import { useSession } from '../lib/session';
import { Badge, Card, CardHeader, Empty, Loading, Mono, PageHeader, ProgressBar, Stat, StatusBadge, Table, Td, Th } from '../components/ui';
import { fmtDateTime, fmtNum, relTime } from '../lib/format';
import { LEVEL, SOURCE_STATUS } from '../lib/labels';

interface GlobalRow { id: string; brand: string; model: string; manufacturerCode: string | null; gtins: string[]; category: string | null; updatedAt: string; _count: { facts: number; assets: number; variants: number } }

export function GlobalDbPage() {
  const q = useQuery({ queryKey: ['global'], queryFn: () => get<{ total: number; linked: GlobalRow[] }>('/global-products') });
  return (
    <>
      <PageHeader title="Global Ürün Veritabanı" description="Doğrulanmış ve kaynaklı ortak ürün kayıtları. Aynı ürün farklı mağazalarda satıldığında lisansın izin verdiği ortak bilgiler yeniden kullanılır; fiyat, stok ve ticari bilgiler hiçbir zaman paylaşılmaz." />
      <Card pad={false} className="mb-6">
        <div className="grid grid-cols-2 divide-x divide-line [&>*]:px-5 [&>*]:py-4">
          <Stat label="Platformdaki global kayıt" value={fmtNum(q.data?.total)} />
          <Stat label="Ürünlerinizle eşleşen" value={fmtNum(q.data?.linked.length)} />
        </div>
      </Card>
      <Card pad={false}>
        {q.isLoading ? <Loading /> : q.data?.linked.length ? (
          <Table>
            <thead><tr><Th>Marka</Th><Th>Model</Th><Th>Üretici kodu</Th><Th>GTIN</Th><Th>Kategori</Th><Th className="text-right">Bilgi</Th><Th className="text-right">Varlık</Th><Th>Güncelleme</Th></tr></thead>
            <tbody>
              {q.data.linked.map((g) => (
                <tr key={g.id} className="group">
                  <Td className="font-medium">{g.brand}</Td><Td><Mono>{g.model}</Mono></Td><Td><Mono>{g.manufacturerCode ?? '—'}</Mono></Td>
                  <Td><Mono>{g.gtins[0] ?? '—'}</Mono></Td><Td className="text-muted">{g.category ?? '—'}</Td>
                  <Td className="tnum text-right">{g._count.facts}</Td><Td className="tnum text-right">{g._count.assets}</Td><Td className="text-muted">{relTime(g.updatedAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <Empty icon={<Database className="size-5" />} title="Eşleşen global kayıt yok">Global kayıtlar, ürünler erişim izni olan bir kaynakla eşleştirildiğinde oluşur.</Empty>}
      </Card>
    </>
  );
}

interface Source {
  id: string; key: string; name: string; kind: string; connectionMethod: string; accessStatus: string; usagePermission: string; licenseNotes: string | null;
  dataFields: string[]; brands: string[]; refreshIntervalHours: number; lastCheckedAt: string | null; lastError: string | null; requirement: string | null;
  verificationLevel: string | null; factCount: number;
}
const KIND: Record<string, string> = { MANUFACTURER_SITE: 'Üretici sitesi', MANUFACTURER_API: 'Üretici API', GS1: 'GS1', LICENSED_PROVIDER: 'Lisanslı sağlayıcı', DOCUMENT_SOURCE: 'Doküman kaynağı' };

export function SourcesPage() {
  const q = useQuery({ queryKey: ['sources'], queryFn: () => get<Source[]>('/sources') });
  return (
    <>
      <PageHeader title="Kaynak Yönetimi" description="Her veri sağlayıcısı ayrı bir adapter'dır. Erişim izni ve lisansı olmayan kaynaklar çalışıyormuş gibi gösterilmez ve sorgulanmaz. Kullanım koşullarını ihlal eden site taraması yapılmaz." />
      {q.isLoading ? <Loading /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          {q.data?.map((s) => (
            <Card pad={false} key={s.id}>
              <div className="flex items-start justify-between gap-3 border-b border-line px-5 py-3.5">
                <div>
                  <div className="text-[14px] font-semibold">{s.name}</div>
                  <div className="mt-0.5 text-[12px] text-muted">{KIND[s.kind]} · {s.connectionMethod}</div>
                </div>
                <StatusBadge map={SOURCE_STATUS} value={s.accessStatus} />
              </div>
              <div className="space-y-2.5 px-5 py-4 text-[12.5px] leading-relaxed">
                <div><span className="text-muted">Kullanım izni: </span>{s.usagePermission}</div>
                {s.licenseNotes && <div><span className="text-muted">Lisans: </span>{s.licenseNotes}</div>}
                <div className="flex flex-wrap gap-1">{s.dataFields.map((f) => <Badge key={f}>{f}</Badge>)}</div>
                <div className="flex flex-wrap gap-x-4 gap-y-1 text-muted">
                  <span>Doğrulama seviyesi: {s.verificationLevel ? LEVEL[s.verificationLevel]?.short : '—'}</span>
                  <span>Yenileme: {s.refreshIntervalHours} saatte bir</span>
                  <span>Son kontrol: {relTime(s.lastCheckedAt)}</span>
                  <span>Kayıtlı bilgi: {fmtNum(s.factCount)}</span>
                </div>
                {s.accessStatus === 'NOT_CONFIGURED' && s.requirement && <div className="rounded-lg bg-subtle px-3 py-2 text-ink-2"><b>Gerekli:</b> {s.requirement}</div>}
                {s.lastError && <div className="rounded-lg bg-bad-soft px-3 py-2 text-bad">{s.lastError}</div>}
              </div>
            </Card>
          ))}
        </div>
      )}
    </>
  );
}

interface VerSummary {
  matchedGlobalProducts: number;
  levels: Array<{ level: string; label: string; count: number }>;
  conflicts: Array<{ id: string; label: string; value: string; unit: string | null; sourceName: string; globalProduct: { brand: string; model: string } }>;
}

export function VerificationPage() {
  const q = useQuery({ queryKey: ['verification'], queryFn: () => get<VerSummary>('/verification/summary') });
  const total = q.data?.levels.reduce((a, l) => a + l.count, 0) ?? 0;
  return (
    <>
      <PageHeader title="Doğrulama Merkezi" description="Her bilgi kaynağı, kaynak türü, son kontrol tarihi ve doğrulama seviyesiyle saklanır. Farklı kaynaklar çelişirse sistem birini seçmez; çelişkiyi işaretler." />
      {q.isLoading ? <Loading /> : (
        <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
          <Card pad={false}>
            <CardHeader title="Doğrulama seviyeleri" description={`${fmtNum(q.data?.matchedGlobalProducts)} eşleşen global ürün`} />
            <div className="space-y-4 px-5 py-4">
              {q.data?.levels.map((l, i) => (
                <div key={l.level}>
                  <div className="mb-1 flex justify-between text-[12.5px]"><span><span className="text-muted">{i + 1}.</span> {l.label}</span><span className="tnum font-medium">{fmtNum(l.count)}</span></div>
                  <ProgressBar value={l.count} max={Math.max(1, total)} tone={LEVEL[l.level]?.tone === 'ok' ? 'ok' : LEVEL[l.level]?.tone === 'warn' ? 'warn' : 'accent'} />
                </div>
              ))}
              <p className="text-[12px] leading-relaxed text-muted">AI tahminleri hiçbir zaman üretici tarafından doğrulanmış bilgi olarak gösterilmez ve deneyim modüllerinde kullanılmaz.</p>
            </div>
          </Card>
          <Card pad={false}>
            <CardHeader title="Çelişkiler" description="Aynı özellik için farklı kaynaklarda farklı değer" />
            {q.data?.conflicts.length ? (
              <Table>
                <thead><tr><Th>Ürün</Th><Th>Özellik</Th><Th>Değer</Th><Th>Kaynak</Th></tr></thead>
                <tbody>{q.data.conflicts.map((c) => (
                  <tr key={c.id} className="group"><Td>{c.globalProduct.brand} {c.globalProduct.model}</Td><Td className="text-muted">{c.label}</Td><Td className="font-medium">{c.value} {c.unit}</Td><Td>{c.sourceName}</Td></tr>
                ))}</tbody>
              </Table>
            ) : <Empty icon={<ShieldCheck className="size-5" />} title="Çelişki yok" />}
          </Card>
        </div>
      )}
    </>
  );
}

export function MissingDataPage() {
  const { storeId } = useSession();
  const q = useQuery({ queryKey: ['missing', storeId], queryFn: () => get<{ total: number; rows: Array<{ key: string; label: string; count: number }> }>(`/reports/missing-data${qs({ storeId })}`) });
  const link: Record<string, string> = { brand: '?missing=brand', model: '?missing=model', barcode: '?gtin=missing', invalid_gtin: '?gtin=invalid', description: '?missing=description', images: '?missing=images', not_matched: '?matchStatus=NO_SOURCE_AVAILABLE' };
  return (
    <>
      <PageHeader title="Eksik Veri Raporları" description="Mağaza verisindeki boşluklar ve global eşleşme eksikleri. Sayılar canlı hesaplanır." />
      <Card pad={false}>
        {q.isLoading ? <Loading /> : !q.data?.total ? <Empty icon={<FileWarning className="size-5" />} title="Ürün yok">Rapor, katalog senkronize edildiğinde oluşur.</Empty> : (
          <Table>
            <thead><tr><Th>Eksik</Th><Th className="text-right">Ürün</Th><Th className="w-[40%]">Oran</Th><Th /></tr></thead>
            <tbody>{q.data.rows.map((r) => (
              <tr key={r.key} className="group">
                <Td className="font-medium">{r.label}</Td>
                <Td className="tnum text-right">{fmtNum(r.count)}</Td>
                <Td><div className="flex items-center gap-3"><ProgressBar value={r.count} max={q.data.total} tone={r.count ? 'warn' : 'ok'} /><span className="tnum w-10 text-right text-[12px] text-muted">%{Math.round((r.count / q.data.total) * 100)}</span></div></Td>
                <Td className="text-right">{link[r.key] && r.count > 0 && <Link className="text-[12.5px] text-accent hover:underline" to={`/catalog${link[r.key]}`}>Ürünleri gör</Link>}</Td>
              </tr>
            ))}</tbody>
          </Table>
        )}
      </Card>
    </>
  );
}

interface Change { id: string; changedFields: string[]; createdAt: string; storeProduct: { id: string; name: string } }
export function UpdatesPage() {
  const q = useQuery({ queryKey: ['changes'], queryFn: () => get<Change[]>('/changes') });
  return (
    <>
      <PageHeader title="Veri Güncelleme Takibi" description="Mağaza senkronizasyonlarında tespit edilen ürün değişiklikleri. Kaynak yeniden kontrolleri, etkin kaynaklar için saatlik zamanlayıcıyla yapılır." />
      <Card pad={false}>
        {q.isLoading ? <Loading /> : q.data?.length ? (
          <Table>
            <thead><tr><Th>Ürün</Th><Th>Değişen alanlar</Th><Th>Zaman</Th></tr></thead>
            <tbody>{q.data.map((c) => (
              <tr key={c.id} className="group">
                <Td><Link to={`/catalog/${c.storeProduct.id}`} className="font-medium hover:text-accent">{c.storeProduct.name}</Link></Td>
                <Td><div className="flex flex-wrap gap-1">{c.changedFields.map((f) => <Badge key={f}>{f}</Badge>)}</div></Td>
                <Td className="text-muted">{fmtDateTime(c.createdAt)}</Td>
              </tr>
            ))}</tbody>
          </Table>
        ) : <Empty icon={<History className="size-5" />} title="Değişiklik kaydı yok">İkinci senkronizasyondan itibaren mağazadaki değişiklikler burada listelenir.</Empty>}
      </Card>
    </>
  );
}

export { Library };
