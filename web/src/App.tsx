import { useCallback, useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import { AccessNotice, SessionPanel } from "./auth/SessionStatus";
import { Icon, type IconName } from "./components/ui/icons";
import { SyncPanel } from "./features/sync/SyncPanel";
import { cn } from "./lib/utils";

const nav: Array<{ to: string; label: string; icon: IconName; end?: boolean }> = [
  { to: "/", label: "Dashboard", icon: "dashboard", end: true },
  { to: "/chat", label: "Chat", icon: "chat" },
  { to: "/plan", label: "Plan", icon: "plan" },
  { to: "/goals", label: "Goals", icon: "goals" },
  { to: "/climbing", label: "Climbing log", icon: "climbing" },
  { to: "/profile", label: "Profile", icon: "profile" },
];

const navLinkClass = ({ isActive }: { isActive: boolean }) =>
  cn(
    "group flex min-h-11 items-center gap-3 rounded-xl px-3.5 py-2.5 text-sm font-medium transition-[background-color,color,box-shadow,scale] duration-150 ease-out focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt active:scale-[0.98]",
    isActive
      ? "bg-volt text-pine shadow-[0_5px_16px_-8px_rgb(216_248_120/0.8)]"
      : "text-[#c2d2c8] hover:bg-white/7 hover:text-white",
  );

export default function App() {
  const location = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);
  const menuButtonRef = useRef<HTMLButtonElement>(null);

  const closeMenu = useCallback(() => {
    setMenuOpen(false);
    menuButtonRef.current?.focus();
  }, []);

  useEffect(() => {
    if (!menuOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") closeMenu();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [closeMenu, menuOpen]);

  return (
    <div className="min-h-dvh bg-canvas text-ink">
      <a
        href="#main-content"
        className="fixed left-4 top-3 z-[70] -translate-y-24 rounded-lg bg-volt px-4 py-2 font-semibold text-pine transition-transform focus:translate-y-0"
      >
        Skip to content
      </a>

      <aside className="fixed inset-y-0 left-0 z-40 hidden w-64 flex-col overflow-y-auto border-r border-white/8 bg-pine lg:flex">
        <div className="px-6 pb-7 pt-7">
          <NavLink to="/" className="inline-flex items-center gap-3 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt">
            <img src="/favicon.svg" className="size-11" alt="" aria-hidden="true" />
            <span>
              <span className="block font-display text-3xl font-semibold leading-none tracking-tight text-white">GrindLab</span>
              <span className="mt-1 block text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9eb7a7]">Performance lab</span>
            </span>
          </NavLink>
        </div>

        <div className="mx-6 mb-4 flex items-center gap-3">
          <span className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#789584]">Training desk</span>
          <span className="h-px flex-1 bg-white/10" />
        </div>
        <nav aria-label="Primary navigation" className="flex flex-col gap-1.5 px-4">
          {nav.map((item) => (
            <NavLink key={item.to} to={item.to} end={item.end} className={navLinkClass}>
              <Icon name={item.icon} className="size-5 opacity-80 transition-opacity group-hover:opacity-100" />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="mt-auto px-4 pb-5 pt-8">
          <SessionPanel />
          <p className="mx-2 mb-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-[#789584]">Your data. Your coach.</p>
          <SyncPanel />
        </div>
      </aside>

      <div className="min-w-0 lg:pl-64">
        <header className="sticky top-0 z-50 border-b border-white/10 bg-pine text-white lg:hidden">
          <div className="flex h-18 items-center justify-between px-4 sm:px-6">
            <NavLink to="/" onClick={() => setMenuOpen(false)} className="inline-flex items-center gap-2.5 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt">
              <img src="/favicon.svg" className="size-10" alt="" aria-hidden="true" />
              <span className="font-display text-2xl font-semibold leading-none">GrindLab</span>
            </NavLink>
            <button
              ref={menuButtonRef}
              type="button"
              aria-label={menuOpen ? "Close navigation" : "Open navigation"}
              aria-expanded={menuOpen}
              aria-controls="mobile-navigation"
              onClick={() => setMenuOpen((open) => !open)}
              className="grid size-11 place-items-center rounded-xl border border-white/15 text-white transition-[background-color,scale] duration-150 hover:bg-white/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-volt active:scale-95"
            >
              <Icon name={menuOpen ? "close" : "menu"} />
            </button>
          </div>

          {menuOpen ? (
            <div className="absolute inset-x-0 top-full max-h-[calc(100dvh-4.5rem)] overflow-y-auto border-b border-white/10 bg-pine p-4 shadow-2xl">
              <nav id="mobile-navigation" aria-label="Mobile navigation" className="mx-auto grid max-w-lg gap-1.5 sm:grid-cols-2">
                {nav.map((item) => (
                  <NavLink key={item.to} to={item.to} end={item.end} onClick={closeMenu} className={navLinkClass}>
                    <Icon name={item.icon} className="size-5 opacity-80" />
                    <span>{item.label}</span>
                  </NavLink>
                ))}
              </nav>
              <div className="mx-auto mt-4 max-w-lg border-t border-white/10 pt-4">
                <SessionPanel />
                <SyncPanel />
              </div>
            </div>
          ) : null}
        </header>

        <AccessNotice />
        <main id="main-content" key={location.pathname} className="reveal min-w-0">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
