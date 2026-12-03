import { useTranslation } from 'react-i18next';

/**
 * Placeholder shell. The layout/UX is being designed separately; this component only
 * proves the i18n + engine wiring builds. Replace it with the chosen design.
 */
export default function App() {
  const { t } = useTranslation();
  return (
    <main>
      <h1>{t('app.name')}</h1>
      <p>{t('app.tagline')}</p>
      <p>
        <small>{t('app.disclaimer')}</small>
      </p>
    </main>
  );
}
