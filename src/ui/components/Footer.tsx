import { useTranslation } from 'react-i18next';
import './Header.css';

/** Page footer: open-source note and the local-data / estimate reminder. */
export function Footer() {
  const { t } = useTranslation();
  return (
    <footer className="ftr">
      <span>Kilahti · {t('ui.shell.oss')}</span>
      <span>
        {t('ui.shell.local')} · {t('ui.shell.disclaimerShort')}
      </span>
    </footer>
  );
}
