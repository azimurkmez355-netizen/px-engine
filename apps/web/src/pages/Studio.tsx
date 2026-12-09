import { useState, type ReactNode } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery } from '@tanstack/react-query';
import { CheckCircle2, Circle, Send, ExternalLink } from 'lucide-react';
import { ApiError, get, post, qs } from '../lib/api';
import { useSession } from '../lib/session';
import { Badge, Button, Callout, Card, CardHeader, Empty, Input, Loading, PageHeader, Select } from '../components/ui';
import { LEVEL } from '../lib/labels';
import type { Paged, ProductRow } from '../lib/types';

export interface Requirement { label: string; met: boolean; detail?: ReactNode }

export function ModuleStatus({
  title, description, phase, requirements, capabilities, children,
}: { title: string; description: string; phase: string; requirements: Requirement[]; capabilities: string[]; children?: ReactNode }) {
  const ready = requirements.every((r) => r.met);
  return (
    <>
      <PageHeader title={title} description={description} actions={<Badge tone={ready ? 'ok' : 'neutral'} dot>{ready ? 'Kullanıma hazır' : phase}</Badge>} />
      <div className="grid gap-6 xl:grid-cols-[1fr_380px]">
        <div className="space-y-6">
          <Card pad={false}>
            <CardHeader title="Etkinleşme koşulları" description="Bu modül yalnızca aşağıdaki gerçek veriler mevcut olduğunda ürün deneyiminde açılır." />
            <ul>
              {requirements.map((r) => (
                <li key={r.label} className="flex gap-3 border-b border-line px-5 py-3 last:border-0">
                  {r.met ? <CheckCircle2 className="mt-0.5 size-4 shrink-0 text-ok" /> : <Circle className="mt-0.5 size-4 shrink-0 text-faint" />}
                  <div>
                    <div className="text-[13px] font-medium">{r.label}</div>
                    {r.detail && <div className="mt-0.5 text-[12.5px] text-muted">{r.detail}</div>}
                  </div>
                </li>
              ))}
            </ul>
          </Card>
          {children}
        </div>
        <Card pad={false}>
          <CardHeader title="Kapsam" />
          <ul className="space-y-2 px-5 py-4 text-[12.5px] leading-relaxed text-ink-2">
            {capabilities.map((c) => <li key={c} className="flex gap-2"><span className="mt-2 size-1 shrink-0 rounded-full bg-faint" />{c}</li>)}
          </ul>
        </Card>
      </div>
    </>
  );
}

function useCounts() {
  const { storeId } = useSession();
  const sources = useQuery({ queryKey: ['sources'], queryFn: () => get<Array<{ accessStatus: string }>>('/sources') });
  const global = useQuery({ queryKey: ['global'], queryFn: () => get<{ total: number; linked: Array<{ _count: { facts: number; assets: number } }> }>('/global-products') });
  const matched = useQuery({ queryKey: ['products', 'matched', storeId], queryFn: () => get<Paged<ProductRow>>(`/products${qs({ storeId, matchStatus: 'MATCHED', pageSize: 100 })}`) });
  return {
    activeSources: sources.data?.filter((s) => s.accessStatus === 'ACTIVE').length ?? 0,
    matched: matched.data?.total ?? 0,
    matchedItems: matched.data?.items ?? [],
    facts: global.data?.linked.reduce((a, g) => a + g._count.facts, 0) ?? 0,
    assets: global.data?.linked.reduce((a, g) => a + g._count.assets, 0) ?? 0,
  };
}

export function ContentHubPage() {
  const c = useCounts();
  return (
    <ModuleStatus
      title="AI İçerik Merkezi"
      description="Doğrulanmış bilgilerden kaynaklı ürün açıklamaları ve özetleri üretir. Her cümle dayandığı bilgiye bağlanır."
      phase="Aşama 5"
      requirements={[
        { label: 'Etkin veri kaynağı', met: c.activeSources > 0, detail: `${c.activeSources} etkin kaynak` },
        { label: 'Global kayıtla eşleşmiş ürün', met: c.matched > 0, detail: `${c.matched} ürün` },
        { label: 'Kaynaklı teknik bilgi', met: c.facts > 0, detail: `${c.facts} bilgi kaydı` },
      ]}
      capabilities={['Kaynak gösterimli açıklama taslakları', 'Teknik terimlerin sade dille açıklanması', 'Üretilen metin mağazaya yazılmaz; PX Engine deneyiminde kalır', 'AI tahmini içerik doğrulanmış bilgi olarak işaretlenmez']}
    />
  );
}

