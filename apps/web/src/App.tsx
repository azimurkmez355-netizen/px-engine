import type { ReactNode } from 'react';
import { Navigate, Outlet, createBrowserRouter, useLocation } from 'react-router';
import { useSession } from './lib/session';
import { Loading } from './components/ui';
import { AppLayout } from './layout/AppLayout';
import { InvitePage, LoginPage, RegisterPage } from './pages/Auth';
import { OverviewPage } from './pages/Overview';
import { ActivityPage, BulkPage, DiscoveryPage, MatchingPage, NotificationsPage } from './pages/Operations';
import { CatalogPage } from './pages/Catalog';
import { ProductDetailPage } from './pages/ProductDetail';
import { ExperienceEditorPage, ExperiencesPage } from './pages/Experiences';
import { AdvisorPage, AnatomyPage, CompatibilityPage, ContentHubPage, Studio3DPage, TechLabPage } from './pages/Studio';
import { GlobalDbPage, MissingDataPage, SourcesPage, UpdatesPage, VerificationPage } from './pages/DataCenter';
import { AnalyticsPage, ConversionPage } from './pages/Analytics';
import { IdeasoftPage } from './pages/Ideasoft';
import { ApiPage, IntegrationStatusPage, SdkPage, StoresPage, WebhooksPage } from './pages/Integrations';
import { BillingPage, CompanyPage, HelpPage, SecurityPage, UsersPage } from './pages/Account';

function RequireAuth({ children }: { children: ReactNode }) {
  const { me, loading } = useSession();
  const loc = useLocation();
  if (loading) return <div className="grid min-h-screen place-items-center"><Loading /></div>;
  if (!me) return <Navigate to={`/login?next=${encodeURIComponent(loc.pathname + loc.search)}`} replace />;
  return <>{children}</>;
}

function PublicOnly() {
  const { me, loading } = useSession();
  if (loading) return <div className="grid min-h-screen place-items-center"><Loading /></div>;
  if (me) return <Navigate to="/overview" replace />;
  return <Outlet />;
}

function NotFound() {
  return <div className="py-24 text-center"><div className="text-[15px] font-semibold">Sayfa bulunamadı</div><a className="mt-2 inline-block text-[13px] text-accent" href="/overview">Overview'a dön</a></div>;
}

export const router = createBrowserRouter([
  { element: <PublicOnly />, children: [{ path: '/login', element: <LoginPage /> }, { path: '/register', element: <RegisterPage /> }] },
  { path: '/invite/:token', element: <InvitePage /> },
  {
    element: <RequireAuth><AppLayout /></RequireAuth>,
    children: [
      { path: '/', element: <Navigate to="/overview" replace /> },
      { path: '/overview', element: <OverviewPage /> },
      { path: '/activity', element: <ActivityPage /> },
      { path: '/notifications', element: <NotificationsPage /> },
      { path: '/catalog', element: <CatalogPage /> },
      { path: '/catalog/:id', element: <ProductDetailPage /> },
      { path: '/discovery', element: <DiscoveryPage /> },
      { path: '/matching', element: <MatchingPage /> },
      { path: '/experiences', element: <ExperiencesPage /> },
      { path: '/experiences/:id', element: <ExperienceEditorPage /> },
      { path: '/bulk', element: <BulkPage /> },
      { path: '/studio/content', element: <ContentHubPage /> },
      { path: '/studio/3d', element: <Studio3DPage /> },
      { path: '/studio/lab', element: <TechLabPage /> },
      { path: '/studio/anatomy', element: <AnatomyPage /> },
      { path: '/studio/compatibility', element: <CompatibilityPage /> },
      { path: '/studio/advisor', element: <AdvisorPage /> },
      { path: '/data/global', element: <GlobalDbPage /> },
      { path: '/data/sources', element: <SourcesPage /> },
      { path: '/data/verification', element: <VerificationPage /> },
      { path: '/data/missing', element: <MissingDataPage /> },
      { path: '/data/updates', element: <UpdatesPage /> },
      { path: '/analytics', element: <AnalyticsPage /> },
      { path: '/analytics/interactions', element: <AnalyticsPage key="i" focus="interactions" /> },
      { path: '/analytics/questions', element: <AnalyticsPage key="q" focus="questions" /> },
      { path: '/analytics/conversion', element: <ConversionPage /> },
      { path: '/integrations', element: <Navigate to="/integrations/stores" replace /> },
      { path: '/integrations/stores', element: <StoresPage /> },
      { path: '/integrations/ideasoft', element: <IdeasoftPage /> },
      { path: '/integrations/api', element: <ApiPage /> },
      { path: '/integrations/sdk', element: <SdkPage /> },
      { path: '/integrations/webhooks', element: <WebhooksPage /> },
      { path: '/integrations/status', element: <IntegrationStatusPage /> },
      { path: '/account/company', element: <CompanyPage /> },
      { path: '/account/users', element: <UsersPage /> },
      { path: '/account/billing', element: <BillingPage /> },
      { path: '/account/security', element: <SecurityPage /> },
      { path: '/account/help', element: <HelpPage /> },
      { path: '*', element: <NotFound /> },
    ],
  },
]);
