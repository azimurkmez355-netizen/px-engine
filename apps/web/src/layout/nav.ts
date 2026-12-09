import {
  Activity, BarChart3, Bell, Bot, Box, Building2, Code2, CreditCard, Database, FileWarning, FlaskConical, GitCompareArrows,
  HeartPulse, History, KeyRound, Layers, LayoutDashboard, LifeBuoy, Link2, Lock, MessageCircleQuestion, MousePointerClick,
  Package, Plug, Puzzle, ScanSearch, ShieldCheck, Sparkles, Store, TrendingUp, Users, Webhook, Wand2, Library, ListChecks,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem {
  to: string;
  label: string;
  icon: LucideIcon;
}
export interface NavGroup {
  label: string;
  items: NavItem[];
}

export const NAV: NavGroup[] = [
  {
    label: 'Genel',
    items: [
      { to: '/overview', label: 'Overview', icon: LayoutDashboard },
      { to: '/activity', label: 'Aktivite Merkezi', icon: Activity },
      { to: '/notifications', label: 'Bildirimler', icon: Bell },
    ],
  },
  {
    label: 'Ürün Yönetimi',
    items: [
      { to: '/catalog', label: 'Ürün Kataloğu', icon: Package },
      { to: '/discovery', label: 'Ürün Keşif Motoru', icon: ScanSearch },
      { to: '/matching', label: 'Ürün Eşleştirme', icon: GitCompareArrows },
      { to: '/experiences', label: 'Ürün Deneyimleri', icon: Sparkles },
      { to: '/bulk', label: 'Toplu İşlemler', icon: ListChecks },
    ],
  },
  {
    label: 'AI Stüdyo',
    items: [
      { to: '/studio/content', label: 'AI İçerik Merkezi', icon: Wand2 },
      { to: '/studio/3d', label: '3D Ürün Stüdyosu', icon: Box },
      { to: '/studio/lab', label: 'Teknik Laboratuvar', icon: FlaskConical },
      { to: '/studio/anatomy', label: 'Dijital Ürün Anatomisi', icon: Layers },
      { to: '/studio/compatibility', label: 'Uyumluluk Merkezi', icon: Puzzle },
      { to: '/studio/advisor', label: 'AI Ürün Danışmanı', icon: Bot },
    ],
  },
  {
    label: 'Veri Merkezi',
    items: [
      { to: '/data/global', label: 'Global Ürün Veritabanı', icon: Database },
      { to: '/data/sources', label: 'Kaynak Yönetimi', icon: Library },
      { to: '/data/verification', label: 'Doğrulama Merkezi', icon: ShieldCheck },
      { to: '/data/missing', label: 'Eksik Veri Raporları', icon: FileWarning },
      { to: '/data/updates', label: 'Veri Güncelleme Takibi', icon: History },
    ],
  },
  {
    label: 'Analitik',
    items: [
      { to: '/analytics', label: 'Genel Analitik', icon: BarChart3 },
      { to: '/analytics/interactions', label: 'Ürün Etkileşimleri', icon: MousePointerClick },
      { to: '/analytics/questions', label: 'Müşteri Soruları', icon: MessageCircleQuestion },
      { to: '/analytics/conversion', label: 'Dönüşüm Analizi', icon: TrendingUp },
    ],
  },
  {
    label: 'Entegrasyonlar',
    items: [
      { to: '/integrations/stores', label: 'Mağazalarım', icon: Store },
      { to: '/integrations/ideasoft', label: 'IdeaSoft', icon: Plug },
      { to: '/integrations/api', label: 'API Yönetimi', icon: KeyRound },
      { to: '/integrations/sdk', label: 'JavaScript SDK', icon: Code2 },
      { to: '/integrations/webhooks', label: 'Webhook Yönetimi', icon: Webhook },
      { to: '/integrations/status', label: 'Entegrasyon Durumu', icon: HeartPulse },
    ],
  },
  {
    label: 'Hesap',
    items: [
      { to: '/account/company', label: 'Firma Ayarları', icon: Building2 },
      { to: '/account/users', label: 'Kullanıcılar ve Roller', icon: Users },
      { to: '/account/billing', label: 'Abonelik ve Faturalandırma', icon: CreditCard },
      { to: '/account/security', label: 'Güvenlik', icon: Lock },
      { to: '/account/help', label: 'Yardım ve Destek', icon: LifeBuoy },
    ],
  },
];

export const ALL_NAV = NAV.flatMap((g) => g.items);
export { Link2 };
