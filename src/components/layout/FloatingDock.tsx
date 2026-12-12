import { useState, useEffect } from 'react';
import { NavLink } from 'react-router-dom';
import { motion, AnimatePresence } from 'framer-motion';
import {
  LayoutDashboard,
  User,
  Users,
  TreePine,
  Sparkles,
  Map as MapIcon,
  Backpack,
  Crown,
  Scale,
  Swords,
  Dices,
  MessageSquare,
  MessageSquarePlus,
} from 'lucide-react';
import { useAuth } from '../../contexts/AuthContext';
import { playSound } from '../../lib/audio';
import { toggleDiceTray } from '../../lib/diceRoller';
import {
  toggleTableChat,
  getTableChannelState,
  subscribeToTableChannel,
} from '../../lib/tableChannel';

interface DockItem {
  to: string;
  labelEn: string;
  labelTr: string;
  shortLabelEn?: string;
  shortLabelTr?: string;
  icon: React.ReactNode;
  gmOnly?: boolean;
  adminOnly?: boolean;
}

const DOCK_ITEMS: DockItem[] = [
  {
    to: '/',
    labelEn: 'War Table',
    labelTr: 'Sefer Masası',
    icon: <LayoutDashboard size={23} />,
  },
  {
    to: '/character',
    labelEn: 'Character Sheet',
    labelTr: 'Karakter Föyü',
    icon: <User size={23} />,
  },
  {
    to: '/characters',
    labelEn: 'My Heroes',
    labelTr: 'Karakterlerim',
    shortLabelEn: 'Heroes',
    shortLabelTr: 'Profiller',
    icon: <Users size={23} />,
  },
  {
    to: '/stat-tree',
    labelEn: 'Yggdrasil Tree',
    labelTr: 'Yggdrasil Ağacı',
    icon: <TreePine size={23} />,
  },
  {
    to: '/spells',
    labelEn: 'Spell Grimoire',
    labelTr: 'Büyü Kitabı',
    icon: <Sparkles size={23} />,
  },
  {
    to: '/map',
    labelEn: 'Battle Map',
    labelTr: 'Savaş Haritası',
    icon: <MapIcon size={23} />,
  },
  {
    to: '/inventory',
    labelEn: 'Adventurer Pack',
    labelTr: 'Maceracı Çantası',
    icon: <Backpack size={23} />,
  },
  {
    to: '/arena',
    labelEn: 'Combat Arena',
    labelTr: 'Savaş Arenası',
    icon: <Swords size={23} />,
  },
  {
    to: '/feedback',
    labelEn: 'Feedback',
    labelTr: 'Geri Bildirim',
    shortLabelEn: 'Feedback',
    shortLabelTr: 'Bildirim',
    icon: <MessageSquarePlus size={23} />,
  },
  {
    to: '/gm',
    labelEn: 'GM Chamber',
    labelTr: 'GM Odası',
    icon: <Crown size={23} />,
    gmOnly: true,
  },
  {
    to: '/admin',
    labelEn: 'High Council',
    labelTr: 'Yüksek Konsey',
    icon: <Scale size={23} />,
    adminOnly: true,
  },
];

