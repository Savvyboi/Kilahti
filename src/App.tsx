import { useTranslation } from 'react-i18next';
import { Calendar } from './ui/components/Calendar';
import { DataPanel } from './ui/components/DataPanel';
import { Footer } from './ui/components/Footer';
import { Header } from './ui/components/Header';
import { Legend } from './ui/components/Legend';
import { ProfileSheet } from './ui/components/ProfileSheet';
import { ProfileStrip } from './ui/components/ProfileStrip';
import { PaneeliProvider, usePaneeli } from './ui/model/PaneeliContext';

function Layout() {
  const { t } = useTranslation();
  const { ready } = usePaneeli();
  return (
    <div className="k app-wrap">
      <Header />
      {ready ? (
        <div className="app-main">
          <div className="app-left">
            <Calendar />
            <Legend />
            <ProfileStrip />
          </div>
          <div className="app-right">
            <DataPanel />
            <p style={{ margin: 0, fontSize: 12, color: '#5F5A52', lineHeight: 1.5, maxWidth: '52ch' }}>{t('app.disclaimer')}</p>
          </div>
        </div>
      ) : (
        <p role="status">{t('common.loading')}</p>
      )}
      <Footer />
      {ready && <ProfileSheet />}
    </div>
  );
}

/** Paneeli layout: calendar with weekly totals on the left, data panel (Päivä / Jakso / Tarkistus) on the right. */
export default function App() {
  return (
    <PaneeliProvider>
      <Layout />
    </PaneeliProvider>
  );
}