export function Studio3DPage() {
  const c = useCounts();
  return (
    <ModuleStatus
      title="3D Ürün Stüdyosu"
      description="Üretici veya lisanslı kaynaklardan gelen 3D modellerin yönetimi. Fotoğraftan üretilen modeller 'yaklaşık' olarak işaretlenir ve doğrulanmış modellerle karıştırılmaz."
      phase="Aşama 6"
      requirements={[
        { label: 'Lisanslı 3D varlık', met: false, detail: 'Kaynak ve kullanım lisansı kayıtlı en az bir 3D dosyası.' },
        { label: 'Dosya depolama servisi', met: false, detail: 'Güvenli yükleme için nesne depolama (S3 uyumlu) yapılandırılmalı.' },
        { label: 'Global kayıtla eşleşmiş ürün', met: c.matched > 0, detail: `${c.matched} ürün` },
      ]}
      capabilities={['Desteklenecek biçimler: GLB, glTF (yayın için), OBJ, FBX, STL (dönüştürme ile), USDZ (iOS AR)', 'Önizleme, döndürme, yakınlaştırma, malzeme kontrolü', 'Model optimizasyonu (Draco/meshopt sıkıştırma)', 'Her dosya için kaynak ve lisans kaydı', 'AI ile fotoğraftan üretilen modeller "yaklaşık" etiketi taşır']}
    />
  );
}

export function TechLabPage() {
  const c = useCounts();
  return (
    <ModuleStatus
      title="Teknik Laboratuvar"
      description="Teknik özellikleri kategoriye özel şablonlarla etkileşimli sunar. Yalnızca resmî veya izinli sağlayıcı kaynaklı bilgiler kullanılır."
      phase="Aşama 5"
      requirements={[
        { label: 'Global kayıtla eşleşmiş ürün', met: c.matched > 0, detail: `${c.matched} ürün` },
        { label: 'Ürün başına en az 3 doğrulanmış, çelişkisiz bilgi', met: c.facts >= 3, detail: `${c.facts} bilgi kaydı` },
        { label: 'Abonelik planında Teknik Laboratuvar', met: true, detail: 'Growth ve üzeri planlarda.' },
      ]}
      capabilities={['Hırdavat: güç, devir, tork, darbe enerjisi, ölçü, ağırlık, aksesuar', 'Televizyon: ekran, panel, çözünürlük, yenileme hızı, HDR, işletim sistemi, bağlantılar, ses', 'Beyaz eşya: enerji sınıfı, kapasite, ölçü, ses seviyesi, programlar', 'Mobilya: ölçü, malzeme, renk, montaj, modüler parçalar', 'Kategori şablonları genişletilebilir']}
    />
  );
}

export function AnatomyPage() {
  return (
    <ModuleStatus
      title="Dijital Ürün Anatomisi"
      description="Ürünün iç ve dış bileşenlerini yalnızca üretici teknik çizimleri, CAD dosyaları veya doğrulanmış parça şemalarıyla keşfedilebilir kılar. Hayali parça veya mekanizma üretilmez."
      phase="Aşama 6"
      requirements={[
        { label: 'Üretici teknik çizimi / patlatılmış görünüm / CAD', met: false, detail: 'Üreticinin resmî kaynağından, yayın lisanslı.' },
        { label: 'Doğrulanmış parça listesi', met: false, detail: 'Parça adı, üretici parça numarası ve kaynak.' },
      ]}
      capabilities={['Parçaya tıklayınca: ad, görev, teknik açıklama, üretici parça no, uyumluluk, kaynak', 'Kaynağı olmayan bileşen gösterilmez']}
    />
  );
}

export function CompatibilityPage() {
  return (
    <ModuleStatus
      title="Uyumluluk Merkezi"
      description="Ürün, aksesuar, yedek parça ve varyantlar arasında yalnızca kaynakla doğrulanabilen ilişkiler kurar. Uyumluluk tahmin edilmez."
      phase="Aşama 6"
      requirements={[
        { label: 'Üretici uyumluluk listesi veya izinli sağlayıcı verisi', met: false },
        { label: 'İlişkinin her iki ucunun global kayıtla eşleşmesi', met: false },
      ]}
      capabilities={['Uyumlu aksesuarlar ve yedek parçalar', 'Birlikte kullanılabilen ürünler', 'Üretici onaylı seriler (ör. 18V akü platformu)', 'Araç–yedek parça uyumluluğu', 'Her ilişki kaynak ve doğrulama seviyesi taşır']}
    />
  );
}