export function FloatingDock() {
  const { isGM, isAdmin, locale } = useAuth();
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [diceHovered, setDiceHovered] = useState(false);
  const [chatHovered, setChatHovered] = useState(false);
  const [unreadChatCount, setUnreadChatCount] = useState(() => getTableChannelState().unreadCount);
  const isTr = locale === 'tr';

  useEffect(() => {
    return subscribeToTableChannel((st) => {
      setUnreadChatCount(st.unreadCount);
    });
  }, []);

  const visibleItems = DOCK_ITEMS.filter((item) => {
    if (item.adminOnly && !isAdmin) return false;
    if (item.gmOnly && !isGM) return false;
    return true;
  });

  return (
    <>
    <div
      data-testid="desktop-floating-dock"
      className="hidden md:block fixed bottom-5 left-1/2 -translate-x-1/2 z-40 pointer-events-auto"
      role="navigation"
      aria-label="macOS Floating Island Dock"
    >
      <motion.nav
        initial={{ y: 20, opacity: 0 }}
        animate={{ y: 0, opacity: 1 }}
        transition={{ type: 'spring', stiffness: 300, damping: 25 }}
        className="arcane-dock px-3 sm:px-5 py-2 sm:py-2.5 flex items-center gap-1.5 sm:gap-3 max-w-[96vw] overflow-x-auto no-scrollbar"
      >
        {visibleItems.map((item, idx) => {
          const label = isTr ? item.labelTr : item.labelEn;
          const isHovered = hoveredIdx === idx;

          return (
            <div
              key={item.to}
              className="relative flex flex-col items-center"
              onMouseEnter={() => {
                setHoveredIdx(idx);
                playSound('paper_flip');
              }}
              onMouseLeave={() => setHoveredIdx(null)}
            >
              {/* macOS Floating Tooltip Bubble */}
              <AnimatePresence>
                {isHovered && (
                  <motion.div
                    initial={{ opacity: 0, y: 6, scale: 0.9 }}
                    animate={{ opacity: 1, y: 0, scale: 1 }}
                    exit={{ opacity: 0, y: 6, scale: 0.9 }}
                    transition={{ duration: 0.15 }}
                    className="absolute -top-11 px-3 py-1.5 rounded-xl bg-[#0e1017]/95 border border-amber-900/50 text-amber-200 text-xs font-cinzel font-bold tracking-wider whitespace-nowrap shadow-2xl pointer-events-none z-50"
                  >
                    {label}
                  </motion.div>
                )}
              </AnimatePresence>

              {/* Dock Icon Button */}
              <NavLink
                to={item.to}
                end={item.to === '/'}
                onClick={() => playSound('lock_click')}
                className={({ isActive }) =>
                  `relative p-2.5 sm:p-3 rounded-2xl transition-all duration-200 flex flex-col items-center justify-center cursor-pointer ${
                    isActive
                      ? 'text-amber-300 bg-amber-500/15 border border-amber-500/40 shadow-[0_0_15px_rgba(245,158,11,0.25)]'
                      : 'text-amber-100/60 hover:text-amber-200 hover:bg-white/5 border border-transparent hover:border-amber-900/30'
                  }`
                }
              >
                {({ isActive }) => (
                  <motion.div
                    whileHover={{ y: -4, scale: 1.15 }}
                    whileTap={{ scale: 0.95 }}
                    transition={{ type: 'spring', stiffness: 400, damping: 20 }}
                    className="flex flex-col items-center"
                  >
                    {/* Icon container */}
                    <span
                      className={`transition-colors ${
                        isActive
                          ? 'text-amber-400 drop-shadow-[0_0_8px_rgba(245,158,11,0.6)]'
                          : 'group-hover:text-amber-200'
                      }`}
                    >
                      {item.icon}
                    </span>

                    {/* macOS Active Under-Dot */}
                    {isActive && (
                      <motion.div
                        layoutId="dock-active-dot"
                        className="absolute -bottom-1.5 w-1.5 h-1.5 rounded-full bg-amber-400 shadow-[0_0_6px_#f59e0b]"
                        transition={{ type: 'spring', stiffness: 500, damping: 30 }}
                      />
                    )}
                  </motion.div>
                )}
              </NavLink>
            </div>
          );
        })}

        {/* Divider */}
        <div className="h-6 w-px bg-amber-900/40 mx-0.5 shrink-0" />

        {/* Table Chat & Dice Log Dock Action */}
        <div
          className="relative flex flex-col items-center"
          onMouseEnter={() => {
            setChatHovered(true);
            playSound('paper_flip');
          }}
          onMouseLeave={() => setChatHovered(false)}
        >
          <AnimatePresence>
            {chatHovered && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.9 }}
                transition={{ duration: 0.15 }}
                className="absolute -top-11 px-3 py-1.5 rounded-xl bg-[#0e1017]/95 border border-amber-900/50 text-amber-200 text-xs font-cinzel font-bold tracking-wider whitespace-nowrap shadow-2xl pointer-events-none z-50"
              >
                {isTr ? 'Masa Sohbeti & Zarlar' : 'Table Chat & Rolls'}
              </motion.div>
            )}
          </AnimatePresence>

          <button
            type="button"
            data-testid="dock-table-chat-btn"
            onClick={() => {
              playSound('lock_click');
              toggleTableChat();
            }}
            aria-label={isTr ? 'Masa Sohbeti' : 'Table Chat'}
            className="relative p-2.5 sm:p-3 rounded-2xl transition-all duration-200 flex flex-col items-center justify-center cursor-pointer text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 hover:border-amber-400/50 shadow-[0_0_12px_rgba(245,158,11,0.15)]"
          >
            <motion.div
              whileHover={{ y: -4, scale: 1.15 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 400, damping: 20 }}
              className="flex flex-col items-center"
            >
              <MessageSquare size={22} className="text-amber-400" />
            </motion.div>
            {unreadChatCount > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-amber-500 text-black text-[9px] font-bold flex items-center justify-center shadow">
                {unreadChatCount > 9 ? '9+' : unreadChatCount}
              </span>
            )}
          </button>
        </div>

        {/* Universal Dice Tray Dock Action */}
        <div
          className="relative flex flex-col items-center"
          onMouseEnter={() => {
            setDiceHovered(true);
            playSound('paper_flip');
          }}
          onMouseLeave={() => setDiceHovered(false)}
        >
          <AnimatePresence>
            {diceHovered && (
              <motion.div
                initial={{ opacity: 0, y: 6, scale: 0.9 }}
                animate={{ opacity: 1, y: 0, scale: 1 }}
                exit={{ opacity: 0, y: 6, scale: 0.9 }}
                transition={{ duration: 0.15 }}
                className="absolute -top-11 px-3 py-1.5 rounded-xl bg-[#0e1017]/95 border border-amber-900/50 text-amber-200 text-xs font-cinzel font-bold tracking-wider whitespace-nowrap shadow-2xl pointer-events-none z-50"
              >
                {isTr ? 'Zar Tepsisi' : 'Dice Tray'}
              </motion.div>
            )}
          </AnimatePresence>

          <button
            type="button"
            onClick={() => {
              playSound('lock_click');
              toggleDiceTray();
            }}
            aria-label={isTr ? 'Zar Tepsisi' : 'Dice Tray'}
            className="relative p-2.5 sm:p-3 rounded-2xl transition-all duration-200 flex flex-col items-center justify-center cursor-pointer text-amber-300 bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 hover:border-amber-400/50 shadow-[0_0_12px_rgba(245,158,11,0.15)]"
          >
            <motion.div
              whileHover={{ y: -4, scale: 1.15 }}
              whileTap={{ scale: 0.95 }}
              transition={{ type: 'spring', stiffness: 400, damping: 20 }}
              className="flex flex-col items-center"
            >
              <Dices size={23} className="text-amber-400" />
            </motion.div>
          </button>
        </div>
      </motion.nav>
    </div>

    {/* Mobile Ergonomic Thumb-Zone Navigation Bar (< 768px) */}
    <nav
      data-testid="mobile-bottom-nav"
      aria-label="Mobile Sanctum Navigation"
      className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-[#08090c]/95 backdrop-blur-2xl border-t border-amber-900/40 safe-bottom shadow-[0_-12px_32px_rgba(0,0,0,0.85)]"
    >
      <div className="flex items-center justify-between gap-1 px-2 py-1.5 overflow-x-auto no-scrollbar">
        {visibleItems.map((item) => {
          const shortLabel = isTr
            ? (item.shortLabelTr ?? item.labelTr.split(' ')[0])
            : (item.shortLabelEn ?? item.labelEn.split(' ')[0]);
          return (
            <NavLink
              key={`mob-${item.to}`}
              to={item.to}
              end={item.to === '/'}
              onClick={() => playSound('lock_click')}
              className={({ isActive }) =>
                `relative min-w-[54px] flex-1 py-1.5 px-1.5 rounded-xl flex flex-col items-center justify-center gap-0.5 transition-all shrink-0 ${
                  isActive
                    ? 'text-amber-300 bg-amber-500/15 border border-amber-500/40 shadow-[0_0_12px_rgba(245,158,11,0.2)]'
                    : 'text-stone-400 hover:text-amber-200 border border-transparent'
                }`
              }
            >
              <span className="scale-90">{item.icon}</span>
              <span className="text-[9px] font-cinzel font-bold tracking-wider truncate max-w-[60px]">
                {shortLabel}
              </span>
            </NavLink>
          );
        })}
      </div>
    </nav>
    </>
  );
}
