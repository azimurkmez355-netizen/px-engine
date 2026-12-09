import { useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, ArrowLeft, Check, ExternalLink, ScanSearch, Sparkles, X } from 'lucide-react';
import { ApiError, get, post } from '../lib/api';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { Badge, Button, Callout, Card, CardHeader, Empty, KV, Loading, Missing, Mono, StatusBadge, Table, Tabs, Td, Th, clsx } from '../components/ui';
import { fmtDateTime, relTime } from '../lib/format';
import { ELIG, EXP_STATUS, LEVEL, MATCH, STAGE } from '../lib/labels';
import type { Eligibility, Fact } from '../lib/types';
import { Thumb } from './Catalog';

interface Candidate {
  id: string; sourceKey: string; title: string; brand: string | null; model: string | null; gtin: string | null; region: string | null;
  score: number; signals: Record<string, unknown>; status: 'PROPOSED' | 'ACCEPTED' | 'REJECTED'; decidedAt: string | null;
}
interface Detail {
  id: string; externalId: string; parentExternalId: string | null; name: string; fullName: string | null; sku: string | null; barcode: string | null;
  brandName: string | null; categoryPath: string[]; description: string | null; price: string | null; currency: string | null; stockAmount: string | null;
  externalStatus: string | null; images: Array<{ url: string | null; sortOrder: number | null }>; presentFields: string[];
  externalCreatedAt: string | null; externalUpdatedAt: string | null; firstSeenAt: string; lastSeenAt: string; missingAtSourceAt: string | null;
  detectedBrand: string | null; detectedModel: string | null; gtin: string | null; gtinValid: boolean | null; identityNotes: string[];
  pipelineStage: string; matchStatus: string; globalProductId: string | null;
  store: { id: string; name: string; domain: string; environment: 'TEST' | 'LIVE' };
  changes: Array<{ id: string; changedFields: string[]; before: Record<string, unknown>; after: Record<string, unknown>; createdAt: string }>;
  matchCandidates: Candidate[];
  experience: { id: string; status: string } | null;
  globalProduct: null | {
    id: string; brand: string; model: string; manufacturerCode: string | null; gtins: string[]; category: string | null;
    facts: Fact[]; assets: Array<{ id: string; type: string; format: string; url: string | null; sourceName: string; license: string; licenseAllowsRepublish: boolean; isApproximate: boolean; verificationLevel: string }>;
    variants: Array<{ id: string; label: string; region: string | null; orderNumber: string | null; gtin: string | null }>;
  };
  identity: {
    brandSource: string | null; knownBrand: boolean; modelCandidates: Array<{ value: string; reason: string }>; orderNumber: string | null;
    gtin: null | { normalized: string | null; kind: string | null; checksumValid: boolean; restrictedCirculation: boolean; gs1PrefixRegion: string | null; notes: string[] };
    identifiable: boolean;
  };
  eligibility: Eligibility[];
  duplicates: Array<{ id: string; name: string; sku: string | null; barcode: string | null }>;
  sourcesActive: number;
}

const FIELD_LABEL: Record<string, string> = {
  name: 'Ad', fullName: 'Tam ad', sku: 'SKU', barcode: 'Barkod', brandName: 'Marka', categoryPath: 'Kategori', description: 'Açıklama',
  price: 'Fiyat', currency: 'Para birimi', stockAmount: 'Stok', externalStatus: 'Durum', images: 'Görseller', parentExternalId: 'Ana ürün',
  brandExternalId: 'Marka ID',
};

function stripHtml(s: string) {
  const d = new DOMParser().parseFromString(s, 'text/html');
  return d.body.textContent ?? '';
}

function FactsTable({ facts }: { facts: Fact[] }) {
  if (!facts.length) return <Empty title="Kaynaklı bilgi yok">Eşleşen kaynaktan henüz teknik bilgi alınmadı.</Empty>;
  return (
    <Table>
      <thead><tr><Th>Özellik</Th><Th>Değer</Th><Th>Seviye</Th><Th>Kaynak</Th><Th>Kontrol</Th></tr></thead>
      <tbody>
        {facts.map((f) => (
          <tr key={f.id} className={clsx('group', f.conflictStatus === 'CONFLICT' && 'bg-warn-soft/50')}>
            <Td className="text-muted">{f.label}</Td>
            <Td className="font-medium">
              {f.value}{f.unit ? ` ${f.unit}` : ''}
              {f.conflictStatus === 'CONFLICT' && <Badge tone="warn" className="ml-2">Çelişki</Badge>}
            </Td>
            <Td><Badge tone={LEVEL[f.verificationLevel]?.tone ?? 'neutral'}>{LEVEL[f.verificationLevel]?.short}</Badge></Td>
            <Td>{f.sourceUrl ? <a href={f.sourceUrl} target="_blank" rel="noreferrer noopener" className="inline-flex items-center gap-1 text-accent hover:underline">{f.sourceName}<ExternalLink className="size-3" /></a> : f.sourceName}</Td>
            <Td className="text-muted">{relTime(f.checkedAt)}</Td>
          </tr>
        ))}
      </tbody>
    </Table>
  );
}

