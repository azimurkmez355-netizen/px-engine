import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { ShieldCheck, ScanSearch, Layers } from 'lucide-react';
import { ApiError, post } from '../lib/api';
import { Button, Callout, Field, Input } from '../components/ui';

function AuthShell({ title, subtitle, children, footer }: { title: string; subtitle: string; children: ReactNode; footer?: ReactNode }) {
  return (
    <div className="grid min-h-full lg:grid-cols-[1fr_520px]">
      <div className="relative hidden overflow-hidden bg-ink lg:block">
        <div className="absolute inset-0 opacity-[0.07]" style={{ backgroundImage: 'linear-gradient(#fff 1px,transparent 1px),linear-gradient(90deg,#fff 1px,transparent 1px)', backgroundSize: '44px 44px' }} />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" className="size-8"><rect width="32" height="32" rx="8" fill="#1A2440" /><path d="M10 23V9h6.5a4.5 4.5 0 0 1 0 9H13" stroke="#6F8BFF" strokeWidth="3" fill="none" strokeLinecap="round" /><circle cx="22.5" cy="22.5" r="2" fill="#6F8BFF" /></svg>
            <span className="text-[15px] font-semibold">PX Engine</span>
          </div>
          <div className="max-w-lg">
            <h2 className="text-[30px] font-semibold leading-tight tracking-[-0.02em]">Ürün açıklamalarını, doğrulanmış dijital ürün deneyimlerine dönüştürün.</h2>
            <ul className="mt-8 space-y-4 text-[14px] text-white/75">
              {[
                [ScanSearch, 'Mağaza ürünlerinizi marka, model ve barkoddan tanır.'],
                [ShieldCheck, 'Her bilgiyi kaynağı ve doğrulama seviyesiyle saklar; tahmini gerçek gibi sunmaz.'],
                [Layers, 'Yalnızca doğrulanmış veriye dayanan deneyim modüllerini etkinleştirir.'],
              ].map(([I, t], i) => {
                const Icon = I as typeof ScanSearch;
                return (
                  <li key={i} className="flex gap-3"><Icon className="mt-0.5 size-4.5 shrink-0 text-[#8EA4FF]" /> {t as string}</li>
                );
              })}
            </ul>
          </div>
          <div className="text-[12px] text-white/40">IdeaSoft entegrasyonu salt okunur çalışır. Mağaza verileriniz izniniz olmadan değiştirilmez.</div>
        </div>
      </div>
      <div className="flex items-center justify-center bg-surface px-6 py-12">
        <div className="w-full max-w-[380px]">
          <h1 className="text-[22px] font-semibold tracking-[-0.015em]">{title}</h1>
          <p className="mt-1 text-[13.5px] text-muted">{subtitle}</p>
          <div className="mt-7">{children}</div>
          {footer && <div className="mt-6 text-center text-[13px] text-muted">{footer}</div>}
        </div>
      </div>
    </div>
  );
}

function useAuthSubmit(path: string) {
  const qc = useQueryClient();
  const nav = useNavigate();
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  async function submit(body: unknown) {
    setError(null);
    setLoading(true);
    try {
      const me = await post(path, body);
      qc.setQueryData(['me'], me);
      nav('/overview', { replace: true });
    } catch (e) {
      const err = e as ApiError;
      const d = Array.isArray(err.details) ? (err.details as Array<{ message: string }>).map((x) => x.message).join(' ') : '';
      setError(d ? `${err.message}: ${d}` : err.message);
    } finally {
      setLoading(false);
    }
  }
  return { submit, error, loading };
}

export function LoginPage() {
  const { submit, error, loading } = useAuthSubmit('/auth/login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  return (
    <AuthShell title="Giriş yap" subtitle="PX Engine hesabınıza erişin." footer={<>Hesabınız yok mu? <Link className="font-medium text-accent hover:underline" to="/register">Firma hesabı oluşturun</Link></>}>
      <form className="space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); submit({ email, password }); }}>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label="E-posta"><Input type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} /></Field>
        <Field label="Şifre"><Input type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} /></Field>
        <Button variant="primary" className="w-full" type="submit" loading={loading}>Giriş yap</Button>
      </form>
    </AuthShell>
  );
}

export function RegisterPage() {
  const { submit, error, loading } = useAuthSubmit('/auth/register');
  const [f, setF] = useState({ name: '', email: '', password: '', organizationName: '' });
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });
  return (
    <AuthShell title="Firma hesabı oluşturun" subtitle="Mağazanızı bağlayıp ürünlerinizi içeri aktarmaya başlayın." footer={<>Zaten hesabınız var mı? <Link className="font-medium text-accent hover:underline" to="/login">Giriş yapın</Link></>}>
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit(f); }}>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label="Ad soyad"><Input required autoComplete="name" value={f.name} onChange={set('name')} /></Field>
        <Field label="Firma adı"><Input required autoComplete="organization" value={f.organizationName} onChange={set('organizationName')} /></Field>
        <Field label="İş e-postası"><Input type="email" required autoComplete="email" value={f.email} onChange={set('email')} /></Field>
        <Field label="Şifre" hint="En az 10 karakter."><Input type="password" required minLength={10} autoComplete="new-password" value={f.password} onChange={set('password')} /></Field>
        <Button variant="primary" className="w-full" type="submit" loading={loading}>Hesap oluştur</Button>
      </form>
    </AuthShell>
  );
}

export function InvitePage() {
  const { token } = useParams();
  const { submit, error, loading } = useAuthSubmit('/auth/accept-invitation');
  const [f, setF] = useState({ name: '', password: '' });
  return (
    <AuthShell title="Daveti kabul edin" subtitle="Firmanın PX Engine hesabına katılın. Bu e-posta ile kayıtlıysanız önce giriş yapın.">
      <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); submit({ token, ...(f.name ? f : {}) }); }}>
        {error && <Callout tone="bad">{error}</Callout>}
        <Field label="Ad soyad"><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></Field>
        <Field label="Şifre" hint="Yeni hesap için en az 10 karakter."><Input type="password" value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></Field>
        <Button variant="primary" className="w-full" type="submit" loading={loading}>Katıl</Button>
      </form>
    </AuthShell>
  );
}
