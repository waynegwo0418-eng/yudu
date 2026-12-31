import { useEffect, useState } from 'react';
import { invoke } from '@tauri-apps/api/core';
import { useEnv } from '@/context/EnvContext';
import { useTranslation } from '@/hooks/useTranslation';
import { isTauriAppPlatform } from '@/services/environment';
import { parseWebViewInfo } from '@/utils/ua';
import { getAppVersion } from '@/utils/version';
import { writeTextToClipboard } from '@/utils/clipboard';
import { eventDispatcher } from '@/utils/event';
import Dialog from './Dialog';

export const setAboutDialogVisible = (visible: boolean) => {
  const dialog = document.getElementById('about_window');
  if (dialog) {
    const event = new CustomEvent('setDialogVisibility', {
      detail: { visible },
    });
    dialog.dispatchEvent(event);
  }
};

export const AboutWindow = () => {
  const _ = useTranslation();
  const { appService } = useEnv();
  const [browserInfo, setBrowserInfo] = useState('');
  const [isOpen, setIsOpen] = useState(false);

  useEffect(() => {
    setBrowserInfo(parseWebViewInfo(appService));

    let cancelled = false;
    if (isTauriAppPlatform()) {
      invoke<{ engine: string; version: string } | null>('get_webview_version')
        .then((info) => {
          if (info && !cancelled) setBrowserInfo(`${info.engine} ${info.version}`);
        })
        .catch(() => {
          // Ignore runtime version lookup failures in non-native previews.
        });
    }

    const handleCustomEvent = (event: CustomEvent) => {
      setIsOpen(event.detail.visible);
    };

    const el = document.getElementById('about_window');
    if (el) {
      el.addEventListener('setDialogVisibility', handleCustomEvent as EventListener);
    }

    return () => {
      cancelled = true;
      if (el) {
        el.removeEventListener('setDialogVisibility', handleCustomEvent as EventListener);
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const handleClose = () => {
    setIsOpen(false);
  };

  const versionInfo = `${_('Version {{version}}', { version: getAppVersion() })}${browserInfo ? ` (${browserInfo})` : ''}`;

  const handleCopyVersion = async () => {
    const copied = await writeTextToClipboard(`羽读 YuDu ${getAppVersion()} (${browserInfo})`);
    if (!copied) return;
    eventDispatcher.dispatch('toast', {
      type: 'info',
      message: _('Copied to clipboard'),
      className: 'whitespace-nowrap',
      timeout: 2000,
    });
  };

  return (
    <Dialog
      id='about_window'
      isOpen={isOpen}
      title={_('About YuDu')}
      onClose={handleClose}
      boxClassName='sm:w-[460px]! sm:max-w-(--breakpoint-sm)! sm:h-auto'
    >
      {isOpen && (
        <div className='about-content flex flex-col items-center justify-center gap-4 pb-8 sm:pb-4'>
          <div className='flex flex-1 flex-col items-center justify-end gap-3 px-6 py-2'>
            <div className='mt-2 overflow-hidden rounded-2xl border border-base-300 shadow-sm'>
              <img
                src='/yudu-hero.jpg'
                alt='羽读 YuDu'
                className='h-44 w-60 object-cover'
              />
            </div>
            <div className='flex select-text flex-col items-center'>
              <h2 className='mb-1 text-2xl font-bold tracking-tight'>羽读 · YuDu</h2>
              <button
                type='button'
                title={_('Copy')}
                className='text-base-content/65 text-center text-xs'
                onClick={handleCopyVersion}
              >
                {versionInfo}
              </button>
            </div>
            <p className='text-base-content/75 max-w-sm text-balance text-center text-xs leading-relaxed'>
              {_('Pure local-first reader with sense-group cascade typography, online font store, and WebDAV/S3 sync.')}
            </p>
          </div>

          <hr aria-hidden='true' className='border-base-300 my-2 w-full' />

          <div className='flex flex-col items-center gap-1.5 px-6 text-center text-xs text-base-content/55'>
            <p>羽读（YuDu）· 个人跨端电子书阅读器</p>
            <p>所有功能免费开放，支持本地书库与 WebDAV / S3 同步。</p>
            <p>基于 GNU AGPL v3.0 开源阅读引擎构建。</p>
          </div>
        </div>
      )}
    </Dialog>
  );
};
