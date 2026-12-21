import React, { useState } from 'react';
import { useApp } from '../context/AppContext';
import { TheervuLogo } from './TheervuLogo';
import {
  Bell,
  Globe,
  ShieldCheck,
  Menu,
  X,
  FileText,
  Search,
  BarChart3,
  CheckCircle2,
  AlertCircle,
  Contact,
  BookOpen,
  HardHat,
  Sparkles,
  Server,
  Sun,
  Moon,
} from 'lucide-react';

export const Header: React.FC = () => {
  const {
    language,
    setLanguage,
    theme,
    toggleTheme,
    t,
    role,
    activeTab,
    setActiveTab,
    notifications,
    unreadCount,
    markAsRead,
    navigateToTrack,
    isAdmin,
    isOfficer,
    isSuperAdmin,
    logout,
  } = useApp();

  const [isNotifOpen, setIsNotifOpen] = useState(false);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);

  const navBtn = (tab: typeof activeTab, label: string, Icon?: React.FC<{ className?: string }>, highlight = false) => (
    <button
      key={tab}
      type="button"
      onClick={() => {
        setActiveTab(tab);
        setIsMobileMenuOpen(false);
      }}
      className={`px-3 py-2 rounded-lg text-xs lg:text-sm font-medium transition-all flex items-center space-x-1.5 whitespace-nowrap ${
        activeTab === tab
          ? highlight
            ? 'bg-[#10B981] text-white font-semibold shadow-sm'
            : 'bg-[#16324f] text-white font-semibold'
          : highlight
          ? 'bg-[#0F766E] text-white hover:bg-[#10B981]'
          : 'text-slate-300 hover:text-white hover:bg-[#16324f]'
      }`}
    >
      {Icon && <Icon className="w-4 h-4 shrink-0" />}
      <span>{label}</span>
    </button>
  );

  return (
    <header className="sticky top-0 z-40 bg-[#10243A] text-white border-b border-[#1f4268] shadow-lg shrink-0">
      {/* Subtle Brand Accent Ribbon */}
      <div className="h-1 w-full bg-linear-to-r from-[#0F766E] via-[#10B981] to-[#34d399]" />

      {/* Top Utility Bar */}
      <div className="bg-[#0a1929] text-slate-300 text-xs py-1.5 px-4 sm:px-8 flex justify-between items-center border-b border-[#16324f]">
        <div className="flex items-center space-x-3">
          <span className="inline-flex items-center px-2 py-0.5 rounded-full text-[10px] font-bold bg-[#10B981]/20 text-[#10B981] border border-[#10B981]/30">
            தீர்வு AI 2.0
          </span>
          <span className="hidden sm:inline text-slate-300">
            {language === 'ta'
              ? 'உங்கள் குரல். எங்கள் முன்னுரிமை. அறிவார்ந்த தீர்வுகள்.'
              : 'Your Voice. Our Priority. Smart Solutions.'}
          </span>
        </div>
        <div className="flex items-center space-x-3">
          <button
            type="button"
            onClick={toggleTheme}
            className="p-1 rounded bg-[#16324f] hover:bg-[#1f4268] text-slate-200 transition-colors"
            aria-label={theme === 'dark' ? 'Switch to light mode' : 'Switch to dark mode'}
            title={theme === 'dark' ? 'Light mode' : 'Dark mode'}
          >
            {theme === 'dark' ? <Sun className="w-3.5 h-3.5 text-amber-300" /> : <Moon className="w-3.5 h-3.5 text-slate-200" />}
          </button>
          <div className="flex items-center space-x-1 bg-[#16324f] rounded px-2 py-0.5 border border-[#1f4268]">
            <Globe className="w-3 h-3 text-[#10B981]" />
            <button
              type="button"
              onClick={() => setLanguage('en')}
              className={`text-[11px] font-medium px-1 transition-colors ${
                language === 'en' ? 'text-white font-bold underline decoration-[#10B981] underline-offset-2' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              English
            </button>
            <span className="text-slate-600">|</span>
            <button
              type="button"
              onClick={() => setLanguage('ta')}
              className={`text-[11px] font-medium px-1 transition-colors ${
                language === 'ta' ? 'text-white font-bold underline decoration-[#10B981] underline-offset-2' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              தமிழ்
            </button>
          </div>
        </div>
      </div>

      {/* Main Navigation Bar */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex justify-between items-center h-16 gap-3">
          {/* Brand Logo */}
          <button
            type="button"
            className="cursor-pointer text-left focus-visible:outline-[#10B981]"
            onClick={() => setActiveTab('home')}
            aria-label="Go to THEERVU AI home"
          >
            <TheervuLogo size={36} subtitle />
          </button>

          {/* Desktop Navigation */}
          <nav className="hidden lg:flex items-center space-x-1" aria-label="Primary">
            {navBtn('home', t.navHome)}
            {navBtn('file', t.navFileComplaint, FileText, true)}
            {navBtn('track', t.navTrack, Search)}
            {navBtn('history', t.navHistory)}
            {navBtn('assistant', language === 'ta' ? 'AI உதவியாளர்' : 'AI Guide', BookOpen)}
            {navBtn('directory', t.navDirectory, Contact)}
            {isOfficer && navBtn('officer', language === 'ta' ? 'அதிகாரி' : 'Officer', HardHat)}
            {isOfficer && navBtn('intelligence', language === 'ta' ? 'நுண்ணறிவு' : 'Intelligence', Sparkles)}
            {isAdmin && navBtn('analytics', t.navAnalytics, BarChart3)}
            {isSuperAdmin && navBtn('superadmin', 'System', Server)}
          </nav>

          {/* Right Controls */}
          <div className="flex items-center space-x-2">
            {/* Notifications */}
            <div className="relative">
              <button
                type="button"
                onClick={() => setIsNotifOpen(!isNotifOpen)}
                className="p-2 rounded-lg text-slate-300 hover:text-white hover:bg-[#16324f] relative transition-colors"
                title="Notifications"
                aria-label="View notifications"
              >
                <Bell className="w-5 h-5" />
                {unreadCount > 0 && (
                  <span className="absolute top-1 right-1 w-4 h-4 bg-red-600 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                    {unreadCount}
                  </span>
                )}
              </button>

              {isNotifOpen && (
                <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-white dark:bg-[#10243A] rounded-xl shadow-2xl border border-slate-200 dark:border-[#1f4268] py-2 z-50 text-[#10243A] dark:text-white">
                  <div className="px-4 py-2 border-b border-slate-100 dark:border-[#1f4268] flex justify-between items-center">
                    <span className="font-semibold text-sm">
                      {language === 'ta' ? 'அறிவிப்புகள்' : 'Notifications'}
                    </span>
                    <span className="text-xs bg-[#10B981]/15 text-[#0F766E] dark:text-[#10B981] px-2 py-0.5 rounded-full font-medium">
                      {unreadCount} {language === 'ta' ? 'புதியவை' : 'unread'}
                    </span>
                  </div>
                  <div className="max-h-80 overflow-y-auto divide-y divide-slate-100 dark:divide-[#1f4268]">
                    {notifications.length === 0 ? (
                      <div className="p-4 text-center text-xs text-slate-400">
                        {language === 'ta' ? 'புதிய அறிவிப்புகள் இல்லை' : 'No notifications yet'}
                      </div>
                    ) : (
                      notifications.map((n) => (
                        <button
                          type="button"
                          key={n.id}
                          onClick={() => {
                            markAsRead(n.id);
                            navigateToTrack(n.grievanceId);
                            setIsNotifOpen(false);
                          }}
                          className={`w-full p-3 text-left hover:bg-slate-50 dark:hover:bg-[#16324f] transition-colors ${
                            !n.read ? 'bg-[#10B981]/10' : ''
                          }`}
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-center space-x-1.5">
                              {n.type === 'resolution' ? (
                                <CheckCircle2 className="w-4 h-4 text-[#10B981] shrink-0" />
                              ) : (
                                <AlertCircle className="w-4 h-4 text-[#0F766E] shrink-0" />
                              )}
                              <p className="text-xs font-bold">{language === 'ta' ? n.titleTa : n.title}</p>
                            </div>
                            <span className="text-[10px] text-[#0F766E] font-mono font-semibold">{n.grievanceId}</span>
                          </div>
                          <p className="text-xs text-slate-500 dark:text-slate-300 mt-1 line-clamp-2">
                            {language === 'ta' ? n.messageTa : n.message}
                          </p>
                        </button>
                      ))
                    )}
                  </div>
                </div>
              )}
            </div>

            {/* Staff Portal Access */}
            <div className="hidden sm:flex items-center gap-2">
              <button
                type="button"
                onClick={() => setActiveTab('admin')}
                className="flex items-center gap-1.5 bg-[#16324f] hover:bg-[#1f4268] text-white px-3 py-1.5 rounded-lg border border-[#1f4268] text-xs font-semibold transition-colors"
                aria-label="Open staff portal"
              >
                <ShieldCheck className="w-4 h-4 text-[#10B981]" />
                <span>{role === 'CITIZEN' ? 'Staff' : role.replace('_', ' ')}</span>
              </button>
              {role !== 'CITIZEN' && (
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="text-xs font-semibold text-slate-300 hover:text-white px-2 py-1"
                >
                  Logout
                </button>
              )}
            </div>

            {/* Mobile Menu */}
            <button
              type="button"
              onClick={() => setIsMobileMenuOpen(!isMobileMenuOpen)}
              className="lg:hidden p-2 rounded-lg text-slate-300 hover:bg-[#16324f]"
              aria-label="Toggle navigation menu"
            >
              {isMobileMenuOpen ? <X className="w-6 h-6" /> : <Menu className="w-6 h-6" />}
            </button>
          </div>
        </div>

        {/* Mobile Drawer */}
        {isMobileMenuOpen && (
          <div className="lg:hidden py-3 border-t border-[#1f4268] grid grid-cols-1 gap-1">
            {navBtn('home', t.navHome)}
            {navBtn('file', t.navFileComplaint, FileText, true)}
            {navBtn('track', t.navTrack, Search)}
            {navBtn('history', t.navHistory)}
            {navBtn('assistant', language === 'ta' ? 'AI உதவியாளர்' : 'AI Guide', BookOpen)}
            {navBtn('directory', t.navDirectory, Contact)}
            {isOfficer && navBtn('officer', language === 'ta' ? 'அதிகாரி' : 'Officer Desk', HardHat)}
            {isOfficer && navBtn('intelligence', 'Intelligence Centre', Sparkles)}
            {isAdmin && navBtn('analytics', t.navAnalytics, BarChart3)}
            {isSuperAdmin && navBtn('superadmin', 'Super Admin', Server)}
            {navBtn('admin', role === 'CITIZEN' ? 'Staff Login' : 'Admin Dashboard', ShieldCheck)}
          </div>
        )}
      </div>
    </header>
  );
};
