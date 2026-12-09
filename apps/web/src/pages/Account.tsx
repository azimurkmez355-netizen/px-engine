import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, UserPlus } from 'lucide-react';
import { ApiError, del, get, patch, post } from '../lib/api';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import { Badge, Button, Callout, Card, CardHeader, Field, Input, KV, Loading, Modal, PageHeader, Select, Table, Td, Th, clsx } from '../components/ui';
import { fmtDate, fmtDateTime, fmtNum, relTime } from '../lib/format';
import { ROLE } from '../lib/labels';
import type { Role } from '../lib/types';
import { CopyField } from './Ideasoft';

export function CompanyPage() {
  const { can, refresh } = useSession();
  const toast = useToast();
  const org = useQuery({ queryKey: ['org'], queryFn: () => get<{ id: string; name: string; slug: string; createdAt: string }>('/org') });
  const [name, setName] = useState('');
  useEffect(() => { if (org.data) setName(org.data.name); }, [org.data]);
  const save = useMutation({ mutationFn: () => patch('/org', { name }), onSuccess: async () => { toast('ok', 'Kaydedildi.'); await refresh(); }, onError: (e: ApiError) => toast('bad', e.message) });
  if (!org.data) return <Loading />;
  return (
    <>
      <PageHeader title="Firma Ayarları" />
      <Card pad={false} className="max-w-2xl">
        <CardHeader title="Firma bilgileri" />
        <form className="space-y-4 px-5 py-4" onSubmit={(e) => { e.preventDefault(); save.mutate(); }}>
          <Field label="Firma adı"><Input value={name} disabled={!can(['OWNER', 'ADMIN'])} onChange={(e) => setName(e.target.value)} /></Field>
          <KV items={[['Firma kimliği', <span className="font-mono text-[12px]">{org.data.slug}</span>], ['Oluşturulma', fmtDate(org.data.createdAt)]]} />
          {can(['OWNER', 'ADMIN']) && <Button variant="primary" type="submit" loading={save.isPending}>Kaydet</Button>}
        </form>
      </Card>
    </>
  );
}

interface Members {
  members: Array<{ id: string; role: Role; createdAt: string; user: { id: string; name: string; email: string; lastLoginAt: string | null } }>;
  invitations: Array<{ id: string; email: string; role: Role; expiresAt: string }>;
}

const ROLE_DESC: Record<Role, string> = {
  OWNER: 'Tüm yetkiler, faturalandırma ve mağaza yazma onayı',
  ADMIN: 'Mağazalar, kullanıcılar, yayınlama',
  EDITOR: 'Ürünler, eşleştirme ve deneyim düzenleme',
  ANALYST: 'Salt okuma ve analitik',
};