export function ProductDetailPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useSession();
  const [tab, setTab] = useState<'overview' | 'identity' | 'matching' | 'modules' | 'changes' | 'fields'>('overview');
  const q = useQuery({ queryKey: ['product', id], queryFn: () => get<Detail>(`/products/${id}`) });
  const refresh = () => qc.invalidateQueries({ queryKey: ['product', id] });

  const discover = useMutation({
    mutationFn: () => post<{ queued: number; sourcesActive: number }>('/products/discover', { ids: [id] }),
    onSuccess: (r) => {
      toast('ok', r.sourcesActive ? 'Global eşleştirme başlatıldı.' : 'Kimlik analizi yenilendi. Etkin veri kaynağı olmadığı için global arama yapılmadı.');
      setTimeout(refresh, 600);
    },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const decide = useMutation({
    mutationFn: ({ cid, action }: { cid: string; action: 'accept' | 'reject' }) => post(`/candidates/${cid}/${action}`),
    onSuccess: () => { toast('ok', 'Karar kaydedildi.'); refresh(); },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const createExp = useMutation({
    mutationFn: () => post(`/products/${id}/experience`),
    onSuccess: () => { toast('ok', 'Deneyim taslağı oluşturuldu.'); refresh(); },
    onError: (e: ApiError) => toast('bad', e.message),
  });

  if (q.isLoading) return <Loading />;
  if (!q.data) return <Callout tone="bad">Ürün bulunamadı.</Callout>;
  const p = q.data;
  const gp = p.globalProduct;
  const available = p.eligibility.filter((e) => e.status === 'available').length;
  const proposed = p.matchCandidates.filter((c) => c.status === 'PROPOSED');

  return (
    <>
      <Link to="/catalog" className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] text-muted hover:text-ink"><ArrowLeft className="size-3.5" /> Ürün Kataloğu</Link>

      <div className="mb-6 flex flex-wrap items-start gap-5">
        <div className="size-24 shrink-0 overflow-hidden rounded-xl"><Thumb p={p} size="lg" /></div>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
            <span>{p.store.name}</span>·<Badge tone={p.store.environment === 'LIVE' ? 'bad' : 'neutral'}>{p.store.environment === 'LIVE' ? 'Canlı' : 'Test'}</Badge>·<span>IdeaSoft #{p.externalId}</span>
          </div>
          <h1 className="mt-1 text-[20px] font-semibold leading-snug tracking-[-0.01em]">{p.name}</h1>
          <div className="mt-2 flex flex-wrap gap-1.5">
            <StatusBadge map={STAGE} value={p.pipelineStage} />
            <StatusBadge map={MATCH} value={p.matchStatus} />
            {p.experience && <StatusBadge map={EXP_STATUS} value={p.experience.status} />}
            {p.missingAtSourceAt && <Badge tone="warn" dot>Mağazada artık bulunmuyor</Badge>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {can(['OWNER', 'ADMIN', 'EDITOR']) && (
            <Button loading={discover.isPending} onClick={() => discover.mutate()} icon={<ScanSearch className="size-3.5" />}>Global eşleştirmeyi çalıştır</Button>
          )}
          {can(['OWNER', 'ADMIN', 'EDITOR']) && !p.experience && (
            <Button variant="primary" disabled={!available} title={!available ? 'Doğrulanmış veriyle etkinleşen modül yok' : undefined} loading={createExp.isPending} onClick={() => createExp.mutate()} icon={<Sparkles className="size-3.5" />}>
              Deneyim taslağı oluştur
            </Button>
          )}
          {p.experience && <Link to={`/experiences/${p.experience.id}`}><Button variant="primary" icon={<Sparkles className="size-3.5" />}>Deneyimi düzenle</Button></Link>}
        </div>
      </div>

      {p.matchStatus === 'NO_SOURCE_AVAILABLE' && (
        <div className="mb-5">
          <Callout tone="warn" title="Etkin veri kaynağı yok" action={<Link to="/data/sources"><Button size="sm">Kaynaklar</Button></Link>}>
            Bu ürün için global arama yapılamadı çünkü erişim izni yapılandırılmış hiçbir üretici veya lisanslı veri sağlayıcısı yok. Sistem eşleşme uydurmaz.
          </Callout>
        </div>
      )}

      <Tabs
        value={tab}
        onChange={setTab}
        items={[
          { value: 'overview', label: 'Mağaza & global veri' },
          { value: 'identity', label: 'Kimlik analizi' },
          { value: 'matching', label: 'Eşleştirme', count: proposed.length || undefined },
          { value: 'modules', label: 'Deneyim modülleri', count: available },
          { value: 'changes', label: 'Değişiklik geçmişi', count: p.changes.length || undefined },
          { value: 'fields', label: 'API alanları' },
        ]}
      />

      <div className="mt-6">
        {tab === 'overview' && (
          <div className="grid gap-6 xl:grid-cols-2">
            <Card pad={false}>
              <CardHeader title="Mağazadan alınan orijinal veri" description="IdeaSoft API yanıtı · değiştirilmez" />
              <div className="px-5 py-2">
                <KV items={[
                  ['Ürün adı', p.name],
                  ...(p.fullName && p.fullName !== p.name ? [['Tam ad (fullName)', p.fullName] as [string, string]] : []),
                  ['Marka (mağaza)', p.brandName ?? <Missing />],
                  ['SKU', p.sku ? <Mono>{p.sku}</Mono> : <Missing />],
                  ['Barkod', p.barcode ? <Mono>{p.barcode}</Mono> : <Missing />],
                  ['Kategori', p.categoryPath.length ? p.categoryPath.join(' › ') : <Missing />],
                  ['Fiyat', p.price ? `${p.price} ${p.currency ?? ''}` : <Missing />],
                  ['Stok', p.stockAmount ?? <Missing />],
                  ['Durum', p.externalStatus ?? <Missing />],
                  ['Varyant', p.parentExternalId ? `Ana ürün #${p.parentExternalId}` : 'Ana ürün / tekil'],
                  ['Görsel', p.images.length ? `${p.images.length} adet${p.images.some((i) => !i.url) ? ' (bazılarının URL alanı yok)' : ''}` : <Missing />],
                  ['Mağazada son güncelleme', fmtDateTime(p.externalUpdatedAt)],
                  ['Son senkronizasyonda görüldü', fmtDateTime(p.lastSeenAt)],
                ]} />
                {p.description ? (
                  <div className="py-3">
                    <div className="mb-1 text-[12.5px] text-muted">Açıklama</div>
                    <p className="line-clamp-6 text-[13px] leading-relaxed text-ink-2">{stripHtml(p.description)}</p>
                  </div>
                ) : null}
                <p className="pb-3 text-[11.5px] text-faint">Fiyat ve stok gibi ticari bilgiler yalnızca bu firmaya aittir; global veritabanına aktarılmaz.</p>
              </div>
            </Card>

            <Card pad={false}>
              <CardHeader title="Global kaynaklardan bulunan veri" description={gp ? `${gp.brand} ${gp.model}` : 'Global kayıt eşleşmedi'} />
              {gp ? (
                <>
                  <div className="px-5 py-2">
                    <KV items={[
                      ['Marka', gp.brand],
                      ['Model', <Mono>{gp.model}</Mono>],
                      ['Üretici kodu', gp.manufacturerCode ? <Mono>{gp.manufacturerCode}</Mono> : '—'],
                      ['GTIN', gp.gtins.length ? gp.gtins.join(', ') : '—'],
                      ['Kategori', gp.category ?? '—'],
                      ['Varyantlar', gp.variants.length ? gp.variants.map((v) => v.label).join(', ') : 'Kayıtlı varyant yok'],
                    ]} />
                  </div>
                  <FactsTable facts={gp.facts} />
                </>
              ) : (
                <Empty title="Global kayıt yok">
                  Ürün henüz doğrulanabilir bir global kayıtla eşleştirilmedi. Bu nedenle teknik özellik, kutu içeriği veya uyumluluk bilgisi gösterilmiyor.
                </Empty>
              )}
            </Card>
          </div>
        )}

        {tab === 'identity' && (
          <div className="grid gap-6 xl:grid-cols-2">
            <Card pad={false}>
              <CardHeader title="Ürün kimliği" description="Mağaza verisinden çıkarıldı — doğrulanmış bilgi değildir" />
              <div className="px-5 py-2">
                <KV items={[
                  ['Marka', p.detectedBrand ? <>{p.detectedBrand} <span className="text-[12px] text-muted">({p.identity.brandSource === 'store_brand_field' ? 'mağaza marka alanı' : 'ürün adından'}{!p.identity.knownBrand && ', sözlükte yok'})</span></> : <Missing>Tespit edilemedi</Missing>],
                  ['Model', p.detectedModel ? <Mono>{p.detectedModel}</Mono> : <Missing>Çıkarılamadı</Missing>],
                  ['Üretici sipariş no', p.identity.orderNumber ? <Mono>{p.identity.orderNumber}</Mono> : '—'],
                  ['Eşleştirmeye uygun', p.identity.identifiable ? <Badge tone="ok" dot>Evet</Badge> : <Badge tone="warn" dot>Yetersiz kimlik</Badge>],
                ]} />
              </div>
              {p.identity.modelCandidates.length > 0 && (
                <div className="border-t border-line px-5 py-3">
                  <div className="mb-2 text-[12.5px] font-medium text-muted">Model adayları</div>
                  {p.identity.modelCandidates.map((c) => (
                    <div key={c.value} className="flex justify-between gap-3 py-1 text-[12.5px]"><Mono>{c.value}</Mono><span className="text-muted">{c.reason}</span></div>
                  ))}
                </div>
              )}
            </Card>
            <Card pad={false}>
              <CardHeader title="Barkod analizi" />
              <div className="px-5 py-2">
                {p.identity.gtin ? (
                  <KV items={[
                    ['Kod', <Mono>{p.identity.gtin.normalized ?? p.barcode}</Mono>],
                    ['Tür', p.identity.gtin.kind ?? 'GTIN değil'],
                    ['Kontrol hanesi', p.identity.gtin.checksumValid ? <Badge tone="ok">Geçerli</Badge> : <Badge tone="bad">Hatalı</Badge>],
                    ['Mağaza içi kod', p.identity.gtin.restrictedCirculation ? 'Evet — global eşleştirmede kullanılamaz' : 'Hayır'],
                    ['GS1 öneki', p.identity.gtin.gs1PrefixRegion ? `${p.identity.gtin.gs1PrefixRegion} (üretim ülkesini göstermez)` : '—'],
                  ]} />
                ) : <div className="py-4 text-[13px] text-muted">Barkod alanı boş.</div>}
              </div>
              {(p.identityNotes.length > 0 || p.duplicates.length > 0) && (
                <div className="space-y-2 border-t border-line px-5 py-3">
                  {p.identityNotes.map((n) => <div key={n} className="flex gap-2 text-[12.5px] text-ink-2"><AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" />{n}</div>)}
                  {p.duplicates.map((d) => (
                    <div key={d.id} className="flex gap-2 text-[12.5px] text-ink-2"><AlertTriangle className="mt-0.5 size-3.5 shrink-0 text-warn" />Aynı SKU/barkod: <Link className="text-accent hover:underline" to={`/catalog/${d.id}`}>{d.name}</Link></div>
                  ))}
                </div>
              )}
            </Card>
          </div>
        )}

        {tab === 'matching' && (
          <Card pad={false}>
            <CardHeader title="Global eşleşme adayları" description="Birden fazla aday bulunduğunda sistem otomatik seçim yapmaz; farklı ülke/paket varyantlarını kontrol ederek onaylayın." />
            {p.matchCandidates.length ? (
              <Table>
                <thead><tr><Th>Aday</Th><Th>Kaynak</Th><Th>GTIN</Th><Th>Bölge</Th><Th>Sinyaller</Th><Th className="text-right">Skor</Th><Th /></tr></thead>
                <tbody>
                  {p.matchCandidates.map((c) => (
                    <tr key={c.id} className="group">
                      <Td><div className="font-medium">{c.title}</div><div className="text-[12px] text-muted">{c.brand} · {c.model}</div></Td>
                      <Td className="text-muted">{c.sourceKey}</Td>
                      <Td><Mono>{c.gtin ?? '—'}</Mono></Td>
                      <Td className="text-muted">{c.region ?? '—'}</Td>
                      <Td>
                        <div className="flex flex-wrap gap-1">
                          {(['gtinExact', 'brandMatch', 'modelMatch', 'orderNumberMatch'] as const).map((k) => c.signals[k] ? <Badge key={k} tone="ok">{{ gtinExact: 'GTIN', brandMatch: 'Marka', modelMatch: 'Model', orderNumberMatch: 'Sipariş no' }[k]}</Badge> : null)}
                        </div>
                      </Td>
                      <Td className="tnum text-right font-medium">{Math.round(c.score * 100)}</Td>
                      <Td className="text-right">
                        {c.status === 'PROPOSED' && can(['OWNER', 'ADMIN', 'EDITOR']) ? (
                          <div className="flex justify-end gap-1">
                            <Button size="sm" variant="primary" icon={<Check className="size-3.5" />} onClick={() => decide.mutate({ cid: c.id, action: 'accept' })}>Onayla</Button>
                            <Button size="sm" variant="ghost" icon={<X className="size-3.5" />} onClick={() => decide.mutate({ cid: c.id, action: 'reject' })}>Reddet</Button>
                          </div>
                        ) : <Badge tone={c.status === 'ACCEPTED' ? 'ok' : 'neutral'}>{c.status === 'ACCEPTED' ? 'Onaylandı' : c.status === 'REJECTED' ? 'Reddedildi' : 'Bekliyor'}</Badge>}
                      </Td>
                    </tr>
                  ))}
                </tbody>
              </Table>
            ) : (
              <Empty title="Aday yok">
                {p.sourcesActive ? 'Global eşleştirmeyi çalıştırarak aday arayabilirsiniz.' : 'Etkin veri kaynağı olmadığı için aday aranamıyor. Kaynak Yönetimi sayfasından kaynakların durumunu görebilirsiniz.'}
              </Empty>
            )}
          </Card>
        )}

        {tab === 'modules' && (
          <Card pad={false}>
            <CardHeader title="Desteklenen deneyim modülleri" description="Modüller yalnızca doğrulanmış veri ve lisanslı varlıklar mevcutsa etkinleşir." />
            <div className="grid sm:grid-cols-2 xl:grid-cols-3">
              {p.eligibility.map((m) => (
                <div key={m.key} className="border-b border-line px-5 py-4 sm:border-r">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-medium">{m.name}</span>
                    <StatusBadge map={ELIG} value={m.status} />
                  </div>
                  <p className="mt-1.5 text-[12.5px] leading-relaxed text-muted">{m.reason}</p>
                </div>
              ))}
            </div>
          </Card>
        )}

        {tab === 'changes' && (
          <Card pad={false}>
            <CardHeader title="Mağazadaki değişiklikler" description="Senkronizasyonlarda tespit edilen alan değişiklikleri" />
            {p.changes.length ? (
              <div>
                {p.changes.map((c) => (
                  <div key={c.id} className="border-b border-line px-5 py-3 last:border-0">
                    <div className="mb-2 flex items-center justify-between text-[12.5px]"><span className="font-medium">{c.changedFields.map((f) => FIELD_LABEL[f] ?? f).join(', ')}</span><span className="text-muted">{fmtDateTime(c.createdAt)}</span></div>
                    {c.changedFields.filter((f) => f !== 'description' && f !== 'images').map((f) => (
                      <div key={f} className="flex flex-wrap items-center gap-2 text-[12.5px]">
                        <span className="w-24 text-muted">{FIELD_LABEL[f] ?? f}</span>
                        <span className="rounded bg-bad-soft px-1.5 font-mono text-[12px] text-bad line-through">{JSON.stringify(c.before[f] ?? null)}</span>
                        <span className="text-faint">→</span>
                        <span className="rounded bg-ok-soft px-1.5 font-mono text-[12px] text-ok">{JSON.stringify(c.after[f] ?? null)}</span>
                      </div>
                    ))}
                  </div>
                ))}
              </div>
            ) : <Empty title="Değişiklik yok">İlk aktarımdan bu yana bu üründe değişiklik tespit edilmedi.</Empty>}
          </Card>
        )}

        {tab === 'fields' && (
          <Card>
            <p className="mb-3 text-[13px] text-muted">IdeaSoft API yanıtında bu ürün için bulunan alanlar. Yanıtta olmayan alanlar varsayılmaz.</p>
            <div className="flex flex-wrap gap-1.5">{p.presentFields.map((f) => <span key={f} className="rounded-md bg-subtle px-2 py-0.5 font-mono text-[12px] text-ink-2">{f}</span>)}</div>
          </Card>
        )}
      </div>
    </>
  );
}
