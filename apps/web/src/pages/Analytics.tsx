import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { BarChart3, TrendingUp } from 'lucide-react';
import { get } from '../lib/api';
import { Callout, Card, CardHeader, Empty, Loading, PageHeader, Select, Stat } from '../components/ui';
import { fmtNum } from '../lib/format';

interface Summary { days: number; byType: Array<{ type: string; count: number }>; dailyViews: Array<{ day: string; count: number }>; conversionTracking: string }

const TYPE_LABEL: Record<string, string> = {
  view: 'Deneyim görüntülenmesi', model_3d: '3D etkileşimi', spec_view: 'Teknik özellik incelemesi', box_view: 'Kutu içeriği görüntülenmesi',
  ai_question: 'AI sorusu', compare: 'Ürün karşılaştırması', add_to_cart: 'Sepete ekleme etkileşimi',
};

function useSummary(days: number) {
  return useQuery({ queryKey: ['analytics', days], queryFn: () => get<Summary>(`/analytics/summary?days=${days}`) });
}

function Bars({ data }: { data: Array<{ day: string; count: number }> }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="flex h-44 items-end gap-1 px-5 pb-4 pt-6">
      {data.map((d) => (
        <div key={d.day} className="group relative flex-1">
          <div className="rounded-t bg-accent/80 transition group-hover:bg-accent" style={{ height: `${(d.count / max) * 150}px` }} />
          <div className="pointer-events-none absolute -top-6 left-1/2 hidden -translate-x-1/2 whitespace-nowrap rounded bg-ink px-1.5 py-0.5 text-[11px] text-white group-hover:block">
            {new Date(d.day).toLocaleDateString('tr-TR')}: {d.count}
          </div>
        </div>
      ))}
    </div>
  );
}

export function AnalyticsPage({ focus }: { focus?: 'interactions' | 'questions' }) {
  const [days, setDays] = useState(30);
  const q = useSummary(days);
  const count = (t: string) => q.data?.byType.find((b) => b.type === t)?.count ?? 0;
  const types = focus === 'questions' ? ['ai_question'] : focus === 'interactions' ? ['model_3d', 'spec_view', 'box_view', 'compare', 'add_to_cart'] : ['view', 'model_3d', 'spec_view', 'box_view', 'ai_question', 'compare', 'add_to_cart'];
  const title = focus === 'questions' ? 'Müşteri Soruları' : focus === 'interactions' ? 'Ürün Etkileşimleri' : 'Genel Analitik';
  const hasAny = (q.data?.byType.length ?? 0) > 0;
  return (
    <>
      <PageHeader
        title={title}
        description="Yayındaki deneyim sayfalarındaki gerçek müşteri etkileşimleri. Veri, deneyimler mağazaya JavaScript SDK ile eklendikten sonra oluşur."
        actions={<Select value={days} onChange={(e) => setDays(Number(e.target.value))}><option value={7}>Son 7 gün</option><option value={30}>Son 30 gün</option><option value={90}>Son 90 gün</option></Select>}
      />
      {q.isLoading ? <Loading /> : (
        <>
          <Card pad={false} className="mb-6">
            <div className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 [&>*]:border-line [&>*]:px-5 [&>*]:py-4 xl:[&>*:not(:first-child)]:border-l">
              {types.map((t) => <Stat key={t} label={TYPE_LABEL[t]!} value={fmtNum(count(t))} />)}
            </div>
          </Card>
          {focus !== 'questions' && (
            <Card pad={false}>
              <CardHeader title="Günlük görüntülenme" />
              {q.data?.dailyViews.length ? <Bars data={q.data.dailyViews} /> : (
                <Empty icon={<BarChart3 className="size-5" />} title={hasAny ? 'Bu aralıkta görüntülenme yok' : 'Henüz ölçüm verisi yok'}>
                  Görüntülenmeler, yayınlanmış deneyimler müşteriler tarafından açıldığında kaydedilir. Demo veri gösterilmez.
                </Empty>
              )}
            </Card>
          )}
          {focus === 'questions' && !count('ai_question') && (
            <Card><Empty title="Henüz soru yok">AI danışman etkinleştiğinde müşterilerin sorduğu sorular ve yanıtlanamayan konular burada listelenir.</Empty></Card>
          )}
        </>
      )}
    </>
  );
}

export function ConversionPage() {
  return (
    <>
      <PageHeader title="Dönüşüm Analizi" description="Deneyim sayfasını gören müşterilerin satın alma davranışı." />
      <Callout tone="warn" title="Dönüşüm ölçümü bağlı değil">
        Dönüşüm verisi, mağazadan sipariş/ödeme olaylarını okuma izni ve ürün sayfasına ölçüm entegrasyonu (JavaScript SDK) sağlanmadan hesaplanamaz.
        IdeaSoft bağlantısı şu anda yalnızca ürün okuma kapsamındadır; bu nedenle dönüşüm oranı gösterilmiyor.
      </Callout>
      <Card className="mt-6"><Empty icon={<TrendingUp className="size-5" />} title="Ölçüm bekleniyor" /></Card>
    </>
  );
}