export function UsersPage() {
  const { can, me } = useSession();
  const qc = useQueryClient();
  const toast = useToast();
  const q = useQuery({ queryKey: ['members'], queryFn: () => get<Members>('/org/members') });
  const [open, setOpen] = useState(false);
  const [inv, setInv] = useState({ email: '', role: 'EDITOR' as Role });
  const [link, setLink] = useState<string | null>(null);
  const invite = useMutation({
    mutationFn: () => post<{ inviteUrl: string }>('/org/invitations', inv),
    onSuccess: (r) => { setLink(r.inviteUrl); qc.invalidateQueries({ queryKey: ['members'] }); },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const changeRole = useMutation({
    mutationFn: ({ id, role }: { id: string; role: Role }) => patch(`/org/members/${id}`, { role }),
    onSuccess: () => { toast('ok', 'Rol güncellendi.'); qc.invalidateQueries({ queryKey: ['members'] }); },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const remove = useMutation({
    mutationFn: (id: string) => del(`/org/members/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['members'] }),
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const revoke = useMutation({ mutationFn: (id: string) => del(`/org/invitations/${id}`), onSuccess: () => qc.invalidateQueries({ queryKey: ['members'] }) });
  const manage = can(['OWNER', 'ADMIN']);
  return (
    <>
      <PageHeader title="Kullanıcılar ve Roller" actions={manage && <Button variant="primary" icon={<UserPlus className="size-3.5" />} onClick={() => { setLink(null); setOpen(true); }}>Kullanıcı davet et</Button>} />
      <div className="mb-6 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {(Object.keys(ROLE_DESC) as Role[]).map((r) => (
          <div key={r} className="rounded-xl border border-line bg-surface px-4 py-3"><div className="text-[13px] font-semibold">{ROLE[r]}</div><div className="mt-0.5 text-[12px] text-muted">{ROLE_DESC[r]}</div></div>
        ))}
      </div>
      <Card pad={false}>
        {q.isLoading ? <Loading /> : (
          <Table>
            <thead><tr><Th>Kullanıcı</Th><Th>Rol</Th><Th>Son giriş</Th><Th>Katılım</Th><Th /></tr></thead>
            <tbody>
              {q.data?.members.map((m) => (
                <tr key={m.id} className="group">
                  <Td><div className="font-medium">{m.user.name}{m.user.id === me?.user.id && <span className="ml-1.5 text-[12px] text-muted">(siz)</span>}</div><div className="text-[12px] text-muted">{m.user.email}</div></Td>
                  <Td>
                    {manage && m.user.id !== me?.user.id ? (
                      <Select value={m.role} onChange={(e) => changeRole.mutate({ id: m.id, role: e.target.value as Role })}>
                        {(Object.keys(ROLE) as Role[]).map((r) => <option key={r} value={r}>{ROLE[r]}</option>)}
                      </Select>
                    ) : <Badge>{ROLE[m.role]}</Badge>}
                  </Td>
                  <Td className="text-muted">{relTime(m.user.lastLoginAt)}</Td>
                  <Td className="text-muted">{fmtDate(m.createdAt)}</Td>
                  <Td className="text-right">{manage && m.user.id !== me?.user.id && <Button size="sm" variant="ghost" className="text-bad" onClick={() => remove.mutate(m.id)}>Çıkar</Button>}</Td>
                </tr>
              ))}
              {q.data?.invitations.map((i) => (
                <tr key={i.id} className="group bg-[#fafbfc]">
                  <Td><div className="font-medium">{i.email}</div><div className="text-[12px] text-muted">Davet bekleniyor · {fmtDate(i.expiresAt)} tarihine kadar</div></Td>
                  <Td><Badge tone="warn">{ROLE[i.role]}</Badge></Td><Td /><Td />
                  <Td className="text-right">{manage && <Button size="sm" variant="ghost" onClick={() => revoke.mutate(i.id)}>İptal et</Button>}</Td>
                </tr>
              ))}
            </tbody>
          </Table>
        )}
      </Card>
      <Modal open={open} onClose={() => setOpen(false)} title="Kullanıcı davet et" footer={!link && <><Button onClick={() => setOpen(false)}>Vazgeç</Button><Button variant="primary" loading={invite.isPending} onClick={() => invite.mutate()}>Davet oluştur</Button></>}>
        {link ? (
          <div className="space-y-3">
            <Callout tone="warn">E-posta gönderim servisi henüz yapılandırılmadı. Bu davet bağlantısını kişiyle güvenli bir kanaldan paylaşın; bağlantı yalnızca şimdi gösterilir ve 7 gün geçerlidir.</Callout>
            <CopyField value={link} />
          </div>
        ) : (
          <div className="space-y-4">
            <Field label="E-posta"><Input type="email" value={inv.email} onChange={(e) => setInv({ ...inv, email: e.target.value })} /></Field>
            <Field label="Rol">
              <Select className="w-full" value={inv.role} onChange={(e) => setInv({ ...inv, role: e.target.value as Role })}>
                {(['ADMIN', 'EDITOR', 'ANALYST'] as Role[]).map((r) => <option key={r} value={r}>{ROLE[r]} — {ROLE_DESC[r]}</option>)}
              </Select>
            </Field>
          </div>
        )}
      </Modal>
    </>
  );
}

interface Plan { id: string; code: string; name: string; description: string; priceMonthly: string | null; currency: string; limits: Record<string, number | null>; features: string[] }
interface Billing { subscription: null | { status: string; currentPeriodEnd: string | null; plan: Plan }; usage: { products: number; stores: number; users: number; aiQuestions: number }; paymentProvider: string }

const LIMIT_LABEL: Record<string, string> = { maxProducts: 'Ürün', maxStores: 'Mağaza', maxUsers: 'Kullanıcı', aiQuestionsPerMonth: 'AI sorusu / ay' };
const FEATURE_LABEL: Record<string, string> = { advisor: 'AI ürün danışmanı', tech_lab: 'Teknik laboratuvar', compare: 'Model karşılaştırma', model_3d: '3D model görüntüleme', ar: 'Artırılmış gerçeklik', api: 'API erişimi', advanced_analytics: 'Gelişmiş analitik', sso: 'Tek oturum açma (SSO)', custom_integration: 'Özel entegrasyon' };
const SUB_STATUS: Record<string, string> = { TRIALING: 'Deneme', ACTIVE: 'Aktif', PAST_DUE: 'Ödeme gecikmiş', CANCELED: 'İptal', NONE: 'Yok' };

export function BillingPage() {
  const plans = useQuery({ queryKey: ['plans'], queryFn: () => get<Plan[]>('/plans') });
  const b = useQuery({ queryKey: ['billing'], queryFn: () => get<Billing>('/billing/subscription') });
  if (!plans.data || !b.data) return <Loading />;
  const cur = b.data.subscription?.plan;
  const usageOf: Record<string, number> = { maxProducts: b.data.usage.products, maxStores: b.data.usage.stores, maxUsers: b.data.usage.users, aiQuestionsPerMonth: b.data.usage.aiQuestions };
  return (
    <>
      <PageHeader title="Abonelik ve Faturalandırma" description="Plan tanımları, limitler ve fiyatlar veritabanından yönetilir." />
      <div className="mb-6"><Callout tone="info">Ödeme sağlayıcısı henüz entegre edilmedi. Plan değişiklikleri ve faturalandırma şu an PX Engine ekibi tarafından yönetilir.</Callout></div>
      {cur && (
        <Card pad={false} className="mb-6">
          <CardHeader title={`Mevcut plan: ${cur.name}`} actions={<Badge tone="accent" dot>{SUB_STATUS[b.data.subscription!.status]}</Badge>} />
          <div className="grid grid-cols-2 gap-6 px-5 py-4 md:grid-cols-4">
            {Object.entries(cur.limits).map(([k, v]) => (
              <div key={k}>
                <div className="text-[12.5px] text-muted">{LIMIT_LABEL[k] ?? k}</div>
                <div className="tnum mt-1 text-[18px] font-semibold">{fmtNum(usageOf[k] ?? 0)} <span className="text-[13px] font-normal text-muted">/ {v === null ? 'sınırsız' : fmtNum(v)}</span></div>
              </div>
            ))}
          </div>
        </Card>
      )}
      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plans.data.map((p) => (
          <div key={p.id} className={clsx('flex flex-col rounded-xl border bg-surface p-5 shadow-card', p.id === cur?.id ? 'border-accent ring-1 ring-accent' : 'border-line')}>
            <div className="flex items-center justify-between"><span className="text-[15px] font-semibold">{p.name}</span>{p.id === cur?.id && <Badge tone="accent">Mevcut</Badge>}</div>
            <div className="mt-2 text-[20px] font-semibold">{p.priceMonthly ? `${p.priceMonthly} ${p.currency}` : <span className="text-[14px] font-medium text-muted">Fiyat için iletişime geçin</span>}</div>
            <p className="mt-2 text-[12.5px] leading-relaxed text-muted">{p.description}</p>
            <ul className="mt-4 space-y-1.5 text-[12.5px]">
              {Object.entries(p.limits).map(([k, v]) => <li key={k} className="flex gap-2"><Check className="mt-0.5 size-3.5 text-ok" />{v === null ? 'Sınırsız' : fmtNum(v)} {LIMIT_LABEL[k]?.toLocaleLowerCase('tr')}</li>)}
              {p.features.map((f) => <li key={f} className="flex gap-2"><Check className="mt-0.5 size-3.5 text-accent" />{FEATURE_LABEL[f] ?? f}</li>)}
            </ul>
          </div>
        ))}
      </div>
    </>
  );
}

export function SecurityPage() {
  const toast = useToast();
  const sessions = useQuery({ queryKey: ['sessions'], queryFn: () => get<Array<{ id: string; ip: string | null; userAgent: string | null; createdAt: string; current: boolean }>>('/auth/sessions') });
  const [f, setF] = useState({ currentPassword: '', newPassword: '' });
  const change = useMutation({
    mutationFn: () => post('/auth/change-password', f),
    onSuccess: () => { toast('ok', 'Şifre değiştirildi. Diğer oturumlar kapatıldı.'); setF({ currentPassword: '', newPassword: '' }); sessions.refetch(); },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  return (
    <>
      <PageHeader title="Güvenlik" />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card pad={false}>
          <CardHeader title="Şifre değiştir" />
          <form className="space-y-4 px-5 py-4" onSubmit={(e) => { e.preventDefault(); change.mutate(); }}>
            <Field label="Mevcut şifre"><Input type="password" autoComplete="current-password" value={f.currentPassword} onChange={(e) => setF({ ...f, currentPassword: e.target.value })} /></Field>
            <Field label="Yeni şifre" hint="En az 10 karakter."><Input type="password" autoComplete="new-password" value={f.newPassword} onChange={(e) => setF({ ...f, newPassword: e.target.value })} /></Field>
            <Button variant="primary" type="submit" loading={change.isPending}>Şifreyi değiştir</Button>
          </form>
        </Card>
        <Card pad={false}>
          <CardHeader title="Aktif oturumlar" />
          {sessions.data?.map((s) => (
            <div key={s.id} className="border-b border-line px-5 py-3 last:border-0">
              <div className="flex items-center gap-2 text-[13px]"><span className="truncate">{s.userAgent ?? 'Bilinmeyen cihaz'}</span>{s.current && <Badge tone="ok">Bu oturum</Badge>}</div>
              <div className="text-[12px] text-muted">{s.ip ?? '—'} · {fmtDateTime(s.createdAt)}</div>
            </div>
          ))}
        </Card>
        <Card pad={false} className="xl:col-span-2">
          <CardHeader title="Platform güvenlik önlemleri" />
          <ul className="grid gap-x-8 gap-y-2 px-5 py-4 text-[12.5px] text-ink-2 md:grid-cols-2">
            {[
              'Şifreler Argon2id ile özetlenir',
              'Oturum çerezleri HttpOnly, SameSite=Lax; belirteçler veritabanında HMAC özeti olarak tutulur',
              'Durum değiştiren isteklerde CSRF başlık doğrulaması',
              'Mağaza API anahtarları AES-256-GCM ile şifreli; istemciye ve loglara yazılmaz',
              'Her sorgu firma kimliğiyle kapsamlanır (kiracı izolasyonu)',
              'Mağaza alan adlarında SSRF koruması (özel ağ adresleri engellenir)',
              'Giriş ve genel API için oran sınırlama',
              'Tüm kritik işlemler denetim kaydına yazılır',
            ].map((t) => <li key={t} className="flex gap-2"><Check className="mt-0.5 size-3.5 shrink-0 text-ok" />{t}</li>)}
          </ul>
        </Card>
      </div>
    </>
  );
}

export function HelpPage() {
  return (
    <>
      <PageHeader title="Yardım ve Destek" />
      <div className="grid gap-6 lg:grid-cols-2">
        <Card pad={false}>
          <CardHeader title="IdeaSoft bağlantısı nasıl kurulur?" />
          <ol className="list-decimal space-y-2 px-9 py-4 text-[13px] leading-relaxed text-ink-2">
            <li>Entegrasyonlar › IdeaSoft sayfasında mağazayı ekleyin (önce Test ortamı önerilir).</li>
            <li>IdeaSoft yönetim panelinde bir API uygulaması oluşturun; PX Engine'in gösterdiği dönüş adresini girin.</li>
            <li>Uygulamaya yalnızca ürün, marka ve kategori <b>okuma</b> izinleri verin.</li>
            <li>Client ID ve Client Secret'ı girip “Kaydet ve test et”e basın. Bilgiler zaten kayıtlıysa “Bağlantıyı test et”i kullanın. IdeaSoft onay isterse test dönüşte otomatik devam eder.</li>
            <li>Bağlantı testi başarılı olduktan sonra ilk senkronizasyonu başlatın.</li>
          </ol>
        </Card>
        <Card pad={false}>
          <CardHeader title="Doğrulama seviyeleri" />
          <ol className="list-decimal space-y-2 px-9 py-4 text-[13px] leading-relaxed text-ink-2">
            <li><b>Üreticinin resmî kaynağı</b> — deneyim modüllerinde kullanılır.</li>
            <li><b>Güvenilir ve izinli veri sağlayıcısı</b> — deneyim modüllerinde kullanılır.</li>
            <li><b>AI tahmini</b> — yalnızca iç analizde; müşteriye doğrulanmış gibi gösterilmez.</li>
            <li><b>Bilinmeyen</b> — gösterilmez.</li>
          </ol>
        </Card>
      </div>
    </>
  );
}
