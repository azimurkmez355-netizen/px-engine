import { useEffect, useState } from 'react';
import { useSearchParams } from 'react-router';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Copy, ExternalLink, KeyRound, Lock, Plug, Plus, RefreshCw, ShieldCheck, Zap, Ban } from 'lucide-react';
import { ApiError, get, post, put } from '../lib/api';
import { useSession } from '../lib/session';
import { useToast } from '../lib/toast';
import {
  Badge, Button, Callout, Card, CardHeader, Empty, Field, Input, KV, Loading, Modal, Mono, PageHeader, ProgressBar, Select, StatusBadge,
  Table, Td, Th, clsx,
} from '../components/ui';
import { duration, fmtDateTime, fmtNum, relTime } from '../lib/format';
import { IDEASOFT_RESULT, RUN_STATUS, STORE_STATUS } from '../lib/labels';
import type { Store, SyncRun } from '../lib/types';

interface Info {
  redirectUri: string;
  encryptionConfigured: boolean;
  requestedAccess: string;
  endpoints: { authorize: string; token: string; products: string; pageSize: number; minRequestIntervalMs: number };
  endpointVerification: string;
}

export function CopyField({ value }: { value: string }) {
  const [ok, setOk] = useState(false);
  return (
    <div className="flex items-center gap-2 rounded-lg border border-line bg-subtle px-3 py-2">
      <code className="min-w-0 flex-1 truncate font-mono text-[12px] text-ink-2">{value}</code>
      <button
        type="button"
        className="shrink-0 rounded p-1 text-muted hover:bg-surface hover:text-ink"
        onClick={async () => { await navigator.clipboard.writeText(value); setOk(true); setTimeout(() => setOk(false), 1500); }}
        aria-label="Kopyala"
      >
        {ok ? <Check className="size-3.5 text-ok" /> : <Copy className="size-3.5" />}
      </button>
    </div>
  );
}

export function AddStoreModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { setStoreId } = useSession();
  const [f, setF] = useState({ name: 'UstaPazar', domain: 'www.ustapazar.com', environment: 'TEST' });
  const [err, setErr] = useState<string | null>(null);
  const m = useMutation({
    mutationFn: () => post<Store>('/stores', { ...f, platform: 'IDEASOFT' }),
    onSuccess: (s) => {
      qc.invalidateQueries({ queryKey: ['stores'] });
      toast('ok', `${s.name} eklendi. Şimdi API bilgilerini girin.`);
      setStoreId(s.id);
      onClose();
    },
    onError: (e: ApiError) => setErr(e.message),
  });
  return (
    <Modal
      open={open}
      onClose={onClose}
      title="IdeaSoft mağazası ekle"
      description="Mağaza ekleme hiçbir bağlantı kurmaz. Bağlantı, API bilgileri girilip mağaza panelinden yetki verildiğinde kurulur."
      footer={<><Button onClick={onClose}>Vazgeç</Button><Button variant="primary" loading={m.isPending} onClick={() => m.mutate()}>Mağazayı ekle</Button></>}
    >
      <div className="space-y-4">
        {err && <Callout tone="bad">{err}</Callout>}
        <Field label="Mağaza adı"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Mağaza alan adı" hint="IdeaSoft mağazanızın adresi. Şema (https://) gerekmez."><Input value={f.domain} onChange={(e) => setF({ ...f, domain: e.target.value })} /></Field>
        <Field label="Ortam" hint="Test ve canlı ortamlar ayrı kayıtlar, ayrı anahtarlar ve ayrı ürün verileriyle tutulur.">
          <Select className="w-full" value={f.environment} onChange={(e) => setF({ ...f, environment: e.target.value })}>
            <option value="TEST">Test</option>
            <option value="LIVE">Canlı</option>
          </Select>
        </Field>
      </div>
    </Modal>
  );
}