interface Answer { answer: string; insufficient: boolean; sources: Array<{ factId: string; label: string; value: string; sourceName: string; sourceUrl: string | null; level: string }> }

export function AdvisorPage() {
  const c = useCounts();
  const health = useQuery({ queryKey: ['health'], queryFn: () => get<{ aiConfigured: boolean }>('/health') });
  const [pid, setPid] = useState('');
  const [question, setQuestion] = useState('');
  const ask = useMutation({ mutationFn: () => post<Answer>(`/products/${pid}/advisor`, { question }) });
  const configured = !!health.data?.aiConfigured;
  return (
    <ModuleStatus
      title="AI Ürün Danışmanı"
      description="Müşterinin ürün sayfasında sorduğu soruları yalnızca doğrulanmış ürün bilgilerinden yanıtlar ve her cevabın kaynağını gösterir. Bilgi yoksa bunu açıkça söyler."
      phase="Aşama 5"
      requirements={[
        { label: 'AI servisi yapılandırıldı', met: configured, detail: configured ? 'Anthropic API anahtarı sunucuda tanımlı.' : 'Sunucuda ANTHROPIC_API_KEY ortam değişkeni tanımlanmalı.' },
        { label: 'Global kayıtla eşleşmiş ürün', met: c.matched > 0, detail: `${c.matched} ürün` },
        { label: 'Doğrulanmış bilgi tabanı', met: c.facts >= 3, detail: `${c.facts} bilgi kaydı` },
      ]}
      capabilities={['Ürün bağlamına kilitli: ilgisiz genel sorulara cevap vermez', 'Kutu içeriği, uyumluluk, ölçü gibi bilgileri yalnızca kaynakta varsa verir', 'Her yanıtta dayandığı bilgi ve kaynak bağlantısı', 'Plan bazlı aylık soru limiti']}
    >
      {configured && c.matched > 0 ? (
        <Card pad={false}>
          <CardHeader title="Danışmanı test et" />
          <div className="space-y-3 px-5 py-4">
            <Select className="w-full" value={pid} onChange={(e) => setPid(e.target.value)}>
              <option value="">Eşleşmiş ürün seçin</option>
              {c.matchedItems.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
            </Select>
            <form className="flex gap-2" onSubmit={(e) => { e.preventDefault(); ask.mutate(); }}>
              <Input placeholder="Ör. Bu ürünün torku nedir?" value={question} onChange={(e) => setQuestion(e.target.value)} />
              <Button variant="primary" disabled={!pid || question.length < 3} loading={ask.isPending} icon={<Send className="size-3.5" />}>Sor</Button>
            </form>
            {ask.isError && <Callout tone="bad">{(ask.error as ApiError).message}</Callout>}
            {ask.data && (
              <div className="rounded-xl border border-line p-4">
                <p className="whitespace-pre-wrap text-[13.5px] leading-relaxed">{ask.data.answer}</p>
                {ask.data.sources.length > 0 && (
                  <div className="mt-3 space-y-1 border-t border-line pt-3">
                    {ask.data.sources.map((s) => (
                      <div key={s.factId} className="flex flex-wrap items-center gap-2 text-[12px] text-muted">
                        <Badge tone={LEVEL[s.level]?.tone}>{LEVEL[s.level]?.short}</Badge>{s.label}: {s.value} ·
                        {s.sourceUrl ? <a className="inline-flex items-center gap-1 text-accent hover:underline" href={s.sourceUrl} target="_blank" rel="noreferrer noopener">{s.sourceName}<ExternalLink className="size-3" /></a> : s.sourceName}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </Card>
      ) : (
        <Card><Empty title="Test için koşullar sağlanmadı">Koşullar tamamlandığında danışmanı burada, eşleşmiş bir ürün üzerinde deneyebilirsiniz. <Link to="/data/sources" className="text-accent hover:underline">Kaynaklar</Link></Empty></Card>
      )}
    </ModuleStatus>
  );
}

export { Loading };
