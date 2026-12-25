import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom';
import appMode from '../config/appMode.json';
import Avatar from './Avatar';
import CircuitBoard from './CircuitBoard';
import ThemeToggle from './ThemeToggle';
import SoundToggle from './SoundToggle';
import { IDLE_MINUTES, signOut, useIdleLogout } from '../session';
import { displayNameOf, useCurrentUser } from '../userSession';

const FULL_SECTIONS = [
  {
    title: 'Overview',
    items: [
      { label: 'Dashboard', to: '/dashboard', icon: '◈' },
    ],
  },
  {
    title: 'Data & Analysis',
    items: [
      { label: 'Upload', to: '/upload', icon: '↑' },
      { label: 'Analyze', to: '/analyze', icon: '◎' },
      { label: 'Rules', to: '/rules', icon: '≡' },
      { label: 'Recommendations', to: '/recommendations', icon: '→' },
      { label: 'Hybrid AI', to: '/hybrid', icon: '⚡' },
    ],
  },
];

const SIDEBAR_FULL = 256;  // px, must match w-64 / ml-64
const SIDEBAR_MINI = 72;   // px, must match w-[72px] / ml-[72px]

const TITLES = {
  '/dashboard': ['KPI Dashboard', 'Live retail metrics from the active dataset'],
  '/upload': ['CSV Upload', 'Preview rows and map transaction / product columns'],
  '/analyze': ['Apriori Analysis', 'Market Basket Mining with Candidate Generation'],
  '/rules': ['Association Rules', 'IF → THEN patterns with support, confidence, lift'],
  '/recommendations': ['ARM Recommendations', 'Lift-ranked products from association rules'],
  '/history': ['Execution History', 'Audit log of CSV uploads and analysis runs'],
  '/evaluation': ['Model Evaluation', 'All models on the same held-out test split'],
  '/hybrid': ['Hybrid Recommendation Engine (HRE)', 'IntelliCommerce HRE fusion recommendations'],
  '/admin': ['Admin Console', 'Users, datasets, defaults, and exports'],
  '/security': ['Security Log', 'Sign-ins, failures, locks and account changes of all users'],
  '/profile': ['My Profile', 'Your photo, personal details and password'],
};

