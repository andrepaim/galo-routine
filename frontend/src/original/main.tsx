import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { HashRouter, Link, Navigate, NavLink, Outlet, Route, Routes, useNavigate } from 'react-router-dom';
import '../index.css';
import './navigation.css';
import { LoadingScreen } from '../components/ui/LoadingScreen';
import { GaloNewsCard } from '../components/galo/GaloNewsCard';
import { addShownNewsId, getGaloNewsState } from '../lib/api/db';
import { pickNextNews, useGaloSchedule } from '../lib/hooks/useGaloSchedule';
import { useSubscriptions } from '../lib/hooks/useSubscriptions';
import { useAuthStore } from '../lib/stores/authStore';
import type { GaloNewsItem } from '../lib/types';
import Child from '../pages/Child';
import ParentPin from '../pages/ParentPin';
import Parent from '../pages/Parent';
import Manage from '../pages/Manage';
import NewTask from '../pages/tasks/New';
import EditTask from '../pages/tasks/Edit';
import NewReward from '../pages/rewards/New';
import EditReward from '../pages/rewards/Edit';
import { ORIGINAL_PARENT_PIN, resetOriginalData } from './data';

function restartDemo() {
  resetOriginalData();
  window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}`);
  window.location.reload();
}

function DemoControls({ inert = false }: { inert?: boolean }) {
  return (
    <footer inert={inert} className="safe-bottom px-4 pb-3 text-sm text-text-secondary">
      <details>
        <summary className="w-fit min-h-11 py-3 cursor-pointer">Demonstração</summary>
        <div className="flex flex-wrap items-center gap-x-4">
          <Link className="inline-flex min-h-11 items-center text-star-gold underline" to="/parent">
            Área dos pais
          </Link>
          <span>PIN de demonstração {ORIGINAL_PARENT_PIN}</span>
          <button type="button" className="min-h-11 text-star-gold underline" onClick={restartDemo}>
            Reiniciar demonstração
          </button>
        </div>
      </details>
    </footer>
  );
}

// Path geometry from the Android club_checklist, club_prize and club_news drawables.
const childDestinations = [
  {
    path: '/child', label: 'Hoje', description: 'Hoje',
    icon: 'M2,7l2,2 4,-4 -1.4,-1.4L4,6.2 3.4,5.6zM10,5h12v2H10zM2,15l2,2 4,-4 -1.4,-1.4L4,14.2l-0.6,-0.6zM10,13h12v2H10zM10,19h12v2H10z',
  },
  {
    path: '/child/rewards', label: 'Prêmios', description: 'Meus prêmios',
    icon: 'M5,3h14v2h3v3c0,2.76 -2.24,5 -5,5h-0.2A7,7 0,0 1,13 16.9V20h4v2H7v-2h4v-3.1A7,7 0,0 1,7.2 13H7c-2.76,0 -5,-2.24 -5,-5V5h3zM7,5v5a5,5 0,0 0,10 0V5zM4,7v1c0,1.3 0.83,2.41 2,2.83V7zM20,7h-2v3.83c1.17,-0.42 2,-1.53 2,-2.83z',
  },
  {
    path: '/child/news', label: 'Notícias', description: 'Notícias do Galo',
    icon: 'M4,3h16c1.1,0 2,0.9 2,2v14c0,1.1 -0.9,2 -2,2H4c-1.1,0 -2,-0.9 -2,-2V5c0,-1.1 0.9,-2 2,-2zM4,5v14h16V5zM6,7h5v5H6zM13,7h5v2h-5zM13,11h5v2h-5zM6,15h12v2H6z',
  },
];

function NewsTab() {
  const familyId = useAuthStore((state) => state.familyId);
  const { schedule, loading } = useGaloSchedule();
  const [newsItem, setNewsItem] = useState<GaloNewsItem | null>();
  const navigate = useNavigate();

  useEffect(() => {
    const news = schedule?.news;
    if (!familyId || !news?.length) return;
    let active = true;
    void getGaloNewsState(familyId).then(async (shownIds) => {
      if (!active) return;
      const item = pickNextNews(news, shownIds, true);
      setNewsItem(item);
      if (item) await addShownNewsId(familyId, item.id);
    }).catch((error) => {
      if (active) setNewsItem((item) => item ?? null);
      console.error('[GaloNews] failed to load the preview article:', error);
    });
    return () => { active = false; };
  }, [familyId, schedule]);

  if (newsItem) return <GaloNewsCard news={newsItem} embedded onClose={() => navigate('/child')} />;
  if (loading || (schedule?.news?.length && newsItem === undefined)) {
    return <LoadingScreen message="Carregando notícias…" />;
  }
  return <p className="p-4 text-text-secondary">Nenhuma notícia disponível.</p>;
}

function ChildTabs({ active }: { active: 'today' | 'rewards' | 'news' }) {
  const [hasOverlay, setHasOverlay] = useState(false);
  const content = useRef<HTMLElement>(null);

  useLayoutEffect(() => {
    content.current?.scrollTo(0, 0);
  }, [active]);

  return (
    <div className="original-child-layout">
      <main ref={content} className="original-child-content">
        {active === 'news'
          ? <NewsTab />
          : <Child key={active} rewardsOnly={active === 'rewards'} onOverlayChange={setHasOverlay} />}
        <DemoControls inert={hasOverlay} />
      </main>
      <nav className="original-child-navigation" aria-label="Navegação principal" inert={hasOverlay}>
        {childDestinations.map(({ path, label, description, icon }) => (
          <NavLink key={path} to={path} end aria-label={description}>
            <svg aria-hidden="true" viewBox="0 0 24 24" width="21" height="21" fill="currentColor">
              <path d={icon} />
            </svg>
            <span>{label}</span>
          </NavLink>
        ))}
      </nav>
    </div>
  );
}

function DemoLayout() {
  return <><Outlet /><DemoControls /></>;
}

function ParentRoutes() {
  const role = useAuthStore((state) => state.role);
  return role === 'parent' ? <Outlet /> : <Navigate to="/parent-pin" replace />;
}

function OriginalPreview() {
  const initAuth = useAuthStore((state) => state.initAuth);
  const isLoading = useAuthStore((state) => state.isLoading);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const parentExpiresAt = useAuthStore((state) => state.parentExpiresAt);
  useSubscriptions();

  useEffect(() => initAuth(), [initAuth]);

  useEffect(() => {
    if (!parentExpiresAt) return;
    const timeout = window.setTimeout(
      () => window.dispatchEvent(new Event('galo-parent-locked')),
      Math.max(0, Date.parse(parentExpiresAt) - Date.now()),
    );
    return () => window.clearTimeout(timeout);
  }, [parentExpiresAt]);

  if (isLoading) return <LoadingScreen />;

  return (
    isAuthenticated ? (
      <Routes>
        <Route path="/child" element={<ChildTabs active="today" />} />
        <Route path="/child/rewards" element={<ChildTabs active="rewards" />} />
        <Route path="/child/news" element={<ChildTabs active="news" />} />
        <Route element={<DemoLayout />}>
          <Route path="/parent-pin" element={<ParentPin />} />
          <Route path="/parent" element={<ParentRoutes />}>
            <Route index element={<Parent />} />
            <Route path="manage" element={<Manage />} />
            <Route path="tasks/new" element={<NewTask />} />
            <Route path="tasks/:id" element={<EditTask />} />
            <Route path="rewards/new" element={<NewReward />} />
            <Route path="rewards/:id" element={<EditReward />} />
          </Route>
        </Route>
        <Route path="*" element={<Navigate to="/child" replace />} />
      </Routes>
    ) : (
      <>
        <p role="alert" className="p-4 text-accent-red">Não foi possível iniciar a demonstração.</p>
        <DemoControls />
      </>
    )
  );
}

createRoot(document.getElementById('root')!).render(
  <HashRouter>
    <OriginalPreview />
  </HashRouter>,
);
