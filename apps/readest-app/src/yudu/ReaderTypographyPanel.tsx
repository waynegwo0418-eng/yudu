'use client';

import clsx from 'clsx';
import React, { useCallback, useMemo, useState } from 'react';
import {
  MdArrowBack,
  MdClose,
  MdDownload,
  MdOutlineSettings,
  MdPalette,
  MdTextFields,
  MdViewAgenda,
} from 'react-icons/md';
import OnlineFontStore from '@/components/settings/OnlineFontStore';
import Slider from '@/components/Slider';
import { useEnv } from '@/context/EnvContext';
import { saveViewSettings } from '@/helpers/settings';
import { useTranslation } from '@/hooks/useTranslation';
import type { CascadeRhythm, ReflowMode } from '@/services/transformers/senseGroupEngine';
import { useCustomFontStore } from '@/store/customFontStore';
import { useReaderStore } from '@/store/readerStore';
import { useSettingsStore } from '@/store/settingsStore';
import { useThemeStore } from '@/store/themeStore';
import { mountCustomFont } from '@/styles/fonts';
import { themes, type ThemeMode } from '@/styles/themes';
import type { ParaMarkerStyle } from '@/types/book';
import { isTauriAppPlatform } from '@/services/environment';

export type TypographyTab = 'font' | 'reflow' | 'theme';

interface ReaderTypographyPanelProps {
  bookKey: string;
  initialTab?: TypographyTab;
  variant: 'sheet' | 'popover';
  bottomOffset?: string;
  insetStyle?: React.CSSProperties;
  visible?: boolean;
  onClose?: () => void;
}

const FONT_SIZE_MIN = 8;
const FONT_SIZE_MAX = 32;
const LINE_HEIGHT_MIN = 10;
const LINE_HEIGHT_MAX = 24;
const MAX_MARGIN_PX = 88;
const MAX_GAP_PERCENT = 10;

const BUILTIN_FONTS = [
  'Bitter',
  'Literata',
  'Merriweather',
  'Source Serif 4',
  'Noto Serif SC',
  'Noto Sans SC',
  'PingFang SC',
  'Microsoft YaHei',
  'Georgia',
  'system-ui',
];

const RHYTHM_OPTIONS: ReadonlyArray<{ value: CascadeRhythm; label: string }> = [
  { value: 'balanced', label: '均衡' },
  { value: 'relaxed', label: '舒缓' },
  { value: 'wide', label: '宽幅' },
  { value: 'expansive', label: '展开' },
];

const MARKER_OPTIONS: ReadonlyArray<{ value: ParaMarkerStyle; label: string }> = [
  { value: 'bar', label: '竖线' },
  { value: 'divider', label: '分隔线' },
  { value: 'dot', label: '圆点' },
  { value: 'none', label: '无标记' },
];

const MODE_OPTIONS: ReadonlyArray<{ value: ReflowMode; label: string }> = [
  { value: 'original', label: '原书' },
  { value: 'sentence', label: '一句一段' },
  { value: 'cascade', label: '意群阶梯' },
];

const PREVIEW_SEGS: ReadonlyArray<{ text: string; indent: 0 | 1 | 2; isParaStart: boolean }> = [
  { text: '风穿过林梢，', indent: 0, isParaStart: true },
  { text: '把远山的影子缓缓拉开。', indent: 1, isParaStart: false },
  { text: '我们沿着旧石阶往下走。', indent: 0, isParaStart: true },
];

