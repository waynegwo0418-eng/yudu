import clsx from 'clsx';
import React from 'react';
import { IoIosList as TOCIcon } from 'react-icons/io';
import { RxSlider as SliderIcon } from 'react-icons/rx';
import { RiFontFamily as FontIcon } from 'react-icons/ri';
import { MdOutlineAutoStories as AutoScrollIcon, MdOutlineSettings as SettingsIcon } from 'react-icons/md';
import { useEnv } from '@/context/EnvContext';
import { useReaderStore } from '@/store/readerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useBookViewState } from '@/app/reader/hooks/useBookViewState';
import { useTranslation } from '@/hooks/useTranslation';
import { eventDispatcher } from '@/utils/event';
import { Insets } from '@/types/misc';
import { ANDROID_BOTTOM_INSET } from './utils';

interface NavigationBarProps {
  bookKey: string;
  actionTab: string;
  gridInsets: Insets;
  forceMobileLayout: boolean;
  hasFontPanel: boolean;
  // Keeps the row clear of iPhone Duo's side status strip (#6307).
  insetStyle?: React.CSSProperties;
  onSetActionTab: (tab: string) => void;
}

export const NavigationBar: React.FC<NavigationBarProps> = ({
  bookKey,
  actionTab,
  gridInsets,
  forceMobileLayout,
  hasFontPanel,
  insetStyle,
  onSetActionTab,
}) => {
  const isMobile = forceMobileLayout || window.innerWidth < 640 || window.innerHeight < 640;
  const _ = useTranslation();
  const { appService } = useEnv();
  const getViewState = useReaderStore((s) => s.getViewState);
  const setHoveredBookKey = useReaderStore((s) => s.setHoveredBookKey);
  const setSettingsDialogBookKey = useSettingsStore((s) => s.setSettingsDialogBookKey);
  const setSettingsDialogOpen = useSettingsStore((s) => s.setSettingsDialogOpen);
  useBookViewState(bookKey);

  const viewState = getViewState(bookKey);
  const autoScrollEnabled = !!viewState?.autoScrollEnabled;
  const navPadding = isMobile ? `${Math.max(gridInsets.bottom * 0.33, 8) + 8}px` : '8px';

  const handleToggleAutoScroll = () => {
    setHoveredBookKey('');
    eventDispatcher.dispatch('autoscroll-toggle', { bookKey });
  };

  const handleOpenSettings = () => {
    setHoveredBookKey('');
    setSettingsDialogBookKey(bookKey);
    setSettingsDialogOpen(true);
  };

  const itemClass = (active = false, disabled = false) =>
    clsx(
      'flex min-h-[48px] flex-col items-center justify-center gap-1 rounded-xl px-1 py-1.5 transition-colors',
      active
        ? 'text-primary bg-primary/10 font-semibold'
        : 'text-base-content/80 active:bg-base-200',
      disabled && 'pointer-events-none opacity-35',
    );

  return (
    <nav
      aria-label={_('Footer Bar')}
      className={clsx(
        'bg-base-100 border-base-300 z-30 mt-auto grid w-full grid-cols-5 items-center border-t px-2 pt-1.5',
        'eink:border-base-content eink:border-t',
        !forceMobileLayout && 'sm:hidden',
      )}
      style={{
        paddingBottom: appService?.isAndroidApp
          ? `calc(${ANDROID_BOTTOM_INSET} + 10px)`
          : navPadding,
        ...insetStyle,
      }}
    >
      <button
        type='button'
        aria-label={_('Table of Contents')}
        className={itemClass(actionTab === 'toc')}
        onClick={() => onSetActionTab('toc')}
      >
        <TOCIcon size={22} />
        <span className='text-[11px] leading-none'>目录</span>
      </button>

      <button
        type='button'
        aria-label={_('Reading Progress')}
        aria-pressed={actionTab === 'progress'}
        className={itemClass(actionTab === 'progress')}
        onClick={() => onSetActionTab('progress')}
      >
        <SliderIcon size={20} />
        <span className='text-[11px] leading-none'>进度</span>
      </button>

      <button
        type='button'
        aria-label={_('Typography')}
        aria-pressed={actionTab === 'font'}
        disabled={!hasFontPanel}
        className={itemClass(actionTab === 'font', !hasFontPanel)}
        onClick={() => onSetActionTab('font')}
      >
        <FontIcon size={20} />
        <span className='text-[11px] leading-none'>排版</span>
      </button>

      <button
        type='button'
        aria-label={_('Auto Scroll')}
        aria-pressed={autoScrollEnabled}
        className={itemClass(autoScrollEnabled)}
        onClick={handleToggleAutoScroll}
      >
        <AutoScrollIcon size={20} />
        <span className='text-[11px] leading-none'>自动</span>
      </button>

      <button
        type='button'
        aria-label={_('Settings')}
        className={itemClass(false)}
        onClick={handleOpenSettings}
      >
        <SettingsIcon size={20} />
        <span className='text-[11px] leading-none'>设置</span>
      </button>
    </nav>
  );
};
