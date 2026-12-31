import { fireEvent, render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mockSaveViewSettings = vi.fn(async (..._args: unknown[]) => {});
const mockSetAttribute = vi.fn();
const mockRecreateViewer = vi.fn(async () => {});
const mockSetThemeMode = vi.fn();
const mockSetThemeColor = vi.fn();
const mockSetHoveredBookKey = vi.fn();
const mockSetSettingsDialogBookKey = vi.fn();
const mockSetRequestedPanel = vi.fn();
const mockSetSettingsDialogOpen = vi.fn();

const mockViewSettings = {
  defaultFont: 'Literata',
  defaultCJKFont: 'DEFAULT',
  serifFont: 'Literata',
  sansSerifFont: 'Noto Sans SC',
  defaultFontSize: 16,
  lineHeight: 1.6,
  marginTopPx: 44,
  marginBottomPx: 22,
  marginLeftPx: 22,
  marginRightPx: 22,
  gapPercent: 5,
  scrolled: false,
  reflowMode: 'original',
  cascadeRhythm: 'balanced',
  cascadeIndent: true,
  paraMarkerStyle: 'bar',
};

vi.mock('@/context/EnvContext', () => ({
  useEnv: () => ({
    envConfig: {},
    appService: { importFont: vi.fn() },
  }),
}));

vi.mock('@/helpers/settings', () => ({
  saveViewSettings: (...args: unknown[]) => mockSaveViewSettings(...args),
}));

vi.mock('@/hooks/useTranslation', () => ({
  useTranslation: () => (k: string) => k,
}));

vi.mock('@/store/readerStore', () => ({
  useReaderStore: () => ({
    getView: () => ({ renderer: { setAttribute: mockSetAttribute } }),
    getViewSettings: () => mockViewSettings,
    setHoveredBookKey: mockSetHoveredBookKey,
    recreateViewer: mockRecreateViewer,
  }),
}));

vi.mock('@/store/settingsStore', () => ({
  useSettingsStore: () => ({
    settings: { globalViewSettings: mockViewSettings },
    setSettingsDialogBookKey: mockSetSettingsDialogBookKey,
    setRequestedPanel: mockSetRequestedPanel,
    setSettingsDialogOpen: mockSetSettingsDialogOpen,
  }),
}));

vi.mock('@/store/themeStore', () => ({
  useThemeStore: () => ({
    themeMode: 'light',
    themeColor: 'default',
    isDarkMode: false,
    setThemeMode: mockSetThemeMode,
    setThemeColor: mockSetThemeColor,
  }),
}));

vi.mock('@/store/customFontStore', () => ({
  useCustomFontStore: () => ({
    fonts: [{ id: 'f1', name: 'LXGW WenKai', family: 'LXGW WenKai', path: '/f1.ttf' }],
    addFont: vi.fn(),
    loadFont: vi.fn(),
    saveCustomFonts: vi.fn(),
  }),
}));

vi.mock('@/components/settings/OnlineFontStore', () => ({
  default: ({ onApplyFont }: { onApplyFont?: (family: string) => void }) => (
    <div data-testid='mock-online-font-store'>
      <button type='button' onClick={() => onApplyFont?.('霞鹜文楷')}>
        apply-mock-font
      </button>
    </div>
  ),
}));

import ReaderTypographyPanel from '@/yudu/ReaderTypographyPanel';

describe('ReaderTypographyPanel', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('switches across all 3 tabs (Fonts & Spacing, Sense Group, Appearance)', () => {
    render(<ReaderTypographyPanel bookKey='book-1' variant='sheet' visible />);

    expect(screen.getByTestId('open-font-store-btn')).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Sense Group' }));
    expect(screen.getByRole('button', { name: '意群阶梯' })).toBeTruthy();

    fireEvent.click(screen.getByRole('tab', { name: 'Appearance' }));
    expect(screen.getByRole('button', { name: '深色' })).toBeTruthy();
  });

  it('opens inline OnlineFontStore with 1-tap button and applies chosen font', () => {
    render(<ReaderTypographyPanel bookKey='book-1' variant='popover' />);

    fireEvent.click(screen.getByTestId('open-font-store-btn'));
    expect(screen.getByTestId('mock-online-font-store')).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'apply-mock-font' }));
    expect(mockSaveViewSettings).toHaveBeenCalledWith({}, 'book-1', 'defaultCJKFont', '霞鹜文楷', false, false);
    expect(mockSaveViewSettings).toHaveBeenCalledWith({}, 'book-1', 'overrideFont', true, false, false);
  });

  it('persists all 4 margins and gapPercent when margin slider changes', () => {
    render(<ReaderTypographyPanel bookKey='book-1' variant='sheet' visible />);

    const sliders = screen.getAllByRole('slider');
    // Order: Font Size, Line Spacing, Page Margin
    const marginSlider = sliders[2]!;
    fireEvent.change(marginSlider, { target: { value: '70' } });

    expect(mockSaveViewSettings).toHaveBeenCalledWith({}, 'book-1', 'marginTopPx', 62, false, false);
    expect(mockSaveViewSettings).toHaveBeenCalledWith({}, 'book-1', 'marginBottomPx', 31, false, false);
    expect(mockSaveViewSettings).toHaveBeenCalledWith({}, 'book-1', 'marginLeftPx', 31, false, false);
    expect(mockSaveViewSettings).toHaveBeenCalledWith({}, 'book-1', 'marginRightPx', 31, false, false);
    expect(mockSaveViewSettings).toHaveBeenCalledWith({}, 'book-1', 'gapPercent', 7, false, false);
    expect(mockSetAttribute).toHaveBeenCalledWith('margin-top', '62px');
    expect(mockSetAttribute).toHaveBeenCalledWith('gap', '7%');
  });
});
