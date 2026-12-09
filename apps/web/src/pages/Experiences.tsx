import { useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowDown, ArrowLeft, ArrowUp, Monitor, Smartphone, Sparkles, Plus, Minus } from 'lucide-react';
import { ApiError, get, patch, post } from '../lib/api';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { Badge, Button, Callout, Card, CardHeader, Empty, Field, Input, Loading, PageHeader, Select, StatusBadge, Table, Td, Th, clsx } from '../components/ui';
import { fmtDateTime } from '../lib/format';
import { ELIG, EXP_STATUS } from '../lib/labels';
import type { Eligibility } from '../lib/types';

interface Exp {
  id: string; status: string; moduleOrder: string[]; theme: { primaryColor?: string; fontFamily?: string; buttonStyle?: string; layout?: string } | null;
  publicSlug: string; publishedAt: string | null; updatedAt: string; storeProductId: string;
  storeProduct: { id: string; name: string; detectedBrand: string | null; detectedModel: string | null; store: { name: string; environment: string } };
}

export function ExperiencesPage() {
  const q = useQuery({ queryKey: ['experiences'], queryFn: () => get<Exp[]>('/experiences') });
  return (
    <>
      <PageHeader title="Ürün Deneyimleri" description="Doğrulanmış veriden üretilen deneyim sayfaları. Yalnızca kanıtlanabilir bilgiye sahip modüller eklenebilir." />
      <Card pad={false}>
        {q.isLoading ? <Loading /> : q.data?.length ? (
          <Table>
            <thead><tr><Th>Ürün</Th><Th>Mağaza</Th><Th>Modüller</Th><Th>Durum</Th><Th>Güncelleme</Th></tr></thead>
            <tbody>
              {q.data.map((e) => (
                <tr key={e.id} className="group">
                  <Td><Link to={`/experiences/${e.id}`} className="font-medium hover:text-accent">{e.storeProduct.name}</Link></Td>
                  <Td className="text-muted">{e.storeProduct.store.name}</Td>
                  <Td className="tnum">{e.moduleOrder.length}</Td>
                  <Td><StatusBadge map={EXP_STATUS} value={e.status} /></Td>
                  <Td className="text-muted">{fmtDateTime(e.updatedAt)}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : (
          <Empty icon={<Sparkles className="size-5" />} title="Henüz deneyim yok">
            Bir deneyim oluşturmak için ürünün global bir kayıtla eşleşmesi ve en az bir modülün doğrulanmış veriyle etkinleşmesi gerekir.
          </Empty>
        )}
      </Card>
    </>
  );
}

const FLOW: Record<string, { next?: string; label?: string }> = {
  DRAFT: { next: 'IN_REVIEW', label: 'İncelemeye gönder' },
  IN_REVIEW: { next: 'APPROVED', label: 'Onayla' },
  APPROVED: { next: 'PUBLISHED', label: 'Yayına hazırla' },
  PUBLISHED: {},
};

export function ExperienceEditorPage() {
  const { id } = useParams();
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useSession();
  const list = useQuery({ queryKey: ['experiences'], queryFn: () => get<Exp[]>('/experiences') });
  const exp = list.data?.find((e) => e.id === id);
  const elig = useQuery({ queryKey: ['elig', exp?.storeProductId], queryFn: () => get<Eligibility[]>(`/products/${exp!.storeProductId}/eligibility`), enabled: !!exp });
  const [order, setOrder] = useState<string[]>([]);
  const [theme, setTheme] = useState({ primaryColor: '#3355ff', fontFamily: 'Inter', buttonStyle: 'rounded', layout: 'stacked' });
  const [device, setDevice] = useState<'desktop' | 'mobile'>('desktop');
  useEffect(() => {
    if (exp) {
      setOrder(exp.moduleOrder);
      setTheme((t) => ({ ...t, ...(exp.theme ?? {}) }));
    }
  }, [exp]);

  const save = useMutation({
    mutationFn: () => patch(`/experiences/${id}`, { moduleOrder: order, theme }),
    onSuccess: () => { toast('ok', 'Taslak kaydedildi.'); qc.invalidateQueries({ queryKey: ['experiences'] }); },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const status = useMutation({
    mutationFn: (s: string) => post(`/experiences/${id}/status`, { status: s }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['experiences'] }),
    onError: (e: ApiError) => toast('bad', e.message),
  });

  if (list.isLoading) return <Loading />;
  if (!exp) return <Callout tone="bad">Deneyim bulunamadı.</Callout>;
  const byKey = Object.fromEntries((elig.data ?? []).map((e) => [e.key, e]));
  const move = (i: number, d: -1 | 1) => { const o = [...order]; [o[i], o[i + d]] = [o[i + d]!, o[i]!]; setOrder(o); };
  const flow = FLOW[exp.status]!;

  return (
    <>
      <Link to="/experiences" className="mb-4 inline-flex items-center gap-1.5 text-[12.5px] text-muted hover:text-ink"><ArrowLeft className="size-3.5" /> Ürün Deneyimleri</Link>
      <PageHeader
        title={exp.storeProduct.name}
        description="Deneyim editörü — modül sırası, marka görünümü ve yayın akışı"
        actions={<>
          <StatusBadge map={EXP_STATUS} value={exp.status} />
          {can(['OWNER', 'ADMIN', 'EDITOR']) && <Button onClick={() => save.mutate()} loading={save.isPending}>Taslağı kaydet</Button>}
          {flow.next && can(flow.next === 'IN_REVIEW' ? ['OWNER', 'ADMIN', 'EDITOR'] : ['OWNER', 'ADMIN']) && (
            <Button variant="primary" loading={status.isPending} onClick={() => status.mutate(flow.next!)}>{flow.label}</Button>
          )}
        </>}
      />
      {exp.status === 'PUBLISHED' && (
        <div className="mb-6"><Callout tone="info">Deneyim PX Engine altyapısında yayında. Mağaza ürün sayfasına eklenmesi JavaScript SDK ile (Aşama 7) yapılacak; mağaza sayfası değiştirilmedi.</Callout></div>
      )}
      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <div className="space-y-6">
          <Card pad={false}>
            <CardHeader title="Modüller" description="Yalnızca doğrulanmış verisi olanlar eklenebilir" />
            <div className="divide-y divide-line">
              {order.map((k, i) => (
                <div key={k} className="flex items-center gap-2 px-4 py-2.5">
                  <span className="flex-1 text-[13px] font-medium">{byKey[k]?.name ?? k}</span>
                  <button className="rounded p-1 text-muted hover:bg-subtle disabled:opacity-30" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Yukarı"><ArrowUp className="size-3.5" /></button>
                  <button className="rounded p-1 text-muted hover:bg-subtle disabled:opacity-30" disabled={i === order.length - 1} onClick={() => move(i, 1)} aria-label="Aşağı"><ArrowDown className="size-3.5" /></button>
                  <button className="rounded p-1 text-muted hover:bg-subtle" onClick={() => setOrder(order.filter((x) => x !== k))} aria-label="Kaldır"><Minus className="size-3.5" /></button>
                </div>
              ))}
              {(elig.data ?? []).filter((e) => !order.includes(e.key)).map((e) => (
                <div key={e.key} className="flex items-center gap-2 px-4 py-2.5">
                  <span className={clsx('flex-1 text-[13px]', e.status !== 'available' && 'text-faint')}>{e.name}</span>
                  {e.status === 'available'
                    ? <button className="rounded p-1 text-accent hover:bg-accent-soft" onClick={() => setOrder([...order, e.key])} aria-label="Ekle"><Plus className="size-3.5" /></button>
                    : <span title={e.reason}><StatusBadge map={ELIG} value={e.status} /></span>}
                </div>
              ))}
            </div>
          </Card>
          <Card pad={false}>
            <CardHeader title="Görünüm" />
            <div className="grid gap-3 px-5 py-4">
              <Field label="Ana renk"><div className="flex gap-2"><input type="color" value={theme.primaryColor} onChange={(e) => setTheme({ ...theme, primaryColor: e.target.value })} className="h-9 w-12 rounded border border-line" /><Input value={theme.primaryColor} onChange={(e) => setTheme({ ...theme, primaryColor: e.target.value })} /></div></Field>
              <Field label="Yazı tipi"><Select className="w-full" value={theme.fontFamily} onChange={(e) => setTheme({ ...theme, fontFamily: e.target.value })}><option value="Inter">Inter</option><option value="system">Sistem</option><option value="Georgia">Georgia</option></Select></Field>
              <Field label="Buton stili"><Select className="w-full" value={theme.buttonStyle} onChange={(e) => setTheme({ ...theme, buttonStyle: e.target.value })}><option value="rounded">Yuvarlak köşe</option><option value="square">Köşeli</option><option value="pill">Hap</option></Select></Field>
              <Field label="Sayfa düzeni"><Select className="w-full" value={theme.layout} onChange={(e) => setTheme({ ...theme, layout: e.target.value })}><option value="stacked">Alt alta</option><option value="tabs">Sekmeli</option></Select></Field>
              <p className="text-[12px] text-muted">Logo ve kapak görseli yükleme, dosya depolama servisi bağlandığında etkinleşir.</p>
            </div>
          </Card>
        </div>

        <Card pad={false}>
          <CardHeader title="Önizleme" actions={
            <div className="flex rounded-lg border border-line-strong p-0.5">
              <button onClick={() => setDevice('desktop')} className={clsx('rounded-md p-1.5', device === 'desktop' ? 'bg-subtle' : 'text-muted')} aria-label="Masaüstü"><Monitor className="size-4" /></button>
              <button onClick={() => setDevice('mobile')} className={clsx('rounded-md p-1.5', device === 'mobile' ? 'bg-subtle' : 'text-muted')} aria-label="Mobil"><Smartphone className="size-4" /></button>
            </div>
          } />
          <div className="bg-subtle p-6">
            <div className={clsx('mx-auto overflow-hidden rounded-xl border border-line bg-white shadow-card transition-all', device === 'mobile' ? 'max-w-[380px]' : 'max-w-full')} style={{ fontFamily: theme.fontFamily === 'system' ? 'system-ui' : theme.fontFamily === 'Georgia' ? 'Georgia, serif' : undefined }}>
              <div className="border-b border-line px-6 py-5">
                <div className="text-[12px] text-muted">{exp.storeProduct.detectedBrand} · {exp.storeProduct.detectedModel}</div>
                <div className="mt-1 text-[18px] font-semibold">{exp.storeProduct.name}</div>
              </div>
              {order.length ? order.map((k) => (
                <div key={k} className="border-b border-line px-6 py-5 last:border-0">
                  <div className="mb-2 text-[14px] font-semibold" style={{ color: theme.primaryColor }}>{byKey[k]?.name ?? k}</div>
                  <div className="text-[12.5px] text-muted">Bu modül yalnızca kaynaklı ve doğrulanmış bilgilerle doldurulur. {byKey[k]?.reason}</div>
                </div>
              )) : <div className="px-6 py-10 text-center text-[13px] text-muted">Eklenmiş modül yok.</div>}
              <div className="px-6 py-4">
                <span className={clsx('inline-block px-4 py-2 text-[13px] font-medium text-white', theme.buttonStyle === 'pill' ? 'rounded-full' : theme.buttonStyle === 'square' ? 'rounded-none' : 'rounded-lg')} style={{ background: theme.primaryColor }}>Ürüne dön</span>
              </div>
            </div>
          </div>
        </Card>
      </div>
      <div className="mt-4 text-[12px] text-muted">Herkese açık bağlantı kimliği: <Badge>{exp.publicSlug}</Badge></div>
    </>
  );
}
