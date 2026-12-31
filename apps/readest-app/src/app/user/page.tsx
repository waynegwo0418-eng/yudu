'use client';

import React, { useEffect } from 'react';
import { useAppRouter } from '@/hooks/useAppRouter';
import { useSettingsStore } from '@/store/settingsStore';
import { useTranslation } from '@/hooks/useTranslation';
import { navigateToLibrary } from '@/utils/nav';

/**
 * YuDu (羽读) ships without paid plans, subscriptions, or billing portals.
 * Direct any legacy `/user` navigation straight back to the library and open
 * Settings -> Integrations so users can configure WebDAV / S3 sync freely.
 */
export default function UserPage() {
  const _ = useTranslation();
  const router = useAppRouter();
  const { setRequestedPanel, setSettingsDialogOpen } = useSettingsStore();

  useEffect(() => {
    setRequestedPanel('Integrations');
    setSettingsDialogOpen(true);
    navigateToLibrary(router);
  }, [router, setRequestedPanel, setSettingsDialogOpen]);

  return (
    <div className='bg-base-100 text-base-content flex min-h-screen items-center justify-center p-6 text-sm'>
      {_('Redirecting to Settings...')}
    </div>
  );
}