export default function Layout() {
  const nav = useNavigate();
  const { pathname } = useLocation();
  const user = useCurrentUser();  // updates live when the Profile page saves changes
  const [title, subtitle] = TITLES[pathname] || ['IntelliCommerce', 'Retail analytics'];
  const [showProfile, setShowProfile] = useState(false);
  const isSupervisorMode = appMode.supervisorMode;

  const displayName = displayNameOf(user);
  const goToProfile = () => { setShowProfile(false); nav('/profile'); };

  const baseSections = FULL_SECTIONS.map(section => {
    if (!isSupervisorMode) return section;
    return {
      ...section,
      items: section.items.filter(item => item.to !== '/hybrid'),
    };
  });

  const mainSections = (user.role === 'admin' && !isSupervisorMode)
    ? [...baseSections, {
        title: 'Administration',
        items: [
          { label: 'Admin', to: '/admin', icon: '⚙' },
          { label: 'Evaluation', to: '/evaluation', icon: '★' },
          { label: 'Security log', to: '/security', icon: '🛡' },
        ],
      }]
    : baseSections;
  // History is always the last entry, for owners and admins
  const sections = [...mainSections, { title: 'Activity', items: [{ label: 'History', to: '/history', icon: '🕒' }] }];

  const handleLogout = async (reason) => {
    await signOut(reason === 'idle' ? 'idle' : undefined);  // keeps the chosen colour theme
    if (reason === 'idle') sessionStorage.setItem('signOutReason', `You were signed out after ${IDLE_MINUTES} minutes of inactivity.`);
    nav('/login');
  };
  const idleLeft = useIdleLogout(() => handleLogout('idle'));

  // One shared highlight that glides to the active link instead of each link
  // switching its own background on/off.
  const navRef = useRef(null);
  const [indicator, setIndicator] = useState({ top: 0, height: 0, visible: false });
  const [animateIndicator, setAnimateIndicator] = useState(false);

  const measureIndicator = () => {
    const active = navRef.current?.querySelector('.nav-item-active');
    setIndicator(active
      ? { top: active.offsetTop, height: active.offsetHeight, visible: true }
      : prev => ({ ...prev, visible: false }));
  };

  useLayoutEffect(measureIndicator, [pathname, sections.length]);

  // Start the glide on click, before the (deferred) route render, so the
  // compositor-driven transform animation is already running while the page builds.
  const moveIndicatorTo = (el) => {
    flushSync(() => setIndicator({ top: el.offsetTop, height: el.offsetHeight, visible: true }));
  };

  // ── Collapsible sidebar ── (remembered across reloads; narrow screens start collapsed)
  const [collapsed, setCollapsed] = useState(() => {
    const saved = localStorage.getItem('sidebarCollapsed');
    return saved !== null ? saved === '1' : window.innerWidth < 1024;
  });
  const [tip, setTip] = useState(null);  // { label, top, left } tooltip in icon-only mode

  const toggleSidebar = () => {
    setTip(null);
    setCollapsed(c => {
      localStorage.setItem('sidebarCollapsed', c ? '0' : '1');
      return !c;
    });
  };

  useEffect(() => {
    // Ctrl/Cmd + B toggles the sidebar (ignored while typing in a field)
    const onKey = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'b' && !e.target.closest('input, textarea, select, [contenteditable]')) {
        e.preventDefault();
        toggleSidebar();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  // FLIP slide for the content area. Animating the sidebar's width directly made the
  // whole page re-layout every frame (~20 fps). Instead the sidebar is position:fixed
  // (its width change only lays out itself), the content's margin changes ONCE, and a
  // compositor-only transform slides the content from its old spot to the new one.
  const mainRef = useRef(null);
  const firstRender = useRef(true);
  useLayoutEffect(() => {
    if (firstRender.current) { firstRender.current = false; return; }
    const el = mainRef.current;
    if (!el || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    const delta = collapsed ? SIDEBAR_FULL - SIDEBAR_MINI : SIDEBAR_MINI - SIDEBAR_FULL;
    el.style.transition = 'none';
    el.style.transform = `translateX(${delta}px)`;
    el.getBoundingClientRect();  // commit the start position before transitioning
    el.style.transition = 'transform 0.3s cubic-bezier(0.22, 1, 0.36, 1)';
    el.style.transform = 'translateX(0)';
    const done = (e) => {
      if (e && e.target !== el) return;
      // Clear the transform: a lingering one would break position:fixed modals inside pages
      el.style.transition = '';
      el.style.transform = '';
      el.removeEventListener('transitionend', done);
    };
    el.addEventListener('transitionend', done);
    const fallback = setTimeout(done, 450);
    return () => { clearTimeout(fallback); done(); };
  }, [collapsed]);

  const showTip = (e, label) => {
    if (!collapsed) return;
    const r = e.currentTarget.getBoundingClientRect();
    setTip({ label, top: r.top + r.height / 2, left: r.right + 10 });
  };

  useEffect(() => {
    // Enable the transition only after the first placement, so it doesn't fly in from the top
    const id = requestAnimationFrame(() => setAnimateIndicator(true));
    window.addEventListener('resize', measureIndicator);
    document.fonts?.ready.then(measureIndicator);  // web fonts can change item heights
    return () => {
      cancelAnimationFrame(id);
      window.removeEventListener('resize', measureIndicator);
    };
  }, []);

  return (
    <div className="app-shell min-h-screen overflow-x-clip">
      <CircuitBoard variant="bg" className="app-circuit" />
      <aside
        id="app-sidebar"
        className={`sidebar fixed inset-y-0 left-0 z-30 flex flex-col border-r border-white/5 ${collapsed ? 'sidebar-collapsed w-[72px]' : 'w-64'}`}
        style={{ background: 'var(--sidebar)' }}
        onTransitionEnd={e => { if (e.target === e.currentTarget) measureIndicator(); }}
      >
        <div className="border-b border-white/5 px-[18px] py-5">
          <div className="flex items-center gap-3">
            <div
              className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl text-sm font-bold text-onaccent"
              style={{ backgroundColor: '#0f766e', fontFamily: 'Sora, system-ui, sans-serif', boxShadow: '0 0 40px -12px rgba(20,184,166,0.45)' }}
            >
              IC
            </div>
            <div className="sidebar-fade">
              <p className="text-sm font-semibold tracking-tight text-white" style={{ fontFamily: 'Sora, system-ui, sans-serif' }}>
                IntelliCommerce
              </p>
              <p className="text-[12.5px] text-slate-500">Retail · ARM · HRE</p>
            </div>
          </div>
        </div>

        <nav
          ref={navRef}
          className="sidebar-nav relative flex-1 space-y-5 overflow-y-auto overflow-x-hidden px-3 py-5"
          onScroll={() => setTip(null)}
        >
          <span
            aria-hidden="true"
            className={`nav-indicator ${animateIndicator ? 'nav-indicator-animated' : ''}`}
            style={{
              transform: `translateY(${indicator.top}px)`,
              height: indicator.height,
              opacity: indicator.visible ? 1 : 0,
            }}
          />
          {sections.map(section => (
            <div key={section.title}>
              <p className="section-label sidebar-fade">{section.title}</p>
              <div className="space-y-0.5">
                {section.items.map(item => (
                  <NavLink
                    key={item.to}
                    to={item.to}
                    aria-label={collapsed ? item.label : undefined}
                    onClick={e => { setTip(null); moveIndicatorTo(e.currentTarget); }}
                    onMouseEnter={e => showTip(e, item.label)}
                    onMouseLeave={() => setTip(null)}
                    onFocus={e => showTip(e, item.label)}
                    onBlur={() => setTip(null)}
                    className={({ isActive }) => `nav-item ${isActive ? 'nav-item-active' : ''}`}
                  >
                    <span className="nav-icon w-6 shrink-0 text-center text-xs opacity-70">{item.icon}</span>
                    <span className="sidebar-fade">{item.label}</span>
                  </NavLink>
                ))}
              </div>
            </div>
          ))}
        </nav>

        <div className="border-t border-white/5 p-3">
          {collapsed ? (
            <div className="fade-in flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={goToProfile}
                aria-label="My profile"
                onMouseEnter={e => showTip(e, `${displayName} · My profile`)}
                onMouseLeave={() => setTip(null)}
                className="rounded-xl transition hover:ring-2 hover:ring-teal-500/40"
              >
                <Avatar user={user} size="md" />
              </button>
              <button
                onClick={() => handleLogout()}
                aria-label="Log out"
                onMouseEnter={e => showTip(e, 'Log out')}
                onMouseLeave={() => setTip(null)}
                className="btn-secondary h-9 w-9 !p-0 text-sm"
              >
                ⎋
              </button>
            </div>
          ) : (
            <div className="fade-in w-[232px]">
              <button
                type="button"
                onClick={goToProfile}
                title="Open my profile"
                className="card mb-3 flex w-full items-center gap-3 !p-3 text-left transition hover:border-teal-500/25"
              >
                <Avatar user={user} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-slate-200">{displayName}</p>
                  <p className="truncate text-[12.5px] text-slate-400">{user.email}</p>
                  <p className="mt-1"><span className="chip capitalize">{user.role || 'owner'}</span></p>
                </div>
              </button>
              <button
                onClick={() => handleLogout()}
                className="btn-secondary w-full text-xs"
              >
                Log out
              </button>
            </div>
          )}
        </div>
      </aside>

      {idleLeft !== null && (
        <div role="alertdialog" aria-label="Inactivity warning" className="fixed bottom-5 right-5 z-50 max-w-xs rounded-2xl border border-white/10 bg-slate-900 p-4 shadow-2xl">
          <p className="text-sm font-semibold text-white">Still there?</p>
          <p className="mt-1 text-xs text-slate-400">For your security you will be signed out in <b className="text-white">{idleLeft}s</b>. Move the mouse or press a key to stay.</p>
        </div>
      )}

      {tip && (
        <div className="nav-tooltip" style={{ top: tip.top, left: tip.left }} role="tooltip">
          {tip.label}
        </div>
      )}

      <div ref={mainRef} className={`flex min-h-screen min-w-0 flex-col ${collapsed ? 'ml-[72px]' : 'ml-64'}`}>
        <header
          className="sticky top-0 z-20 flex items-center justify-between gap-4 border-b border-white/5 px-6 py-3.5 backdrop-blur-md"
          style={{ backgroundColor: 'rgb(var(--bg) / 0.85)' }}
        >
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={toggleSidebar}
              className="sidebar-toggle"
              aria-controls="app-sidebar"
              aria-expanded={!collapsed}
              aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
              title={`${collapsed ? 'Expand' : 'Collapse'} sidebar (Ctrl+B)`}
            >
              {/* panel icon with a chevron that flips direction */}
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <rect x="3" y="4" width="18" height="16" rx="3" />
                <path d="M9 4v16" />
                <path className="toggle-chevron" d="M16 10l-2 2 2 2" />
              </svg>
            </button>
            <div className="min-w-0">
              <p className="text-[12.5px] font-semibold uppercase tracking-[0.14em]" style={{ color: 'var(--t-accent)' }}>
                Workspace
              </p>
              <h1 className="truncate text-lg font-semibold text-white" style={{ fontFamily: 'Sora, system-ui, sans-serif' }}>
                {title}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="hidden items-center gap-2 md:flex">
              <span className="chip">UCI Online Retail II</span>
              <span className="chip" style={{ border: '1px solid rgba(20,184,166,0.25)', color: 'var(--t-accent)' }}>HRE ready</span>
            </div>

            <SoundToggle />
            <ThemeToggle />

            {/* Top Right Profile Icon & User Name Button */}
            <div className="relative">
              <button
                onClick={() => setShowProfile(!showProfile)}
                className="flex items-center gap-2.5 rounded-xl border border-white/10 bg-slate-900/80 px-3 py-1.5 transition hover:border-teal-500/40 hover:bg-slate-800"
                title="View Profile"
              >
                <Avatar user={user} size="sm" />
                <span className="hidden text-sm font-medium text-slate-200 sm:inline">
                  {displayName}
                </span>
                <span className="text-xs text-slate-400">▼</span>
              </button>

              {/* Profile Popup / Dropdown */}
              {showProfile && (
                <>
                  <div
                    className="fixed inset-0 z-30"
                    onClick={() => setShowProfile(false)}
                  />
                  <div className="fade-in absolute right-0 z-40 mt-2 w-72 rounded-2xl border border-white/10 p-5 shadow-2xl"
                       style={{ background: 'rgb(var(--s1))' }}>
                    <div className="mb-4 flex items-center gap-3 border-b border-white/10 pb-4">
                      <button type="button" onClick={goToProfile} title="Change photo" className="group relative rounded-xl">
                        <Avatar user={user} size="lg" className="shadow-lg shadow-teal-500/20" />
                        <span className="absolute inset-0 flex items-center justify-center rounded-xl bg-slate-950/60 text-[11.5px] font-medium text-onaccent opacity-0 transition group-hover:opacity-100">
                          Edit
                        </span>
                      </button>
                      <div className="min-w-0 flex-1">
                        <h4 className="truncate text-base font-semibold text-white">
                          {displayName}
                        </h4>
                        <p className="truncate text-xs text-slate-400">{user.email || 'No email'}</p>
                        <span className="mt-1 inline-block chip text-[11.5px] uppercase tracking-wider text-teal-300 border-teal-500/30">
                          {user.role || 'User'}
                        </span>
                      </div>
                    </div>

                    <div className="space-y-2 text-xs text-slate-300">
                      <div className="flex justify-between py-1">
                        <span className="text-slate-400">Account ID:</span>
                        <span className="font-mono text-slate-300">{user.id ? user.id.slice(0, 8) + '...' : 'N/A'}</span>
                      </div>
                      <div className="flex justify-between py-1">
                        <span className="text-slate-400">Status:</span>
                        <span className="text-teal-400 font-medium">● Active</span>
                      </div>
                    </div>

                    <div className="mt-5 pt-3 border-t border-white/10 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={goToProfile}
                        className="btn-primary w-full text-xs"
                      >
                        ✎ Edit profile
                      </button>
                      <button
                        onClick={() => handleLogout()}
                        className="btn-secondary w-full text-xs text-red-300 border-red-500/20 hover:bg-red-500/10"
                      >
                        Sign out
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="flex-1 overflow-auto px-6 py-6">
          {/* key={pathname} replays the enter animation on every route change */}
          <div key={pathname} className="page-enter">
            <div className="mb-6">
              <p className="page-subtitle !mt-0">{subtitle}</p>
            </div>
            <Outlet />
          </div>
        </main>
      </div>
    </div>
  );
}
