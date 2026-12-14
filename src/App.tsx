import { useTranslation } from 'react-i18next';
import { Banners } from './ui/components/Banners';
import { Calendar } from './ui/components/Calendar';
import { DataPanel } from './ui/components/DataPanel';
import { Footer } from './ui/components/Footer';
import { Header } from './ui/components/Header';
import { Legend } from './ui/components/Legend';
import { ProfileSheet } from './ui/components/ProfileSheet';
import { ProfileStrip } from './ui/components/ProfileStrip';
import { ToolsSheet } from './ui/components/ToolsSheet';
import { PaneeliProvider, usePaneeli } from './ui/model/PaneeliContext';

function Layout() {
  const { t } = useTranslation();
  const { ready } = usePaneeli();
  return (
    <div className="k app-wrap">
      <a className="skip-link" href="#main">{t('app.skipToContent')}</a>
      <Header />
      <main id="main" tabIndex={-1}>
      {ready ? (
        <div className="app-main">
          <div className="app-left">
            <Banners />
            <Calendar />
            <Legend />
            <ProfileStrip />
          </div>
          <div className="app-right">
            <DataPanel />
            <p className="app-disclaimer">{t('app.disclaimer')}</p>
          </div>
        </div>
      ) : (
        <p role="status">{t('common.loading')}</p>
      )}
      </main>
      <Footer />
      {ready && <ProfileSheet />}
      {ready && <ToolsSheet />}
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
