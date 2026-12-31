import React from 'react';
import { useResponsiveSize } from '@/hooks/useResponsiveSize';
import { useBookDataStore } from '@/store/bookDataStore';
import { useThemeStore } from '@/store/themeStore';
import { getHorizontalInsetStyle } from '@/utils/insets';
import ReaderTypographyPanel from '@/yudu/ReaderTypographyPanel';
import { FooterBarChildProps } from './types';
import { NavigationPanel } from './NavigationPanel';
import { NavigationBar } from './NavigationBar';

const MobileFooterBar: React.FC<FooterBarChildProps> = ({
  bookKey,
  gridInsets,
  actionTab,
  progressValid,
  progressFraction,
  navigationHandlers,
  forceMobileLayout,
  onSetActionTab,
}) => {
  const isMobile = forceMobileLayout || window.innerWidth < 640 || window.innerHeight < 640;
  // A fixed layout follows none of the text settings.
  const hasFontPanel = useBookDataStore((s) => !s.getBookData(bookKey)?.isFixedLayout);
  const sliderHeight = useResponsiveSize(28);
  const hasSideInset = useThemeStore((s) => s.isIPhoneDuo || !!s.navigationBarInsets);
  // iPhone Duo's status-bar strip reports as a large left/right inset (#6307),
  // as do Android's navigation buttons on a phone in landscape;
  // the bases match the panels' px-4 and the bar's px-2.
  const panelInsetStyle = getHorizontalInsetStyle(gridInsets, hasSideInset, 16);
  const barInsetStyle = getHorizontalInsetStyle(gridInsets, hasSideInset, 8);
  const bottomOffset = isMobile ? `${Math.max(gridInsets.bottom * 0.33, 8) + 64}px` : '68px';

  return (
    <>
      <NavigationPanel
        bookKey={bookKey}
        actionTab={actionTab}
        progressFraction={progressFraction}
        progressValid={progressValid}
        navigationHandlers={navigationHandlers}
        bottomOffset={bottomOffset}
        sliderHeight={sliderHeight}
        forceMobileLayout={forceMobileLayout}
        insetStyle={panelInsetStyle}
      />
      {hasFontPanel && (
        <ReaderTypographyPanel
          bookKey={bookKey}
          variant='sheet'
          visible={actionTab === 'font'}
          bottomOffset={bottomOffset}
          insetStyle={panelInsetStyle}
          onClose={() => onSetActionTab?.('')}
        />
      )}
      <NavigationBar
        bookKey={bookKey}
        actionTab={actionTab}
        gridInsets={gridInsets}
        forceMobileLayout={forceMobileLayout}
        hasFontPanel={hasFontPanel}
        insetStyle={barInsetStyle}
        onSetActionTab={onSetActionTab!}
      />
    </>
  );
};

// Memoized so a footer that keeps its props (hidden, between page turns) skips
// its panels and buttons.
export default React.memo(MobileFooterBar);
