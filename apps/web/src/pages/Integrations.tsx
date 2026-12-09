import { useState } from 'react';
import { Link } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plug, Plus } from 'lucide-react';
import { ApiError, del, get, post } from '../lib/api';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { Badge, Button, Card, CardHeader, Empty, Field, Input, Modal, PageHeader, StatusBadge, Table, Td, Th } from '../components/ui';
import { fmtNum, relTime } from '../lib/format';
import { STORE_STATUS } from '../lib/labels';
import type { Store } from '../lib/types';
import { AddStoreModal } from './Ideasoft';
import { ModuleStatus } from './Studio';

export function StoresPage() {
  const { stores, can } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const [adding, setAdding] = useState(false);
  const [deleting, setDeleting] = useState<Store | null>(null);
  const [confirm, setConfirm] = useState('');
  const disconnect = useMutation({
    mutationFn: (id: string) => post(`/stores/${id}/disconnect`),
    onSuccess: () => { toast('ok', 'Bağlantı kesildi; erişim anahtarları silindi.'); qc.invalidateQueries({ queryKey: ['stores'] }); },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const remove = useMutation({
    mutationFn: () => del(`/stores/${deleting!.id}`, { confirmDomain: confirm }),
    onSuccess: () => { toast('ok', 'Mağaza ve PX Engine içindeki ürün kopyaları silindi. Mağazanızdaki veriler etkilenmedi.'); setDeleting(null); setConfirm(''); qc.invalidateQueries(); },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const manage = can(['OWNER', 'ADMIN']);
  return (
    <>
      <PageHeader title="Mağazalarım" description="Bağlı e-ticaret mağazaları. Her mağazanın verileri, anahtarları ve ortamı (test/canlı) birbirinden ayrı tutulur." actions={manage && <Button variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>Mağaza ekle</Button>} />
      <Card pad={false}>
        {stores.length ? (
          <Table>
            <thead><tr><Th>Mağaza</Th><Th>Platform</Th><Th>Ortam</Th><Th>Durum</Th><Th>Erişim</Th><Th className="text-right">Ürün</Th><Th>Son senkron</Th><Th /></tr></thead>
            <tbody>
              {stores.map((s) => (
                <tr key={s.id} className="group">
                  <Td><div className="font-medium">{s.name}</div><div className="text-[12px] text-muted">{s.domain}</div></Td>
                  <Td>IdeaSoft</Td>
                  <Td><Badge tone={s.environment === 'LIVE' ? 'bad' : 'neutral'}>{s.environment === 'LIVE' ? 'Canlı' : 'Test'}</Badge></Td>
                  <Td><StatusBadge map={STORE_STATUS} value={s.status} /></Td>
                  <Td><Badge tone="ok">{s.accessMode === 'READ_ONLY' ? 'Salt okunur' : 'Okuma+yazma'}</Badge></Td>
                  <Td className="tnum text-right">{fmtNum(s.productCount)}</Td>
                  <Td className="text-muted">{relTime(s.lastSyncAt)}</Td>
                  <Td className="text-right">
                    <div className="flex justify-end gap-1">
                      <Link to={`/integrations/ideasoft?store=${s.id}`}><Button size="sm">Yönet</Button></Link>
                      {manage && s.credentials.hasAccessToken && <Button size="sm" variant="ghost" onClick={() => disconnect.mutate(s.id)}>Bağlantıyı kes</Button>}
                      {manage && <Button size="sm" variant="ghost" className="text-bad" onClick={() => setDeleting(s)}>Sil</Button>}
                    </div>
                  </Td>
                </tr>
              ))}
            </tbody>
          </Table>
        ) : <Empty icon={<Plug className="size-5" />} title="Bağlı mağaza yok" action={manage && <Button variant="primary" onClick={() => setAdding(true)}>Mağaza ekle</Button>} />}
      </Card>
      <AddStoreModal open={adding} onClose={() => setAdding(false)} />
      <Modal
        open={!!deleting}
        onClose={() => setDeleting(null)}
        title="Mağazayı sil"
        description="PX Engine içindeki ürün kopyaları, senkronizasyon geçmişi ve anahtarlar silinir. IdeaSoft mağazanızdaki hiçbir veri değiştirilmez."
        footer={<><Button onClick={() => setDeleting(null)}>Vazgeç</Button><Button variant="danger" disabled={confirm !== deleting?.domain} loading={remove.isPending} onClick={() => remove.mutate()}>Kalıcı olarak sil</Button></>}
      >
        <Field label={`Onay için alan adını yazın: ${deleting?.domain}`}><Input value={confirm} onChange={(e) => setConfirm(e.target.value)} /></Field>
      </Modal>
    </>
  );
}

export function ApiPage() {
  return (
    <ModuleStatus
      title="API Yönetimi"
      description="Kendi sistemlerinizden PX Engine verilerine erişmek için firma bazlı API anahtarları."
      phase="Aşama 7"
      requirements={[{ label: 'Business veya Enterprise planı', met: false }, { label: 'Herkese açık API sürümü (v1) yayını', met: false }]}
      capabilities={['Kapsam (scope) bazlı anahtarlar', 'Anahtarlar yalnızca bir kez gösterilir, özet olarak saklanır', 'Anahtar başına oran sınırı ve denetim kaydı']}
    />
  );
}

export function SdkPage() {
  return (
    <ModuleStatus
      title="JavaScript SDK"
      description="Mağaza ürün sayfasına 'Ürünü keşfet' butonu ve deneyim penceresi ekleyen hafif betik."
      phase="Aşama 7"
      requirements={[
        { label: 'Yayınlanmış en az bir deneyim', met: false },
        { label: 'Mağaza temasına betik ekleme izni', met: false, detail: 'IdeaSoft tema düzenleme veya script ekleme yetkisi ayrıca onaylanmalı.' },
      ]}
      capabilities={['Herkese açık uç nokta: /public/experiences/:slug (yalnızca yayınlanmış ve doğrulanmış veri)', 'Ürün eşleştirmesi mağaza ürün ID ile', 'Etkileşim ölçümü (görüntülenme, 3D, teknik özellik, AI soruları)', 'Mağaza sayfasındaki mevcut içerik değiştirilmez']}
    />
  );
}

export function WebhooksPage() {
  return (
    <ModuleStatus
      title="Webhook Yönetimi"
      description="Ürün değişikliklerinin anında alınması ve PX Engine olaylarının sistemlerinize iletilmesi."
      phase="Aşama 7"
      requirements={[
        { label: 'IdeaSoft webhook desteğinin ve kapsamının doğrulanması', met: false, detail: 'Doğrulanana kadar değişiklikler zamanlanmış senkronizasyonla (24 saatte bir) takip edilir.' },
        { label: 'İmzalı (HMAC) giden webhook altyapısı', met: false },
      ]}
      capabilities={['Gelen: ürün oluşturma/güncelleme olayları', 'Giden: senkronizasyon tamamlandı, eşleşme bekliyor, deneyim yayınlandı', 'Yeniden deneme ve teslimat kaydı']}
    />
  );
}

interface Health { ok: boolean; database: boolean; redis: boolean; jobMode: 'queue' | 'in-process'; encryptionConfigured: boolean; workers: number; sourcesActive: number; sourcesTotal: number; aiConfigured: boolean }

export function IntegrationStatusPage() {
  const h = useQuery({ queryKey: ['health'], queryFn: () => get<Health>('/health'), refetchInterval: 15_000 });
  const { stores } = useSession();
  const rows: Array<[string, boolean | 'warn', string]> = h.data ? [
    ['PostgreSQL', h.data.database, h.data.database ? 'Çalışıyor' : 'Erişilemiyor'],
    ...(h.data.jobMode === 'in-process'
      ? [['Arka plan işleri', 'warn', 'Süreç içinde (Redis tanımlı değil) — yeniden başlatmada yarım kalan iş başarısız işaretlenir'] as [string, 'warn', string]]
      : [
          ['Redis kuyruğu', h.data.redis, h.data.redis ? 'Çalışıyor' : 'Erişilemiyor'] as [string, boolean, string],
          ['Arka plan işçisi', h.data.workers > 0, h.data.workers > 0 ? `${h.data.workers} işçi` : 'Çalışmıyor — senkronizasyonlar kuyrukta bekler'] as [string, boolean, string],
        ]),
    ['Şifreleme anahtarı', h.data.encryptionConfigured ? true : 'warn', h.data.encryptionConfigured ? 'Tanımlı' : 'Tanımlı değil — mağaza API bilgileri kaydedilemez'],
    ['Veri kaynakları', h.data.sourcesActive > 0 ? true : 'warn', `${h.data.sourcesActive}/${h.data.sourcesTotal} etkin`],
    ['AI servisi', h.data.aiConfigured ? true : 'warn', h.data.aiConfigured ? 'Yapılandırıldı' : 'Yapılandırılmadı'],
    ...stores.map((s): [string, boolean | 'warn', string] => [`${s.name} (${s.environment === 'LIVE' ? 'canlı' : 'test'})`, s.status === 'CONNECTED' ? true : s.status === 'ERROR' ? false : 'warn', `${STORE_STATUS[s.status]?.label}${s.lastErrorCode ? ` · ${s.lastErrorCode}` : ''}`]),
  ] : [];
  return (
    <>
      <PageHeader title="Entegrasyon Durumu" description="Altyapı bileşenlerinin ve mağaza bağlantılarının canlı durumu." />
      <Card pad={false}>
        <CardHeader title="Bileşenler" />
        {rows.map(([n, ok, d]) => (
          <div key={n} className="flex items-center justify-between border-b border-line px-5 py-3 last:border-0">
            <span className="text-[13px] font-medium">{n}</span>
            <Badge tone={ok === true ? 'ok' : ok === 'warn' ? 'warn' : 'bad'} dot>{d}</Badge>
          </div>
        ))}
      </Card>
    </>
  );
}