function Step({ n, title, state, children }: { n: number; title: string; state: 'done' | 'current' | 'todo' | 'error'; children?: React.ReactNode }) {
  return (
    <div className="relative flex gap-4 pb-6 last:pb-0">
      <div className="absolute bottom-0 left-[13px] top-7 w-px bg-line [div:last-child>&]:hidden" />
      <div
        className={clsx(
          'relative z-10 grid size-[27px] shrink-0 place-items-center rounded-full text-[12px] font-semibold ring-1',
          state === 'done' && 'bg-ok text-white ring-ok',
          state === 'current' && 'bg-accent text-white ring-accent',
          state === 'todo' && 'bg-surface text-muted ring-line-strong',
          state === 'error' && 'bg-bad text-white ring-bad',
        )}
      >
        {state === 'done' ? <Check className="size-3.5" /> : n}
      </div>
      <div className="min-w-0 flex-1 pt-0.5">
        <div className={clsx('text-[13.5px] font-semibold', state === 'todo' ? 'text-muted' : 'text-ink')}>{title}</div>
        {children && <div className="mt-2">{children}</div>}
      </div>
    </div>
  );
}

function CredentialsForm({ store, onDone }: { store: Store; onDone: () => void }) {
  const qc = useQueryClient();
  const toast = useToast();
  const [f, setF] = useState({ clientId: '', clientSecret: '' });
  const m = useMutation({
    mutationFn: () => put(`/stores/${store.id}/credentials`, f),
    onSuccess: () => {
      setF({ clientId: '', clientSecret: '' });
      qc.invalidateQueries({ queryKey: ['stores'] });
      toast('ok', 'API bilgileri şifrelenerek kaydedildi.');
      onDone();
    },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  return (
    <form className="grid max-w-xl gap-3" onSubmit={(e) => { e.preventDefault(); m.mutate(); }}>
      <Field label="Client ID"><Input autoComplete="off" required value={f.clientId} onChange={(e) => setF({ ...f, clientId: e.target.value })} /></Field>
      <Field label="Client Secret" hint="Sunucuda AES-256-GCM ile şifrelenir; bir daha görüntülenmez, loglara yazılmaz."><Input type="password" autoComplete="new-password" required value={f.clientSecret} onChange={(e) => setF({ ...f, clientSecret: e.target.value })} /></Field>
      <div><Button type="submit" variant="primary" loading={m.isPending} icon={<Lock className="size-3.5" />}>Güvenli kaydet</Button></div>
    </form>
  );
}

function RunDetail({ id, onClose }: { id: string | null; onClose: () => void }) {
  const q = useQuery({ queryKey: ['run', id], queryFn: () => get<SyncRun>(`/sync-runs/${id}`), enabled: !!id });
  const r = q.data;
  return (
    <Modal open={!!id} onClose={onClose} title="Senkronizasyon ayrıntısı" wide>
      {!r ? <Loading /> : (
        <div className="space-y-4">
          <KV items={[
            ['Durum', <StatusBadge map={RUN_STATUS} value={r.status} />],
            ['Başlangıç', fmtDateTime(r.startedAt)],
            ['Süre', duration(r.startedAt, r.finishedAt)],
            ['Okunan sayfa', fmtNum(r.pagesFetched)],
            ['API toplam kayıt', r.totalReported === null ? 'API bildirmedi' : fmtNum(r.totalReported)],
            ['Yeni / Güncellenen / Değişmeyen', `${fmtNum(r.created)} / ${fmtNum(r.updated)} / ${fmtNum(r.unchanged)}`],
            ['Kaynakta bulunmayan (işaretlendi)', fmtNum(r.markedMissing)],
            ['Hatalı kayıt', fmtNum(r.failed)],
          ]} />
          {r.errorMessage && <Callout tone="bad" title={r.errorCode ?? 'Hata'}>{r.errorMessage}</Callout>}
          {!!r.errors?.length && (
            <div className="max-h-60 overflow-y-auto rounded-lg border border-line">
              {r.errors.map((e) => (
                <div key={e.id} className="border-b border-line px-3 py-2 text-[12.5px] last:border-0">
                  <Mono>#{e.externalId ?? '?'}</Mono> <span className="text-ink-2">{e.message}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Modal>
  );
}

function StorePanel({ store, info }: { store: Store; info: Info | undefined }) {
  const qc = useQueryClient();
  const toast = useToast();
  const { can } = useSession();
  const manage = can(['OWNER', 'ADMIN']);
  const [editCreds, setEditCreds] = useState(false);
  const [runId, setRunId] = useState<string | null>(null);
  const runs = useQuery({
    queryKey: ['runs', store.id],
    queryFn: () => get<SyncRun[]>(`/stores/${store.id}/sync-runs`),
    refetchInterval: (q) => (q.state.data?.some((r) => r.status === 'RUNNING' || r.status === 'QUEUED') ? 2000 : false),
  });
  const active = runs.data?.find((r) => r.status === 'RUNNING' || r.status === 'QUEUED');
  useEffect(() => {
    if (!active) qc.invalidateQueries({ queryKey: ['stores'] });
  }, [active, qc]);

  const authorize = useMutation({
    mutationFn: () => post<{ authorizeUrl: string }>(`/stores/${store.id}/oauth/start`),
    onSuccess: (r) => { window.location.href = r.authorizeUrl; },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const test = useMutation({
    mutationFn: () => post<{ ok: boolean; latencyMs: number; totalReported: number | null; sampleFields: string[] }>(`/stores/${store.id}/test`),
    onSuccess: (r) => { toast('ok', `Bağlantı başarılı (${r.latencyMs} ms).`); qc.invalidateQueries({ queryKey: ['stores'] }); },
    onError: (e: ApiError) => { toast('bad', e.message); qc.invalidateQueries({ queryKey: ['stores'] }); },
  });
  const sync = useMutation({
    mutationFn: () => post<SyncRun>(`/stores/${store.id}/sync`),
    onSuccess: () => { toast('ok', 'Senkronizasyon kuyruğa alındı.'); qc.invalidateQueries({ queryKey: ['runs', store.id] }); },
    onError: (e: ApiError) => toast('bad', e.message),
  });
  const cancel = useMutation({
    mutationFn: (id: string) => post(`/sync-runs/${id}/cancel`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['runs', store.id] }),
  });

  const hasCreds = store.credentials.hasClientCredentials;
  const authorized = store.credentials.hasAccessToken;
  const connected = store.status === 'CONNECTED';
  const synced = !!store.lastSyncAt;

  return (
    <div className="grid gap-6 xl:grid-cols-[1fr_360px]">
      <div className="space-y-6">
        {store.status === 'ERROR' && store.lastErrorMessage && (
          <Callout tone="bad" title={`Bağlantı hatası · ${store.lastErrorCode}`}>
            {store.lastErrorMessage} <span className="text-muted">({relTime(store.lastErrorAt)})</span>
          </Callout>
        )}

        <Card pad={false}>
          <CardHeader
            title="Bağlantı kurulumu"
            description="Her adım gerçek API çağrısıyla doğrulanır. Bağlantı başarılı görünmeden önce mağazadan bir ürün okunur."
          />
          <div className="px-5 py-5">
            <Step n={1} title="Mağaza kaydı" state="done">
              <div className="text-[12.5px] text-muted">{store.domain} · {store.environment === 'LIVE' ? 'Canlı ortam' : 'Test ortamı'}</div>
            </Step>

            <Step n={2} title="IdeaSoft API uygulama bilgileri" state={hasCreds && !editCreds ? 'done' : 'current'}>
              {hasCreds && !editCreds ? (
                <div className="flex flex-wrap items-center gap-3 text-[12.5px] text-muted">
                  <span>Client ID <Mono>{store.credentials.clientIdMasked}</Mono> · şifreli saklanıyor</span>
                  {manage && <Button size="sm" variant="ghost" onClick={() => setEditCreds(true)}>Değiştir</Button>}
                </div>
              ) : manage ? (
                <div className="space-y-3">
                  <p className="text-[12.5px] leading-relaxed text-muted">
                    IdeaSoft yönetim panelinde bir API uygulaması oluşturun, aşağıdaki dönüş adresini (redirect URI) girin ve yalnızca <b>okuma</b> izinlerini verin.
                  </p>
                  {info && <Field label="Dönüş adresi (Redirect URI)"><CopyField value={info.redirectUri} /></Field>}
                  {info && !info.encryptionConfigured ? (
                    <Callout tone="warn" title="Sunucuda şifreleme anahtarı tanımlı değil">
                      API bilgileri şifrelenmeden saklanmayacağı için bu adım kapalı. Railway'de servisin Variables bölümüne <code>PX_ENCRYPTION_KEY</code> ekleyin (değer: <code>openssl rand -base64 32</code> çıktısı); servis yeniden başladığında bu form açılır.
                    </Callout>
                  ) : <CredentialsForm store={store} onDone={() => setEditCreds(false)} />}
                </div>
              ) : (
                <div className="text-[12.5px] text-muted">API bilgilerini yalnızca sahip ve yöneticiler girebilir.</div>
              )}
            </Step>

            <Step n={3} title="Mağaza yetkilendirmesi (OAuth2)" state={authorized ? 'done' : hasCreds ? (store.status === 'ERROR' ? 'error' : 'current') : 'todo'}>
              {hasCreds && (
                <div className="flex flex-wrap items-center gap-2">
                  {manage && (
                    <Button variant={authorized ? 'secondary' : 'primary'} size="sm" loading={authorize.isPending} onClick={() => authorize.mutate()} icon={<ExternalLink className="size-3.5" />}>
                      {authorized ? 'Yeniden yetkilendir' : 'IdeaSoft ile yetkilendir'}
                    </Button>
                  )}
                  <span className="text-[12.5px] text-muted">
                    {authorized ? `Erişim anahtarı geçerlilik: ${fmtDateTime(store.credentials.accessTokenExpiresAt)}` : 'Mağaza paneline yönlendirilirsiniz; onay sonrası buraya dönülür.'}
                  </span>
                </div>
              )}
            </Step>

            <Step n={4} title="Bağlantı testi" state={connected ? 'done' : authorized ? (store.status === 'ERROR' ? 'error' : 'current') : 'todo'}>
              {authorized && manage && (
                <Button size="sm" loading={test.isPending} onClick={() => test.mutate()} icon={<Zap className="size-3.5" />}>Bağlantıyı test et</Button>
              )}
            </Step>

            <Step n={5} title="Katalog senkronizasyonu" state={synced && connected ? 'done' : connected ? 'current' : 'todo'}>
              {connected && (
                <div className="space-y-3">
                  {active ? (
                    <div className="max-w-md space-y-2">
                      <div className="flex items-center justify-between text-[12.5px]">
                        <span className="font-medium">{active.status === 'QUEUED' ? 'Sırada…' : `Sayfa ${active.pagesFetched} okunuyor…`}</span>
                        <span className="tnum text-muted">{fmtNum(active.created + active.updated + active.unchanged)}{active.totalReported ? ` / ${fmtNum(active.totalReported)}` : ''}</span>
                      </div>
                      <ProgressBar value={active.created + active.updated + active.unchanged} max={active.totalReported ?? Math.max(1, (active.created + active.updated + active.unchanged) * 1.2)} />
                      <Button size="sm" variant="ghost" onClick={() => cancel.mutate(active.id)}>İptal et</Button>
                    </div>
                  ) : (
                    <div className="flex flex-wrap items-center gap-3">
                      {can(['OWNER', 'ADMIN', 'EDITOR']) && (
                        <Button size="sm" variant={synced ? 'secondary' : 'primary'} loading={sync.isPending} onClick={() => sync.mutate()} icon={<RefreshCw className="size-3.5" />}>
                          {synced ? 'Şimdi senkronize et' : 'İlk senkronizasyonu başlat'}
                        </Button>
                      )}
                      <span className="text-[12.5px] text-muted">
                        {synced ? `Son: ${relTime(store.lastSyncAt)} · ${fmtNum(store.productCount)} ürün` : 'Ürünler sayfalanarak çekilir; kopya oluşmaz.'}
                      </span>
                    </div>
                  )}
                </div>
              )}
            </Step>
          </div>
        </Card>

        <Card pad={false}>
          <CardHeader title="Senkronizasyon geçmişi" />
          {runs.data?.length ? (
            <Table>
              <thead><tr><Th>Durum</Th><Th>Başlangıç</Th><Th className="text-right">Sayfa</Th><Th className="text-right">Yeni</Th><Th className="text-right">Güncel.</Th><Th className="text-right">Değişmedi</Th><Th className="text-right">Hata</Th><Th>Süre</Th><Th /></tr></thead>
              <tbody>
                {runs.data.map((r) => (
                  <tr key={r.id} className="group hover:bg-[#fafbfc]">
                    <Td><StatusBadge map={RUN_STATUS} value={r.status} /></Td>
                    <Td className="text-muted">{fmtDateTime(r.startedAt ?? r.queuedAt)}</Td>
                    <Td className="tnum text-right">{r.pagesFetched}</Td>
                    <Td className="tnum text-right">{fmtNum(r.created)}</Td>
                    <Td className="tnum text-right">{fmtNum(r.updated)}</Td>
                    <Td className="tnum text-right text-muted">{fmtNum(r.unchanged)}</Td>
                    <Td className={clsx('tnum text-right', r.failed > 0 && 'text-bad')}>{fmtNum(r.failed)}</Td>
                    <Td className="tnum text-muted">{duration(r.startedAt, r.finishedAt)}</Td>
                    <Td className="text-right"><Button size="sm" variant="ghost" onClick={() => setRunId(r.id)}>Ayrıntı</Button></Td>
                  </tr>
                ))}
              </tbody>
            </Table>
          ) : <Empty title="Henüz çalıştırma yok">Mağaza bağlandıktan sonra senkronizasyonlar burada listelenir.</Empty>}
        </Card>
      </div>

      <div className="space-y-6">
        <Card pad={false}>
          <CardHeader title="Erişim kapsamı" />
          <div className="space-y-3 px-5 py-4 text-[12.5px] leading-relaxed text-ink-2">
            <div className="flex items-center gap-2">
              <Badge tone={store.accessMode === 'READ_ONLY' ? 'ok' : 'warn'} dot>{store.accessMode === 'READ_ONLY' ? 'Salt okunur' : 'Okuma + yazma onaylı'}</Badge>
            </div>
            <ul className="space-y-1.5">
              <li className="flex gap-2"><ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-ok" /><span>Ürün, marka, kategori, görsel ve varyant bilgileri yalnızca <b>okunur</b>.</span></li>
              <li className="flex gap-2"><Ban className="mt-0.5 size-3.5 shrink-0 text-bad" />Fiyat, stok, açıklama ve görseller değiştirilmez. İstemci GET dışındaki istekleri engeller.</li>
              <li className="flex gap-2"><Lock className="mt-0.5 size-3.5 shrink-0 text-muted" />Oluşturulan deneyimler PX Engine altyapısında tutulur.</li>
              <li className="flex gap-2"><KeyRound className="mt-0.5 size-3.5 shrink-0 text-muted" />Anahtarlar sunucuda şifrelidir; tarayıcıya, loglara ve hata mesajlarına yazılmaz.</li>
            </ul>
            {store.grantedScopes && <div className="text-muted">Mağazanın verdiği kapsam: <Mono>{store.grantedScopes}</Mono></div>}
          </div>
        </Card>

        {info && (
          <Card pad={false}>
            <CardHeader title="API yapılandırması" />
            <div className="px-5 py-3">
              <KV items={[
                ['Yetkilendirme', <Mono>{info.endpoints.authorize}</Mono>],
                ['Token', <Mono>{info.endpoints.token}</Mono>],
                ['Ürün listesi', <Mono>{info.endpoints.products}</Mono>],
                ['Sayfa boyutu', info.endpoints.pageSize],
                ['İstek aralığı', `${info.endpoints.minRequestIntervalMs} ms`],
              ]} />
              <p className="mt-3 text-[12px] leading-relaxed text-muted">{info.endpointVerification}</p>
            </div>
          </Card>
        )}
      </div>
      <RunDetail id={runId} onClose={() => setRunId(null)} />
    </div>
  );
}

export function IdeasoftPage() {
  const { stores, storeId, setStoreId, can } = useSession();
  const [params, setParams] = useSearchParams();
  const [adding, setAdding] = useState(false);
  const info = useQuery({ queryKey: ['ideasoft-info'], queryFn: () => get<Info>('/integrations/ideasoft/info') });
  const qc = useQueryClient();
  const ideasoft = stores.filter((s) => s.platform === 'IDEASOFT');
  const result = params.get('result');
  const code = params.get('code');
  const fromParam = params.get('store');

  useEffect(() => {
    if (fromParam && fromParam !== storeId) setStoreId(fromParam);
    if (result) qc.invalidateQueries({ queryKey: ['stores'] });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fromParam, result]);

  const selected = ideasoft.find((s) => s.id === storeId) ?? ideasoft[0];

  return (
    <>
      <PageHeader
        eyebrow="Entegrasyonlar"
        title="IdeaSoft"
        description="IdeaSoft mağazanızı OAuth2 ile salt okunur olarak bağlayın; ürün kataloğu sayfalanarak içe aktarılır ve değişiklikler takip edilir."
        actions={can(['OWNER', 'ADMIN']) && <Button variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>Mağaza ekle</Button>}
      />

      {result && (
        <div className="mb-6">
          {result === 'connected' ? (
            <Callout tone="ok" title="Mağaza bağlandı" action={<Button size="sm" variant="ghost" onClick={() => setParams({})}>Kapat</Button>}>
              Yetkilendirme tamamlandı ve mağazadan örnek ürün okunarak erişim doğrulandı.
            </Callout>
          ) : (
            <Callout tone="bad" title="Bağlantı tamamlanamadı" action={<Button size="sm" variant="ghost" onClick={() => setParams({})}>Kapat</Button>}>
              {(code && IDEASOFT_RESULT[code]) ?? 'Yetkilendirme sırasında bir hata oluştu.'} {code && <Mono>({code})</Mono>}
            </Callout>
          )}
        </div>
      )}

      {!ideasoft.length ? (
        <Card>
          <Empty
            icon={<Plug className="size-5" />}
            title="Henüz IdeaSoft mağazası bağlı değil"
            action={can(['OWNER', 'ADMIN']) && <Button variant="primary" icon={<Plus className="size-3.5" />} onClick={() => setAdding(true)}>UstaPazar.com'u ekle</Button>}
          >
            İlk test mağazası olarak UstaPazar.com'u ekleyebilirsiniz. API bilgileri girilip mağaza panelinden onay verilene kadar hiçbir bağlantı veya senkronizasyon başarılı gösterilmez.
          </Empty>
        </Card>
      ) : (
        <>
          {ideasoft.length > 1 && (
            <div className="mb-4 flex flex-wrap gap-2">
              {ideasoft.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setStoreId(s.id)}
                  className={clsx('flex items-center gap-2 rounded-lg border px-3 py-1.5 text-[13px]', selected?.id === s.id ? 'border-accent bg-accent-soft text-accent-ink' : 'border-line bg-surface hover:bg-subtle')}
                >
                  {s.name} <span className="text-[11px] text-muted">{s.environment === 'LIVE' ? 'Canlı' : 'Test'}</span>
                </button>
              ))}
            </div>
          )}
          {selected && (
            <>
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <h2 className="text-[16px] font-semibold">{selected.name}</h2>
                <StatusBadge map={STORE_STATUS} value={selected.status} />
                <Badge tone={selected.environment === 'LIVE' ? 'bad' : 'neutral'}>{selected.environment === 'LIVE' ? 'Canlı ortam' : 'Test ortamı'}</Badge>
                <span className="text-[12.5px] text-muted">{selected.domain}</span>
              </div>
              <StorePanel store={selected} info={info.data} />
            </>
          )}
        </>
      )}
      <AddStoreModal open={adding} onClose={() => setAdding(false)} />
    </>
  );
}