export const ReaderTypographyPanel: React.FC<ReaderTypographyPanelProps> = ({
  bookKey,
  initialTab = 'font',
  variant,
  bottomOffset = '64px',
  insetStyle,
  visible = true,
  onClose,
}) => {
  const _ = useTranslation();
  const { envConfig, appService } = useEnv();
  const { settings, setSettingsDialogBookKey, setRequestedPanel, setSettingsDialogOpen } =
    useSettingsStore();
  const { getView, getViewSettings, setHoveredBookKey, recreateViewer } = useReaderStore();
  const { themeMode, themeColor, isDarkMode, setThemeMode, setThemeColor } = useThemeStore();
  const { fonts: customFonts, addFont, loadFont, saveCustomFonts } = useCustomFontStore();

  const [tab, setTab] = useState<TypographyTab>(initialTab);
  const [showFontStore, setShowFontStore] = useState(false);

  const viewSettings = getViewSettings(bookKey) || settings.globalViewSettings;
  const view = getView(bookKey);

  const targetFontKey =
    viewSettings?.defaultFont?.toLowerCase() === 'serif' ? 'serifFont' : 'sansSerifFont';
  const currentFont =
    viewSettings?.defaultCJKFont && viewSettings.defaultCJKFont !== 'DEFAULT'
      ? viewSettings.defaultCJKFont
      : viewSettings?.[targetFontKey] || 'Literata';

  const fontChoices = useMemo(() => {
    const names = new Set<string>();
    for (const f of customFonts) {
      if (!f.deletedAt && (f.family || f.name)) names.add(f.family || f.name);
    }
    for (const built of BUILTIN_FONTS) names.add(built);
    if (currentFont) names.add(currentFont);
    return Array.from(names);
  }, [customFonts, currentFont]);

  const marginProgress = useMemo(() => {
    const m = viewSettings?.marginTopPx ?? 44;
    const g = viewSettings?.gapPercent ?? 5;
    return Math.round(((m / MAX_MARGIN_PX + g / MAX_GAP_PERCENT) * 50) / 10) * 10;
  }, [viewSettings?.marginTopPx, viewSettings?.gapPercent]);

  const handleFontSizeChange = useCallback(
    (value: number) => {
      void saveViewSettings(envConfig, bookKey, 'defaultFontSize', value);
    },
    [envConfig, bookKey],
  );

  const handleLineHeightChange = useCallback(
    (value: number) => {
      void saveViewSettings(envConfig, bookKey, 'lineHeight', value / 10);
    },
    [envConfig, bookKey],
  );

  // Persist ALL four margins + gapPercent cleanly and apply immediately on renderer
  const handleMarginChange = useCallback(
    (value: number) => {
      const marginPx = Math.round((value / 100) * MAX_MARGIN_PX);
      const sidePx = Math.round(marginPx / 2);
      const gapPercent = Math.round((value / 100) * MAX_GAP_PERCENT);

      void saveViewSettings(envConfig, bookKey, 'marginTopPx', marginPx, false, false);
      void saveViewSettings(envConfig, bookKey, 'marginBottomPx', sidePx, false, false);
      void saveViewSettings(envConfig, bookKey, 'marginLeftPx', sidePx, false, false);
      void saveViewSettings(envConfig, bookKey, 'marginRightPx', sidePx, false, false);
      void saveViewSettings(envConfig, bookKey, 'gapPercent', gapPercent, false, false);

      view?.renderer.setAttribute('margin-top', `${marginPx}px`);
      view?.renderer.setAttribute('margin-bottom', `${sidePx}px`);
      view?.renderer.setAttribute('margin-left', `${sidePx}px`);
      view?.renderer.setAttribute('margin-right', `${sidePx}px`);
      view?.renderer.setAttribute('gap', `${gapPercent}%`);

      if (viewSettings?.scrolled) {
        view?.renderer.setAttribute('flow', 'scrolled');
      }
    },
    [envConfig, bookKey, view, viewSettings?.scrolled],
  );

  const handleApplyFont = useCallback(
    (family: string) => {
      void saveViewSettings(envConfig, bookKey, targetFontKey, family, false, false);
      void saveViewSettings(envConfig, bookKey, 'defaultCJKFont', family, false, false);
      void saveViewSettings(envConfig, bookKey, 'overrideFont', true, false, false);
    },
    [envConfig, bookKey, targetFontKey],
  );

  const handleInstallFontFromStore = useCallback(
    async (file: File) => {
      const fontInfo = await appService?.importFont(file);
      if (!fontInfo) return;
      const customFont = addFont(fontInfo.path, {
        name: fontInfo.name,
        family: fontInfo.family,
        style: fontInfo.style,
        weight: fontInfo.weight,
        variable: fontInfo.variable,
        contentId: fontInfo.contentId,
        bundleDir: fontInfo.bundleDir,
        byteSize: fontInfo.byteSize,
      });
      saveCustomFonts(envConfig);
      if (customFont && !customFont.error && !isTauriAppPlatform()) {
        mountCustomFont(document, await loadFont(envConfig, customFont.id));
      }
      handleApplyFont(fontInfo.family);
    },
    [appService, addFont, saveCustomFonts, envConfig, loadFont, handleApplyFont],
  );

  const handleSelectReflowMode = useCallback(
    async (next: ReflowMode) => {
      if (next === (viewSettings?.reflowMode || 'original')) return;
      await saveViewSettings(envConfig, bookKey, 'reflowMode', next, false, false);
      void recreateViewer(envConfig, bookKey);
    },
    [envConfig, bookKey, viewSettings?.reflowMode, recreateViewer],
  );

  const handleSelectRhythm = useCallback(
    async (next: CascadeRhythm) => {
      if (next === (viewSettings?.cascadeRhythm || 'balanced')) return;
      await saveViewSettings(envConfig, bookKey, 'cascadeRhythm', next, false, false);
      void recreateViewer(envConfig, bookKey);
    },
    [envConfig, bookKey, viewSettings?.cascadeRhythm, recreateViewer],
  );

  const handleSelectMarker = useCallback(
    (next: ParaMarkerStyle) => {
      void saveViewSettings(envConfig, bookKey, 'paraMarkerStyle', next, false, false);
    },
    [envConfig, bookKey],
  );

  const handleToggleScrolled = useCallback(
    (scrolled: boolean) => {
      if (!!viewSettings?.scrolled === scrolled) return;
      void saveViewSettings(envConfig, bookKey, 'scrolled', scrolled, false, false);
      view?.renderer.setAttribute('flow', scrolled ? 'scrolled' : 'paginated');
    },
    [envConfig, bookKey, viewSettings?.scrolled, view],
  );

  const handleOpenFullFontSettings = useCallback(() => {
    setHoveredBookKey('');
    onClose?.();
    setSettingsDialogBookKey(bookKey);
    setRequestedPanel('Font');
    setSettingsDialogOpen(true);
  }, [
    bookKey,
    onClose,
    setHoveredBookKey,
    setSettingsDialogBookKey,
    setRequestedPanel,
    setSettingsDialogOpen,
  ]);

  const reflowMode: ReflowMode = viewSettings?.reflowMode || 'original';
  const cascadeRhythm: CascadeRhythm = viewSettings?.cascadeRhythm || 'balanced';
  const cascadeIndent = viewSettings?.cascadeIndent !== false;
  const paraMarkerStyle: ParaMarkerStyle = viewSettings?.paraMarkerStyle || 'bar';

  const outerClass =
    variant === 'sheet'
      ? clsx(
          'yudu-typography-sheet bg-base-100 border-base-300 absolute inset-x-0 z-20 flex w-full flex-col gap-3 rounded-t-2xl border-t px-4 pb-4 pt-3 shadow-xl transition-transform duration-150 sm:hidden',
          visible
            ? 'pointer-events-auto translate-y-0 ease-out'
            : 'pointer-events-none invisible translate-y-full ease-in',
        )
      : clsx(
          'yudu-typography-popover bg-base-100 border-base-300 flex w-[340px] max-w-[92vw] flex-col gap-3 rounded-2xl border p-4 shadow-2xl',
        );

  return (
    <div
      data-testid={variant === 'sheet' ? 'yudu-typography-sheet' : 'yudu-typography-popover'}
      className={outerClass}
      style={variant === 'sheet' ? { bottom: bottomOffset, ...insetStyle } : undefined}
      onClick={(e) => e.stopPropagation()}
    >
      {showFontStore ? (
        <div className='flex flex-col gap-2.5'>
          <div className='flex items-center justify-between'>
            <button
              type='button'
              onClick={() => setShowFontStore(false)}
              className='btn btn-ghost btn-xs gap-1 px-1.5 font-medium'
            >
              <MdArrowBack className='h-4 w-4' />
              <span>返回排版</span>
            </button>
            <span className='text-sm font-semibold'>{_('Online Font Store')}</span>
            {onClose ? (
              <button
                type='button'
                aria-label={_('Close')}
                onClick={onClose}
                className='btn btn-ghost btn-xs btn-circle'
              >
                <MdClose className='h-4 w-4' />
              </button>
            ) : (
              <span className='w-6' />
            )}
          </div>
          <OnlineFontStore
            installedFonts={customFonts}
            onInstallFontFile={handleInstallFontFromStore}
            onApplyFont={(family) => {
              handleApplyFont(family);
              setShowFontStore(false);
            }}
          />
        </div>
      ) : (
        <>
          {/* 3-Tab Segmented Header */}
          <div className='flex items-center gap-2'>
            <div
              role='tablist'
              aria-label={_('Typography')}
              className='bg-base-200 grid flex-1 grid-cols-3 gap-1 rounded-xl p-1'
            >
              {(
                [
                  { id: 'font', label: _('Fonts & Spacing'), icon: MdTextFields },
                  { id: 'reflow', label: _('Sense Group'), icon: MdViewAgenda },
                  { id: 'theme', label: _('Appearance'), icon: MdPalette },
                ] as const
              ).map(({ id, label, icon: Icon }) => {
                const active = tab === id;
                return (
                  <button
                    key={id}
                    type='button'
                    role='tab'
                    aria-selected={active}
                    onClick={() => setTab(id)}
                    className={clsx(
                      'flex items-center justify-center gap-1 rounded-lg py-1.5 text-xs font-semibold transition-colors',
                      active
                        ? 'bg-base-100 text-primary shadow-xs'
                        : 'text-base-content/65 hover:text-base-content',
                    )}
                  >
                    <Icon className='h-3.5 w-3.5 shrink-0' />
                    <span className='truncate'>{label}</span>
                  </button>
                );
              })}
            </div>
            {variant === 'popover' && onClose && (
              <button
                type='button'
                aria-label={_('Close')}
                onClick={onClose}
                className='btn btn-ghost btn-xs btn-circle shrink-0'
              >
                <MdClose className='h-4 w-4' />
              </button>
            )}
          </div>

          {/* Tab 1: Fonts & Spacing + 1-Tap Font Store Download */}
          {tab === 'font' && (
            <div className='flex flex-col gap-3.5'>
              <div className='flex items-center gap-2'>
                <select
                  aria-label={_('Font')}
                  value={currentFont}
                  onChange={(e) => handleApplyFont(e.target.value)}
                  className='select select-sm border-base-300 bg-base-100 min-w-0 flex-1 rounded-xl border text-xs'
                >
                  {fontChoices.map((name) => (
                    <option key={name} value={name}>
                      {name}
                    </option>
                  ))}
                </select>
                <button
                  type='button'
                  data-testid='open-font-store-btn'
                  onClick={() => setShowFontStore(true)}
                  className='btn btn-sm btn-primary shrink-0 gap-1 rounded-xl px-3 text-xs font-semibold'
                >
                  <MdDownload className='h-4 w-4' />
                  <span>{_('Download Fonts')}</span>
                </button>
              </div>

              <Slider
                label={_('Font Size')}
                initialValue={viewSettings?.defaultFontSize ?? 16}
                bubbleLabel={`${viewSettings?.defaultFontSize ?? 16}`}
                minLabel='A-'
                maxLabel='A+'
                minClassName='text-xs'
                maxClassName='text-sm font-semibold'
                min={FONT_SIZE_MIN}
                max={FONT_SIZE_MAX}
                onChange={handleFontSizeChange}
              />

              <div className='grid grid-cols-2 gap-4'>
                <Slider
                  label={_('Line Spacing')}
                  initialValue={Math.round((viewSettings?.lineHeight ?? 1.6) * 10)}
                  minLabel='紧'
                  maxLabel='松'
                  min={LINE_HEIGHT_MIN}
                  max={LINE_HEIGHT_MAX}
                  onChange={handleLineHeightChange}
                />
                <Slider
                  label={_('Page Margin')}
                  initialValue={marginProgress}
                  minLabel='窄'
                  maxLabel='宽'
                  min={0}
                  max={100}
                  step={10}
                  onChange={handleMarginChange}
                />
              </div>

              <div className='flex items-center justify-between gap-2 pt-0.5'>
                <div className='bg-base-200 flex gap-1 rounded-xl p-0.5'>
                  <button
                    type='button'
                    aria-pressed={!viewSettings?.scrolled}
                    onClick={() => handleToggleScrolled(false)}
                    className={clsx(
                      'rounded-lg px-3 py-1 text-xs font-medium transition-colors',
                      !viewSettings?.scrolled
                        ? 'bg-base-100 text-base-content shadow-xs'
                        : 'text-base-content/60',
                    )}
                  >
                    {_('Paged')}
                  </button>
                  <button
                    type='button'
                    aria-pressed={!!viewSettings?.scrolled}
                    onClick={() => handleToggleScrolled(true)}
                    className={clsx(
                      'rounded-lg px-3 py-1 text-xs font-medium transition-colors',
                      viewSettings?.scrolled
                        ? 'bg-base-100 text-base-content shadow-xs'
                        : 'text-base-content/60',
                    )}
                  >
                    {_('Scrolled')}
                  </button>
                </div>

                <button
                  type='button'
                  onClick={handleOpenFullFontSettings}
                  className='btn btn-ghost btn-xs text-base-content/70 gap-1 px-2 font-normal'
                >
                  <MdOutlineSettings className='h-3.5 w-3.5' />
                  <span>{_('More Settings')}</span>
                </button>
              </div>
            </div>
          )}

          {/* Tab 2: Sense Group Cascade */}
          {tab === 'reflow' && (
            <div className='flex flex-col gap-3'>
              <div className='bg-base-200 grid grid-cols-3 gap-1 rounded-xl p-1'>
                {MODE_OPTIONS.map((opt) => (
                  <button
                    key={opt.value}
                    type='button'
                    aria-pressed={reflowMode === opt.value}
                    onClick={() => void handleSelectReflowMode(opt.value)}
                    className={clsx(
                      'rounded-lg py-1.5 text-xs font-semibold transition-colors',
                      reflowMode === opt.value
                        ? 'bg-base-100 text-primary shadow-xs'
                        : 'text-base-content/65',
                    )}
                  >
                    {opt.label}
                  </button>
                ))}
              </div>

              {reflowMode === 'cascade' && (
                <div className='flex items-center justify-between gap-2'>
                  <div className='flex flex-1 gap-1'>
                    {RHYTHM_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type='button'
                        aria-pressed={cascadeRhythm === opt.value}
                        onClick={() => void handleSelectRhythm(opt.value)}
                        className={clsx(
                          'flex-1 rounded-lg border py-1 text-xs font-medium transition-colors',
                          cascadeRhythm === opt.value
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-base-300 text-base-content/70',
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  <button
                    type='button'
                    aria-pressed={cascadeIndent}
                    onClick={() =>
                      void saveViewSettings(
                        envConfig,
                        bookKey,
                        'cascadeIndent',
                        !cascadeIndent,
                        false,
                        false,
                      )
                    }
                    className={clsx(
                      'shrink-0 rounded-lg border px-2.5 py-1 text-xs font-medium',
                      cascadeIndent
                        ? 'border-primary bg-primary/10 text-primary'
                        : 'border-base-300 text-base-content/65',
                    )}
                  >
                    缩进
                  </button>
                </div>
              )}

              {reflowMode !== 'original' && (
                <div className='flex items-center gap-1.5'>
                  <span className='text-base-content/60 shrink-0 text-[11px]'>段标</span>
                  <div className='grid flex-1 grid-cols-4 gap-1'>
                    {MARKER_OPTIONS.map((opt) => (
                      <button
                        key={opt.value}
                        type='button'
                        aria-pressed={paraMarkerStyle === opt.value}
                        onClick={() => handleSelectMarker(opt.value)}
                        className={clsx(
                          'rounded-lg border py-1 text-[11px] font-medium transition-colors',
                          paraMarkerStyle === opt.value
                            ? 'border-primary bg-primary/10 text-primary'
                            : 'border-base-300 text-base-content/70',
                        )}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {/* Live preview synced with real CSS */}
              <div className='border-base-200 bg-base-200/50 rounded-xl border px-3 py-2.5 text-xs leading-relaxed'>
                {reflowMode === 'original' ? (
                  <p className='text-base-content/80 indent-[2em]'>
                    风穿过林梢，把远山的影子缓缓拉开。我们沿着旧石阶往下走。
                  </p>
                ) : (
                  <div className='flex flex-col gap-0.5'>
                    {PREVIEW_SEGS.map((seg, i) => {
                      const showBar = paraMarkerStyle === 'bar' && seg.isParaStart;
                      const showDivider = paraMarkerStyle === 'divider' && seg.isParaStart && i > 0;
                      const showDot = paraMarkerStyle === 'dot' && seg.isParaStart;
                      const indentEm = reflowMode === 'cascade' && cascadeIndent ? seg.indent * 0.75 : 0;
                      return (
                        <div
                          key={i}
                          className={clsx(
                            'text-base-content/85 relative',
                            showDivider && 'mt-1.5 border-t border-current/20 pt-1.5',
                          )}
                          style={{
                            paddingInlineStart: `${indentEm + (paraMarkerStyle === 'bar' ? 0.65 : 0)}em`,
                          }}
                        >
                          {showBar && (
                            <span
                              aria-hidden='true'
                              className='bg-current/35 absolute start-0 top-[0.25em] h-[0.9em] w-[2px] rounded-full'
                            />
                          )}
                          {showDot && (
                            <span aria-hidden='true' className='me-1 font-bold opacity-50'>
                              ·
                            </span>
                          )}
                          {seg.text}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Tab 3: Appearance & Theme */}
          {tab === 'theme' && (
            <div className='flex flex-col gap-3'>
              <div className='bg-base-200 grid grid-cols-3 gap-1 rounded-xl p-1'>
                {(
                  [
                    { value: 'auto', label: '跟随系统' },
                    { value: 'light', label: '浅色' },
                    { value: 'dark', label: '深色' },
                  ] as ReadonlyArray<{ value: ThemeMode; label: string }>
                ).map((m) => (
                  <button
                    key={m.value}
                    type='button'
                    aria-pressed={themeMode === m.value}
                    onClick={() => setThemeMode(m.value)}
                    className={clsx(
                      'rounded-lg py-1.5 text-xs font-semibold transition-colors',
                      themeMode === m.value
                        ? 'bg-base-100 text-primary shadow-xs'
                        : 'text-base-content/65',
                    )}
                  >
                    {m.label}
                  </button>
                ))}
              </div>

              <div className='grid grid-cols-4 gap-2'>
                {themes.slice(0, 8).map((t) => {
                  const palette = isDarkMode ? t.colors.dark : t.colors.light;
                  const active = themeColor === t.name;
                  return (
                    <button
                      key={t.name}
                      type='button'
                      aria-label={t.label}
                      aria-pressed={active}
                      onClick={() => setThemeColor(t.name)}
                      className={clsx(
                        'flex flex-col items-center gap-1 rounded-xl border p-2 text-[11px] transition-colors',
                        active
                          ? 'border-primary ring-primary/30 ring-2'
                          : 'border-base-300 hover:border-base-content/30',
                      )}
                      style={{ backgroundColor: palette['base-100'], color: palette['base-content'] }}
                    >
                      <span
                        className='h-2 w-8 rounded-full'
                        style={{ backgroundColor: palette.primary }}
                      />
                      <span className='truncate font-medium'>{_(t.label)}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
};

export default ReaderTypographyPanel;
